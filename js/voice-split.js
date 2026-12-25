// SEPARA A VOZ de um pedaço de música com uma rede neural, dentro do próprio
// aparelho: nada é enviado para lugar nenhum.
//
// A conta toda está em models/voz2.wasm (código em tools/voz/motor.c) e o que a rede
// aprendeu está em models/voz2.bin. Aqui só entra o som e sai a voz, em estéreo.
//
// Só a voz é calculada. A BASE é a música menos a voz: assim, voz + base dá
// exatamente a música original. Roda no Worker (voice-split-worker.js).

const FFT = 6144;
const HOP = 1024;
const SPAN = 255 * HOP + FFT;        // quanto a rede ouve de uma vez (~6 s)
export const PIECE = 240 * HOP;      // quanto ela entrega: as pontas são só para ela ter contexto
export const FADE = 8 * HOP;         // um pedaço emenda no outro com uma passagem suave
const BEFORE = (SPAN - PIECE) / 2;   // onde ela começa a ouvir, antes do pedaço
const SILENCE = 1e-4;

export async function createSplitter(wasmBytes, modelBytes) {
  const { instance } = await WebAssembly.instantiate(wasmBytes, {});
  const net = instance.exports;
  loadWeights(net, modelBytes);
  const [tableAt, soundAt, voiceAt] = [net.tablePtr() / 4, net.soundPtr() / 4, net.voicePtr() / 4];
  const memory = new Float32Array(net.memory.buffer);
  for (let k = 0; k < FFT; k++) {
    memory[tableAt + k] = Math.cos(2 * Math.PI * k / FFT);
    memory[tableAt + FFT + k] = -Math.sin(2 * Math.PI * k / FFT);
  }

  // Recebe o que listenTo() cortou e devolve { start, left, right }: a voz do pedaço,
  // com as pontas em rampa (é só somar no lugar certo).
  function piece(index, left, right) {
    const size = PIECE + FADE;
    const start = index * PIECE - FADE / 2;
    const isSilent = [left, right].every((side) => side.every((v) => Math.abs(v) < SILENCE));
    if (isSilent) return { start, left: new Float32Array(size), right: new Float32Array(size) };
    memory.set(left, soundAt);
    memory.set(right, soundAt + SPAN);
    net.run();
    const cut = (side) => {
      const from = voiceAt + side * SPAN + BEFORE - FADE / 2;
      return fadeEnds(memory.slice(from, from + size));
    };
    return { start, left: cut(0), right: cut(1) };
  }
  return { piece };
}

// O trecho que a rede precisa ouvir para fazer o pedaço (fora da música, silêncio).
export function listenTo(side, index) {
  const from = index * PIECE - BEFORE;
  const out = new Float32Array(SPAN);
  out.set(side.subarray(Math.max(0, from), Math.max(0, from + SPAN)), Math.max(0, -from));
  return out;
}

// Em que ordem fazer: primeiro o que vai tocar agora, depois até o fim, e por último o começo.
export function piecesInOrder(length, startAt) {
  const count = Math.ceil(length / PIECE);
  const first = Math.min(count - 1, Math.max(0, Math.floor((startAt - FADE) / PIECE)));
  return Array.from({ length: count }, (_, i) => (first + i) % count);
}

function fadeEnds(data) {
  for (let i = 0; i < FADE; i++) {
    const up = (i + 0.5) / FADE;
    data[i] *= up;
    data[data.length - 1 - i] *= up;
  }
  return data;
}

function loadWeights(net, bytes) {
  const [small, floats] = new Uint32Array(bytes, 0, 2);
  const smallAt = net.bytesPtr(small);
  const floatsAt = net.floatsPtr(floats);
  const memory = new Uint8Array(net.memory.buffer);
  memory.set(new Uint8Array(bytes, 8, small), smallAt);
  memory.set(new Uint8Array(bytes, 8 + small + (-small & 3), floats * 4), floatsAt);
  net.setup();
}
