import test from 'node:test';
import assert from 'node:assert/strict';
import { detectTempo } from '../js/bpm-detect.js';
import { computeWaveform } from '../js/waveform-data.js';
import {
  createBeatgrid, nextPhraseStart, firstPhraseStart, beatsUntilPhrase, withPhraseStartAt, beatTime,
} from '../js/beatgrid.js';
import { synthStructuredTrack } from './synth.mjs';

function analyze(buffer) {
  return createBeatgrid(detectTempo(buffer), computeWaveform(buffer), buffer.duration);
}

for (const [bpm, pickupBeats] of [[128, 0], [130, 3], [124, 8], [140, 21]]) {
  test(`frase de 32 achada: ${bpm} BPM, ${pickupBeats} tempos antes`, () => {
    const grid = analyze(synthStructuredTrack(bpm, { pickupBeats }));
    console.log(`   ${bpm}/${pickupBeats}: offset ${grid.phraseOffset}, confiança ${grid.phraseConfidence.toFixed(2)}`);
    assert.equal(grid.phraseOffset, pickupBeats % 32);
    // primeira frase de 32 cai no tempo "pickupBeats"
    const expected = pickupBeats * 60 / bpm;
    assert.ok(Math.abs(firstPhraseStart(grid, 32) - expected) < 0.02);
  });
}

// Grade "de mão" para testar as contas sem áudio: 120 BPM → 0,5 s por tempo.
const grid = { bpm: 120, period: 0.5, firstBeat: 0.1, phraseOffset: 3, phraseConfidence: 1 };

test('nextPhraseStart acha a próxima frase', () => {
  assert.equal(nextPhraseStart(grid, 0, 16), beatTime(grid, 3));    // 1,6 s
  assert.equal(nextPhraseStart(grid, 1.6, 16), beatTime(grid, 3));  // exatamente nela
  assert.equal(nextPhraseStart(grid, 1.61, 16), beatTime(grid, 19));
  assert.equal(nextPhraseStart(grid, 1.61, 32), beatTime(grid, 35));
});

test('beatsUntilPhrase conta para trás', () => {
  assert.equal(beatsUntilPhrase(grid, beatTime(grid, 3), 16), 16);  // no tempo 1
  assert.equal(beatsUntilPhrase(grid, beatTime(grid, 4), 16), 15);
  assert.equal(beatsUntilPhrase(grid, beatTime(grid, 18) + 0.2, 16), 1);
});

test('1 AQUI: a batida mais perto vira começo de frase', () => {
  const fixed = withPhraseStartAt(grid, beatTime(grid, 10) + 0.1);
  assert.equal(fixed.phraseOffset, 10);
  assert.equal(nextPhraseStart(fixed, 0, 16), beatTime(fixed, 10));
});
