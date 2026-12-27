// A "digital" de uma música: 80 segundos do som resumidos em poucos bits. O mesmo
// som dá quase os mesmos bits, mesmo baixado de outro site, com outro nome, outro
// volume ou um silêncio a mais no começo. Músicas diferentes dão bits diferentes.
//
// Como: a cada 0,19 s mede a energia em 17 faixas de frequência. Cada bit diz se a
// diferença entre duas faixas vizinhas subiu ou desceu desde o passo anterior
// (ideia de Haitsma e Kalker, "A Highly Robust Audio Fingerprinting System").

import { fft } from './key-detect.js';

const DOWNSAMPLE = 8;           // só precisa até ~2 kHz
const FRAME = 4096;             // ~0,74 s
const HOP = 1024;               // ~0,19 s
const FROM_SECONDS = 15;
const SECONDS = 80;
const BANDS = 17;
const [LOW_HZ, HIGH_HZ] = [120, 2000];
const MAX_SHIFT = 32;           // procura até ~6 s para cada lado
const MIN_FRAMES = 100;
const ROUGH_ERROR = 0.4;
export const SAME_ERROR = 0.3;  // até 30% de bits trocados = mesma música (ver ROADMAP, 12.0)

// Devolve o texto da digital (4 letras por passo), ou '' se a música é curta demais.
export function songPrint(buffer) {
  const rate = buffer.sampleRate / DOWNSAMPLE;
  const from = Math.min(FROM_SECONDS, Math.max(0, buffer.duration - SECONDS) / 2);
  const audio = shrink(buffer, from, Math.min(SECONDS, buffer.duration));
  const edges = Array.from({ length: BANDS + 1 }, (_, i) => Math.round((LOW_HZ * (HIGH_HZ / LOW_HZ) ** (i / BANDS) * FRAME) / rate));
  const re = new Float32Array(FRAME);
  const im = new Float32Array(FRAME);
  let before = null;
  let text = '';
  for (let start = 0; start + FRAME <= audio.length; start += HOP) {
    for (let i = 0; i < FRAME; i++) re[i] = audio[start + i] * (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / FRAME));
    im.fill(0);
    fft(re, im);
    const bands = [];
    for (let b = 0; b < BANDS; b++) {
      let sum = 1e-9;
      for (let k = edges[b]; k < edges[b + 1]; k++) sum += re[k] * re[k] + im[k] * im[k];
      bands.push(Math.log(sum));
    }
    if (before) {
      let bits = 0;
      for (let b = 0; b < BANDS - 1; b++) bits = (bits << 1) | (bands[b] - bands[b + 1] > before[b] - before[b + 1] ? 1 : 0);
      text += bits.toString(16).padStart(4, '0');
    }
    before = bands;
  }
  return text.length >= MIN_FRAMES * 4 ? text : '';
}

// Quanto duas digitais diferem: 0 = iguais, perto de 0,5 = nada a ver.
export function printError(a, b) {
  const [x, y] = [unpack(a), unpack(b)];
  let best = 1;
  for (let shift = -MAX_SHIFT; shift <= MAX_SHIFT; shift++) {
    const first = Math.max(0, -shift);
    const last = Math.min(x.length, y.length - shift);
    if (last - first < MIN_FRAMES) continue;
    const errorEvery = (step) => {   // olha 1 passo a cada "step"
      let wrong = 0;
      let seen = 0;
      for (let i = first; i < last; i += step, seen++) wrong += ONES[x[i] ^ y[i + shift]];
      return wrong / (seen * (BANDS - 1));
    };
    const rough = errorEvery(5);   // de longe já se vê que não é: nem faz a conta toda
    best = Math.min(best, rough > ROUGH_ERROR ? Math.max(rough, SAME_ERROR + 0.01) : errorEvery(1));
  }
  return best;
}

const ONES = Uint8Array.from({ length: 65536 }, (_, n) => { let count = 0; for (let v = n; v; v &= v - 1) count += 1; return count; });

const unpacked = new Map();
function unpack(text) {
  let list = unpacked.get(text);
  if (!list) {
    list = Uint16Array.from({ length: text.length / 4 }, (_, i) => parseInt(text.slice(i * 4, i * 4 + 4), 16));
    if (unpacked.size > 1000) unpacked.clear();
    unpacked.set(text, list);
  }
  return list;
}

// Junta os canais e guarda 1 amostra a cada 8 (a média delas).
function shrink(buffer, from, seconds) {
  const channels = Array.from({ length: Math.min(2, buffer.numberOfChannels) }, (_, c) => buffer.getChannelData(c));
  const first = Math.floor(from * buffer.sampleRate);
  const out = new Float32Array(Math.floor(Math.min(buffer.length - first, seconds * buffer.sampleRate) / DOWNSAMPLE));
  for (const data of channels) {
    for (let i = 0; i < out.length; i++) {
      let sum = 0;
      for (let k = 0; k < DOWNSAMPLE; k++) sum += data[first + i * DOWNSAMPLE + k];
      out[i] += sum;
    }
  }
  return out;
}
