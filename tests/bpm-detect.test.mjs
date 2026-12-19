// Testes do detector de BPM. Rodar com:  node --test tests/
import test from 'node:test';
import assert from 'node:assert/strict';
import { detectTempo } from '../js/bpm-detect.js';
import { synthTrack, noiseTrack } from './synth.mjs';

const CASES = [
  ['house', 124], ['house', 128], ['trap', 140], ['trap', 150],
  ['mandelao', 130], ['mandelao', 135], ['house', 122.5],
];

for (const [style, bpm] of CASES) {
  test(`${style} a ${bpm} BPM`, () => {
    const result = detectTempo(synthTrack(style, bpm));
    console.log(`   ${style} ${bpm}: detectou ${result.bpm.toFixed(2)} (confiança ${result.confidence.toFixed(2)} ${result.confidenceLabel})`);
    assert.ok(Math.abs(result.bpm - bpm) < 0.1, `esperava ${bpm}, veio ${result.bpm}`);
    assert.notEqual(result.confidenceLabel, 'baixa');
  });
}

test('música longa (4 min) continua precisa', () => {
  const track = synthTrack('mandelao', 130, 240);
  const started = Date.now(); // mede só a análise, não a geração do áudio
  const result = detectTempo(track);
  console.log(`   4 min: detectou ${result.bpm.toFixed(3)} em ${Date.now() - started} ms`);
  assert.ok(Math.abs(result.bpm - 130) < 0.02);
});

test('ruído sem ritmo dá confiança baixa', () => {
  const result = detectTempo(noiseTrack());
  console.log(`   ruído: ${result ? result.bpm.toFixed(2) + ' conf ' + result.confidence.toFixed(2) : 'null'}`);
  assert.ok(!result || result.confidenceLabel === 'baixa');
});

test('primeira batida: house começando em 0 s', () => {
  const result = detectTempo(synthTrack('house', 128));
  const beat = 60 / 128;
  const offset = result.firstBeat % beat;
  const distance = Math.min(offset, beat - offset);
  assert.ok(distance < 0.02, `primeira batida fora: ${result.firstBeat}`);
});
