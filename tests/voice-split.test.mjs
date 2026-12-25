import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { FADE, PIECE, createSplitter, listenTo, piecesInOrder } from '../js/voice-split.js';
import { coveredBy } from '../js/voice-maker.js';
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

test('separar voz: pedaços fora de ordem só contam até o primeiro buraco', () => {
  const order = [2, 3, 4, 0, 1];
  assert.equal(coveredBy(new Set([3, 4]), order, 1), null);
  assert.deepEqual(coveredBy(new Set([2, 4]), order, 1), { from: 2 * PIECE + FADE / 2, to: 3 * PIECE - FADE / 2 });
  assert.deepEqual(coveredBy(new Set([4, 2, 3]), order, 1), { from: 2 * PIECE + FADE / 2, to: 5 * PIECE - FADE / 2 });
  assert.equal(coveredBy(new Set([0]), [0, 1], 1).from, 0);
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
