// Acha ONDE tem voz na música (não o que é cantado, nem por quem).
//
// Passo a passo:
//   1. a cada 50 ms, mede a força do som em 80 faixas, do grave ao agudo. Isso
//      vira uma "foto" da música: nota segurada é um risco reto, voz é um risco
//      que treme e desliza;
//   2. uma rede neural bem pequena (25 mil pesos, em voice-model.js) olha a foto
//      em pedaços e dá a chance de ter voz em cada meio segundo.
//
// Os pesos foram aprendidos fora do app, com um separador de voz de gabarito.
// É uma ESTIMATIVA: instrumento que canta (violino, synth) pode enganar.

import { fft, hann } from './key-detect.js';
import { voiceModel } from './voice-model.js';

const FRAMES_PER_SECOND = 20;
const BLOCK = 10;                    // medidas por bloco
const BANDS = 80;
const LOW_HZ = 80;
const HIGH_HZ = 8000;

// Chance de voz (0 a 1) em cada meio segundo.
export function detectVoice(buffer) {
  const { levels, frames } = bandLevels(buffer);
  const usable = frames - (frames % BLOCK);
  if (!usable) return new Float32Array(0);
  subtractAverage(levels, frames);
  return smooth(network(levels.subarray(0, usable * BANDS), usable));
}

// Força (dB) de cada faixa a cada 50 ms, uma depois da outra num array só.
function bandLevels(buffer) {
  const rate = buffer.sampleRate;
  const size = rate < 30000 ? 2048 : 4096;
  const left = buffer.getChannelData(0);
  const right = buffer.numberOfChannels > 1 ? buffer.getChannelData(1) : left;
  const frames = Math.max(0, Math.floor((buffer.length - size) / (rate / FRAMES_PER_SECOND)));
  const window = hann(size);
  let windowPower = 0;
  for (const w of window) windowPower += w * w;
  const filters = melFilters(rate, size);
  const levels = new Float32Array(frames * BANDS);
  const re = new Float64Array(size);
  const im = new Float64Array(size);
  for (let f = 0; f < frames; f++) {
    const start = Math.round((f * rate) / FRAMES_PER_SECOND);
    for (let i = 0; i < size; i++) {
      re[i] = ((left[start + i] + right[start + i]) / 2) * window[i];
      im[i] = 0;
    }
    fft(re, im);
    for (let b = 0; b < BANDS; b++) {
      const { first, weights } = filters[b];
      let power = 0;
      for (let k = 0; k < weights.length; k++) power += weights[k] * (re[first + k] ** 2 + im[first + k] ** 2);
      levels[f * BANDS + b] = 10 * Math.log10(power / windowPower + 1e-7);
    }
  }
  return { levels, frames };
}

// 80 filtros em triângulo, juntinhos no grave e largos no agudo, como o ouvido.
function melFilters(rate, size) {
  const toMel = (hz) => 2595 * Math.log10(1 + hz / 700);
  const toHz = (mel) => 700 * (10 ** (mel / 2595) - 1);
  const edges = Array.from({ length: BANDS + 2 }, (_, i) => toHz(toMel(LOW_HZ) + ((toMel(HIGH_HZ) - toMel(LOW_HZ)) * i) / (BANDS + 1)));
  const hzPerBin = rate / size;
  return Array.from({ length: BANDS }, (_, b) => {
    const [low, center, high] = edges.slice(b, b + 3);
    const first = Math.floor(low / hzPerBin) + 1;
    const weights = [];
    for (let k = first; k * hzPerBin < high; k++) {
      const hz = k * hzPerBin;
      weights.push(Math.max(0, Math.min((hz - low) / (center - low), (high - hz) / (high - center))));
    }
    const sum = weights.reduce((a, w) => a + w, 0);
    if (sum < 1e-9) return { first: Math.round(center / hzPerBin), weights: [1] };   // filtro fino demais
    return { first, weights: weights.map((w) => w / sum) };
  });
}

// Cada faixa contra a média dela na música: música abafada ou brilhante dá na mesma.
function subtractAverage(levels, frames) {
  for (let b = 0; b < BANDS; b++) {
    let sum = 0;
    for (let f = 0; f < frames; f++) sum += levels[f * BANDS + b];
    const mean = sum / frames;
    for (let f = 0; f < frames; f++) levels[f * BANDS + b] = (levels[f * BANDS + b] - mean) / 10;
  }
}

// A rede: três camadas procuram desenhos na foto e duas juntam tudo no tempo.
function network(levels, frames) {
  const { a, b, c, d, e } = voiceModel();
  let picture = { data: levels, channels: 1, rows: frames, cols: BANDS };
  picture = scan(picture, a);
  picture = scan(picture, b);
  picture = scan(picture, c);
  // d e e só andam no tempo: as faixas viram canais.
  const columns = { data: sideways(picture), channels: picture.channels * picture.cols, rows: picture.rows, cols: 1 };
  const out = scan(scan(columns, d), e, false);
  return out.data.map((v) => 1 / (1 + Math.exp(-v)));
}

// Convolução: passa cada filtro pela foto. data = [canal][linha][coluna].
function scan({ data, channels, rows, cols }, layer, relu = true) {
  const { weights, bias, size: [high, wide], stride: [stepRow, stepCol], pad: [padRow, padCol] } = layer;
  const outRows = Math.floor((rows + 2 * padRow - high) / stepRow) + 1;
  const outCols = Math.floor((cols + 2 * padCol - wide) / stepCol) + 1;
  const filters = bias.length;
  const out = new Float32Array(filters * outRows * outCols);
  for (let n = 0; n < filters; n++) {
    const base = n * outRows * outCols;
    out.fill(bias[n], base, base + outRows * outCols);
    for (let ch = 0; ch < channels; ch++) {
      for (let i = 0; i < high; i++) {
        for (let j = 0; j < wide; j++) {
          const w = weights[((n * channels + ch) * high + i) * wide + j];
          if (w === 0) continue;
          const firstCol = Math.max(0, Math.ceil((padCol - j) / stepCol));
          const lastCol = Math.min(outCols - 1, Math.floor((cols - 1 + padCol - j) / stepCol));
          for (let r = 0; r < outRows; r++) {
            const row = r * stepRow + i - padRow;
            if (row < 0 || row >= rows) continue;
            const from = (ch * rows + row) * cols + j - padCol;
            const to = base + r * outCols;
            for (let k = firstCol; k <= lastCol; k++) out[to + k] += w * data[from + k * stepCol];
          }
        }
      }
    }
    if (relu) for (let k = base; k < base + outRows * outCols; k++) if (out[k] < 0) out[k] = 0;
  }
  return { data: out, channels: filters, rows: outRows, cols: outCols };
}

// [canal][linha][coluna] → [canal × coluna][linha]
function sideways({ data, channels, rows, cols }) {
  const out = new Float32Array(data.length);
  for (let ch = 0; ch < channels; ch++) {
    for (let r = 0; r < rows; r++) {
      for (let k = 0; k < cols; k++) out[(ch * cols + k) * rows + r] = data[(ch * rows + r) * cols + k];
    }
  }
  return out;
}

function smooth(values) {
  return Float32Array.from(values, (v, i) => ((values[i - 1] ?? v) + 2 * v + (values[i + 1] ?? v)) / 4);
}
