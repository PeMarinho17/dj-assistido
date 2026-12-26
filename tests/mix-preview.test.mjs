// Prévia da troca: o plano guardado e o "Outro jeito" (o som é testado no navegador).
import test from 'node:test';
import assert from 'node:assert/strict';
import { MixChoice } from '../js/mix-choice.js';
import { movePlan, retimePlan } from '../js/transition-planner.js';

const plan = {
  style: 'blend', kind: 'mix', onPhrase: true, musicStart: 100, startTime: 50, cutTime: 50, toStartTime: 50, endTime: 66, dropTime: 58,
  duration: 16, beatClock: 0.5, fromRate: 1, rate: 1.02, toRate: 1.02, others: ['echo', 'cut', 'roll'],
};

test('plano guardado: a hora anda com a música', () => {
  const now = retimePlan(plan, { position: 90, rate: 1 }, 7);
  assert.deepEqual([now.startTime, now.cutTime, now.dropTime, now.endTime, now.duration], [17, 17, 25, 33, 16]);
});

test('plano guardado: a que sai acelerou, a nova entra acelerada junto', () => {
  const now = retimePlan(plan, { position: 90, rate: 1.25 }, 0);
  assert.equal(now.startTime, 8);
  assert.ok(Math.abs(now.toRate - 1.02 * 1.25) < 1e-9 && now.beatClock === 0.4 && now.endTime === 8 + 16 / 1.25);
  assert.equal(movePlan({ ...plan, kind: 'cut', toRate: 1 }, 0, 1.25).toRate, 1);   // no corte ela entra na velocidade dela
});

test('plano guardado: o ponto passou, não vale mais', () => {
  assert.equal(retimePlan(plan, { position: 99.9, rate: 1 }, 0), null);
});

test('Outro jeito: não repete, pula a que não cabe e recomeça no fim', () => {
  const choice = new MixChoice();
  const all = ['blend', 'echo', 'cut', 'roll'];
  const make = (id) => ({ style: id === 'cut' ? 'echo' : id, others: all.filter((other) => other !== id) });
  const heard = [plan];
  for (let i = 0; i < 4; i++) heard.push(choice.next(heard.at(-1), make));
  assert.deepEqual(heard.map((p) => p.style), ['blend', 'echo', 'roll', 'blend', 'echo']);
  assert.equal(new MixChoice().next({ style: 'fade', others: [] }, make), null);
});
