// Detecta o tom (key) da música e converte para o código Camelot.
//
// Passo a passo:
//  1. Junta os canais e reduz a taxa para 1/4 (só precisamos até ~2 kHz).
//  2. Corta em janelas de ~0,37 s e faz a FFT de cada uma (FFT = quanto de
//     cada frequência tem naquele pedaço).
//  3. Cada frequência vira uma das 12 notas (Dó, Dó#, Ré…). Somando a música
//     toda temos o "croma": quanto cada nota aparece.
//  4. Comparamos o croma com o "formato" típico de cada um dos 24 tons
//     (perfis de Krumhansl). O que mais parece ganha.
//
// Camelot: roda de 12 números × A (menor) / B (maior). Músicas com o mesmo
// número, ou número vizinho na mesma letra, combinam no tom.

const DOWNSAMPLE = 4;
const FRAME = 4096;              // amostras por janela (já reduzidas)
const MIN_HZ = 65;               // ~Dó 2
const MAX_HZ = 2100;             // ~Dó 7
const MAX_SECONDS = 360;         // músicas longas: analisa só os primeiros 6 min
const LOWEST_MIDI = 36;          // Dó 2 (65 Hz)
const NOTE_COUNT = 60;           // 5 oitavas
const WHITEN_RADIUS = 6;
const HARMONIC_3 = 0.6;
const HARMONIC_5 = 0.3;
const NO_NOTES_TONALITY = 0.025; // tonalidade de ruído/bateria pura
const TONALITY_RANGE = 0.02;
const CLEAR_MARGIN = 0.25;       // margem a partir da qual o tom é "certeza"

// Perfis de Krumhansl–Kessler: peso de cada grau da escala (começando na tônica).
const MAJOR_PROFILE = [6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88];
const MINOR_PROFILE = [6.33, 2.68, 3.52, 5.38, 2.60, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17];
export const NOTE_NAMES = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'];

// from/to (s): só um trecho da música (padrão: ela toda).
export function detectKey(buffer, from = 0, to = Infinity) {
  const analysis = chromagram(buffer, from, to);
  if (!analysis) return null;
  const { chroma, tonality } = analysis;

  const scores = [];
  for (let tonic = 0; tonic < 12; tonic++) {
    scores.push({ tonic, minor: false, score: correlation(chroma, rotate(MAJOR_PROFILE, tonic)) });
    scores.push({ tonic, minor: true, score: correlation(chroma, rotate(MINOR_PROFILE, tonic)) });
  }
  scores.sort((a, b) => b.score - a.score);
  const best = scores[0];
  // Confiança: distância para o segundo colocado que NÃO é o relativo
  // (Lá menor e Dó maior têm as mesmas notas; confundir os dois é comum
  // e no Camelot eles são vizinhos, então não conta como dúvida).
  const rival = scores.find((s, i) => i > 0 && !isRelative(s, best)) || scores[1];
  // Sem notas claras (só bateria, ruído) a confiança cai junto.
  // Medido com músicas sintéticas: ruído e bateria pura dão ~0,02–0,03 de
  // tonalidade e margem < 0,04; acordes dão 0,04–0,05. TODO: recalibrar com músicas reais.
  const tonalWeight = clamp01((tonality - NO_NOTES_TONALITY) / TONALITY_RANGE);
  const confidence = clamp01((best.score - rival.score) / CLEAR_MARGIN) * tonalWeight;

  return {
    camelot: toCamelot(best.tonic, best.minor),
    name: `${NOTE_NAMES[best.tonic]}${best.minor ? 'm' : ''}`,
    confidence,
    confidenceLabel: confidence >= 0.5 ? 'alta' : confidence >= 0.2 ? 'média' : 'baixa',
  };
}

// Dó maior = 8B, Lá menor = 8A. Subir uma quinta = +1 na roda.
export function toCamelot(tonic, minor) {
  const majorTonic = minor ? (tonic + 3) % 12 : tonic; // relativo maior
  const number = ((majorTonic * 7 + 7) % 12) + 1;
  return `${number}${minor ? 'A' : 'B'}`;
}

// --- Croma ---------------------------------------------------------------------

function chromagram(buffer, from, to) {
  const mono = downsampledMono(buffer, from, to);
  const rate = buffer.sampleRate / DOWNSAMPLE;
  const frames = Math.floor(mono.length / FRAME);
  if (frames < 4) return null;

  const window = hann(FRAME);
  const noteOfBin = binNotes(rate);
  const binsPerNote = new Float64Array(NOTE_COUNT);
  for (const n of noteOfBin) if (n >= 0) binsPerNote[n]++;
  const re = new Float64Array(FRAME);
  const im = new Float64Array(FRAME);
  const notes = new Float64Array(NOTE_COUNT);
  const chroma = new Float64Array(12);
  let tonal = 0;      // quanto do som é nota "de verdade"
  let total = 0;      // quanto é som no geral

  for (let f = 0; f < frames; f++) {
    const start = f * FRAME;
    let energy = 0;
    for (let i = 0; i < FRAME; i++) {
      const s = mono[start + i];
      energy += s * s;
      re[i] = s * window[i];
      im[i] = 0;
    }
    if (energy / FRAME < 1e-6) continue; // silêncio não vota
    fft(re, im);

    // Força de cada nota = média das "casas" da FFT dela (assim nota grave,
    // que tem poucas casas, não perde para nota aguda, que tem muitas).
    notes.fill(0);
    for (let k = 0; k < noteOfBin.length; k++) {
      const n = noteOfBin[k];
      if (n >= 0) notes[n] += Math.log1p(100 * Math.hypot(re[k], im[k]));
    }
    for (let n = 0; n < NOTE_COUNT; n++) notes[n] = binsPerNote[n] ? notes[n] / binsPerNote[n] : 0;

    const peaks = whiten(notes);
    removeHarmonics(peaks);
    let frameSum = 0;
    for (let n = 0; n < NOTE_COUNT; n++) frameSum += peaks[n];
    let rawSum = 0;
    for (let n = 0; n < NOTE_COUNT; n++) rawSum += notes[n];
    if (rawSum === 0) continue;
    tonal += frameSum;
    total += rawSum;
    if (frameSum === 0) continue;
    // Cada janela vale um voto igual, mais alta ou mais baixa.
    for (let n = 0; n < NOTE_COUNT; n++) chroma[(n + LOWEST_MIDI) % 12] += peaks[n] / frameSum;
  }
  return { chroma, tonality: total ? tonal / total : 0 };
}

// Tira o "fundo": cada nota menos a média das vizinhas (±1 oitava ímpar).
// Bateria e chiado sobem todas as notas juntas; nota tocada sobe só ela.
function whiten(notes) {
  const out = new Float64Array(notes.length);
  for (let n = 0; n < notes.length; n++) {
    let sum = 0, count = 0;
    for (let m = Math.max(0, n - WHITEN_RADIUS); m <= Math.min(notes.length - 1, n + WHITEN_RADIUS); m++) {
      if (m !== n) { sum += notes[m]; count++; }
    }
    out[n] = Math.max(0, notes[n] - sum / count);
  }
  return out;
}

// Uma nota tocada também soa a 12ª (3º harmônico = quinta) e a 17ª (5º =
// terça maior) acima. Descontamos isso para o detector não achar que o tom
// é a quinta do tom certo.
function removeHarmonics(peaks) {
  for (let n = peaks.length - 1; n >= 0; n--) {
    let echo = 0;
    if (n >= 19) echo += HARMONIC_3 * peaks[n - 19];
    if (n >= 28) echo += HARMONIC_5 * peaks[n - 28];
    peaks[n] = Math.max(0, peaks[n] - echo);
  }
}

function downsampledMono(buffer, from, to) {
  const left = buffer.getChannelData(0);
  const right = buffer.numberOfChannels > 1 ? buffer.getChannelData(1) : left;
  const start = Math.max(0, Math.floor(from * buffer.sampleRate));
  const end = Math.min(buffer.length, Math.floor(Math.min(to, from + MAX_SECONDS) * buffer.sampleRate));
  const out = new Float32Array(Math.max(0, Math.floor((end - start) / DOWNSAMPLE)));
  // Média de 4 amostras = filtro passa-baixas simples antes de reduzir.
  for (let i = 0; i < out.length; i++) {
    let sum = 0;
    const j = start + i * DOWNSAMPLE;
    for (let k = 0; k < DOWNSAMPLE; k++) sum += left[j + k] + right[j + k];
    out[i] = sum / (2 * DOWNSAMPLE);
  }
  return out;
}

// Para cada "casa" (bin) da FFT: qual nota (0 = a mais grave) ou -1 se fora da faixa.
function binNotes(rate) {
  const bins = new Int16Array(FRAME / 2).fill(-1);
  for (let k = 1; k < FRAME / 2; k++) {
    const hz = (k * rate) / FRAME;
    if (hz < MIN_HZ || hz > MAX_HZ) continue;
    const midi = Math.round(69 + 12 * Math.log2(hz / 440));
    if (midi >= LOWEST_MIDI && midi < LOWEST_MIDI + NOTE_COUNT) bins[k] = midi - LOWEST_MIDI;
  }
  return bins;
}

export function hann(n) {
  const w = new Float64Array(n);
  for (let i = 0; i < n; i++) w[i] = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (n - 1));
  return w;
}

// FFT radix-2 no próprio array (n tem que ser potência de 2).
export function fft(re, im) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      [re[i], re[j]] = [re[j], re[i]];
      [im[i], im[j]] = [im[j], im[i]];
    }
  }
  for (let size = 2; size <= n; size <<= 1) {
    const angle = (-2 * Math.PI) / size;
    const wr = Math.cos(angle);
    const wi = Math.sin(angle);
    for (let start = 0; start < n; start += size) {
      let cr = 1;
      let ci = 0;
      for (let k = 0; k < size / 2; k++) {
        const a = start + k;
        const b = a + size / 2;
        const tr = re[b] * cr - im[b] * ci;
        const ti = re[b] * ci + im[b] * cr;
        re[b] = re[a] - tr; im[b] = im[a] - ti;
        re[a] += tr; im[a] += ti;
        const next = cr * wr - ci * wi;
        ci = cr * wi + ci * wr;
        cr = next;
      }
    }
  }
}

// --- Comparação com os perfis ----------------------------------------------------

function rotate(profile, tonic) {
  return profile.map((_, pc) => profile[(pc - tonic + 12) % 12]);
}

function correlation(a, b) {
  const meanA = a.reduce((s, v) => s + v, 0) / 12;
  const meanB = b.reduce((s, v) => s + v, 0) / 12;
  let num = 0, da = 0, db = 0;
  for (let i = 0; i < 12; i++) {
    num += (a[i] - meanA) * (b[i] - meanB);
    da += (a[i] - meanA) ** 2;
    db += (b[i] - meanB) ** 2;
  }
  return da && db ? num / Math.sqrt(da * db) : 0;
}

function clamp01(value) {
  return Math.max(0, Math.min(1, value));
}

function isRelative(a, b) {
  if (a.minor === b.minor) return false;
  const minor = a.minor ? a : b;
  const major = a.minor ? b : a;
  return (minor.tonic + 3) % 12 === major.tonic;
}
