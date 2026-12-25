// SEPARA A VOZ de uma música com uma rede neural pequena (Spleeter, da Deezer),
// dentro do próprio aparelho: nada é enviado para lugar nenhum.
//
//   1. corta a música em fatias e vê o volume de cada frequência (FFT)
//   2. a rede diz, em cada ponto, quanto daquilo é voz (models/voz.wasm + voz.bin)
//   3. guarda só essa parte e volta para som
//
// Só a voz é calculada. A BASE é a música menos a voz: assim, voz + base dá
// exatamente a música original. Roda no Worker (voice-split-worker.js).

const FFT = 4096;
const HOP = 1024;
const BINS = 1024;                   // a rede só olha até ~11 kHz…
const TOP_BINS = 64;                 // …dali para cima, repete o que ela disse no topo
const SLICES = 512;                  // fatias que a rede olha de uma vez (~12 s)
const MARGIN = 32;                   // fatias de folga em cada ponta: ali ela erra mais
const STEP = SLICES - 2 * MARGIN;
const FADE = 1024;                   // um pedaço emenda no outro com uma passagem curta
const LOW_CUT = [7, 11];             // abaixo de ~80 Hz não tem voz, só bumbo
const OVERLAP_GAIN = 1.5;            // soma das janelas ao quadrado, com 4 por cima

export const PIECE = STEP * HOP;     // amostras por pedaço

export async function createSplitter(wasmBytes, modelBytes) {
  const { instance } = await WebAssembly.instantiate(wasmBytes, {});
  const net = instance.exports;
  loadWeights(net, modelBytes);
  const fftAt = net.fftPtr() / 4;
  const tables = net.fftTables() / 4;
  const memory = new Float32Array(net.memory.buffer);
  for (let k = 0; k < FFT / 2; k++) {
    memory[tables + k] = Math.cos(-2 * Math.PI * k / FFT);
    memory[tables + FFT / 2 + k] = Math.sin(-2 * Math.PI * k / FFT);
  }
  const [inputAt, stride, maskAt] = [net.inputPtr() / 4, net.inputStride(), net.maskPtr() / 4];
  const window = Float32Array.from({ length: FFT }, (_, i) => 0.5 - 0.5 * Math.cos(2 * Math.PI * i / FFT));
  const spectra = new Float32Array(SLICES * FFT * 2);

  // Um pedaço da voz (mono), com as pontas em rampa: é só somar no lugar certo.
  // Devolve { start, data }.
  function piece(index, left, right) {
    const firstSlice = index * STEP - MARGIN;
    const start = index * PIECE - FADE / 2;
    const data = new Float32Array(PIECE + FADE);
    for (let s = 0; s < SLICES; s++) listen(s, (firstSlice + s) * HOP - FFT / 2, left, right);
    net.run();
    for (let s = 0; s < SLICES; s += 2) speak(s, (firstSlice + s) * HOP - FFT / 2 - start, data);
    for (let i = 0; i < FADE; i++) {
      const up = (i + 0.5) / FADE;
      data[i] *= up;
      data[data.length - 1 - i] *= up;
    }
    return { start, data };
  }

  // Som → volumes: esquerdo e direito numa FFT só (um na parte real, outro na imaginária).
  function listen(s, from, left, right) {
    const [re, im] = [fftAt, fftAt + FFT];
    for (let i = 0; i < FFT; i++) {
      memory[re + i] = (left[from + i] || 0) * window[i];
      memory[im + i] = (right[from + i] || 0) * window[i];
    }
    net.fft(0);
    spectra.set(memory.subarray(fftAt, fftAt + 2 * FFT), s * 2 * FFT);
    const row = inputAt + s * stride;
    for (let k = 0; k < BINS; k++) {
      const m = (FFT - k) % FFT;
      const [ar, ai, br, bi] = [memory[re + k], memory[im + k], memory[re + m], memory[im + m]];
      memory[row + 2 * k] = 0.5 * Math.hypot(ar + br, ai - bi);
      memory[row + 2 * k + 1] = 0.5 * Math.hypot(ai + bi, br - ar);
    }
  }

  // Máscara → som. Duas fatias por FFT inversa (uma em cada parte).
  function speak(s, to, data) {
    memory.fill(0, fftAt, fftAt + 2 * FFT);
    for (let pair = 0; pair < 2; pair++) {
      const at = (s + pair) * 2 * FFT;
      const [maskL, maskR] = [maskAt + (s + pair) * BINS, maskAt + (SLICES + s + pair) * BINS];
      const top = [average(maskL + BINS - TOP_BINS), average(maskR + BINS - TOP_BINS)];
      for (let k = LOW_CUT[0]; k < FFT / 2; k++) {
        const m = FFT - k;
        const low = Math.min(1, (k - LOW_CUT[0]) / (LOW_CUT[1] - LOW_CUT[0]));
        const gl = 0.25 * low * (k < BINS ? memory[maskL + k] : top[0]);
        const gr = 0.25 * low * (k < BINS ? memory[maskR + k] : top[1]);
        const [ar, ai, br, bi] = [spectra[at + k], spectra[at + FFT + k], spectra[at + m], spectra[at + FFT + m]];
        const vr = gl * (ar + br) + gr * (ai + bi);
        const vi = gl * (ai - bi) + gr * (br - ar);
        // pair 0 vai na parte real do resultado; pair 1, na imaginária.
        if (pair === 0) add(k, vr, vi, m, vr, -vi); else add(k, -vi, vr, m, vi, vr);
      }
    }
    net.fft(1);
    const gain = 1 / FFT / OVERLAP_GAIN;
    for (let pair = 0; pair < 2; pair++) {
      const at = fftAt + pair * FFT;
      const offset = to + pair * HOP;
      for (let i = Math.max(0, -offset); i < FFT && offset + i < data.length; i++) data[offset + i] += memory[at + i] * window[i] * gain;
    }
  }
  function add(k, r1, i1, m, r2, i2) {
    memory[fftAt + k] += r1; memory[fftAt + FFT + k] += i1;
    memory[fftAt + m] += r2; memory[fftAt + FFT + m] += i2;
  }
  function average(from) {
    let sum = 0;
    for (let i = 0; i < TOP_BINS; i++) sum += memory[from + i];
    return sum / TOP_BINS;
  }
  return { piece };
}

// Em que ordem fazer: primeiro o que vai tocar agora, depois até o fim, e por último o começo.
export function piecesInOrder(length, startAt) {
  const count = Math.ceil(length / PIECE);
  const first = Math.min(count - 1, Math.max(0, Math.floor((startAt - FADE) / PIECE)));
  return Array.from({ length: count }, (_, i) => (first + i) % count);
}

function loadWeights(net, bytes) {
  const [small, floats] = new Uint32Array(bytes, 0, 2);
  const smallAt = net.bytesPtr(small);
  const floatsAt = net.floatsPtr(floats);
  const memory = new Uint8Array(net.memory.buffer);
  memory.set(new Uint8Array(bytes, 8, small), smallAt);
  memory.set(new Uint8Array(bytes, 8 + small + (-small & 3), floats * 4), floatsAt);
  if (!net.setup()) throw new Error('Sem memória para separar a voz');
}
