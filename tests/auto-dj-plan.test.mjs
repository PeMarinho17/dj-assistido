import test from 'node:test';
import assert from 'node:assert/strict';
import { chooseNext, snapToPhrase } from '../js/auto-dj-plan.js';

// 120 BPM → 0,5 s por tempo; frase de 16 = 8 s. Frases começam no tempo 0.
const grid120 = { bpm: 120, period: 0.5, firstBeat: 0, phraseOffset: 0, phraseConfidence: 1 };

test('snapToPhrase acha o começo de frase mais perto', () => {
  assert.equal(snapToPhrase(grid120, 95), 96);
  assert.equal(snapToPhrase(grid120, 99.9), 96);
  assert.equal(snapToPhrase(grid120, 100.1), 104);
});

test('chooseNext: ordena pela que combina e pula as já tocadas', () => {
  const entry = (id, bpm, camelot, energy) => ({
    id, status: 'ready', summary: { bpm, energy, key: { camelot, confidenceLabel: 'alta' } },
  });
  const entries = [entry('ruim', 100, '3B', 9), entry('boa', 128, '9A', 6), entry('tocada', 128, '8A', 6),
    { id: 'fila', status: 'waiting', summary: null }];
  const ranked = chooseNext(entries, { bpm: 128, camelot: '8A', energy: 6 }, new Set(['tocada']));
  assert.deepEqual(ranked.map((r) => r.entry.id), ['boa', 'ruim']);
  // Sem referência: começa pela menor energia.
  assert.equal(chooseNext(entries, null, new Set())[0].entry.id, 'boa');
});
