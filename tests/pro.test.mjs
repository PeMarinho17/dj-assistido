import test from 'node:test';
import assert from 'node:assert/strict';
import { padToFx } from '../js/fx-pad.js';
import { FxPresets, presetName } from '../js/fx-presets.js';
import { transitionMark } from '../js/transition-marks.js';
import { setWaveZoom, waveZoom } from '../js/wave-zoom.js';

test('quadro de efeitos: cantos e fora do quadro', () => {
  assert.deepEqual(padToFx(0, 1), { division: 0.25, amount: 0 });
  assert.deepEqual(padToFx(0.99, 0), { division: 4, amount: 1 });
  assert.deepEqual(padToFx(1.4, -0.3), { division: 4, amount: 1 });
  assert.deepEqual(padToFx(-1, 2), { division: 0.25, amount: 0 });
});

test('presets: guardam, voltam depois de fechar o app e ignoram lixo salvo', () => {
  const data = {};
  const storage = { getItem: (k) => data[k] ?? null, setItem: (k, v) => { data[k] = v; } };
  new FxPresets(storage).save(1, { effects: new Set(['echo', 'reverb']), division: 0.5, amount: 0.7 });
  const again = new FxPresets(storage);
  assert.deepEqual(again.slots, [null, { effects: ['echo', 'reverb'], division: 0.5, amount: 0.7 }, null]);
  assert.equal(presetName(again.slots[1]), 'ECO+REVERB ½');
  again.clear(1);
  assert.deepEqual(new FxPresets(storage).slots, [null, null, null]);
  for (const bad of ['nada', '{}', '[{"effects":["laser"],"division":1,"amount":1},{"effects":["echo"],"division":3,"amount":1},7]']) {
    data['dj-fx-presets'] = bad;
    assert.deepEqual(new FxPresets(storage).slots, [null, null, null]);
  }
});

test('zoom das ondas: tem limite e gruda no normal', () => {
  setWaveZoom(99); assert.equal(waveZoom(), 4);
  setWaveZoom(0.01); assert.equal(waveZoom(), 0.4);
  setWaveZoom(1.05); assert.equal(waveZoom(), 1);
});

test('marca da troca: planejada, prevista e no relógio', () => {
  const [a, b] = [{ position: 50, rate: 1 }, { position: 8, rate: 1 }];
  const plan = { musicStart: 60, lengthBeats: 32, period: 0.5, toOffset: 8, toRate: 1.02, startTime: 110, toStartTime: 110, endTime: 126 };
  const idle = { performer: { isRunning: false }, autoTransition: { isRunning: false }, autoDj: { enabled: false }, now: 100 };
  assert.equal(transitionMark(a, idle), null);
  const running = { ...idle, performer: { isRunning: true, current: { plan, from: a, to: b } } };
  assert.deepEqual(transitionMark(a, running), { start: 60, end: 76, kind: 'out' });
  assert.ok(Math.abs(transitionMark(b, running).end - (8 + 16 * 1.02)) < 1e-9);
  const planned = { ...idle, autoDj: { enabled: true, preview: plan, current: a, nextDeck: b } };
  assert.equal(transitionMark(b, planned).kind, 'in');
  // Manual: a que toca chega no ponto em 10 s; a outra espera parada na entrada.
  const manual = { ...idle, autoTransition: { isRunning: true, isWaiting: true, startTime: 110, endTime: 120, decks: { from: a, to: b }, scheduledDeck: b } };
  assert.deepEqual(transitionMark(a, manual), { start: 60, end: 70, kind: 'out' });
  assert.deepEqual(transitionMark(b, manual), { start: 8, end: 18, kind: 'in' });
});
