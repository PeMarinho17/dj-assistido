// Sampler: contas de tempo, sons do app, .wav e o motor com um AudioContext de mentira.
import test from 'node:test';
import assert from 'node:assert/strict';
import { Sampler } from '../js/sampler.js';
import { correction, guessBeats, loopRate, waitFor } from '../js/sampler-timing.js';
import { SOUNDS } from '../js/sampler-sounds.js';
import { defaultSettings, loadSettings, saveSettings } from '../js/sampler-store.js';
import { cutBuffer, wavFile } from '../js/wav.js';

const near = (a, b, e = 1e-6) => assert.ok(Math.abs(a - b) <= e, `${a} ≠ ${b}`);

test('sampler: adivinha os tempos do loop pela duração', () => {
  assert.equal(guessBeats((8 * 60) / 130), 8);
  assert.equal(guessBeats((4 * 60) / 124), 4);
  assert.equal(guessBeats((16 * 60) / 100), 16);
  assert.equal(guessBeats(0.2), null);
});

test('sampler: o loop cabe na música, também quando ela tem o dobro da velocidade', () => {
  near(loopRate(8, (8 * 60) / 130, 60 / 130).rate, 1);
  near(loopRate(8, (8 * 60) / 130, 60 / 124).rate, 124 / 130);
  const half = loopRate(8, (8 * 60) / 75, 60 / 150);
  near(half.rate, 1); near(half.fold, 0.5);
});

test('sampler: espera o próximo compasso, mas perdoa um dedo atrasado', () => {
  near(waitFor({ beat: 5, beatSeconds: 0.5 }, 4).delay, 1.5);
  const late = waitFor({ beat: 8.1, beatSeconds: 0.5 }, 4);
  assert.equal(late.delay, 0); near(late.late, 0.05);
  near(waitFor({ beat: -1, beatSeconds: 0.5 }, 4).delay, 0.5);
});

test('sampler: loop adiantado freia, atrasado acelera, sempre de leve', () => {
  assert.ok(correction(4.1, 8) < 1 && correction(3.9, 8) > 1);
  near(correction(4, 8), 1);
  assert.ok(correction(4.4, 8) >= 0.96);
});

test('sampler: os sons do app existem, não estouram e o loop tem a duração certa', () => {
  assert.equal(new Set(SOUNDS.map((s) => s.id)).size, 8);
  for (const sound of SOUNDS) {
    const data = sound.make(44100);
    const peak = data.reduce((top, v) => Math.max(top, Math.abs(v)), 0);
    assert.ok(peak > 0.7 && peak <= 0.81 && data.every(Number.isFinite), `${sound.id} pico ${peak}`);
    if (sound.mode === 'loop') assert.equal(guessBeats(data.length / 44100), sound.beats);
  }
});

test('sampler: lembra as escolhas e aguenta um registro estragado', () => {
  const data = new Map();
  const storage = { getItem: (k) => data.get(k) ?? null, setItem: (k, v) => data.set(k, v) };
  assert.equal(loadSettings(storage).pads[0].name, 'Palma');
  const mine = defaultSettings();
  mine.pads[0] = null;
  mine.banks[1] = 'Vinhetas';
  saveSettings(mine, storage);
  assert.equal(loadSettings(storage).pads[0], null);     // botão esvaziado continua vazio
  assert.equal(loadSettings(storage).banks[1], 'Vinhetas');
  data.set('dj-sampler', '{quebrado');
  assert.equal(loadSettings(storage).banks[0], 'Festa');
});

const fakeBuffer = (length, sampleRate = 1000, channels = 1) => {
  const data = Array.from({ length: channels }, () => new Float32Array(length));
  return { length, sampleRate, duration: length / sampleRate, numberOfChannels: channels, getChannelData: (c) => data[c], copyToChannel: (d, c) => data[c].set(d) };
};

test('wav: cabeçalho e tamanho certos; o corte não passa do fim', async () => {
  const buffer = fakeBuffer(1000, 1000, 2);
  buffer.getChannelData(0).fill(0.5);
  const view = new DataView(await wavFile(buffer).arrayBuffer());
  assert.equal(view.byteLength, 44 + 1000 * 4);
  assert.equal(view.getUint32(24, true), 1000);
  assert.equal(view.getInt16(44, true), Math.round(0.5 * 32767));
  const cut = cutBuffer({ createBuffer: (c, l, r) => fakeBuffer(l, r, c) }, buffer, 0.8, 1);
  assert.equal(cut.length, 200);
  assert.equal(cut.getChannelData(0)[0], 0);       // ponta suave: sem estalo
});

// Relógio e nós de mentira: o bastante para ver o que o motor pediu.
function fakeContext() {
  const param = () => ({ value: 1, setTargetAtTime(v) { this.value = v; }, cancelScheduledValues() {} });
  const node = (extra) => ({ connect(next) { return next; }, ...extra });
  return {
    currentTime: 0, sources: [],
    createGain: () => node({ gain: param() }),
    createBufferSource() {
      const source = node({ playbackRate: { value: 1 }, start(at, offset) { this.at = at; this.offset = offset; }, stop(at) { this.stopped = at; } });
      this.sources.push(source);
      return source;
    },
  };
}
const pad = (over) => ({ name: 'x', mode: 'once', volume: 1, beats: null, buffer: { duration: 4 }, ...over });

test('motor: tocar de novo recomeça, segurar solta, loop liga e desliga', () => {
  const ctx = fakeContext();
  const sampler = new Sampler(ctx, {}, () => null);
  sampler.setPad(0, pad());
  sampler.press(0); sampler.release(0);
  assert.equal(sampler.stateOf(0), 'playing');
  sampler.press(0);
  assert.equal(ctx.sources.length, 2);
  assert.ok(ctx.sources[0].stopped !== undefined);
  sampler.setPad(1, pad({ mode: 'hold' }));
  sampler.press(1); sampler.release(1);
  assert.equal(sampler.stateOf(1), '');
  sampler.setPad(2, pad({ mode: 'loop' }));
  sampler.press(2); sampler.release(2);
  assert.equal(sampler.stateOf(2), 'playing');
  sampler.press(2);
  assert.equal(sampler.stateOf(2), '');
  sampler.stopAll();
  assert.equal(sampler.voices.size, 0);
});

test('motor: o loop entra no compasso e segue a música quando a velocidade muda', () => {
  const ctx = fakeContext();
  let bpm = 128;
  let beat = 6;                                     // faltam 2 tempos para o compasso
  const sampler = new Sampler(ctx, {}, () => ({ beat, beatSeconds: 60 / bpm }));
  sampler.setPad(0, pad({ mode: 'loop', beats: 8, buffer: { duration: (8 * 60) / 130 } }));
  sampler.press(0);
  assert.equal(sampler.stateOf(0), 'waiting');
  near(ctx.sources[0].at, 2 * (60 / 128));
  near(ctx.sources[0].playbackRate.value, 128 / 130);
  const run = (seconds) => {
    for (let t = 0; t < seconds; t += 1 / 60) { ctx.currentTime += 1 / 60; beat += bpm / 60 / 60; sampler.follow(); }
    const loop = sampler.voices.get(0).beat;
    return Math.abs(((loop - beat + 1000.5) % 1) - 0.5);   // distância entre as batidas
  };
  assert.ok(run(10) < 0.02);
  bpm = 134;                                        // mexeu no pitch
  assert.ok(run(10) < 0.02);
  near(ctx.sources[0].playbackRate.value, 134 / 130, 0.005);
  beat += 0.3;                                      // empurrou a música
  assert.ok(run(20) < 0.02);
});
