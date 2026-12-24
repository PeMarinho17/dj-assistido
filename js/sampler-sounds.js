// Os sons que já vêm no sampler, feitos por conta (nenhum arquivo, nenhum direito
// autoral). Cada um devolve as amostras prontas, na taxa pedida.

export const SOUNDS = [
  { id: 'clap', name: 'Palma', mode: 'once', make: (rate) => render(rate, 0.35, [clap(0)]) },
  { id: 'snare', name: 'Caixa', mode: 'once', make: (rate) => render(rate, 0.3, [snare(0)]) },
  { id: 'boom', name: 'Grave', mode: 'once', make: (rate) => render(rate, 1.4, [kick(0, 1.1, 46)]) },
  { id: 'whistle', name: 'Apito', mode: 'hold', make: (rate) => render(rate, 4, [whistle()]) },
  { id: 'laser', name: 'Laser', mode: 'once', make: (rate) => render(rate, 0.5, [laser()]) },
  { id: 'crash', name: 'Prato', mode: 'once', make: (rate) => render(rate, 2, [hiss(0, 1.8, 0.5, 0.9)]) },
  { id: 'funk', name: 'Batida funk', mode: 'loop', beats: 8, make: (rate) => pattern(rate, 130, 8, funkStep) },
  { id: 'hats', name: 'Chimbal', mode: 'loop', beats: 8, make: (rate) => pattern(rate, 124, 8, houseStep) },
];
export const soundOf = (id) => SOUNDS.find((sound) => sound.id === id);

// 16 passos a cada 4 tempos.
function funkStep(step) {
  const hits = [];
  const at = step % 16;
  if ([0, 8, 10].includes(at)) hits.push(kick(0, 0.3, 52));
  if ([3, 6, 12].includes(at)) hits.push(clap(0), snare(0, 0.5));
  if (at === 14 || step === 31) hits.push(tom(0, step === 31 ? 150 : 190));
  return hits;
}
function houseStep(step) {
  const at = step % 4;
  return [hiss(0, at === 2 ? 0.16 : 0.04, at === 2 ? 0.34 : 0.13, 0.95)];
}

function pattern(rate, bpm, beats, hitsAt) {
  const out = new Float32Array(Math.round((beats * 60 * rate) / bpm));
  const step = out.length / (beats * 4);
  for (let i = 0; i < beats * 4; i++) {
    for (const hit of hitsAt(i)) {
      const start = Math.round(i * step);
      // O rabo do último som volta para o começo: o loop não tem emenda.
      for (let n = 0; n < hit.seconds * rate; n++) out[(start + n) % out.length] += hit.play(n / rate, rate);
    }
  }
  return level(out);
}

function render(rate, seconds, hits) {
  const out = new Float32Array(Math.round(seconds * rate));
  for (const hit of hits) for (let n = 0; n < Math.min(out.length, hit.seconds * rate); n++) out[n] += hit.play(n / rate, rate);
  const fade = Math.round(0.01 * rate);
  for (let i = 0; i < fade; i++) out[out.length - 1 - i] *= i / fade;
  return level(out);
}

// Todos com o mesmo pico: nenhum assusta.
function level(out) {
  let top = 1e-9;
  for (const v of out) top = Math.max(top, Math.abs(v));
  return out.map((v) => (v / top) * 0.8);
}

// --- os instrumentos: { seconds, play(t) → amostra } ---

function kick(at, length, hz) {
  return { seconds: length + 0.1, play: (t) => Math.sin(2 * Math.PI * (hz * t + 5 * (1 - Math.exp(-t * 28)))) * Math.exp((-t * 4) / length) };
}
function tom(at, hz) {
  return { seconds: 0.25, play: (t) => 0.8 * Math.sin(2 * Math.PI * (hz * t + 2 * (1 - Math.exp(-t * 20)))) * Math.exp(-t * 16) };
}
function snare(at, gain = 1) {
  const n = noise();
  return { seconds: 0.25, play: (t) => gain * (0.7 * n() * Math.exp(-t * 22) + 0.5 * Math.sin(2 * Math.PI * 190 * t) * Math.exp(-t * 30)) };
}
// Três estalos colados e um rabo: é assim que uma palma de estúdio soa.
function clap() {
  const n = bright(noise(), 0.6);
  return { seconds: 0.3, play: (t) => n() * (t < 0.03 ? Math.exp(-(t % 0.01) * 260) : Math.exp(-(t - 0.03) * 24)) };
}
function hiss(at, length, gain, edge) {
  const n = bright(noise(), edge);
  return { seconds: length, play: (t) => gain * n() * Math.exp((-t * 5) / length) };
}
function laser() {
  return { seconds: 0.5, play: (t) => Math.sign(Math.sin(2 * Math.PI * (180 * t + 220 * (1 - Math.exp(-t * 9))))) * Math.exp(-t * 7) };
}
function whistle() {
  const n = bright(noise(), 0.5);
  let phase = 0;
  return {
    seconds: 4,
    play: (t, rate) => {
      const trill = Math.sin(2 * Math.PI * 24 * t);
      phase += (2 * Math.PI * (2350 + 130 * trill)) / rate;
      return (Math.sin(phase) * (0.75 + 0.25 * trill) + 0.08 * n()) * Math.min(1, t * 80);
    },
  };
}

// Ruído sempre igual (nada de Math.random: o som é o mesmo em todo aparelho).
function noise() {
  let seed = 48271;
  return () => {
    seed = (seed * 48271) % 2147483647;
    return seed / 1073741823.5 - 1;
  };
}
// Tira o grave do ruído (diferença entre amostras vizinhas).
function bright(source, amount) {
  let last = 0;
  return () => { const v = source(); const out = v - amount * last; last = v; return out; };
}
