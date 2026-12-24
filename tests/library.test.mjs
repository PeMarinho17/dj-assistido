import test from 'node:test';
import assert from 'node:assert/strict';
import { LibraryMeta, songKey } from '../js/library-meta.js';
import { artistOf, countFilters, findDuplicates, matchesSearch, noFilters, passes } from '../js/library-filter.js';
import { readTags } from '../js/song-tags.js';

const memory = () => { const data = {}; return { data, getItem: (k) => data[k] ?? null, setItem: (k, v) => { data[k] = v; } }; };
const saved = () => new Promise((resolve) => setTimeout(resolve, 0));
const DAY = 86400000;
const song = (id, name, summary = null, tags = {}) => ({ id, name, summary, tags, status: summary ? 'ready' : 'waiting' });

test('dados: sobrevivem a reabrir e ao iPhone mudar a data do arquivo', async () => {
  const storage = memory();
  const meta = new LibraryMeta(storage, () => 1000);
  meta.added('a|b.mp3|10|1');                     // nome de arquivo com "|"
  meta.update('a|b.mp3|10|1', { favorite: true, title: 'Baile' });
  meta.played('a|b.mp3|10|1');
  const list = meta.createList(' Festa ', { ids: ['a|b.mp3|10|1'] });
  await saved();
  const again = new LibraryMeta(storage);
  assert.equal(songKey('a|b.mp3|10|1'), 'a|b.mp3|10');
  assert.deepEqual(again.song('a|b.mp3|10|999'), { plays: 1, addedAt: 1000, favorite: true, title: 'Baile', lastPlay: 1000 });
  assert.equal(again.list(list.id).name, 'Festa');
  assert.ok(again.isInList(list.id, 'a|b.mp3|10|5'));
  for (const bad of ['nada', '[]', '{"songs":3,"lists":[{"id":1},7,null]}']) {
    storage.data['dj-library-meta'] = bad;
    assert.deepEqual(new LibraryMeta(storage).lists, []);
  }
});

test('playlists e etiquetas: sem repetir, tirar e apagar', () => {
  const meta = new LibraryMeta(memory());
  const [a, b] = ['a|1|1', 'b|1|1'];
  const list = meta.createList('X', { ids: [a, a] });
  meta.setInList(list.id, [a, b], true);
  assert.deepEqual(meta.list(list.id).songs, ['a|1', 'b|1']);
  meta.setInList(list.id, [a], false);
  assert.deepEqual(meta.list(list.id).songs, ['b|1']);
  assert.notEqual(meta.createList('Y').id, list.id);
  meta.removeList(list.id);
  assert.equal(meta.list(list.id), null);
  assert.notEqual(meta.createList('Z').id, meta.lists[0].id);
  meta.setTag(a, 'Pico', true); meta.setTag(a, 'pico', true); meta.setTag(b, ' ', true);
  assert.deepEqual(meta.allTags([a, b]), ['pico']);
  meta.setTag(a, 'PICO', false);
  assert.deepEqual(meta.tagsOf(a), []);
});

test('filtros: dentro do grupo soma, entre grupos restringe', () => {
  const entry = song('a', 'A', { bpm: 130, energy: 6 });
  const info = { meta: { plays: 0, addedAt: 0, tags: ['funk'] }, heardToday: false, now: 30 * DAY };
  const with_ = (patch) => passes(entry, info, { ...noFilters(), ...patch });
  assert.ok(with_({}));
  assert.ok(with_({ energy: ['low', 'mid'], bpm: ['130-150'], tags: ['funk', 'pico'] }));
  assert.ok(!with_({ energy: ['mid'], bpm: ['120-130'] }));
  assert.ok(with_({ use: ['never'] }) && !with_({ use: ['new'] }));
  assert.ok(!passes(song('b', 'B'), info, { ...noFilters(), energy: ['low'] }), 'sem análise não entra em filtro de energia');
  assert.equal(countFilters({ ...noFilters(), energy: ['low', 'mid'], tags: ['x'] }), 3);
});

test('busca: sem acento, em qualquer ordem, por artista do arquivo, tom e BPM', () => {
  const entry = song('a', 'Vibração', { bpm: 128.04, key: { camelot: '8A' } }, { artist: 'MC João', genre: 'Funk' });
  const found = (query) => matchesSearch(entry, { tags: ['pico'] }, query);
  for (const query of ['', 'vibracao', 'joao vibra', '8a', '128 funk', 'PICO']) assert.ok(found(query), query);
  for (const query of ['12', '18a', 'joao samba']) assert.ok(!found(query), query);
  assert.equal(artistOf(entry), 'MC João');
  assert.equal(artistOf(song('b', 'Anitta - Boys', null, { artist: 'Outro' })), 'Anitta');
});

test('repetidas: junta as cópias e deixa as outras em paz', () => {
  const groups = findDuplicates([song('1', 'Vegana'), song('2', 'Outra'), song('3', 'VEGANA (1)'), song('4', 'Vegana [Clipe Oficial]')]);
  assert.deepEqual([...groups.keys()].sort(), ['1', '3', '4']);
  assert.equal(new Set(groups.values()).size, 1);
});

// --- Etiquetas dentro do arquivo ---
const ascii = (s) => [...s].map((c) => c.charCodeAt(0));
const be32 = (n) => [(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255];
const le32 = (n) => be32(n).reverse();
const safe = (n) => [(n >> 21) & 127, (n >> 14) & 127, (n >> 7) & 127, n & 127];
const utf8 = (s) => [...new TextEncoder().encode(s)];
const utf16 = (s) => [0xff, 0xfe, ...ascii(s).flatMap((c) => [c & 255, c >> 8])];
const blob = (bytes) => new Blob([new Uint8Array(bytes)]);
const frame = (version, id, body) => [...ascii(id), ...(version === 4 ? safe : be32)(body.length), 0, 0, ...body];
const id3 = (version, frames) => { const body = [...frames.flat(), ...new Array(10).fill(0)]; return blob([...ascii('ID3'), version, 0, 0, ...safe(body.length), ...body, 255, 255]); };
const atom = (name, body) => [...be32(body.length + 8), ...ascii(name), ...body];

test('MP3: textos em UTF-16, Latin-1 e UTF-8; gênero antigo em número não vira texto', async () => {
  assert.deepEqual(await readTags(id3(3, [frame(3, 'TIT2', [1, ...utf16('Ação')]), frame(3, 'TPE1', [0, ...ascii('João'), 0]), frame(3, 'TCON', [0, ...ascii('(17)')])])),
    { title: 'Ação', artist: 'João' });
  assert.deepEqual(await readTags(id3(4, [frame(4, 'TPE1', [3, ...utf8('Zé\0Ana')]), frame(4, 'TCON', [3, ...utf8('Funk')]), frame(4, 'TALB', [3, ...utf8('Disco')])])),
    { artist: 'Zé, Ana', genre: 'Funk', album: 'Disco' });
});

test('M4A e FLAC: artista e título; arquivo sem nada ou cortado não quebra', async () => {
  const data = (s) => atom('data', [0, 0, 0, 1, 0, 0, 0, 0, ...utf8(s)]);
  const ilst = atom('ilst', [...atom('\u00a9ART', data('Marília')), ...atom('\u00a9nam', data('Supera'))]);
  const m4a = [...atom('ftyp', ascii('M4A ')), ...atom('mdat', new Array(50).fill(3)), ...atom('moov', atom('udta', atom('meta', [0, 0, 0, 0, ...ilst])))];
  assert.deepEqual(await readTags(blob(m4a)), { artist: 'Marília', title: 'Supera' });
  const comment = (s) => { const b = utf8(s); return [...le32(b.length), ...b]; };
  const vorbis = [...comment('lib'), ...le32(2), ...comment('Artist=Alok'), ...comment('TITLE=Hear = Me')];
  const flac = [...ascii('fLaC'), 0, 0, 0, 4, 1, 2, 3, 4, 0x84, 0, 0, vorbis.length, ...vorbis];
  assert.deepEqual(await readTags(blob(flac)), { artist: 'Alok', title: 'Hear = Me' });
  for (const bytes of [ascii('RIFFxxxxWAVE'), ascii('ID3'), flac.slice(0, 20), m4a.slice(0, 90)]) await readTags(blob(bytes));
});
