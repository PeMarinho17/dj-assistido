// Mede "como a música é": energia (1 a 10) e onde ficam o drop, o ponto de
// entrada (mix-in) e o ponto de saída (mix-out). O Auto DJ (etapa 6) usa isso.
//
// Ideia: em música eletrônica o grave conta a história. Medimos o grave e o
// volume de cada frase de 16 tempos:
//   - "corpo" da música = frases com grave forte (≥ 70% da mais forte)
//   - drop  = primeira frase de corpo que vem depois de uma frase bem mais fraca
//   - saída = primeira frase depois do último corpo (começo do outro)
//   - entrada = primeira frase da música (a intro)
// É heurística: o app mostra isso como sugestão, não como certeza.

import { beatTime, firstPhraseStart } from './beatgrid.js';

const BASS_CUTOFF_HZ = 150;
const PHRASE = 16;
const BODY_LEVEL = 0.7;       // grave ≥ 70% do máximo = corpo da música
const DROP_JUMP = 0.5;        // frase anterior com < 50% do grave = drop
const OUTRO_FALLBACK_BEATS = 32;

export function analyzeFeatures(buffer, grid) {
  const mono = monoOf(buffer);
  const rate = buffer.sampleRate;
  const energy = energyScore(mono, rate, grid);
  if (!grid) return { energy, dropTime: null, mixInTime: 0, mixOutTime: Math.max(0, buffer.duration - 30) };

  const phrases = phraseLevels(mono, rate, grid, buffer.duration);
  if (phrases.length < 3) {
    return { energy, dropTime: null, mixInTime: firstPhraseStart(grid, PHRASE), mixOutTime: phrases.at(-1)?.start ?? 0 };
  }
  const maxBass = Math.max(...phrases.map((p) => p.bass));
  const isBody = (p) => p.bass >= BODY_LEVEL * maxBass;

  let dropTime = null;
  for (let i = 1; i < phrases.length; i++) {
    if (isBody(phrases[i]) && phrases[i - 1].bass < DROP_JUMP * phrases[i].bass) {
      dropTime = phrases[i].start;
      break;
    }
  }

  const lastBody = phrases.findLastIndex(isBody);
  const outro = phrases[lastBody + 1];
  const mixOutTime = outro
    ? outro.start
    : beatTime(grid, phrases.at(-1).firstBeat + PHRASE - OUTRO_FALLBACK_BEATS);

  return { energy, dropTime, mixInTime: phrases[0].start, mixOutTime: Math.max(phrases[0].start, mixOutTime) };
}

// Energia média do grave e do som todo em cada frase de 16 tempos.
function phraseLevels(mono, rate, grid, duration) {
  const alpha = 1 - Math.exp(-2 * Math.PI * BASS_CUTOFF_HZ / rate);
  const phrases = [];
  let beat = grid.phraseOffset % PHRASE;
  let bass = 0;
  let sample = 0;
  while (beatTime(grid, beat + PHRASE) <= duration) {
    const start = beatTime(grid, beat);
    const end = beatTime(grid, beat + PHRASE);
    const from = Math.max(0, Math.round(start * rate));
    const to = Math.min(mono.length, Math.round(end * rate));
    // O filtro precisa "andar" pelas amostras que pulamos antes da 1ª frase.
    for (; sample < from; sample++) bass += alpha * (mono[sample] - bass);
    let bassSum = 0;
    let fullSum = 0;
    for (; sample < to; sample++) {
      const s = mono[sample];
      bass += alpha * (s - bass);
      bassSum += bass * bass;
      fullSum += s * s;
    }
    const count = Math.max(1, to - from);
    phrases.push({ start, firstBeat: beat, bass: bassSum / count, full: fullSum / count });
    beat += PHRASE;
  }
  return phrases;
}

// Energia 1–10 = volume do corpo (50%) + brilho/chimbal (25%) + BPM (25%).
// Limites medidos em músicas sintéticas. TODO: recalibrar com músicas reais.
function energyScore(mono, rate, grid) {
  // Volume: média dos 50% de segundos mais altos (ignora intro e breaks).
  const second = Math.max(1, Math.floor(rate));
  const levels = [];
  let brightSum = 0;
  let fullSum = 0;
  for (let start = 0; start + second <= mono.length; start += second) {
    let sum = 0;
    let diff = 0;
    for (let i = start + 1; i < start + second; i++) {
      sum += mono[i] * mono[i];
      const d = mono[i] - mono[i - 1];   // diferença = realça os agudos
      diff += d * d;
    }
    levels.push(sum / second);
    brightSum += diff;
    fullSum += sum;
  }
  if (levels.length === 0) return 1;
  levels.sort((a, b) => b - a);
  const loud = levels.slice(0, Math.ceil(levels.length / 2));
  const db = 10 * Math.log10(1e-9 + loud.reduce((s, v) => s + v, 0) / loud.length);
  const loudness = scale(db, -24, -8);
  const brightness = scale(Math.sqrt(brightSum / (fullSum || 1)), 0.05, 0.5);
  const tempo = grid ? scale(grid.bpm, 95, 150) : 0.5;
  return Math.max(1, Math.min(10, Math.round(1 + 9 * (0.5 * loudness + 0.25 * brightness + 0.25 * tempo))));
}

function scale(value, low, high) {
  return Math.max(0, Math.min(1, (value - low) / (high - low)));
}

function monoOf(buffer) {
  const left = buffer.getChannelData(0);
  if (buffer.numberOfChannels < 2) return left;
  const right = buffer.getChannelData(1);
  const mono = new Float32Array(buffer.length);
  for (let i = 0; i < mono.length; i++) mono[i] = (left[i] + right[i]) / 2;
  return mono;
}
