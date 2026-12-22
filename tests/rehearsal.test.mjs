// Ensaio da mistura (js/rehearsal.js) com músicas "desenhadas" em energia por banda.
import test from 'node:test';
import assert from 'node:assert/strict';
import { isBusy, rehearse } from '../js/rehearsal.js';
import { planStyled } from '../js/transition-planner.js';
import { meetingRate } from '../js/tempo-sync.js';

// 120 BPM: frase de 16 = 8 s. gains = força de cada frase (0 a 1).
function song(gains, over = {}) {
  const duration = gains.length * 8;
  const fill = (k) => Float32Array.from({ length: duration * 100 }, (_, i) => gains[Math.floor(i / 800)] * k);
  return {
    grid: { bpm: 120, period: 0.5, firstBeat: 0, phraseOffset: 0 }, duration, rate: 1, position: 0, bpm: 120, currentBpm: 120, trimDb: 0,
    waveform: { binsPerSecond: 100, bands: { low: fill(0.5), mid: fill(0.3), high: fill(0.1) } }, ...over,
  };
}
const mix = { style: 'bassSwap', anchor: 0, swapBeat: 16, lengthBeats: 24, dropLanding: true };

test('ensaio: música que some no meio da mistura tira nota', () => {
  const full = song([1, 1, 1, 1, 1, 1, 1, 1]);
  const dies = song([1, 1, 1, 1, 0.05, 0.05, 0.05, 0.05]);
  const good = rehearse(full, song([1, 1, 1, 1, 1, 1]), { ...mix, outPoint: 32, toOffset: 0 });
  const bad = rehearse(dies, song([1, 1, 1, 1, 1, 1]), { ...mix, outPoint: 32, toOffset: 0 });
  assert.ok(good > 0.6, `boa ${good}`);
  assert.ok(bad < good * 0.6, `ruim ${bad}`);
});

test('planejador: sai antes de a música esvaziar e entra onde a nova tem corpo', () => {
  const from = song([1, 1, 1, 1, 1, 1, 1, 1, 0.05, 0.05, 0.05, 0.05]);
  const to = song([0.03, 0.03, 0.03, 1, 1, 1, 1, 1, 1, 1, 1, 1]);
  const plan = planStyled(from, to, { mixOutTime: 72, energy: 6 }, { dropTime: null, energy: 6 }, 0, { keyLabel: 'mesmo tom' });
  assert.ok(plan.startTime + plan.swapBeat * plan.beatClock <= 64, `troca em ${plan.startTime + plan.swapBeat * 0.5}`);
  assert.ok(plan.toOffset + plan.swapBeat * 0.5 >= 24, `na troca a nova está em ${plan.toOffset + plan.swapBeat * 0.5}`);
});

test('duas músicas cheias ao mesmo tempo: a nova espera atrás', () => {
  assert.equal(isBusy(song([1, 1, 1, 1]), song([1, 1, 1, 1]), 0, 0, 32), true);
  assert.equal(isBusy(song([1, 1, 1, 1]), song([0.2, 0.2, 1, 1]), 0, 0, 32), false);
});

test('encontro no meio: cada uma anda metade', () => {
  const rate = meetingRate(120, 128);
  assert.ok(Math.abs(120 * rate - Math.sqrt(120 * 128)) < 1e-9);
  assert.equal(meetingRate(120, 121), 1);   // diferença pequena: só a nova se ajusta
  assert.equal(meetingRate(120, 150), 1);   // longe demais: não mistura
});
