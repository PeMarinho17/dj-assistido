// Beatgrid = a grade de batidas da música.
//
// Como a música eletrônica tem BPM fixo, a grade é só uma conta:
//   batida n acontece em  firstBeat + n × period    (period = 60 / BPM)
//
// Frase: bloco de 16 ou 32 tempos. As mudanças grandes (entra o grave, drop,
// break) quase sempre caem no começo de uma frase. phraseOffset diz QUAL
// batida (0 a 31) é um começo de frase de 32; de 16 é a mesma conta com 16.
//
// Como achar o phraseOffset: medimos a energia de cada batida e testamos os
// 16 deslocamentos possíveis. Ganha aquele em que as fronteiras de frase
// coincidem com as maiores MUDANÇAS de energia. Depois escolhemos entre o
// deslocamento e ele + 16 para chegar às frases de 32. É uma heurística: por
// isso existe o botão "1 AQUI" para corrigir na mão.

const LONG_PHRASE = 32;
const SHORT_PHRASE = 16;
const COMPARE_BEATS = 4;        // compara 4 tempos antes × 4 depois da fronteira
const MIN_BEATS_FOR_PHRASES = 64;

export function createBeatgrid(tempo, waveform, duration) {
  if (!tempo) return null;
  const period = 60 / tempo.bpm;
  const firstBeat = mod(tempo.firstBeat, period); // primeira batida a partir de 0 s
  const phrase = detectPhraseOffset(waveform, firstBeat, period, duration);
  return {
    bpm: tempo.bpm,
    period,
    firstBeat,
    phraseOffset: phrase.offset,
    phraseConfidence: phrase.confidence,
  };
}

// Correção manual: a batida mais perto de "time" vira o começo de uma frase.
export function withPhraseStartAt(grid, time) {
  const index = Math.round(beatIndexAt(grid, time));
  return { ...grid, phraseOffset: mod(index, LONG_PHRASE), phraseConfidence: 1 };
}

export function beatTime(grid, index) {
  return grid.firstBeat + index * grid.period;
}

// Em qual batida estamos (com fração: 4,5 = meio caminho entre a 4 e a 5).
export function beatIndexAt(grid, time) {
  return (time - grid.firstBeat) / grid.period;
}

export function isPhraseStart(grid, index, phraseBeats) {
  return mod(index - grid.phraseOffset, phraseBeats) === 0;
}

// O começo do compasso (índice da batida) em que "time" está.
export function barStart(grid, time) {
  const index = Math.floor(beatIndexAt(grid, time) + 1e-6);
  return index - mod(index - grid.phraseOffset, 4);
}

export function isBarStart(grid, index) {
  return mod(index - grid.phraseOffset, 4) === 0;
}

// Instante (s) do próximo começo de frase a partir de "time" (inclusive).
export function nextPhraseStart(grid, time, phraseBeats) {
  const index = Math.ceil(beatIndexAt(grid, time) - 1e-6);
  return beatTime(grid, index + mod(grid.phraseOffset - index, phraseBeats));
}

// Primeiro começo de frase da música (a partir de 0 s).
export function firstPhraseStart(grid, phraseBeats) {
  return beatTime(grid, mod(grid.phraseOffset, phraseBeats));
}

// Quantos tempos faltam para a próxima frase (16 = estamos no tempo 1).
export function beatsUntilPhrase(grid, time, phraseBeats) {
  const current = Math.floor(beatIndexAt(grid, time) + 1e-6);
  return phraseBeats - mod(current - grid.phraseOffset, phraseBeats);
}

// --- Detecção das frases -----------------------------------------------------

function detectPhraseOffset(waveform, firstBeat, period, duration) {
  const beatCount = Math.floor((duration - firstBeat) / period);
  if (!waveform || beatCount < MIN_BEATS_FOR_PHRASES) return { offset: 0, confidence: 0 };

  const energy = beatEnergies(waveform, firstBeat, period, beatCount);

  // 1) Frases de 16: testa os 16 deslocamentos.
  const scores = [];
  for (let offset = 0; offset < SHORT_PHRASE; offset++) {
    scores.push(boundaryScore(energy, offset, SHORT_PHRASE));
  }
  const best = scores.indexOf(Math.max(...scores));

  // 2) Frases de 32: a fronteira de 32 costuma ter a mudança maior.
  const longScoreA = boundaryScore(energy, best, LONG_PHRASE);
  const longScoreB = boundaryScore(energy, best + SHORT_PHRASE, LONG_PHRASE);
  const offset = longScoreB > longScoreA ? best + SHORT_PHRASE : best;

  // Confiança: o quanto o melhor deslocamento se destaca da média dos outros.
  const mean = scores.reduce((sum, s) => sum + s, 0) / scores.length;
  const confidence = scores[best] > 0 ? (scores[best] - mean) / scores[best] : 0;
  return { offset, confidence };
}

// Energia média (volume) de cada batida, usando os dados da waveform.
function beatEnergies(waveform, firstBeat, period, beatCount) {
  const energy = new Float32Array(beatCount);
  for (let beat = 0; beat < beatCount; beat++) {
    const from = Math.floor((firstBeat + beat * period) * waveform.binsPerSecond);
    const to = Math.floor((firstBeat + (beat + 1) * period) * waveform.binsPerSecond);
    let sum = 0;
    for (let bin = from; bin < to; bin++) sum += waveform.rms[bin] || 0;
    energy[beat] = sum / Math.max(1, to - from);
  }
  return energy;
}

// Média da mudança de energia nas fronteiras offset, offset+step, offset+2·step...
// Antes do começo da música conta como silêncio: assim, uma música que começa
// "cheia" na batida 0 ganha um empurrãozinho para a frase começar ali.
function boundaryScore(energy, offset, step) {
  let total = 0;
  let count = 0;
  for (let boundary = offset; boundary + COMPARE_BEATS <= energy.length; boundary += step) {
    const before = average(energy, boundary - COMPARE_BEATS, boundary);
    const after = average(energy, boundary, boundary + COMPARE_BEATS);
    total += Math.abs(after - before) / (after + before + 1e-6); // mudança relativa (0 a 1)
    count++;
  }
  return count ? total / count : 0;
}

function average(values, from, to) {
  let sum = 0;
  for (let i = from; i < to; i++) sum += i >= 0 ? values[i] : 0;
  return sum / (to - from);
}

function mod(value, n) {
  return ((value % n) + n) % n;
}
