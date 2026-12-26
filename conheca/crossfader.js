// O crossfader da página: duas músicas de exemplo, na mesma batida, e o grave
// trocando de dono no meio, como o app faz.

import { equalPowerGains } from '../js/crossfader.js';
import { renderDemo } from '../js/demo-songs.js';

const SONGS = [0, 1];
const LOOP_BEATS = [48, 80];   // os dois drops seguidos
const LOW_HZ = 180;
const LOW_CUT_DB = -26;

const box = document.querySelector('.try');
const cross = document.querySelector('.cross');
const button = document.querySelector('.play');
const text = document.querySelector('.try-text');
const say = {
  start: 'Agora só a azul. Arraste devagar para a direita.',
  mix: 'As duas juntas, na mesma batida. No meio, o grave troca de dono.',
  end: 'Pronto: a coral assumiu e ninguém percebeu a emenda. É isso que o app faz sozinho.',
};
let ctx = null;
let sides = [];

button.addEventListener('click', async () => {
  if (ctx) {
    const running = ctx.state === 'running';
    await (running ? ctx.suspend() : ctx.resume());
    show(!running);
    return;
  }
  button.disabled = true;
  button.textContent = 'Preparando…';
  if (navigator.audioSession) try { navigator.audioSession.type = 'playback'; } catch { /* Safari antigo */ }
  ctx = new (window.AudioContext || window.webkitAudioContext)();
  ctx.resume();   // dentro do toque: o Safari exige
  await new Promise((resolve) => setTimeout(resolve, 50));   // deixa o "Preparando" aparecer
  const songs = SONGS.map(renderDemo);
  const start = ctx.currentTime + 0.1;
  sides = songs.map((song) => play(song, songs[0].bpm, start));
  cross.disabled = false;
  button.disabled = false;
  move();
  show(true);
});
cross.addEventListener('input', move);

function play({ samples, rate, bpm }, targetBpm, start) {
  const buffer = ctx.createBuffer(1, samples.length, rate);
  buffer.copyToChannel(samples, 0);
  const source = ctx.createBufferSource();
  const low = ctx.createBiquadFilter();
  const gain = ctx.createGain();
  gain.gain.value = 0;
  low.type = 'lowshelf';
  low.frequency.value = LOW_HZ;
  source.buffer = buffer;
  source.loop = true;
  [source.loopStart, source.loopEnd] = LOOP_BEATS.map((beat) => (beat * 60) / bpm);
  source.playbackRate.value = targetBpm / bpm;
  source.connect(low).connect(gain).connect(ctx.destination);
  source.start(start, source.loopStart);
  return { low, gain };
}

function move() {
  const x = cross.value / 100;
  box.style.setProperty('--x', x);
  text.textContent = x < 0.08 ? say.start : x > 0.92 ? say.end : say.mix;
  if (!sides.length) return;
  const { a, b } = equalPowerGains(x);
  [a, b].forEach((level, side) => {
    sides[side].gain.gain.setTargetAtTime(level * 0.8, ctx.currentTime, 0.01);
    sides[side].low.gain.setTargetAtTime((side === 0) === (x < 0.5) ? 0 : LOW_CUT_DB, ctx.currentTime, 0.02);
  });
}

function show(playing) {
  box.classList.toggle('is-playing', playing);
  button.textContent = playing ? 'Pausar' : 'Ligar o som';
}
