import test from 'node:test';
import assert from 'node:assert/strict';
import { fitsBetween, phasesOf, planTimeline, setToText } from '../js/set-plan.js';
import { planSet } from '../js/set-brain.js';
import { LibraryMeta } from '../js/library-meta.js';
import { copyName } from '../js/set-view.js';
import { formatLong } from '../js/format.js';

const song = (id, bpm, camelot, energy, extra = {}) => ({
  id: `${id}|1|1`, name: id, status: 'ready',
  summary: { bpm, energy, duration: 200 + id.length, mixOutTime: 170, dropTime: 30, key: { camelot, confidenceLabel: 'alta' }, ...extra },
});

test('linha do tempo: soma o que toca até a troca, e a última toca inteira', () => {
  const { items, seconds } = planTimeline([song('a', 126, '8A', 5), song('bb', 126, '8A', 5), song('ccc', 90, '3B', 9)]);
  assert.deepEqual(items.map((i) => i.start), [0, 170, 340]);
  assert.equal(seconds, 340 + 203);
  assert.equal(items[0].match, null);
  assert.equal(items[1].match.label, 'ótima');
  assert.equal(items[1].style.id, 'blend');
  assert.equal(items[2].match.canMix, false);
  assert.ok(!['blend', 'bassSwap', 'filter'].includes(items[2].style.id), 'não sugere mistura com BPM longe');
  assert.deepEqual(planTimeline([]), { items: [], seconds: 0 });
});

test('fases: aquecimento, subida, pico, respiro e fechamento', () => {
  const read = (energies) => phasesOf(energies).map((p) => `${p.label} ${p.count}`);
  assert.deepEqual(read([2, 3, 5, 6, 8, 9, 6, 9, 5, 3]), ['Aquecimento 2', 'Subida 2', 'Pico 2', 'Respiro 1', 'Pico 1', 'Fechamento 2']);
  assert.deepEqual(read([5, 5, 6]), ['Estável 3']);
  assert.deepEqual(read([]), []);
  assert.deepEqual(read([9, 5, 2]), ['Pico 1', 'Fechamento 2']);
});

test('sugestões: cabem dos dois lados, sem repetir as do set nem cópias', () => {
  const [a, b] = [song('a', 126, '8A', 5), song('b', 128, '9A', 6)];
  const pool = [a, b, song('a (1)', 126, '8A', 5), song('boa', 127, '8A', 5), song('longe', 90, '3B', 9), { ...song('x', 126, '8A', 5), status: 'waiting' }];
  const options = fitsBetween(pool, a, b, [a, b]);
  assert.deepEqual(options.map((o) => o.entry.name), ['boa', 'longe']);
  assert.equal(options[0].label, 'ótima');
  assert.equal(options[1].label, 'arriscada');
});

test('montar por tempo: chega perto do pedido e mantém o arco (pico depois da metade)', () => {
  const pool = Array.from({ length: 60 }, (_, i) => song(`m${i}`, 122 + (i % 8), `${(i % 3) + 7}A`, 1 + (i % 10)));
  const order = planSet(pool, { seconds: 3600, secondsOf: () => 170 });
  assert.equal(order.length, 22);
  assert.equal(new Set(order.map((e) => e.id)).size, 22);
  const energies = order.map((e) => e.summary.energy);
  const mean = (list) => list.reduce((x, y) => x + y, 0) / list.length;
  assert.ok(mean(energies.slice(13, 20)) > mean(energies.slice(0, 6)) + 2, energies.join());
  assert.equal(planSet(pool.slice(0, 5), { seconds: 36000, secondsOf: () => 170 }).length, 5);
});

test('sets guardados: ordem, cópia e nome que não repete', async () => {
  const data = {};
  const storage = { getItem: (k) => data[k] ?? null, setItem: (k, v) => { data[k] = v; } };
  const meta = new LibraryMeta(storage);
  const set = meta.createSet(' Festa ', ['b|1|9', 'a|1|9', 'b|1|7']);
  const copy = meta.createSet('Festa 2', [], set.songs);
  meta.updateSet(copy.id, { songs: ['a|1'] });
  await new Promise((resolve) => setTimeout(resolve, 0));
  const again = new LibraryMeta(storage);
  assert.deepEqual(again.sets.map((s) => [s.name, s.songs]), [['Festa', ['b|1', 'a|1']], ['Festa 2', ['a|1']]]);
  again.removeSet(set.id);
  assert.equal(again.set(set.id), null);
  assert.equal(copyName('Festa', ['Festa', 'Festa 2']), 'Festa 3');
  assert.equal(copyName('Festa 2', ['Festa', 'Festa 2']), 'Festa 3');
});

test('texto para mandar: horário, nome e dados', () => {
  assert.match(setToText('Festa', planTimeline([song('a', 126, '8A', 5), song('b', 126, '8A', 6)])),
    /^Festa\n2 músicas, cerca de 6 min\n\n01\. 0:00  a \(126,0 BPM, 8A, energia 5\)\n02\. 2:50  b/);
  assert.equal(formatLong(3900), '1 h 05');
  assert.equal(formatLong(3599), '1 h 00');
});
