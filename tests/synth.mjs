// Gera "músicas" sintéticas para testar o detector de BPM sem arquivos reais.
// Cada padrão diz em quais tempos (em batidas) toca bumbo, caixa e chimbal.

const SAMPLE_RATE = 44100;

export const PATTERNS = {
  // House: bumbo em toda batida ("four on the floor"), palma no 2 e 4, chimbal no contratempo.
  house: { beats: 4, kick: [0, 1, 2, 3], snare: [1, 3], hat: [0.5, 1.5, 2.5, 3.5] },
  // Trap (half-time): caixa só no 3, bumbos quebrados, chimbal em semicolcheias.
  trap: { beats: 4, kick: [0, 1.75, 2.5], snare: [2], hat: range(0, 4, 0.25) },
  // Mandelão: tamborzão 3-3-2 (em semicolcheias) a cada 2 batidas, palma no 2 e 4.
  mandelao: { beats: 4, kick: [0, 0.75, 1.5, 2, 2.75, 3.5], snare: [1, 3], hat: range(0, 4, 0.5) },
};

export function synthTrack(patternName, bpm, seconds = 60) {
  const pattern = PATTERNS[patternName];
  const data = new Float32Array(SAMPLE_RATE * seconds);
  const beatSeconds = 60 / bpm;
  const bars = Math.ceil(seconds / (beatSeconds * pattern.beats));
  for (let bar = 0; bar < bars; bar++) {
    const barStart = bar * pattern.beats;
    for (const b of pattern.kick) addHit(data, (barStart + b) * beatSeconds, kick);
    for (const b of pattern.snare) addHit(data, (barStart + b) * beatSeconds, snare);
    for (const b of pattern.hat) addHit(data, (barStart + b) * beatSeconds, hat);
  }
  addPad(data);
  return fakeBuffer(data);
}

export function noiseTrack(seconds = 60) {
  const data = new Float32Array(SAMPLE_RATE * seconds);
  let seed = 1;
  for (let i = 0; i < data.length; i++) {
    seed = (seed * 16807) % 2147483647;
    data[i] = (seed / 2147483647 - 0.5) * 0.4;
  }
  return fakeBuffer(data);
}

// Imita a parte que usamos de um AudioBuffer da Web Audio API.
function fakeBuffer(data) {
  return {
    sampleRate: SAMPLE_RATE,
    length: data.length,
    duration: data.length / SAMPLE_RATE,
    numberOfChannels: 1,
    getChannelData: () => data,
  };
}

function addHit(data, time, voice) {
  const start = Math.round(time * SAMPLE_RATE);
  const length = Math.round(0.25 * SAMPLE_RATE);
  for (let i = 0; i < length && start + i < data.length; i++) {
    data[start + i] += voice(i / SAMPLE_RATE);
  }
}

function kick(t) { return 0.8 * Math.exp(-t * 14) * Math.sin(2 * Math.PI * (45 + 110 * Math.exp(-t * 35)) * t); }
function snare(t) { return 0.35 * Math.exp(-t * 25) * pseudoNoise(t * 1e5); }
function hat(t) { return 0.12 * Math.exp(-t * 90) * pseudoNoise(t * 3e5); }
function pseudoNoise(x) { return Math.sin(x * 12.9898) * 43758.5453 % 1; }

// Um acorde de fundo que varia devagar, como numa música de verdade.
function addPad(data) {
  for (let i = 0; i < data.length; i++) {
    const t = i / SAMPLE_RATE;
    data[i] += 0.08 * Math.sin(2 * Math.PI * 220 * t) * (0.6 + 0.4 * Math.sin(2 * Math.PI * t / 7));
  }
}

function range(from, to, step) {
  const values = [];
  for (let v = from; v < to; v += step) values.push(v);
  return values;
}
