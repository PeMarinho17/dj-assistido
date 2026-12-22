// A grade está no BUMBO ou no chimbal do contratempo?
//
// O detector de BPM põe a grade no ataque mais forte. Em música com chimbal
// forte no contratempo (house, alguns funks), esse ataque é o chimbal, e a
// grade fica meia batida fora. Ao misturar com outra música (grade no bumbo),
// os bumbos caem nos chimbais: embola.
//
// Teste: separamos o grave do bumbo (30–120 Hz) com FFT e vemos onde ele
// ataca: na linha da grade × meia batida depois. Se ataca CLARAMENTE mais na
// meia batida (30% a mais), a grade anda meia batida.
// Medido com 16 músicas reais: as 2 com o problema ("Melhores Bailes do
// Mundo", "202 - DJ Arana Remix") deram 1,47 e 1,58; as 14 certas, no máximo 0,49.
// (O chimbal também é medido, só para conferência nos testes.)
//
// Sem tela e sem áudio ao vivo: testável no Node.

import { fft, hann } from './key-detect.js';
import { songKickOffset } from './kick-phase.js';

const RATE_DIVISOR = 2;        // 44,1 kHz → 22 kHz (chimbal ainda cabe)
const FRAME = 1024;            // ~46 ms
const HOP = 256;               // ~12 ms
const MAX_SECONDS = 120;       // basta um pedaço do meio da música
const KICK_BAND = [30, 120];
const HAT_BAND = [5000, 10000];
const ON_GRID = [-0.03, 0.06]; // fração da batida em volta da linha da grade
const HALF = 0.045;            // ± em volta da meia batida
const KICK_WINS = 1.3;         // bumbo na meia batida precisa ser 30% mais forte

// Devolve o firstBeat corrigido (ou o mesmo).
export function kickAlignedFirstBeat(buffer, period, firstBeat) {
  const check = offbeatCheck(buffer, period, firstBeat);
  if (!check) return firstBeat;
  const beat = check.onHalf ? firstBeat + period / 2 : firstBeat;
  return beat + songKickOffset(buffer, beat, period);   // ajuste fino: em cima do bumbo
}

// Os números do teste (também usados nos testes automáticos).
export function offbeatCheck(buffer, period, firstBeat) {
  const { samples, rate, offset } = middleMono(buffer);
  const frames = Math.floor((samples.length - FRAME) / HOP);
  if (frames < 50) return null;

  const window = hann(FRAME);
  const re = new Float64Array(FRAME);
  const im = new Float64Array(FRAME);
  const bin = (hz) => Math.round((hz * FRAME) / rate);
  const [k0, k1] = KICK_BAND.map(bin);
  const [h0, h1] = HAT_BAND.map(bin);

  const sums = { kickGrid: 0, kickHalf: 0, hatGrid: 0, hatHalf: 0, kickAll: 0, hatAll: 0 };
  let prevKick = 0;
  let prevHat = 0;
  for (let f = 0; f < frames; f++) {
    for (let i = 0; i < FRAME; i++) { re[i] = samples[f * HOP + i] * window[i]; im[i] = 0; }
    fft(re, im);
    const kick = bandSum(re, im, k0, k1);
    const hat = bandSum(re, im, h0, h1);
    const kickRise = f ? Math.max(0, kick - prevKick) : 0;
    const hatRise = f ? Math.max(0, hat - prevHat) : 0;
    prevKick = kick;
    prevHat = hat;

    const time = offset + (f * HOP + FRAME / 2) / rate;
    const beats = (time - firstBeat) / period;
    let phase = beats - Math.floor(beats);
    if (phase > 1 + ON_GRID[0]) phase -= 1;
    sums.kickAll += kickRise;
    sums.hatAll += hatRise;
    if (phase >= ON_GRID[0] && phase <= ON_GRID[1]) { sums.kickGrid += kickRise; sums.hatGrid += hatRise; }
    if (Math.abs(phase - 0.5) <= HALF) { sums.kickHalf += kickRise; sums.hatHalf += hatRise; }
  }
  const onHalf = sums.kickHalf > KICK_WINS * sums.kickGrid;
  return { ...sums, onHalf };
}

function bandSum(re, im, from, to) {
  let sum = 0;
  for (let k = from; k <= to; k++) sum += Math.hypot(re[k], im[k]);
  return sum;
}

// Mono a 22 kHz de um pedaço do meio da música (até MAX_SECONDS).
function middleMono(buffer) {
  const left = buffer.getChannelData(0);
  const right = buffer.numberOfChannels > 1 ? buffer.getChannelData(1) : left;
  const rate = buffer.sampleRate / RATE_DIVISOR;
  const wanted = Math.min(buffer.length, Math.floor(MAX_SECONDS * buffer.sampleRate));
  const start = Math.floor((buffer.length - wanted) / 2);
  const samples = new Float32Array(Math.floor(wanted / RATE_DIVISOR));
  for (let i = 0; i < samples.length; i++) {
    const j = start + i * RATE_DIVISOR;
    samples[i] = (left[j] + right[j] + left[j + 1] + right[j + 1]) / 4;
  }
  return { samples, rate, offset: start / buffer.sampleRate };
}
