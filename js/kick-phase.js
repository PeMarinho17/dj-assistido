// Onde o BUMBO bate em relação à grade, com precisão de 1 milésimo.
//
// Um ataque sozinho engana (voz, chimbal e palma também atacam). Então
// "empilhamos" o grave (35–150 Hz) de 64 batidas, uma em cima da outra: o que
// cai sempre no mesmo lugar cresce, o resto se espalha. O pico é o bumbo.
// Medido em 16 músicas reais: dentro de cada uma o pico varia só ~2 ms.
//
// Usado em dois lugares: na análise (a linha da grade fica em cima do bumbo) e
// na hora de misturar (beat-align.js). Sem tela: testável no Node.

const STEP_SECONDS = 0.001;
const RISE_STEPS = 8;           // compara cada instante com 8 ms antes (a "subida")
const HALF_WINDOW = 0.004;
const MAX_OFFSET = 0.09;        // procura até 90 ms para cada lado…
const MAX_SHARE = 0.2;          // …e até 1/5 de batida
const MIN_CONTRAST = 2.5;       // pico precisa ser 2,5× a média para valer
const METER_DELAY = 0.003;      // atraso desta própria medida (calibrado com bumbo sintético)

// start = instante (s) de uma batida; period = duração da batida.
// Devolve { offset (s; + = bumbo depois da linha), contrast } ou null se não é claro.
export function kickOffset(buffer, start, period, beats = 64) {
  const reach = Math.min(MAX_OFFSET, period * MAX_SHARE);
  const count = Math.min(beats, Math.floor((buffer.duration - reach - start) / period));
  if (count < 8) return null;
  const pad = reach + 0.02;
  const from = start - pad;
  const rise = lowRise(buffer, from, count * period + 2 * pad);

  const half = Math.round(reach / STEP_SECONDS);
  const stacked = new Float64Array(2 * half + 1);
  for (let beat = 0; beat < count; beat++) {
    const center = Math.round((start + beat * period - from) / STEP_SECONDS);
    for (let i = -half; i <= half; i++) stacked[i + half] += rise[center + i] || 0;
  }
  let best = 0;
  let sum = 0;
  let bestValue = 0;
  for (let i = 0; i < stacked.length; i++) {
    let value = 0;
    for (let d = -3; d <= 3; d++) value += stacked[i + d] || 0;
    sum += value;
    if (value > bestValue) { bestValue = value; best = i; }
  }
  const contrast = bestValue / (sum / stacked.length || 1);
  if (contrast < MIN_CONTRAST) return null;
  return { offset: (best - half) * STEP_SECONDS - METER_DELAY, contrast };
}

// O bumbo da música inteira: mede em 5 trechos e fica com o do meio.
export function songKickOffset(buffer, firstBeat, period) {
  const found = [];
  for (const share of [0.15, 0.32, 0.5, 0.68, 0.85]) {
    const beat = Math.round((share * buffer.duration - firstBeat) / period);
    const kick = beat >= 0 && kickOffset(buffer, firstBeat + beat * period, period, 32);
    if (kick) found.push(kick.offset);
  }
  if (found.length < 3) return 0;
  found.sort((a, b) => a - b);
  const middle = found[Math.floor(found.length / 2)];
  const agree = found.filter((offset) => Math.abs(offset - middle) < 0.012).length;
  return agree >= 3 ? middle : 0;
}

// Quanto o grave SOBE a cada milésimo.
function lowRise(buffer, from, seconds) {
  const rate = buffer.sampleRate;
  const left = buffer.getChannelData(0);
  const right = buffer.numberOfChannels > 1 ? buffer.getChannelData(1) : left;
  const first = Math.floor(from * rate);
  const length = Math.ceil(seconds * rate);
  const energy = new Float64Array(length + 1);   // soma acumulada
  const low = lowpass(150 / rate);
  const high = lowpass(35 / rate);
  for (let i = 0; i < length; i++) {
    const j = first + i;
    const x = j >= 0 && j < left.length ? (left[j] + right[j]) / 2 : 0;
    const y = low(x);
    const v = y - high(y);
    energy[i + 1] = energy[i] + v * v;
  }
  const w = Math.round(HALF_WINDOW * rate);
  const steps = Math.floor(seconds / STEP_SECONDS);
  const level = new Float32Array(steps);
  for (let k = 0; k < steps; k++) {
    const center = Math.round(k * STEP_SECONDS * rate);
    if (center > w && center + w < length) level[k] = Math.sqrt((energy[center + w] - energy[center - w]) / (2 * w));
  }
  return level.map((v, k) => (k < RISE_STEPS ? 0 : Math.max(0, v - level[k - RISE_STEPS])));
}

// Passa-baixas de 2 polos simples.
function lowpass(ratio) {
  const a = 1 - Math.exp(-2 * Math.PI * ratio);
  let y1 = 0;
  let y2 = 0;
  return (x) => {
    y1 += a * (x - y1);
    y2 += a * (y1 - y2);
    return y2;
  };
}
