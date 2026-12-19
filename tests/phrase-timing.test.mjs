import test from 'node:test';
import assert from 'node:assert/strict';
import { planEntry, FALLBACK_SECONDS } from '../js/phrase-timing.js';

const close = (a, b) => Math.abs(a - b) < 1e-6;
// 120 BPM → 0,5 s por tempo; frase começa no tempo 0.
const grid = { bpm: 120, period: 0.5, firstBeat: 0, phraseOffset: 0, phraseConfidence: 1 };

test('espera a próxima frase de 16 do deck que toca', () => {
  const from = { grid, isPlaying: true, position: 5, rate: 1 };   // tempo 10
  const to = { grid: { ...grid, phraseOffset: 4 } };              // frase dele começa no tempo 4 (2 s)
  const plan = planEntry(from, to, 16, 100);
  assert.ok(close(plan.startTime, 100 + 3));   // tempo 16 = 8 s; faltam 3 s
  assert.ok(close(plan.duration, 8));          // 16 tempos × 0,5 s
  assert.ok(close(plan.toOffset, 2));
  assert.equal(plan.onPhrase, true);
});

test('velocidade +25% encurta a espera e a duração', () => {
  const from = { grid, isPlaying: true, position: 5, rate: 1.25 };
  const plan = planEntry(from, { grid }, 16, 0);
  assert.ok(close(plan.startTime, 3 / 1.25));
  assert.ok(close(plan.duration, 8 / 1.25));
});

test('colado na frase: pula para a seguinte (precisa de tempo para agendar)', () => {
  const from = { grid, isPlaying: true, position: 7.95, rate: 1 };
  const plan = planEntry(from, { grid }, 16, 0);
  assert.ok(close(plan.startTime, 16 - 7.95));
});

test('sem beatgrid: entra já, com 8 s', () => {
  const plan = planEntry({ grid: null, isPlaying: true, position: 3, rate: 1 }, { grid: null }, 16, 10);
  assert.equal(plan.duration, FALLBACK_SECONDS);
  assert.equal(plan.onPhrase, false);
  assert.equal(plan.toOffset, 0);
});
