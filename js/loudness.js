// Auto-ganho: deixa todas as músicas com o volume parecido.
//
// Cada música vem masterizada de um jeito: um funk pode estar muito mais alto
// que um house antigo. Sem correção, a troca de música dá um "pulo" de volume.
//
// Medimos como o OUVIDO sente, no padrão de TV e streaming (ITU BS.1770, LUFS):
//   1. filtro K: tira o subgrave (o ouvido quase não sente) e realça os agudos;
//   2. volume em blocos de 0,4 s (um a cada 0,1 s);
//   3. joga fora silêncio e trechos bem baixos (portões de −70 e −10);
//   4. média dos 40% mais altos: vale o volume do DROP, não o da intro.
// Ganho = alvo − medido (de −12 a +6 dB). É calculado ao carregar e não muda
// enquanto a música toca. O limitador do master segura os picos.

const BLOCK_SECONDS = 0.1;
const BLOCKS_PER_WINDOW = 4;
const ABSOLUTE_GATE = -70;
const RELATIVE_GATE = -10;
const LOUD_SHARE = 0.4;
export const TARGET_LUFS = -12.5;
const MIN_TRIM_DB = -12;
const MAX_TRIM_DB = 6;

const toLufs = (power) => -0.691 + 10 * Math.log10(power);

// Volume do "corpo" da música em LUFS (null = silêncio).
export function measureLoudness(buffer) {
  const channels = Math.min(2, buffer.numberOfChannels);
  const size = Math.round(BLOCK_SECONDS * buffer.sampleRate);
  const blocks = new Float64Array(Math.floor(buffer.length / size));
  for (let c = 0; c < channels; c++) addBlockPowers(blocks, buffer.getChannelData(c), size, buffer.sampleRate);
  if (channels === 1) for (let i = 0; i < blocks.length; i++) blocks[i] *= 2; // mono sai nas duas caixas

  const windows = [];
  for (let i = 0; i + BLOCKS_PER_WINDOW <= blocks.length; i++) {
    let sum = 0;
    for (let j = i; j < i + BLOCKS_PER_WINDOW; j++) sum += blocks[j];
    const power = sum / BLOCKS_PER_WINDOW;
    if (power > 0 && toLufs(power) > ABSOLUTE_GATE) windows.push(power);
  }
  if (!windows.length) return null;
  const gate = toLufs(mean(windows)) + RELATIVE_GATE;
  const loud = windows.filter((p) => toLufs(p) > gate).sort((a, b) => b - a);
  return toLufs(mean(loud.slice(0, Math.max(1, Math.round(loud.length * LOUD_SHARE)))));
}

export function autoTrimDb(lufs) {
  if (lufs === null || !Number.isFinite(lufs)) return 0;
  return Math.min(MAX_TRIM_DB, Math.max(MIN_TRIM_DB, TARGET_LUFS - lufs));
}

// Soma em "blocks" a potência (já com o filtro K) de um canal.
function addBlockPowers(blocks, samples, size, sampleRate) {
  const [s, h] = kWeighting(sampleRate);
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0, z1 = 0, z2 = 0;
  for (let b = 0, i = 0; b < blocks.length; b++) {
    let sum = 0;
    for (const end = i + size; i < end; i++) {
      const x = samples[i];
      const y = s.b0 * x + s.b1 * x1 + s.b2 * x2 - s.a1 * y1 - s.a2 * y2;
      const z = h.b0 * y + h.b1 * y1 + h.b2 * y2 - h.a1 * z1 - h.a2 * z2;
      x2 = x1; x1 = x; y2 = y1; y1 = y; z2 = z1; z1 = z;
      sum += z * z;
    }
    blocks[b] += sum / size;
  }
}

// Os dois filtros do padrão, calculados para a taxa do aparelho (44,1 ou 48 kHz):
// realce de +4 dB nos agudos e corte do subgrave (38 Hz).
export function kWeighting(sampleRate) {
  const shelf = () => {
    const K = Math.tan(Math.PI * 1681.974450955533 / sampleRate);
    const Q = 0.7071752369554196;
    const Vh = 10 ** (3.999843853973347 / 20);
    const Vb = Vh ** 0.4996667741545416;
    const a0 = 1 + K / Q + K * K;
    return {
      b0: (Vh + Vb * K / Q + K * K) / a0, b1: 2 * (K * K - Vh) / a0, b2: (Vh - Vb * K / Q + K * K) / a0,
      a1: 2 * (K * K - 1) / a0, a2: (1 - K / Q + K * K) / a0,
    };
  };
  const highpass = () => {
    const K = Math.tan(Math.PI * 38.13547087602444 / sampleRate);
    const Q = 0.5003270373238773;
    const a0 = 1 + K / Q + K * K;
    return { b0: 1, b1: -2, b2: 1, a1: 2 * (K * K - 1) / a0, a2: (1 - K / Q + K * K) / a0 };
  };
  return [shelf(), highpass()];
}

function mean(values) {
  let sum = 0;
  for (const v of values) sum += v;
  return sum / values.length;
}
