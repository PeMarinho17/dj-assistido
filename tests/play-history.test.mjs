import test from 'node:test';
import assert from 'node:assert/strict';
import { lastSetSummary, librarySummary } from '../js/home-view.js';
import { PlayHistory, splitSets } from '../js/play-history.js';

test('histórico: conta cada música uma vez, sem repetir no vai-e-volta', () => {
  const history = new PlayHistory();
  const a = {}; const b = {}; const c = {};
  assert.equal(history.observe(a, { name: 'A', bpm: 128, key: '8A', via: 'manual' }), true);
  assert.equal(history.observe(a, { name: 'A' }), false);
  assert.equal(history.observe(b, { name: 'B', bpm: 126 }), true);
  assert.equal(history.observe(a, { name: 'A' }), false); // voltou para A
  assert.equal(history.observe(c, { name: 'C' }), true);
  assert.deepEqual(history.entries.map((e) => e.name), ['A', 'B', 'C']);
  const text = history.toText();
  assert.match(text, /A — 128 BPM · 8A · manual/);
  assert.match(text, /B — 126 BPM/);
});

test('histórico: 3 h sem música nova começa outro set', () => {
  const hour = 3600 * 1000;
  const at = new Date(2026, 11, 20, 20).getTime();
  const plays = [0, 1, 2, 7, 8].map((h) => ({ at: at + h * hour, name: `m${h}` }));
  assert.deepEqual(splitSets(plays).map((set) => set.entries.length), [3, 2]);
  assert.equal(lastSetSummary(plays, at + 9 * hour), 'Último: hoje, 2 músicas');
  assert.equal(lastSetSummary([], at), 'Nenhum set ainda');
});

test('Início: resumo da biblioteca', () => {
  const song = (duration, status = 'ready') => ({ status, summary: { duration } });
  assert.equal(librarySummary([]), 'Vazia: adicione suas músicas');
  assert.equal(librarySummary([song(120)]), '1 música, 2 min de som');
  assert.equal(librarySummary([song(3600), song(300)]), '2 músicas, 1 h 05 de som');
  assert.equal(librarySummary([song(60), { status: 'waiting' }]), '2 músicas, analisando 1');
});
