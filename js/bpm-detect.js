// Detecta o BPM de uma música (análise offline do arquivo inteiro).
//
// Passo a passo:
//  1. Envelope de ataques: mede a energia em janelinhas de ~6 ms e marca onde ela
//     SOBE de repente (bumbo, caixa, chimbal). Fazemos isso no som todo e só nos
//     graves (onde está o bumbo) e somamos.
//  2. Autocorrelação: compara o envelope com ele mesmo atrasado. Os atrasos que
//     mais "encaixam" são candidatos à duração de uma batida → BPMs aproximados.
//     Pegamos vários, porque o chimbal picado do trap cria encaixes "falsos"
//     (ex.: 9 semicolcheias) que às vezes ganham do verdadeiro.
//  3. Qual candidato? E dobro ou metade (70 ou 140?)? Testamos todos com o pente
//     (passo 4) e damos preferência a BPMs perto de 125, onde house, mandelão e
//     trap (140) costumam ficar.
//  4. Refino com "pente": para BPMs vizinhos, encaixamos uma grade de batidas na
//     música inteira e vemos qual cai mais em cima dos ataques. Isso dá precisão
//     de centésimos e também descobre onde cai a primeira batida.
//  5. Confiança: quanto os ataques "preferem" a grade em vez de cair por acaso.
//  6. Grade no bumbo, não no chimbal do contratempo (ver beat-phase.js).
//
// Não usa nada da tela, por isso dá para testar no Node (ver tests/).

import { kickAlignedFirstBeat } from './beat-phase.js';

const HOP = 256;                 // amostras por janela (~5,8 ms a 44,1 kHz)
const MIN_BPM = 60;
const MAX_BPM = 200;
const PREFERRED_BPM = 125;
const PREFERENCE_WIDTH = 0.6;    // em oitavas: quão forte é a preferência
const BASS_CUTOFF_HZ = 150;
const CANDIDATE_COUNT = 6;       // quantos picos da autocorrelação testar
const EXCERPT_SECONDS = 60;      // trecho do meio usado para escolher o candidato
const WIDEN_FRAMES = 2;          // "engorda" os picos ±2 janelas (~12 ms)

export function detectTempo(buffer) {
  const fps = buffer.sampleRate / HOP; // janelas por segundo
  const envelope = onsetEnvelope(buffer);

  // Escolha grosseira num trecho de 60 s com picos "engordados": assim a grade
  // tolera um BPM um pouquinho errado sem escorregar para fora dos picos.
  const excerpt = widenPeaks(middleExcerpt(envelope, Math.round(EXCERPT_SECONDS * fps)));
  const candidates = autocorrelationCandidates(excerpt, fps);
  if (candidates.length === 0) return null;

  const chosen = chooseCandidate(excerpt, fps, candidates);
  const coarse = searchBpm(excerpt, fps, chosen * 0.99, chosen * 1.01, 0.02);
  // Refino na música inteira, com os picos estreitos originais: aqui um erro
  // de 0,01 BPM já desalinha a grade no fim da música, então dá precisão.
  const fine = searchBpm(envelope, fps, coarse.bpm - 0.06, coarse.bpm + 0.06, 0.005);

  return {
    bpm: fine.bpm,
    confidence: fine.clarity,                 // 0 a 1
    confidenceLabel: labelFor(fine.clarity),  // 'alta' | 'média' | 'baixa'
    firstBeat: kickAlignedFirstBeat(buffer, 60 / fine.bpm, fine.phase / fps), // segundos
  };
}

export function labelFor(confidence) {
  // Limites medidos com músicas sintéticas (ruído puro dá ~0,4).
  // TODO: recalibrar com músicas reais.
  if (confidence >= 0.75) return 'alta';
  if (confidence >= 0.55) return 'média';
  return 'baixa';
}

// --- 1. Envelope de ataques ---------------------------------------------------

function onsetEnvelope(buffer) {
  const left = buffer.getChannelData(0);
  const right = buffer.numberOfChannels > 1 ? buffer.getChannelData(1) : left;
  const frames = Math.floor(buffer.length / HOP);
  // Filtro passa-baixas simples ("one-pole") para isolar os graves.
  const alpha = 1 - Math.exp(-2 * Math.PI * BASS_CUTOFF_HZ / buffer.sampleRate);

  const envelope = new Float32Array(frames);
  let bass = 0;
  let previousFull = 0;
  let previousBass = 0;

  for (let frame = 0; frame < frames; frame++) {
    let fullEnergy = 0;
    let bassEnergy = 0;
    const start = frame * HOP;
    for (let i = start; i < start + HOP; i++) {
      const sample = (left[i] + right[i]) / 2;
      bass += alpha * (sample - bass);
      fullEnergy += sample * sample;
      bassEnergy += bass * bass;
    }
    // Log: o ouvido (e o detector) ligam para subidas RELATIVAS de volume.
    const full = Math.log(1e-6 + fullEnergy);
    const low = Math.log(1e-6 + bassEnergy);
    // Só subidas contam (descidas viram 0).
    envelope[frame] = Math.max(0, full - previousFull) + Math.max(0, low - previousBass);
    previousFull = full;
    previousBass = low;
  }
  return removeLocalAverage(envelope, Math.round(buffer.sampleRate / HOP / 2));
}

// Tira a "média móvel" de ~0,5 s: sobra só o que se destaca (os ataques).
function removeLocalAverage(envelope, radius) {
  const result = new Float32Array(envelope.length);
  let sum = 0;
  let count = 0;
  for (let i = 0; i < Math.min(radius, envelope.length); i++) { sum += envelope[i]; count++; }
  for (let i = 0; i < envelope.length; i++) {
    const enter = i + radius;
    const leave = i - radius - 1;
    if (enter < envelope.length) { sum += envelope[enter]; count++; }
    if (leave >= 0) { sum -= envelope[leave]; count--; }
    result[i] = Math.max(0, envelope[i] - sum / count);
  }
  return result;
}

function middleExcerpt(envelope, length) {
  if (envelope.length <= length) return envelope;
  const start = Math.floor((envelope.length - length) / 2);
  return envelope.subarray(start, start + length);
}

// Cada ponto vira o maior valor entre os vizinhos (±WIDEN_FRAMES).
function widenPeaks(envelope) {
  const result = new Float32Array(envelope.length);
  for (let i = 0; i < envelope.length; i++) {
    let max = 0;
    const from = Math.max(0, i - WIDEN_FRAMES);
    const to = Math.min(envelope.length - 1, i + WIDEN_FRAMES);
    for (let j = from; j <= to; j++) if (envelope[j] > max) max = envelope[j];
    result[i] = max;
  }
  return result;
}

// --- 2. Autocorrelação --------------------------------------------------------

// Retorna os BPMs dos maiores picos da autocorrelação (do mais forte ao mais fraco).
function autocorrelationCandidates(envelope, fps) {
  const minLag = Math.floor(fps * 60 / MAX_BPM);
  const maxLag = Math.ceil(fps * 60 / MIN_BPM);
  if (envelope.length < maxLag * 4) return []; // música curta demais

  const scores = new Float32Array(maxLag + 2);
  for (let lag = minLag - 1; lag <= maxLag + 1; lag++) {
    let sum = 0;
    for (let i = 0; i + lag < envelope.length; i++) sum += envelope[i] * envelope[i + lag];
    scores[lag] = sum / (envelope.length - lag);
  }

  // Picos = pontos maiores que os dois vizinhos.
  const peaks = [];
  for (let lag = minLag; lag <= maxLag; lag++) {
    if (scores[lag] > 0 && scores[lag] >= scores[lag - 1] && scores[lag] >= scores[lag + 1]) {
      peaks.push(lag);
    }
  }
  peaks.sort((a, b) => scores[b] - scores[a]);
  return peaks.slice(0, CANDIDATE_COUNT).map((lag) => 60 * fps / refinePeak(scores, lag));
}

// Interpolação parabólica: acha o pico "entre" dois atrasos inteiros.
function refinePeak(scores, lag) {
  const before = scores[lag - 1];
  const after = scores[lag + 1];
  const denominator = before - 2 * scores[lag] + after;
  return denominator !== 0 ? lag + 0.5 * (before - after) / denominator : lag;
}

// --- 3. Escolha do candidato (e de dobro ou metade) ---------------------------

function chooseCandidate(envelope, fps, roughBpms) {
  const candidates = roughBpms
    .flatMap((bpm) => [bpm / 2, bpm, bpm * 2])
    .filter((c) => c >= MIN_BPM && c <= MAX_BPM);
  let best = candidates[0];
  let bestScore = -Infinity;
  for (const candidate of candidates) {
    // Busca um pouco ao redor, porque o BPM da autocorrelação ainda é aproximado.
    const found = searchBpm(envelope, fps, candidate * 0.98, candidate * 1.02, 0.1);
    const octavesAway = Math.log2(candidate / PREFERRED_BPM) / PREFERENCE_WIDTH;
    const score = found.strength * Math.exp(-0.5 * octavesAway * octavesAway);
    // Devolve o BPM que a busca achou (não o da autocorrelação, que pode
    // estar até 2% errado: o refino seguinte só olha ±1%).
    if (score > bestScore) { bestScore = score; best = found.bpm; }
  }
  return best;
}

// --- 4. Refino com "pente" ----------------------------------------------------

function searchBpm(envelope, fps, fromBpm, toBpm, step) {
  let best = null;
  for (let bpm = fromBpm; bpm <= toBpm + 1e-9; bpm += step) {
    const result = combScore(envelope, fps, bpm);
    if (!best || result.strength > best.strength) best = { bpm, ...result };
  }
  return best;
}

// Encaixa uma grade de batidas em todas as posições iniciais possíveis (fase)
// e mede a média do envelope em cima das batidas.
function combScore(envelope, fps, bpm) {
  const period = 60 * fps / bpm;
  const phases = Math.floor(period);
  let bestSum = -1;
  let bestPhase = 0;
  let totalOfPhases = 0;
  let beats = 0;

  for (let phase = 0; phase < phases; phase++) {
    let sum = 0;
    let count = 0;
    for (let position = phase; position < envelope.length; position += period) {
      sum += envelope[Math.round(position)] || 0;
      count++;
    }
    const average = sum / count;
    totalOfPhases += average;
    if (average > bestSum) { bestSum = average; bestPhase = phase; beats = count; }
  }

  const meanOfPhases = totalOfPhases / phases;
  return {
    strength: bestSum,
    phase: bestPhase,
    beats,
    // 5. Confiança: 0 = ataques caem em qualquer lugar; 1 = só caem na grade.
    clarity: bestSum > 0 ? (bestSum - meanOfPhases) / bestSum : 0,
  };
}
