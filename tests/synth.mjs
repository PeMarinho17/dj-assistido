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

// Música com estrutura de frases de 32 tempos, alternando:
//   drop  (frases pares): bumbo em todo tempo, palma, chimbal; 2ª metade ganha chimbal picado
//   break (frases ímpares): sem bumbo, acorde alto, chimbal; 2ª metade ganha caixa (build)
// pickupBeats: tempos de "só bumbo" antes da 1ª frase (a frase começa depois deles).
export function synthStructuredTrack(bpm, { pickupBeats = 0, phrases = 6 } = {}) {
  const beat = 60 / bpm;
  const totalBeats = pickupBeats + phrases * 32;
  const data = new Float32Array(Math.ceil((totalBeats * beat + 1) * SAMPLE_RATE));
  for (let b = 0; b < pickupBeats; b++) addHit(data, b * beat, kick);

  for (let p = 0; p < phrases; p++) {
    const isDrop = p % 2 === 0;
    for (let b = 0; b < 32; b++) {
      const t = (pickupBeats + p * 32 + b) * beat;
      const secondHalf = b >= 16;
      if (isDrop) {
        addHit(data, t, kick);
        if (b % 2 === 1) addHit(data, t, snare);
        addHit(data, t + beat / 2, hat);
        if (secondHalf) { addHit(data, t + beat / 4, hat); addHit(data, t + 3 * beat / 4, hat); }
      } else {
        addHit(data, t + beat / 2, hat);
        if (secondHalf) addHit(data, t, snare);
        addTone(data, t, beat, 0.3);
      }
    }
  }
  return fakeBuffer(data);
}

function addTone(data, time, length, amplitude) {
  const start = Math.round(time * SAMPLE_RATE);
  const end = Math.min(data.length, Math.round((time + length) * SAMPLE_RATE));
  for (let i = start; i < end; i++) data[i] += amplitude * Math.sin(2 * Math.PI * 220 * i / SAMPLE_RATE);
}

// Música com acordes num tom conhecido (para testar o detector de tom).
// Progressão de 4 acordes (1 por compasso) + bateria de house por cima.
// Maior: I–IV–V–I. Menor (harmônica): i–iv–V–i (o V tem a sensível).
export function synthKeyTrack(tonic, minor, bpm = 124, seconds = 40) {
  const drums = synthTrack('house', bpm, seconds).getChannelData(0);
  const data = new Float32Array(drums.length);
  const third = minor ? 3 : 4;
  const chords = [
    [0, third, 7],          // I / i
    [5, 5 + third, 12],     // IV / iv
    [7, 11, 14],            // V (sempre maior)
    [0, third, 7],
  ];
  const barSeconds = (4 * 60) / bpm;
  for (let i = 0; i < data.length; i++) {
    const t = i / SAMPLE_RATE;
    const bar = Math.floor(t / barSeconds) % chords.length;
    let s = 0;
    for (const interval of chords[bar]) {
      const hz = 130.81 * 2 ** ((tonic + interval) / 12); // a partir de Dó 3
      // Dente de serra suave (fundamental + 3 harmônicos), como um synth pad.
      for (let h = 1; h <= 4; h++) s += Math.sin(2 * Math.PI * hz * h * t) / h;
    }
    const bassHz = 65.41 * 2 ** ((tonic + chords[bar][0]) / 12);
    s += 1.5 * Math.sin(2 * Math.PI * bassHz * t);
    data[i] = drums[i] + 0.06 * s;
  }
  return fakeBuffer(data);
}

// Música "completa" com partes de 32 tempos cada:
//   intro/outro: bumbo + chimbal   ·   break: acorde + chimbal, sem bumbo
//   drop: bumbo + linha de baixo + palma + chimbal (o grave mais forte)
export const SONG = ['intro', 'break', 'drop', 'drop', 'break', 'drop', 'outro'];
export function synthSongTrack(bpm, { sections = SONG, pickupBeats = 0 } = {}) {
  const beat = 60 / bpm;
  const totalBeats = pickupBeats + sections.length * 32;
  const data = new Float32Array(Math.ceil((totalBeats * beat + 1) * SAMPLE_RATE));
  for (let b = 0; b < pickupBeats; b++) addHit(data, b * beat, hat);
  sections.forEach((section, s) => {
    for (let b = 0; b < 32; b++) {
      const t = (pickupBeats + s * 32 + b) * beat;
      addHit(data, t + beat / 2, hat);
      if (section === 'break') { addTone(data, t, beat, 0.25); continue; }
      addHit(data, t, kick);
      if (section === 'drop') {
        if (b % 2 === 1) addHit(data, t, snare);
        addBass(data, t, beat);
      }
    }
  });
  return fakeBuffer(data);
}

function addBass(data, time, length) {
  const start = Math.round(time * SAMPLE_RATE);
  const end = Math.min(data.length, Math.round((time + length) * SAMPLE_RATE));
  for (let i = start; i < end; i++) data[i] += 0.3 * Math.sin(2 * Math.PI * 55 * i / SAMPLE_RATE);
}
