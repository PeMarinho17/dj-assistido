// Keylock (js/keylock-worklet.js): roda o processador fora do navegador.
import test from 'node:test';
import assert from 'node:assert/strict';

let Processor;
globalThis.AudioWorkletProcessor = class {};
globalThis.registerProcessor = (name, type) => { Processor = type; };
await import(process.env.KEYLOCK ?? '../js/keylock-worklet.js');

const RATE = 44100;
function run(signal, pitch) {
  const node = new Processor();
  const out = new Float32Array(signal.length);
  for (let i = 0; i + 128 <= signal.length; i += 128) {
    const block = [new Float32Array(128), new Float32Array(128)];
    const input = signal.subarray(i, i + 128);
    node.process([[input, input]], [block], { pitch: [pitch] });
    out.set(block[0], i);
  }
  return out;
}
const chord = (seconds, k = 1) => Float32Array.from({ length: seconds * RATE }, (_, i) => {
  let sum = 0;
  for (const hz of [55, 220, 277.2, 329.6]) sum += Math.sin((2 * Math.PI * hz * k * i) / RATE);
  return sum / 5;
});
// Amplitude de uma frequência no trecho.
function tone(signal, hz, from, length) {
  let re = 0; let im = 0; let total = 0;
  for (let i = 0; i < length; i++) {
    const w = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / length);
    re += w * signal[from + i] * Math.cos((2 * Math.PI * hz * i) / RATE);
    im += w * signal[from + i] * Math.sin((2 * Math.PI * hz * i) / RATE);
    total += w;
  }
  return (2 * Math.hypot(re, im)) / total;
}

test('sem mudar o tom: o som passa igual, só atrasado', () => {
  const input = chord(1);
  const out = run(input, 1);
  for (let i = 5000; i < 40000; i += 97) assert.ok(Math.abs(out[i] - input[i - 1024]) < 1e-6);
});

test('acorde: volta ao tom certo e o volume de cada nota fica firme', () => {
  for (const rate of [1.03, 0.96, 1.06]) {
    const out = run(chord(6, rate), 1 / rate);
    for (const hz of [220, 277.2, 329.6]) {
      const levels = [1, 1.7, 2.4, 3.1, 3.8, 4.5].map((s) => tone(out, hz, Math.round(s * RATE), 8820));
      const spread = 20 * Math.log10(Math.max(...levels) / Math.min(...levels));
      if (process.env.SHOW) console.log(rate, hz, levels.map((v) => v.toFixed(3)).join(' '), spread.toFixed(1), 'dB');
      assert.ok(spread < 3, `${hz} Hz treme ${spread.toFixed(1)} dB a ${rate}`);
    }
  }
});

test('tom na mão: de −6 a +6 semitons, cada nota cai no lugar e fica firme', () => {
  for (const semitones of [-6, -3, -2, -1, 1, 2, 3, 6]) {
    const ratio = 2 ** (semitones / 12);
    const out = run(chord(6), ratio);
    for (const hz of [220, 277.2, 329.6]) {
      const levels = [1, 1.7, 2.4, 3.1, 3.8, 4.5].map((s) => tone(out, hz * ratio, Math.round(s * RATE), 8820));
      const spread = 20 * Math.log10(Math.max(...levels) / Math.min(...levels));
      if (process.env.SHOW) console.log(semitones, hz, levels.map((v) => v.toFixed(3)).join(' '), spread.toFixed(1), 'dB');
      assert.ok(Math.min(...levels) > 0.1, `${semitones}: ${hz} Hz sumiu`);
      assert.ok(spread < 4, `${semitones}: ${hz} Hz treme ${spread.toFixed(1)} dB`);
    }
  }
});
