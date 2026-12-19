import test from 'node:test';
import assert from 'node:assert/strict';
import { detectKey, toCamelot } from '../js/key-detect.js';
import { noiseTrack, synthKeyTrack, synthTrack } from './synth.mjs';

test('Camelot: tons conhecidos', () => {
  assert.equal(toCamelot(0, false), '8B');   // Dó maior
  assert.equal(toCamelot(9, true), '8A');    // Lá menor
  assert.equal(toCamelot(7, false), '9B');   // Sol maior
  assert.equal(toCamelot(4, true), '9A');    // Mi menor
  assert.equal(toCamelot(11, false), '1B');  // Si maior
  assert.equal(toCamelot(5, false), '7B');   // Fá maior
  assert.equal(toCamelot(2, true), '7A');    // Ré menor
});

// Os 24 tons: maior e menor em cada uma das 12 notas.
const NAMES = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'];
for (let tonic = 0; tonic < 12; tonic++) {
  for (const minor of [false, true]) {
    const expected = toCamelot(tonic, minor);
    test(`tom ${NAMES[tonic]}${minor ? 'm' : ''} = ${expected}`, () => {
      const key = detectKey(synthKeyTrack(tonic, minor, 124, 20));
      console.log(`   ${expected}: achou ${key.camelot}, confiança ${key.confidence.toFixed(2)} ${key.confidenceLabel}`);
      assert.equal(key.camelot, expected);
    });
  }
}

test('ruído e bateria sem notas: confiança baixa', () => {
  for (const buffer of [noiseTrack(20), synthTrack('house', 128, 20), synthTrack('trap', 140, 20)]) {
    const key = detectKey(buffer);
    console.log(`   sem notas: ${key.camelot}, confiança ${key.confidence.toFixed(2)}`);
    assert.equal(key.confidenceLabel, 'baixa');
  }
});
