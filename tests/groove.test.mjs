// Batida reta × quebrada, e onde a nova entra em cada caso.
import test from 'node:test';
import assert from 'node:assert/strict';
import { isSteadyBeat } from '../js/groove.js';
import { planStyled } from '../js/transition-planner.js';
import { STYLE_IDS } from '../js/transition-styles.js';

// 120 BPM (tempo = 0,5 s). kicks = passos (0 a 15) com bumbo; intro de 32 s só com voz.
const RETA = [0, 4, 8, 12];
const FUNK = [0, 3, 6, 11, 14];
function song(kicks, { intro = 32, duration = 160 } = {}) {
  const rate = 150;
  const fill = (fn) => Float32Array.from({ length: duration * rate }, (_, i) => fn(i / rate));
  const low = fill((t) => (t >= intro && kicks.includes(Math.floor((t % 2) / 0.125)) && t % 0.125 < 0.07 ? 0.6 : 0.03));
  return {
    grid: { bpm: 120, period: 0.5, firstBeat: 0, phraseOffset: 0 }, duration, rate: 1, position: 10, bpm: 120, currentBpm: 120, trimDb: 0,
    waveform: { binsPerSecond: rate, bands: { low, mid: fill(() => 0.25), high: fill(() => 0.1) } },
  };
}
const summary = (intro = 32) => ({
  energy: 7, duration: 160, dropTime: intro, mixOutTime: 128,
  sections: [{ kind: 'intro', start: 0, end: intro }, { kind: 'drop', start: intro, end: 128 }, { kind: 'outro', start: 128, end: 160 }],
});

test('batida: house é reta, funk é quebrada, sem medida vale o padrão', () => {
  assert.equal(isSteadyBeat(song(RETA)), true);
  assert.equal(isSteadyBeat(song(FUNK)), false);
  assert.equal(isSteadyBeat({ grid: null }), true);
});

test('funk: nenhuma técnica troca em cima do drop; ele chega sozinho depois', () => {
  for (const intro of [4, 8, 16, 32]) {
    for (const forcedStyle of [null, ...STYLE_IDS]) {
      const plan = planStyled(song(FUNK), song(FUNK, { intro }), summary(), summary(intro), 0, { forcedStyle, keyLabel: 'mesmo tom' });
      const where = `${forcedStyle} intro ${intro}s`;
      assert.equal(plan.dropLanding, false, where);
      assert.ok(plan.toOffset >= 0, where);
      const swap = plan.kind === 'cut' ? plan.cutTime : plan.startTime + plan.swapBeat * plan.beatClock;
      const drop = plan.toStartTime + (intro - plan.toOffset) / plan.toRate;
      assert.ok(drop - swap >= 4 * 0.5 - 0.01, `${where}: drop ${drop - swap} s depois da troca`);
      assert.match(plan.describe + plan.label, /./);
    }
  }
});

test('funk: a troca cai no fim da parte cheia da que sai', () => {
  const plan = planStyled(song(FUNK), song(FUNK), summary(), summary(), 0, { forcedStyle: 'bassSwap', keyLabel: 'mesmo tom' });
  assert.equal(plan.outPoint + plan.swapBeat * 0.5, 128);
});

test('house: a troca no drop continua valendo', () => {
  const plan = planStyled(song(RETA), song(RETA), summary(), summary(), 0, { forcedStyle: 'bassSwap', keyLabel: 'mesmo tom' });
  assert.equal(plan.dropLanding, true);
});
