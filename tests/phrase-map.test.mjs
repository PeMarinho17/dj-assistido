import test from 'node:test';
import assert from 'node:assert/strict';
import { bassAt, beatsUntilBass, buildPhraseMap, isQuietAt, liveExit } from '../js/phrase-map.js';

// 120 BPM: frase de 16 = 8 s. Grave entra na 3ª frase (16 s).
const grid = { bpm: 120, period: 0.5, firstBeat: 0, phraseOffset: 0 };
const bins = 100 * 48;
const low = new Float32Array(bins).map((_, i) => (i >= 1600 ? 0.8 : 0.05));
const waveform = { binsPerSecond: 100, low, rms: new Float32Array(bins).fill(0.5), level: 1 };

test('mapa: uma medida por frase, relativa às mais fortes', () => {
  const map = buildPhraseMap(grid, waveform, 48);
  assert.equal(map.bass.length, 6);
  assert.ok(bassAt(map, 4) < 0.1);
  assert.equal(bassAt(map, 20), 1);
  assert.equal(bassAt(map, 999), 1); // depois do fim: última frase
  assert.equal(bassAt(null, 4), null);
});

test('em quantos tempos o grave entra', () => {
  const map = buildPhraseMap(grid, waveform, 48);
  assert.equal(beatsUntilBass(map, 0, 32), 32);
  assert.equal(beatsUntilBass(map, 8, 32), 16);
  assert.equal(beatsUntilBass(map, 0, 16), null);
});

test('liveExit: recua até um ponto em que a música ainda está viva', () => {
  // frases de 8 s: 4 calmas no fim (−30 dB)
  const level = [-20, -8, -8, -8, -8, -8, -30, -30];
  const map = { start: 0, phraseSeconds: 8, bass: [], level, tail: level };
  assert.equal(liveExit(map, 56, 0, 0), 48);   // corte: no fim da última frase cheia
  assert.equal(liveExit(map, 48, 32, 0), 32);  // mistura de 32: precisa de 2 frases vivas
  assert.equal(liveExit(map, 48, 32, 40), 48); // não dá para voltar no tempo
  assert.equal(liveExit(map, 24, 0, 0), 24);   // já estava bom
  assert.equal(isQuietAt(map, 0), true);
  assert.equal(isQuietAt(map, 20), false);
});
