import test from 'node:test';
import assert from 'node:assert/strict';
import { PlayHistory } from '../js/play-history.js';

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
