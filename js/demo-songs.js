// Músicas de exemplo, para ouvir o app mixando sem ter música no aparelho.
// São feitas aqui, por conta: nenhum arquivo para baixar, nenhum direito autoral.
//
// Cada música é uma lista de partes de 16 tempos (intro, drop, break…). As notas
// são desenhadas uma vez só e copiadas para onde tocam: leva cerca de 1 segundo.

const RATE = 44100;
const PART_BEATS = 16;
const ARTIST = 'Exemplo';
const PEAK = 0.89;

// Que instrumentos tocam em cada parte.
const PARTS = {
  intro: ['kick', 'hats'],
  groove: ['kick', 'hats', 'clap', 'bass'],
  build: ['hats', 'clap', 'chords', 'riser'],
  drop: ['kick', 'hats', 'clap', 'bass', 'chords', 'lead'],
  rest: ['chords', 'pad'],
  outro: ['kick', 'hats', 'clap'],
};
const SHAPE = ['intro', 'groove', 'build', 'drop', 'drop', 'rest', 'build', 'drop', 'drop', 'groove', 'outro', 'outro'];

// Passos = 1/4 de tempo. Notas em semitons a partir do lá (A = 0).
const FOUR = [0, 4, 8, 12];
const SONGS = [
  {
    title: 'Noite Azul', bpm: 124, root: 0, kick: FOUR, clap: [4, 12], hats: [2, 6, 10, 14], bass: [2, 3, 6, 10, 11, 14],
    chords: [[0, 3, 7, 10], [-4, 0, 3, 7], [-2, 2, 5, 9], [-5, -2, 2, 7]], stabs: [0, 3, 6, 11], lead: [[0, 12], [3, 10], [6, 7], [8, 10], [11, 3], [14, 7]],
  },
  {
    title: 'Luz Coral', bpm: 126, root: -5, kick: FOUR, clap: [4, 12], hats: [2, 3, 6, 10, 11, 14], bass: [0, 3, 6, 8, 11, 14],
    chords: [[0, 3, 7], [3, 7, 10], [-2, 2, 5], [-4, 0, 3]], stabs: [2, 5, 10, 13], lead: [[0, 7], [2, 12], [6, 15], [8, 12], [10, 10], [14, 7]],
  },
  {
    title: 'Baile no Espaço', bpm: 130, root: 0, kick: [0, 8, 10], clap: [3, 6, 12], hats: [0, 2, 4, 6, 8, 10, 12, 14], bass: [0, 8, 10],
    chords: [[0, 3, 7], [0, 3, 7], [-4, 0, 3], [-2, 2, 5]], stabs: [3, 6, 12], lead: [[0, 12], [3, 12], [6, 15], [8, 12], [11, 10], [12, 7]],
  },
];

export const isDemo = (fileName = '') => fileName.startsWith(`${ARTIST} - `);
export const demoCount = SONGS.length;
export const demoName = (index) => `${ARTIST} - ${SONGS[index].title}.wav`;

// Devolve { samples, rate, bpm } da música de número "index".
export function renderDemo(index) {
  const song = SONGS[index];
  const step = (60 / song.bpm / 4) * RATE;
  const steps = PART_BEATS * 4;
  const out = new Float32Array(Math.ceil(SHAPE.length * steps * step));   // nenhuma nota passa do fim
  const music = new Float32Array(out.length);   // tudo que abaixa quando o bumbo bate
  const notes = new Map();
  const note = (key, make) => { if (!notes.has(key)) notes.set(key, make()); return notes.get(key); };
  const put = (target, at, sound, gain) => {
    const start = Math.round(at * step);
    const end = Math.min(sound.length, target.length - start);
    for (let i = 0; i < end; i++) target[start + i] += sound[i] * gain;
  };

  SHAPE.forEach((name, part) => {
    const plays = new Set(PARTS[name]);
    const isLast = (bar) => bar === 3 && SHAPE[part + 1] !== name;
    if (plays.has('riser')) put(music, part * steps, note('riser', () => riser((steps * step) / RATE)), 0.16);
    if (name === 'drop' && SHAPE[part - 1] !== 'drop') put(out, part * steps, note('crash', () => hiss(1.6, 3, 0.6)), 0.2);
    for (let bar = 0; bar < 4; bar++) {
      const at = part * steps + bar * 16;
      const chord = song.chords[bar];
      if (plays.has('kick')) for (const s of song.kick) if (!(isLast(bar) && s >= 12)) put(out, at + s, note('kick', kick), 0.95);
      if (plays.has('clap')) for (const s of song.clap) put(out, at + s, note('clap', clap), 0.34);
      if (plays.has('hats')) for (const s of song.hats) put(out, at + s, note(`hat${s % 4 === 2}`, () => hiss(s % 4 === 2 ? 0.14 : 0.05, 22, 0.95)), 0.2);
      if (plays.has('bass')) for (const s of song.bass) put(music, at + s, note(`b${chord[0]}`, () => bass(hertz(song.root + chord[0] - 36))), 0.42);
      if (plays.has('chords')) for (const s of song.stabs) put(music, at + s, note(`c${bar}`, () => stab(chord.map((n) => hertz(song.root + n - 12)))), 0.5);
      if (plays.has('pad')) put(music, at, note(`p${bar}`, () => pad(chord.map((n) => hertz(song.root + n - 12)), (16 * step) / RATE)), 0.3);
      if (plays.has('lead')) for (const [s, n] of song.lead) put(music, at + s, note(`l${n}`, () => pluck(hertz(song.root + n))), 0.36);
    }
  });
  duck(music, SHAPE, song, steps, step);
  for (let i = 0; i < out.length; i++) out[i] = Math.tanh((out[i] + music[i]) * 1.5);
  let top = 0;
  for (const v of out) top = Math.max(top, Math.abs(v));
  for (let i = 0; i < out.length; i++) out[i] *= PEAK / top;
  return { samples: out, rate: RATE, bpm: song.bpm };
}

// O "respiro" da música eletrônica: baixo e acordes abaixam a cada bumbo.
function duck(music, shape, song, steps, step) {
  const length = Math.round(0.2 * RATE);
  shape.forEach((name, part) => {
    if (!PARTS[name].includes('kick')) return;
    for (let bar = 0; bar < 4; bar++) for (const s of song.kick) {
      const start = Math.round((part * steps + bar * 16 + s) * step);
      for (let i = 0; i < length && start + i < music.length; i++) music[start + i] *= 0.25 + 0.75 * Math.min(1, i / length) ** 1.5;
    }
  });
}

// --- instrumentos ---
const hertz = (semitones) => 440 * 2 ** (semitones / 12);
const make = (seconds, play) => {
  const out = new Float32Array(Math.round(seconds * RATE));
  const fade = Math.min(out.length >> 1, 220);
  for (let i = 0; i < out.length; i++) out[i] = play(i / RATE, i);
  for (let i = 0; i < fade; i++) out[out.length - 1 - i] *= i / fade;
  return out;
};
const noise = () => {
  let seed = 48271;
  return () => { seed = (seed * 48271) % 2147483647; return seed / 1073741823.5 - 1; };
};
const saw = (hz) => {
  let phase = 0;
  return () => { phase = (phase + hz / RATE) % 1; return 2 * phase - 1; };
};
const lowpass = () => {
  let [a, b] = [0, 0];
  return (x, hz) => { const k = 1 - Math.exp((-2 * Math.PI * hz) / RATE); a += k * (x - a); b += k * (a - b); return b; };
};

const kick = () => make(0.34, (t) => Math.sin(2 * Math.PI * (49 * t + 4.2 * (1 - Math.exp(-t * 34)))) * Math.exp(-t * 8) + (t < 0.004 ? 0.25 : 0));
function hiss(seconds, decay, edge) {
  const next = noise();
  let last = 0;
  return make(seconds, (t) => { const v = next(); const out = v - edge * last; last = v; return out * Math.exp(-t * decay); });
}
function clap() {
  const next = noise();
  const soft = lowpass();
  let last = 0;
  return make(0.26, (t) => {
    const v = soft(next(), 5200); const out = (v - 0.75 * last) * 2.2; last = v;
    return out * (t < 0.03 ? Math.exp(-(t % 0.01) * 220) : Math.exp(-(t - 0.03) * 20));
  });
}
function bass(hz) {
  const voice = saw(hz);
  const filter = lowpass();
  return make(0.24, (t) => (0.7 * filter(voice(), 260 + 900 * Math.exp(-t * 18)) + 0.6 * Math.sin(2 * Math.PI * hz * t)) * Math.min(1, t * 300) * Math.exp(-t * 6));
}
// Cada nota são duas serras quase iguais: a diferença deixa o som largo.
const detuned = (notes) => { const voices = notes.flatMap((hz) => [saw(hz * 0.997), saw(hz * 1.004)]); return () => voices.reduce((sum, v) => sum + v(), 0) / notes.length; };
function stab(notes) {
  const voice = detuned(notes);
  const filter = lowpass();
  return make(0.42, (t) => filter(voice(), 900 + 5200 * Math.exp(-t * 10)) * Math.min(1, t * 400) * Math.exp(-t * 7));
}
function pad(notes, seconds) {
  const voice = detuned(notes);
  const filter = lowpass();
  return make(seconds, (t) => filter(voice(), 900 + 900 * Math.sin((Math.PI * t) / seconds)) * Math.min(1, t * 8, (seconds - t) * 8));
}
function pluck(hz) {
  const voice = detuned([hz]);
  const filter = lowpass();
  const dry = make(0.9, (t) => filter(voice(), 1100 + 6500 * Math.exp(-t * 12)) * Math.min(1, t * 500) * Math.exp(-t * 9));
  const gap = Math.round(0.18 * RATE);   // dois ecos curtos
  return dry.map((v, i) => v + 0.35 * (dry[i - gap] ?? 0) + 0.14 * (dry[i - 2 * gap] ?? 0));
}
function riser(seconds) {
  const next = noise();
  const filter = lowpass();
  return make(seconds, (t) => { const x = t / seconds; const v = next(); return (v - filter(v, 300 + 5000 * x)) * x * x; });
}
