import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { PIECE, createSplitter, piecesInOrder } from '../js/voice-split.js';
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

test('separar voz: batida sem voz dá quase silêncio; som parecido com canto passa bem mais', async () => {
  const splitter = await createSplitter(read('voz.wasm'), read('voz.bin'));
  const drums = synthTrack('house', 126, 14).getChannelData(0);
  const { start, data } = splitter.piece(0, drums, drums);
  assert.equal(start, -512);
  assert.equal(data.length, PIECE + 1024);
  assert.ok(data.every(Number.isFinite));
  assert.ok(power(data) < power(drums) * 0.001, `sobrou ${power(data) / power(drums)}`);

  // "Voz" de mentira (vogal com vibrato e sílabas). A rede não cai de todo, mas
  // deixa passar milhares de vezes mais do que da batida.
  const sing = new Float32Array(44100 * 12);
  let phase = 0;
  for (let i = 0; i < sing.length; i++) {
    const t = i / 44100;
    phase += 2 * Math.PI * (220 * 2 ** (Math.floor(t * 2) % 5 / 12) * (1 + 0.012 * Math.sin(2 * Math.PI * 5.5 * t))) / 44100;
    const syllable = Math.min(1, 12 * (t * 3 % 1)) * Math.max(0, 1 - (t * 3 % 1)) ** 0.5;
    for (let h = 1; h < 18; h++) { const f = h * 220; sing[i] += 0.06 * syllable * Math.sin(h * phase) * (Math.exp(-(((f - 700) / 300) ** 2)) + 0.7 * Math.exp(-(((f - 1200) / 300) ** 2)) + 0.25); }
  }
  const voice = splitter.piece(0, sing, sing).data;
  assert.ok(power(voice) > power(sing) * 0.03, `passou só ${power(voice) / power(sing)}`);
});
