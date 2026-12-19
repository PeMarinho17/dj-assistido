// Encaixe na hora da mistura (js/beat-align.js) e grade no bumbo (js/beat-phase.js),
// com músicas sintéticas.
import test from 'node:test';
import assert from 'node:assert/strict';
import { alignShift } from '../js/beat-align.js';
import { kickAlignedFirstBeat, offbeatCheck } from '../js/beat-phase.js';
import { synthTrack } from './synth.mjs';

const BPM = 128;
const BEAT = 60 / BPM;
const house = synthTrack('house', BPM, 40);
const mandelao = synthTrack('mandelao', BPM, 40);

// "start" da nova = onde ela começa (s da música). Começar num lugar um pouco
// errado = os ataques dela chegam um pouco antes/depois dos da que toca.
function check(other, startOther) {
  return alignShift({ buffer: house, start: 8 * BEAT, rate: 1 }, { buffer: other, start: startOther, rate: 1 }, 16 * BEAT, BEAT);
}

test('encaixe: já encaixada, não mexe', () => {
  assert.deepEqual(check(house, 8 * BEAT), { shift: 0, kind: 'ok' });
});

test('encaixe: uns 20 ms atrasada, ajuste fino', () => {
  const result = check(house, 8 * BEAT - 0.02);
  assert.equal(result.kind, 'fino');
  assert.ok(Math.abs(result.shift - 0.02) < 0.008, `shift ${result.shift}`);
});

test('encaixe: uns 20 ms adiantada, ajuste fino para o outro lado', () => {
  const result = check(house, 8 * BEAT + 0.02);
  assert.ok(Math.abs(result.shift + 0.02) < 0.008, `shift ${result.shift}`);
});

test('encaixe: nunca mexe mais que 1/16 de batida', () => {
  const result = check(house, 8 * BEAT - BEAT / 2);
  assert.ok(Math.abs(result.shift) <= BEAT / 16 + 0.007, `shift ${result.shift}`);
});

test('grade no bumbo: grade em cima do chimbal anda meia batida', () => {
  const wrong = BEAT / 2; // o chimbal do house está no contratempo
  assert.equal(offbeatCheck(house, BEAT, wrong).onHalf, true);
  assert.ok(Math.abs(kickAlignedFirstBeat(house, BEAT, wrong) - BEAT) < 1e-9);
});

test('grade no bumbo: grade certa fica onde está', () => {
  assert.equal(kickAlignedFirstBeat(house, BEAT, 0), 0);
});

test('grade no bumbo: mandelão (bumbo sincopado) na grade certa fica onde está', () => {
  assert.equal(kickAlignedFirstBeat(mandelao, BEAT, 0), 0);
});
