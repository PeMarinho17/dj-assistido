// Não pode repetir música, faça a pessoa o que fizer. Ver party.mjs.

import test from 'node:test';
import assert from 'node:assert/strict';
import { Party, dice, fakePrint, makeEntry } from './party.mjs';
import { songPrint, printError, SAME_ERROR } from '../js/song-print.js';
import { renderDemo } from '../js/demo-songs.js';

const pick = (list, random) => list[Math.floor(random() * list.length)];
const later = (party, entry, seconds) => { entry.status = 'waiting'; party.library.entries.push(entry); party.pending.push([party.ctx.currentTime + seconds, entry]); };

const ACTIONS = {
  poe: (p, r) => { const song = p.next++; later(p, makeEntry(song, { print: fakePrint(song) }), 4 + r() * 40); },
  // A mesma música de outro site: outro arquivo, outro nome, o mesmo som.
  poeCopia: (p, r) => { const { song } = pick(p.library.entries, r); const copy = p.copies = (p.copies ?? 0) + 1; later(p, makeEntry(song, { copy, print: fakePrint(song, copy), name: `Outro nome ${'x'.repeat(copy)}` }), 4 + r() * 30); },
  tocaNaLista: (p, r) => { const list = p.auto.upcoming(); if (list.length) p.auto.choose(pick(list, r).entry.id); },
  escolheQualquer: (p, r) => p.auto.choose(pick(p.library.entries, r).id),
  trocar: (p) => p.auto.swapNext(),
  filaDaBiblioteca: (p, r) => p.auto.enqueue(pick(p.library.entries, r).id),
  playlist: (p, r) => p.auto.setQueue(p.library.entries.filter((e) => e.status === 'ready' && r() < 0.4).map((e) => e.id)),
  tira: (p) => { const [id] = p.auto.queuedIds; if (id) p.auto.unqueue(id); },
  pula: (p) => p.auto.skip(),
  segura: (p) => p.auto.toggleHold(),
  paraEVolta: (p) => { p.auto.stop(); p.auto.start(); },
  cancelaATroca: (p) => { const { job } = p.performer; if (job?.entered) { job.to.pause(); p.performer.cancel(); } },
  mudaAjuste: (p, r) => pick([() => p.auto.setIntent('up'), () => p.auto.setLength('short'), () => p.auto.setStyle('cut')], r)(),
};

async function night(seed, actions, { songs = 12, steps = 40, newEvery = 3 } = {}) {
  const random = dice(seed);
  const party = new Party(Array.from({ length: songs }, (_, i) => makeEntry(i, { print: fakePrint(i) })));
  Object.assign(party, { next: songs, pending: [] });
  await party.auto.start();
  for (let i = 0; i < steps; i++) {
    await party.run(5 + random() * 50);
    party.pending = party.pending.filter(([at, entry]) => { if (at > party.ctx.currentTime) return true; entry.status = 'ready'; return false; });
    if (newEvery && i % newEvery === 0) ACTIONS.poe(party, random);
    pick(actions, random)(party, random);
  }
  return party;
}

for (const [name, action] of Object.entries(ACTIONS)) {
  test(`festa simulada, nenhuma repetida: ${name}`, async () => {
    for (let seed = 1; seed <= 2; seed++) {
      const party = await night(seed, [action]);
      assert.deepEqual(party.repeats(), [], `festa ${seed}`);
      assert.ok(party.aired.length > 1);
    }
  });
}

test('festa simulada: tudo misturado, nenhuma repetida', async () => {
  for (let seed = 1; seed <= 8; seed++) assert.deepEqual((await night(seed, Object.values(ACTIONS))).repeats(), [], `festa ${seed}`);
});

test('acabaram as novas: não repete sozinho, e a música que chega entra na hora', async () => {
  const party = new Party([0, 1, 2].map((i) => makeEntry(i)));
  await party.auto.start();
  await party.run(900);
  assert.equal(party.aired.length, 3);
  assert.ok(party.auto.enabled && party.auto.endedPending);
  party.library.entries.push(makeEntry(3));
  await party.run(5);
  assert.equal(party.aired.at(-1).entry.song, 3);
});

test('"Pode repetir": só depois do seu toque, e pelas mais antigas', async () => {
  const party = new Party([0, 1, 2, 3].map((i) => makeEntry(i)));
  await party.auto.start();
  await party.run(1200);
  assert.deepEqual(party.repeats(), []);
  party.auto.setRepeatOk(true);
  await party.run(5);
  assert.equal(party.aired.length, 5);
  assert.notEqual(party.aired[4].entry, party.aired[3].entry);
});

test('já tocou: a fila recusa, e aceita se você confirmar', async () => {
  const party = new Party([0, 1, 2, 3, 4, 5].map((i) => makeEntry(i)));
  await party.auto.start();
  await party.run(300);
  const { id } = party.aired[0].entry;
  assert.equal(party.auto.enqueue(id), false);
  assert.deepEqual(party.auto.setQueue([id]), { count: 0, heard: 1 });
  assert.equal(party.auto.enqueue(id, { again: true }), true);
  await party.run(400);
  assert.equal(party.repeats().length, 1);
});

test('fechou e abriu o app: continua sabendo; "Festa nova" zera', async () => {
  const data = {};
  const storage = { getItem: (key) => data[key] ?? null, setItem: (key, value) => { data[key] = value; } };
  const list = () => [0, 1, 2, 3, 4, 5].map((i) => makeEntry(i));
  const first = new Party(list(), { storage });
  await first.auto.start();
  await first.run(300);
  const second = new Party(list(), { storage });
  await second.auto.start();
  await second.run(300);
  const heard = first.aired.map((a) => a.entry.id);
  assert.ok(second.aired.every((a) => !heard.includes(a.entry.id)));
  const third = new Party(list(), { storage });
  third.auto.newParty();
  assert.equal(third.auto.heardCount(), 0);
});

test('digital do som: a mesma com volume, silêncio e chiado diferentes; outra música é outra', () => {
  const buffer = (samples) => ({ sampleRate: 44100, length: samples.length, duration: samples.length / 44100, numberOfChannels: 1, getChannelData: () => samples });
  const [one, two] = [0, 1].map((i) => renderDemo(i).samples);
  const random = dice(3);
  const changed = new Float32Array(one.length + 40000);
  one.forEach((v, i) => { changed[i + 40000] = v * 0.6 + (random() - 0.5) * 0.01; });
  const [a, b, c] = [one, changed, two].map((samples) => songPrint(buffer(samples)));
  assert.ok(printError(a, b) < SAME_ERROR, String(printError(a, b)));
  assert.ok(printError(a, c) > SAME_ERROR, String(printError(a, c)));
});
