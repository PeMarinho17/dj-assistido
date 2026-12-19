import test from 'node:test';
import assert from 'node:assert/strict';
import { eqDbFromSlider, sliderFromEqDb, filterFrequencies, KILL_DB } from '../js/channel-strip.js';
import { planTransitionFx, fxStateAt } from '../js/transition-fx.js';

const close = (a, b, tolerance = 1e-6) => Math.abs(a - b) < tolerance;

test('slider do EQ: meio = 0 dB, esquerda = kill, direita = +6', () => {
  assert.equal(eqDbFromSlider(0), 0);
  assert.equal(eqDbFromSlider(-1), KILL_DB);
  assert.equal(eqDbFromSlider(1), 6);
  assert.ok(close(sliderFromEqDb(eqDbFromSlider(-0.4)), -0.4));
  assert.ok(close(sliderFromEqDb(eqDbFromSlider(0.7)), 0.7));
});

test('filtro: meio desligado, esquerda abafa, direita afina', () => {
  assert.deepEqual(filterFrequencies(0), { lowpassHz: 20000, highpassHz: 10 });
  assert.deepEqual(filterFrequencies(0.02), { lowpassHz: 20000, highpassHz: 10 }); // zona morta
  assert.ok(close(filterFrequencies(-1).lowpassHz, 200, 1e-3));
  assert.ok(close(filterFrequencies(1).highpassHz, 5000, 1e-3));
  // exponencial: metade do caminho = média geométrica (20 Hz × 5 kHz → ~316 Hz)
  assert.ok(close(filterFrequencies(0.5).highpassHz, Math.sqrt(20 * 5000), 1e-3));
});

test('bass swap: antes do meio, só a que sai tem grave; depois, o contrário', () => {
  const plan = planTransitionFx(10, 8, -3);       // começa em 10 s, dura 8 s; DJ tinha grave em −3 dB
  assert.equal(plan.swapTime, 14);
  assert.deepEqual(fxStateAt(plan, 12), { fromLow: -3, toLow: KILL_DB, fromFilter: 0 });
  const after = fxStateAt(plan, 16);              // metade da 2ª parte
  assert.equal(after.fromLow, KILL_DB);
  assert.equal(after.toLow, 0);
  assert.ok(close(after.fromFilter, 0.3));
  assert.ok(close(fxStateAt(plan, 99).fromFilter, 0.6)); // não passa do fim
});
