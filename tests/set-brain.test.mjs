import test from 'node:test';
import assert from 'node:assert/strict';
import { arcAt, planSet, rankNext, wantedEnergy } from '../js/set-brain.js';
import { Taste } from '../js/taste.js';

const entry = (id, energy, bpm = 128, camelot = '8A') => ({
  id, status: 'ready', summary: { bpm, energy, key: { camelot, confidenceLabel: 'alta' } },
});

test('rankNext: ordena pela que combina e pula as já tocadas', () => {
  const entries = [entry('ruim', 9, 100, '3B'), entry('boa', 6, 128, '9A'), entry('tocada', 6),
    { id: 'fila', status: 'waiting', summary: null }];
  const ranked = rankNext(entries, { bpm: 128, camelot: '8A', energy: 6 }, new Set(['tocada']));
  assert.deepEqual(ranked.map((r) => r.entry.id), ['boa', 'ruim']);
  assert.equal(rankNext(entries, null, new Set())[0].entry.id, 'boa'); // começa pela menor energia
});

test('arco da noite: aquece, chega ao pico e fecha', () => {
  assert.ok(arcAt(0) < arcAt(0.5) && arcAt(0.5) < arcAt(0.75) && arcAt(1) < arcAt(0.75));
});

test('intenções: manter, subir, descer e limite de 2 níveis', () => {
  const energies = [2, 3, 4, 5, 6, 7, 8, 9];
  assert.equal(wantedEnergy({ intent: 'hold', current: 5, energies, playedCount: 1 }), 0);
  assert.ok(wantedEnergy({ intent: 'up', current: 5, energies, playedCount: 1 }) > 0);
  assert.ok(wantedEnergy({ intent: 'down', current: 5, energies, playedCount: 1 }) < 0);
  assert.equal(wantedEnergy({ intent: 'auto', current: 2, energies, playedCount: 6 }), 2);
});

test('planSet: usa todas uma vez, começa calmo e põe o pico na segunda metade', () => {
  const entries = [9, 3, 7, 5, 8, 4, 6, 2, 10, 5, 6, 7].map((e, i) => entry(`m${i}`, e));
  const order = planSet(entries);
  assert.equal(new Set(order.map((e) => e.id)).size, entries.length);
  const energy = order.map((e) => e.summary.energy);
  assert.equal(energy[0], 2);
  assert.ok(energy.indexOf(10) >= 6, energy.join(' '));
  assert.ok(energy.slice(0, 4).every((e) => e <= 6), energy.join(' '));
});

test('Taste: aprende, tem limite e lembra', () => {
  const store = new Map();
  const storage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v) };
  const taste = new Taste(storage);
  assert.equal(taste.styleWeight('echo'), 1);
  taste.rate('echo', 'a', 'b', true);
  assert.ok(taste.styleWeight('echo') > 1 && taste.styleWeight('echo') < 1.31);
  for (let i = 0; i < 50; i++) taste.rate('brake', 'a', 'c', false);
  assert.ok(taste.styleWeight('brake') >= 0.7);
  const again = new Taste(storage);
  assert.ok(again.pairWeight('a', 'b') > 1);
  assert.equal(again.pairWeight('b', 'a'), 1);
});
