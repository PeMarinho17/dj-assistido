import test from 'node:test';
import assert from 'node:assert/strict';
import { NightMemory, playable } from '../js/night-memory.js';
import { isSameSong, plainTitle, songIdentity } from '../js/same-song.js';
import { planSet } from '../js/set-brain.js';

const song = (name, extra = {}, id = name) => ({
  id, name, status: 'ready', summary: { duration: 180 + name.length * 7.7, bpm: 128, energy: 6, key: { camelot: '8A', confidenceLabel: 'alta' }, ...extra },
});
const same = (a, b) => isSameSong(songIdentity(a), songIdentity(b));
const fakeStorage = () => { const data = {}; return { getItem: (k) => data[k] ?? null, setItem: (k, v) => { data[k] = v; } }; };

test('mesma música: cópia, clipe oficial, acento e maiúscula não enganam', () => {
  assert.equal(plainTitle('VEGANA [Clipe Oficial] (1)'), 'vegana');
  assert.ok(same(song('Coração'), song('CORACAO (2)')));
  assert.ok(same(song('Sereia', { duration: 151.02 }), song('audio_9931', { duration: 151.1 })));
});

test('mesma música: continuação, remix e música parecida são outras', () => {
  assert.ok(!same(song('Lets Go'), song('Lets Go 3')));
  assert.ok(!same(song('Vegana', { duration: 150 }), song('Vegana (DJ Arana Remix)', { duration: 190 })));
  assert.ok(!same(song('Uma', { duration: 150 }), song('Outra', { duration: 152 })));
});

test('Auto DJ: não repete enquanto houver música nova; depois voltam as mais antigas', () => {
  const list = [...'ABCDEFGH'].map((name, i) => song(name, { duration: 100 + i * 9 }));
  list.push(song('A (1)', { duration: 100 }), song('C', { duration: 118 }, 'c-de-novo'));   // duas cópias
  const memory = new NightMemory(fakeStorage());
  const order = [];
  let current = null;
  for (let i = 0; i < 80; i++) {
    const { entries, repeating } = playable(list, memory, current);
    assert.equal(repeating, i >= 8);
    current = entries[(i * 7) % entries.length];   // escolha qualquer: a regra vale sempre
    memory.mark(current);
    order.push(plainTitle(current.name));
  }
  assert.equal(new Set(order.slice(0, 8)).size, 8);
  order.forEach((name, i) => assert.ok(!order.slice(Math.max(0, i - 3), i).includes(name), `${name} voltou cedo: ${order.slice(0, i + 1)}`));
});

test('Auto DJ: com 2 músicas alterna; só com cópias, toca a cópia em vez de parar', () => {
  const [a, b, copy] = [song('A'), song('Bem outra'), song('A (1)')];
  const memory = new NightMemory(fakeStorage());
  memory.mark(b); memory.mark(a);
  assert.deepEqual(playable([a, b], memory, a).entries, [b]);
  assert.deepEqual(playable([a, copy], memory, a).entries, [copy]);
});

test('memória da noite: sobrevive a fechar o app e esquece depois de 8 horas', () => {
  const storage = fakeStorage();
  let clock = 0;
  new NightMemory(storage, () => clock).mark(song('A'));
  clock = 60 * 60 * 1000;
  assert.ok(new NightMemory(storage, () => clock).has(song('A')));
  clock = 9 * 60 * 60 * 1000;
  assert.ok(!new NightMemory(storage, () => clock).has(song('A')));
});

test('ordem do set: cópia da mesma música não entra duas vezes', () => {
  const order = planSet([song('A'), song('A (1)'), song('Bem outra')]).map((e) => plainTitle(e.name));
  assert.deepEqual([...order].sort(), ['a', 'bem outra']);
});
