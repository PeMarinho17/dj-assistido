import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { FADE, PIECE, createSplitter, listenTo, piecesInOrder } from '../js/voice-split.js';
import { coverOf, piecesOf } from '../js/voice-maker.js';
import { synthTrack } from './synth.mjs';

const read = (name) => { const b = readFileSync(new URL(`../models/${name}`, import.meta.url)); return b.buffer.slice(b.byteOffset, b.byteOffset + b.length); };
const power = (data) => data.reduce((sum, v) => sum + v * v, 0) / data.length;

test('separar voz: começa pelo trecho que está tocando e não esquece nenhum', () => {
  assert.deepEqual(piecesInOrder(PIECE * 4.5, 0), [0, 1, 2, 3, 4]);
  assert.deepEqual(piecesInOrder(PIECE * 4.5, PIECE * 2.5), [2, 3, 4, 0, 1]);
  assert.deepEqual(piecesInOrder(PIECE * 4.5, PIECE * 99), [4, 0, 1, 2, 3]);
  // Bem na emenda: o pedaço anterior ainda faz falta.
  assert.equal(piecesInOrder(PIECE * 4.5, PIECE * 2)[0], 1);
});

test('separar voz: trecho pronto é o que está em volta da agulha, sem buraco', () => {
  const half = FADE / 2;
  assert.equal(coverOf(new Set([3, 4]), 6, 1, 2.5 * PIECE), null);
  assert.deepEqual(coverOf(new Set([2, 4]), 6, 1, 2.5 * PIECE), { from: 2 * PIECE + half, to: 3 * PIECE - half, done: false });
  assert.deepEqual(coverOf(new Set([4, 2, 3]), 6, 1, 3.5 * PIECE), { from: 2 * PIECE + half, to: 5 * PIECE - half, done: false });
  assert.equal(coverOf(new Set([2]), 6, 1, 2 * PIECE + 1), null);   // na emenda falta o vizinho
  assert.equal(coverOf(new Set([0]), 6, 1, 10).from, 0);
  assert.equal(coverOf(new Set([5]), 6, 1, 5.5 * PIECE).to, Infinity);
});

test('separar voz: para um trecho, só os pedaços que ele usa', () => {
  const song = { sampleRate: 1, length: PIECE * 5.5 };
  assert.deepEqual(piecesOf(song, 2.2 * PIECE, 2.8 * PIECE), [2]);
  assert.deepEqual(piecesOf(song, 2 * PIECE, 3 * PIECE), [1, 2, 3]);
  assert.deepEqual(piecesOf(song, 0, 0.5 * PIECE), [0]);
  assert.deepEqual(piecesOf(song, 5 * PIECE, 99 * PIECE), [4, 5]);
  // Pedidos os pedaços, o trecho fica coberto de ponta a ponta.
  const cover = coverOf(new Set(piecesOf(song, 2 * PIECE, 3 * PIECE)), 6, 1, 2 * PIECE);
  assert.ok(cover.from <= 2 * PIECE && cover.to >= 3 * PIECE);
});

test('separar voz: batida sem voz dá quase silêncio; som parecido com canto passa bem mais', async () => {
  const splitter = await createSplitter(read('voz2.wasm'), read('voz2.bin'));
  const drums = synthTrack('house', 126, 14).getChannelData(0);
  const heard = listenTo(drums, 0);
  const { start, left, right } = splitter.piece(0, heard, heard);
  assert.equal(start, -FADE / 2);
  assert.equal(left.length, PIECE + FADE);
  assert.ok(left.every(Number.isFinite) && right.every(Number.isFinite));
  assert.ok(power(left) < power(drums) * 0.002, `sobrou ${power(left) / power(drums)}`);

  // "Voz" de mentira (vogal com vibrato e sílabas), só no lado esquerdo: não pode aparecer no direito.
  const sing = new Float32Array(44100 * 8);
  let phase = 0;
  for (let i = 0; i < sing.length; i++) {
    const t = i / 44100;
    phase += 2 * Math.PI * (220 * 2 ** (Math.floor(t * 2) % 5 / 12) * (1 + 0.012 * Math.sin(2 * Math.PI * 5.5 * t))) / 44100;
    const syllable = Math.min(1, 12 * (t * 3 % 1)) * Math.max(0, 1 - (t * 3 % 1)) ** 0.5;
    for (let h = 1; h < 18; h++) { const f = h * 220; sing[i] += 0.06 * syllable * Math.sin(h * phase) * (Math.exp(-(((f - 700) / 300) ** 2)) + 0.7 * Math.exp(-(((f - 1200) / 300) ** 2)) + 0.25); }
  }
  const voice = splitter.piece(0, listenTo(sing, 0), new Float32Array(heard.length));
  assert.ok(power(voice.left) > power(sing) * 0.03, `passou só ${power(voice.left) / power(sing)}`);
  assert.ok(power(voice.right) < power(voice.left) * 0.05, 'os lados se misturaram');

  const nothing = splitter.piece(0, new Float32Array(heard.length), new Float32Array(heard.length));
  assert.equal(power(nothing.left), 0);
});
