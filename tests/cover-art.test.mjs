// Testes da leitura de capa: monta arquivos falsos (só os bytes que importam).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { extractCover } from '../js/cover-art.js';

const JPEG = [0xff, 0xd8, 0xff, 0xe0, ...new Array(40).fill(7)];
const PNG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, ...new Array(40).fill(9)];
const ascii = (s) => [...s].map((c) => c.charCodeAt(0));
const be32 = (n) => [(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255];
const be24 = (n) => [(n >>> 16) & 255, (n >>> 8) & 255, n & 255];
const safe = (n) => [(n >> 21) & 127, (n >> 14) & 127, (n >> 7) & 127, n & 127];
const blob = (bytes) => new Blob([new Uint8Array(bytes)]);

function id3(version, frames) {
  const body = frames.flat();
  return [...ascii('ID3'), version, 0, 0, ...safe(body.length + 10), ...body, ...new Array(10).fill(0), ...new Array(200).fill(0xff)];
}
function frame(version, id, body) {
  const size = version === 4 ? safe(body.length) : be32(body.length);
  return [...ascii(id), ...size, 0, 0, ...body];
}

test('MP3 ID3v2.3: acha a capa da frente (descrição em UTF-16)', async () => {
  const other = [0, ...ascii('image/png'), 0, 4, 0, ...PNG]; // tipo 4 = verso
  const front = [1, ...ascii('image/jpeg'), 0, 3, 0xff, 0xfe, 0x41, 0, 0, 0, ...JPEG];
  const file = blob(id3(3, [frame(3, 'TIT2', [0, ...ascii('x')]), frame(3, 'APIC', other), frame(3, 'APIC', front)]));
  const cover = await extractCover(file);
  assert.equal(cover.mime, 'image/jpeg');
  assert.equal(cover.bytes.length, JPEG.length);
});

test('MP3 ID3v2.4 (tamanhos "syncsafe")', async () => {
  const pic = [3, ...ascii('image/png'), 0, 3, ...ascii('capa'), 0, ...PNG];
  const cover = await extractCover(blob(id3(4, [frame(4, 'APIC', pic)])));
  assert.equal(cover.mime, 'image/png');
  assert.equal(cover.bytes.length, PNG.length);
});

test('MP3 ID3v2.2 (quadro PIC)', async () => {
  const pic = [0, ...ascii('JPG'), 3, 0, ...JPEG];
  const file = blob(id3(2, [[...ascii('PIC'), ...be24(pic.length), ...pic]]));
  assert.equal((await extractCover(file)).mime, 'image/jpeg');
});

test('FLAC: bloco PICTURE depois do STREAMINFO', async () => {
  const mime = ascii('image/png');
  const pic = [...be32(3), ...be32(mime.length), ...mime, ...be32(0), ...new Array(16).fill(0), ...be32(PNG.length), ...PNG];
  const file = blob([...ascii('fLaC'), 0, ...be24(34), ...new Array(34).fill(0), 0x86, ...be24(pic.length), ...pic, 0xff, 0xf8]);
  const cover = await extractCover(file);
  assert.equal(cover.mime, 'image/png');
  assert.equal(cover.bytes.length, PNG.length);
});

test('M4A: covr com moov no fim do arquivo', async () => {
  const atom = (type, body) => [...be32(body.length + 8), ...ascii(type), ...body];
  const data = atom('data', [0, 0, 0, 13, 0, 0, 0, 0, ...JPEG]);
  const meta = atom('meta', [0, 0, 0, 0, ...atom('hdlr', new Array(25).fill(0)), ...atom('ilst', atom('covr', data))]);
  const moov = atom('moov', [...atom('mvhd', new Array(20).fill(0)), ...atom('udta', meta)]);
  const file = blob([...atom('ftyp', ascii('M4A isom')), ...atom('mdat', new Array(500).fill(1)), ...moov]);
  const cover = await extractCover(file);
  assert.equal(cover.mime, 'image/jpeg');
  assert.equal(cover.bytes.length, JPEG.length);
});

test('MP3 com "unsynchronisation" (comum em conversores)', async () => {
  const jpeg = [0xff, 0xd8, 0xff, 0xe0, 1, 2, 0xff, 0xe1, ...new Array(30).fill(5)];
  const unsync = (bytes) => bytes.flatMap((b, i) => (b === 0xff && (bytes[i + 1] >= 0xe0 || bytes[i + 1] === 0) ? [b, 0] : [b]));
  // v2.3: a etiqueta inteira embaralhada (flag 0x80 no cabeçalho)
  // (na v2.3 os tamanhos dos quadros são os de antes do embaralhamento)
  const body3 = unsync([...frame(3, 'APIC', [0, ...ascii('image/jpeg'), 0, 3, 0, ...jpeg]), ...new Array(10).fill(0)]);
  const v3 = [...ascii('ID3'), 3, 0, 0x80, ...safe(body3.length), ...body3];
  assert.deepEqual([...(await extractCover(blob(v3))).bytes], jpeg);
  // v2.4: por quadro, com "data length indicator"
  const raw = [0, ...ascii('image/jpeg'), 0, 3, 0, ...jpeg];
  const pic4 = [...safe(raw.length), ...unsync(raw)];
  const f4 = [...ascii('APIC'), ...safe(pic4.length), 0, 0x03, ...pic4];
  const v4 = [...ascii('ID3'), 4, 0, 0, ...safe(f4.length + 10), ...f4, ...new Array(10).fill(0)];
  assert.deepEqual([...(await extractCover(blob(v4))).bytes], jpeg);
});

test('sem capa ou formato desconhecido: null', async () => {
  assert.equal(await extractCover(blob(id3(3, [frame(3, 'TIT2', [0, ...ascii('x')])]))), null);
  assert.equal(await extractCover(blob(ascii('RIFF....WAVEfmt '))), null);
  assert.equal(await extractCover(blob([])), null);
});

test('Visual: separa artista e nome pelo " - "', async () => {
  const { splitArtist } = await import('../js/now-playing-view.js');
  assert.deepEqual(splitArtist('MC Teste, DJ X - Mandelão (Slowed)'), { artist: 'MC Teste, DJ X', title: 'Mandelão (Slowed)' });
  assert.deepEqual(splitArtist('Só o nome'), { artist: '', title: 'Só o nome' });
  assert.deepEqual(splitArtist('A – B - C'), { artist: 'A', title: 'B - C' });
});
