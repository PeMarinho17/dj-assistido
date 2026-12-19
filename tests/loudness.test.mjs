import test from 'node:test';
import assert from 'node:assert/strict';
import { autoTrimDb, measureLoudnessDb, TARGET_DB } from '../js/loudness.js';

// Waveform falsa: 150 fatias/s, rms normalizado + nível real.
function fakeWaveform(rmsLevel, seconds = 20, quietIntro = 0) {
  const bins = 150 * seconds;
  const rms = new Float32Array(bins).map((_, i) => (i < quietIntro * 150 ? 0.05 : 1));
  return { rms, binsPerSecond: 150, level: rmsLevel };
}

test('mede o volume do corpo da música em dB', () => {
  const db = measureLoudnessDb(fakeWaveform(0.1));
  assert.ok(Math.abs(db - -20) < 0.01, db);
});

test('intro calma não puxa a medida para baixo', () => {
  const db = measureLoudnessDb(fakeWaveform(0.1, 20, 8));
  assert.ok(Math.abs(db - -20) < 0.01, db);
});

test('ganho automático leva ao alvo, com limites', () => {
  assert.equal(autoTrimDb(-20), TARGET_DB + 20);
  assert.equal(autoTrimDb(-40), 6);
  assert.equal(autoTrimDb(0), -9);
  assert.equal(autoTrimDb(null), 0);
});
