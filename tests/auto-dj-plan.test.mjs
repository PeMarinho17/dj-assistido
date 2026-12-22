import test from 'node:test';
import assert from 'node:assert/strict';
import { exitTime, snapToPhrase } from '../js/auto-dj-plan.js';

// 120 BPM → 0,5 s por tempo; frase de 16 = 8 s. Frases começam no tempo 0.
const grid120 = { bpm: 120, period: 0.5, firstBeat: 0, phraseOffset: 0, phraseConfidence: 1 };

test('snapToPhrase acha o começo de frase mais perto', () => {
  assert.equal(snapToPhrase(grid120, 95), 96);
  assert.equal(snapToPhrase(grid120, 99.9), 96);
  assert.equal(snapToPhrase(grid120, 100.1), 104);
});

test('exitTime: sai no fim de um drop, não no meio', () => {
  const summary = { duration: 400, mixOutTime: 380, sections: [
    { kind: 'intro', start: 0, end: 32 }, { kind: 'drop', start: 32, end: 96 },
    { kind: 'break', start: 96, end: 128 }, { kind: 'drop', start: 128, end: 208 }, { kind: 'break', start: 208, end: 240 },
  ] };
  assert.equal(exitTime(summary, 0, 'normal'), 208);
  assert.equal(exitTime(summary, 0, 'short'), 96);
  assert.equal(exitTime(summary, 0, 'full'), null);
});

test('exitTime: música curta toca até o final dela', () => {
  assert.equal(exitTime({ duration: 180, mixOutTime: 170, sections: [] }, 0, 'normal'), null);
});

test('exitTime: medley sem partes claras sai no tempo máximo', () => {
  assert.equal(exitTime({ duration: 660, mixOutTime: 640, sections: [] }, 20, 'normal'), 260);
});
