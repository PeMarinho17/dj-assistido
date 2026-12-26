// Scratch, efeitos do fx-worklet.js e virada, fora do navegador.
import test from 'node:test';
import assert from 'node:assert/strict';
import { rollBeats } from '../js/build-up.js';
import { turnBetween } from '../js/disc-view.js';

const RATE = 44100;
const types = {};
globalThis.sampleRate = RATE;
globalThis.currentTime = 0;
globalThis.AudioWorkletProcessor = class { constructor() { this.port = { sent: [], postMessage(m) { this.sent.push(m); } }; } };
globalThis.registerProcessor = (name, type) => { types[name] = type; };
await import('../js/scratch-worklet.js');
await import('../js/fx-worklet.js');

const sine = (hz, seconds) => Float32Array.from({ length: seconds * RATE }, (_, i) => 0.5 * Math.sin((2 * Math.PI * hz * i) / RATE));
const level = (x) => Math.sqrt(x.reduce((s, v) => s + v * v, 0) / x.length);
const crossings = (x) => { let n = 0; for (let i = 1; i < x.length; i++) if (x[i - 1] < 0 && x[i] >= 0) n++; return n; };
const biggestStep = (x) => { let top = 0; for (let i = 1; i < x.length; i++) top = Math.max(top, Math.abs(x[i] - x[i - 1])); return top; };
// Roda "seconds"; act(t) é chamado antes de cada bloco de 128 amostras.
function run(node, seconds, act = () => {}, input = null, params = {}) {
  const out = new Float32Array(Math.floor((seconds * RATE) / 128) * 128);
  for (let i = 0; i < out.length; i += 128) {
    act(i / RATE);
    const block = [new Float32Array(128), new Float32Array(128)];
    const feed = input ? [input.subarray(i, i + 128), input.subarray(i, i + 128)] : [];
    node.process([feed], [block], params);
    out.set(block[0], i);
    globalThis.currentTime += 128 / RATE;
  }
  return out;
}
function scratcher(position = 5, speed = 1) {
  const node = new types.scratch();
  const song = sine(440, 10);
  node.receive({ type: 'window', base: 0, channels: [song, song] });
  node.receive({ type: 'grab', position, speed });
  return node;
}
// Dedo a uma velocidade constante, com toques a cada 16 ms que atrasam até 6 ms.
function finger(node, speed) {
  let target = node.position / RATE; let last = 0; let next = 0;
  return (t) => {
    if (t < next) return;
    target += speed * (t - last);
    node.receive({ type: 'move', target, dt: Math.max(0.005, t - last) });
    last = t; next = t + 0.016 + 0.006 * Math.sin(t * 900);
  };
}

test('disco: segurar para o som em menos de 30 ms, sem estalo', () => {
  const node = scratcher();
  const out = run(node, 0.2);
  assert.ok(level(out.subarray(0.03 * RATE)) < 0.01, `sobrou ${level(out.subarray(0.03 * RATE))}`);
  assert.ok(biggestStep(out) < 0.06, `estalo de ${biggestStep(out)}`);
});

test('disco: a altura do som segue a velocidade do dedo, para os dois lados', () => {
  for (const speed of [1, -1, 0.5, -2]) {
    const node = scratcher();
    const start = node.position;
    const out = run(node, 1, finger(node, speed)).subarray(0.3 * RATE);
    const hz = crossings(out) / (out.length / RATE);
    assert.ok(Math.abs(hz - 440 * Math.abs(speed)) < 440 * Math.abs(speed) * 0.05, `${speed}×: ${hz} Hz`);
    assert.ok(Math.abs((node.position - start) / RATE - speed) < 0.08, `${speed}×: andou ${(node.position - start) / RATE}`);
    assert.ok(biggestStep(out) < 0.0313 * Math.abs(speed) * 1.45, `${speed}×: estalo de ${biggestStep(out)}`);
  }
});

test('disco: ao soltar, volta à velocidade certa e avisa o ponto exato', () => {
  const node = scratcher();
  run(node, 0.1);
  node.receive({ type: 'release', speed: 1.03 });
  run(node, 0.2);
  const steady = node.port.sent.find((m) => m.type === 'steady');
  assert.ok(steady, 'não avisou');
  const expected = steady.position + (globalThis.currentTime - steady.time) * 1.03;
  assert.ok(Math.abs(node.position / RATE - expected) < 1 / RATE, 'ponto errado');
  node.receive({ type: 'stop' });
  run(node, 0.01);
  assert.equal(level(run(node, 0.05)), 0);
});

test('disco na tela: direita é para a frente, e perto do centro não dispara', () => {
  const center = { x: 200, y: 180 };
  assert.ok(Math.abs(turnBetween(center, { x: 200, y: 30 }, { x: 215, y: 30 }) - 0.1) < 1e-9);
  assert.ok(turnBetween(center, { x: 200, y: 30 }, { x: 180, y: 30 }) < 0);
  assert.ok(turnBetween(center, { x: 340, y: 150 }, { x: 340, y: 170 }) > 0);   // lado direito: descer = frente
  assert.ok(Math.abs(turnBetween(center, { x: 201, y: 178 }, { x: 211, y: 178 })) < 0.25);
});

test('CRUSH: mais efeito, menos degraus; desligado não gasta nem soa', () => {
  const input = sine(300, 1);
  const different = [0, 0.5, 1].map((x) => new Set(run(new types.crush(), 1, () => {}, input, { on: [1], amount: [x], sweep: [0] })).size);
  assert.ok(different[0] > different[1] && different[1] > different[2] && different[2] <= 14, different.join());
  assert.equal(level(run(new types.crush(), 0.2, () => {}, input, { on: [0], amount: [1], sweep: [0] })), 0);
});

test('FREEZE: sustenta o som depois que a música some, e congela de novo no ritmo', () => {
  const node = new types.freeze();
  const input = new Float32Array(3 * RATE);
  input.set(sine(330, 1));
  const on = { on: [0] };
  const from = globalThis.currentTime;
  const out = run(node, 3, (t) => {
    if (t >= 1 && !on.on[0]) { on.on = [1]; node.port.onmessage({ data: { next: from + 2, every: 1 } }); }
  }, input, on);
  const held = level(out.subarray(1.3 * RATE, 1.9 * RATE));
  assert.ok(held > 0.15 && held < 0.6, `volume ${held}`);
  const after = out.subarray(1.02 * RATE);   // a entrada é suavizada pelo volume do efeito
  assert.ok(biggestStep(after) < 0.08, `estalo de ${biggestStep(after)}`);
  assert.ok(level(out.subarray(2.4 * RATE)) < 0.01, 'não pegou o instante novo (silêncio)');
});

test('virada: 1 tempo, depois ½, depois ¼, e acaba na frase', () => {
  assert.deepEqual([12, 8, 5, 4, 2.1, 2, 0.1, 0].map(rollBeats), [null, 1, 1, 0.5, 0.5, 0.25, 0.25, null]);
});
