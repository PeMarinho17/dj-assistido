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
// errado = o bumbo dela chega um pouco antes/depois do da que toca.
function check(other, startOther) {
  return alignShift({ buffer: house, start: 8 * BEAT, period: BEAT, rate: 1 }, { buffer: other, start: startOther, period: BEAT, rate: 1 });
}

test('encaixe: já encaixada, não mexe', () => {
  assert.deepEqual(check(house, 8 * BEAT), { shift: 0, kind: 'ok' });
});

for (const ms of [-40, -20, -5, 5, 20, 40]) {
  test(`encaixe: ${ms} ms fora, acerta com erro menor que 3 ms`, () => {
    const { shift } = check(house, 8 * BEAT - ms / 1000);
    assert.ok(Math.abs(shift - ms / 1000) < 0.003, `shift ${shift}`);
  });
}

test('encaixe: bumbo sincopado do mandelão com o do house', () => {
  const { shift } = check(mandelao, 8 * BEAT - 0.02);
  assert.ok(Math.abs(shift - 0.02) < 0.006, `shift ${shift}`);
});

test('encaixe: música sem bumbo, não inventa', () => {
  const silence = { sampleRate: 44100, duration: 40, length: 44100 * 40, numberOfChannels: 1, getChannelData: () => new Float32Array(44100 * 40) };
  assert.equal(check(silence, 8 * BEAT).kind, 'ok');
});

test('grade no bumbo: grade em cima do chimbal anda meia batida', () => {
  const wrong = BEAT / 2; // o chimbal do house está no contratempo
  assert.equal(offbeatCheck(house, BEAT, wrong).onHalf, true);
  assert.ok(Math.abs(kickAlignedFirstBeat(house, BEAT, wrong) - BEAT) < 0.004);
});

test('grade no bumbo: grade certa fica onde está', () => {
  assert.ok(Math.abs(kickAlignedFirstBeat(house, BEAT, 0)) < 0.004);
});

test('grade no bumbo: mandelão (bumbo sincopado) na grade certa fica onde está', () => {
  assert.ok(Math.abs(kickAlignedFirstBeat(mandelao, BEAT, 0)) < 0.004);
});
