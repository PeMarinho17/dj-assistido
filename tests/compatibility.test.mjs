import test from 'node:test';
import assert from 'node:assert/strict';
import { compatibility, keyMatch, shiftCamelot } from '../js/compatibility.js';

const track = (bpm, camelot, energy = 6, confidenceLabel = 'alta') => ({ bpm, energy, key: { camelot, confidenceLabel } });

test('roda de Camelot', () => {
  assert.equal(keyMatch('8A', '8A').label, 'mesmo tom');
  assert.equal(keyMatch('8A', '8B').label, 'tom relativo');
  assert.equal(keyMatch('8A', '9A').label, 'tom vizinho');
  assert.equal(keyMatch('12A', '1A').label, 'tom vizinho'); // a roda dá a volta
  assert.equal(keyMatch('8A', '3A').label, 'tom choca');
});

test('acelerar 1 semitom = +7 na roda', () => {
  assert.equal(shiftCamelot('8A', 1), '3A');
  assert.equal(shiftCamelot('8A', -1), '1A');
  assert.equal(shiftCamelot('8B', 0.3), '8B'); // menos de meio semitom: mesmo tom
  assert.equal(shiftCamelot('12B', 12), '12B');
});

test('mesmo BPM e tom vizinho = ótima', () => {
  const result = compatibility({ bpm: 128, camelot: '8A', energy: 6 }, track(128, '9A'));
  assert.equal(result.label, 'ótima');
});

test('trap 70 lido contra house 140 combina (metade)', () => {
  const result = compatibility({ bpm: 140, camelot: '8A', energy: 6 }, track(70, '8A'));
  assert.ok(Math.abs(result.rate - 1) < 1e-9);
  assert.equal(result.label, 'ótima');
});

test('BPM longe e tom chocando = arriscada', () => {
  const result = compatibility({ bpm: 128, camelot: '8A', energy: 3 }, track(100, '2B', 9));
  assert.equal(result.label, 'arriscada');
});

test('o tom muda com a velocidade do sync', () => {
  // 120 → 128 = +6,7% ≈ +1,1 semitom: 8A vira 3A, que choca com 8A.
  const result = compatibility({ bpm: 128, camelot: '8A', energy: 6 }, track(120, '8A'));
  assert.equal(result.shiftedKey, '3A');
  assert.equal(result.keyLabel, 'tom choca');
});

test('tom com confiança baixa não pesa', () => {
  const result = compatibility({ bpm: 128, camelot: '8A', energy: 6 }, track(128, '3B', 6, 'baixa'));
  assert.equal(result.keyLabel, 'tom ?');
});
