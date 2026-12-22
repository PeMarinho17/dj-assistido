import test from 'node:test';
import assert from 'node:assert/strict';
import { autoTrimDb, kWeighting, measureLoudness, TARGET_LUFS } from '../js/loudness.js';

function tone({ amplitude, seconds = 10, hz = 1000, sampleRate = 48000, channels = 2, quietFor = 0 }) {
  const data = new Float32Array(seconds * sampleRate)
    .map((_, i) => (i < quietFor * sampleRate ? 0.01 : 1) * amplitude * Math.sin((2 * Math.PI * hz * i) / sampleRate));
  return { sampleRate, length: data.length, numberOfChannels: channels, getChannelData: () => data };
}
const near = (a, b, tolerance) => assert.ok(Math.abs(a - b) < tolerance, `${a} ≠ ${b}`);

test('filtro K: mesmos números da norma BS.1770 em 48 kHz', () => {
  const [shelf, highpass] = kWeighting(48000);
  near(shelf.b0, 1.53512485958697, 1e-6);
  near(shelf.a2, 0.73248077421585, 1e-6);
  near(highpass.a1, -1.99004745483398, 1e-6);
});

test('tom de 1 kHz estéreo a −20 dBFS mede −20 LUFS', () => {
  near(measureLoudness(tone({ amplitude: 0.1 })), -20, 0.1);
  near(measureLoudness(tone({ amplitude: 0.1, sampleRate: 44100 })), -20, 0.1);
  near(measureLoudness(tone({ amplitude: 0.1, channels: 1 })), -20, 0.1);
});

test('subgrave pesa menos que o médio, como no ouvido', () => {
  assert.ok(measureLoudness(tone({ amplitude: 0.1, hz: 30 })) < -24);
});

test('intro calma não puxa a medida; silêncio dá null', () => {
  near(measureLoudness(tone({ amplitude: 0.1, quietFor: 5 })), -20, 0.2);
  assert.equal(measureLoudness(tone({ amplitude: 0 })), null);
});

test('ganho automático leva ao alvo, com limites', () => {
  assert.equal(autoTrimDb(-14), TARGET_LUFS + 14);
  assert.equal(autoTrimDb(-40), 6);
  assert.equal(autoTrimDb(5), -12);
  assert.equal(autoTrimDb(null), 0);
});
