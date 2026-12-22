import test from 'node:test';
import assert from 'node:assert/strict';
import { gradeAttempt } from '../js/trainer.js';
import { gigCheck } from '../js/gig-check.js';
import { CURVES, curveGains } from '../js/crossfader.js';
import { phaseError } from '../js/phase-meter.js';
import { nextSection } from '../js/track-sections.js';

const deck = (position, rate = 1, firstBeat = 0, period = 0.5) => ({ position, rate, isPlaying: true, currentBpm: (60 / period) * rate, grid: { firstBeat, period, phraseOffset: 0 } });

test('treino: igual dá 100 e quem não acerta a velocidade ouve falar do pitch', () => {
  assert.equal(gradeAttempt(0, 0).score, 100);
  assert.match(gradeAttempt(1.5, 0).text, /PITCH/);
  assert.match(gradeAttempt(0.05, 120).text, /NUDGE/);
});

test('encaixe: mede o menor caminho entre as batidas', () => {
  assert.ok(Math.abs(phaseError(deck(10), deck(20))) < 1e-9);
  const error = Math.abs(phaseError(deck(10.02), deck(20)));
  assert.ok(Math.abs(error - 0.02) < 1e-6);
  assert.ok(Math.abs(phaseError(deck(10.48), deck(20))) < 0.021);
});

test('crossfader: nas pontas só um deck toca, em qualquer curva', () => {
  for (const { id } of CURVES) {
    const left = curveGains(id, 0);
    const right = curveGains(id, 1);
    assert.ok(left.a > 0.99 && left.b < 0.001, id);
    assert.ok(right.b > 0.99 && right.a < 0.001, id);
  }
});

test('contagem: acha a próxima parte da música', () => {
  const sections = [{ kind: 'intro', start: 0, end: 16 }, { kind: 'drop', start: 16, end: 48 }];
  const next = nextSection(sections, 10);
  assert.equal(next.kind, 'drop');
  assert.ok(Math.abs(next.seconds - 6) < 1e-9);
  assert.equal(nextSection(sections, 40), null);
});

test('checagem da festa: aponta poucas músicas e BPM incerto', () => {
  const entries = [{ name: 'X', status: 'ready', summary: { duration: 180, loudness: -9, bpmConfidence: 'baixa' } }];
  const items = gigCheck({ entries, audioRunning: true, savedCount: 1, online: false, limiterOn: true, wakeLock: true });
  assert.ok(items.some((i) => i.ok === false && /X/.test(i.text)));
  assert.ok(items.some((i) => i.ok === false && /leve pelo menos/.test(i.text)));
});
