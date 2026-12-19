import test from 'node:test';
import assert from 'node:assert/strict';
import { chooseNext, planMix, snapToPhrase } from '../js/auto-dj-plan.js';

// 120 BPM → 0,5 s por tempo; frase de 16 = 8 s. Frases começam no tempo 0.
const grid120 = { bpm: 120, period: 0.5, firstBeat: 0, phraseOffset: 0, phraseConfidence: 1 };
const deck = (over) => ({
  grid: grid120, rate: 1, position: 10, duration: 200, currentBpm: 120, bpm: 120, ...over,
});

test('snapToPhrase acha o começo de frase mais perto', () => {
  assert.equal(snapToPhrase(grid120, 95), 96);
  assert.equal(snapToPhrase(grid120, 99.9), 96);
  assert.equal(snapToPhrase(grid120, 100.1), 104);
});

test('mistura: sai no outro e o drop da nova cai no fim da mistura', () => {
  const plan = planMix(deck(), deck({ position: 0 }), { mixOutTime: 150.3 }, { dropTime: 32.1 }, 1000);
  assert.equal(plan.style, 'mistura');
  assert.equal(plan.outPoint, 152);                 // 150,3 → frase em 152 s
  assert.equal(plan.startTime, 1000 + 142);          // faltam 142 s
  assert.equal(plan.beats, 32);
  assert.equal(plan.duration, 16);                   // 32 tempos × 0,5 s
  assert.equal(plan.toOffset, 32 - 16);              // começa 32 tempos antes do drop
  assert.ok(plan.dropLanding);
  // o drop (32 s da música nova) toca exatamente no fim da mistura
  assert.equal(plan.startTime + (32 - plan.toOffset), plan.startTime + plan.duration);
});

test('drop cedo demais: mistura de 16 tempos para ainda casar', () => {
  const plan = planMix(deck(), deck(), { mixOutTime: 150 }, { dropTime: 8 }, 0);
  assert.equal(plan.beats, 16);
  assert.equal(plan.toOffset, 0);
  assert.ok(plan.dropLanding);
});

test('pouca música depois do ponto de saída: 16 tempos', () => {
  const plan = planMix(deck({ duration: 186 }), deck(), { mixOutTime: 176 }, { dropTime: 64 }, 0);
  assert.equal(plan.outPoint, 176);
  assert.equal(plan.beats, 16);
});

test('Pular: entra na próxima frase', () => {
  const plan = planMix(deck({ position: 10 }), deck(), { mixOutTime: 150 }, { dropTime: 64 }, 0, { immediate: true });
  assert.equal(plan.outPoint, 16);
});

test('ponto de saída já passou: próxima frase', () => {
  const plan = planMix(deck({ position: 170 }), deck(), { mixOutTime: 150 }, { dropTime: 64 }, 0);
  assert.equal(plan.outPoint, 176);
});

test('mistura com sync: tempo de relógio usa a velocidade', () => {
  // A música que sai está tocando 2× mais rápido (só para a conta ficar fácil).
  const plan = planMix(deck({ rate: 2, currentBpm: 240 }), deck({ bpm: 120 }), { mixOutTime: 152 }, { dropTime: 64 }, 0);
  assert.equal(plan.startTime, (152 - 10) / 2);
  assert.equal(plan.duration, 8);
});

test('BPM muito diferente: corte rápido no drop, sem mudar a velocidade', () => {
  const plan = planMix(deck({ currentBpm: 128 }), deck({ bpm: 100 }), { mixOutTime: 150 }, { dropTime: 40 }, 0);
  assert.equal(plan.style, 'corte');
  assert.equal(plan.toRate, 1);
  assert.equal(plan.beats, 4);
  assert.equal(plan.toOffset, 40);
});

test('trap 70 contra 140: mistura (metade do tempo conta como sync)', () => {
  const plan = planMix(deck({ currentBpm: 140 }), deck({ bpm: 70 }), { mixOutTime: 150 }, { dropTime: 64 }, 0);
  assert.equal(plan.style, 'mistura');
  assert.equal(plan.toRate, 1);
});

test('chooseNext: ordena pela que combina e pula as já tocadas', () => {
  const entry = (id, bpm, camelot, energy) => ({
    id, status: 'ready', summary: { bpm, energy, key: { camelot, confidenceLabel: 'alta' } },
  });
  const entries = [entry('ruim', 100, '3B', 9), entry('boa', 128, '9A', 6), entry('tocada', 128, '8A', 6),
    { id: 'fila', status: 'waiting', summary: null }];
  const ranked = chooseNext(entries, { bpm: 128, camelot: '8A', energy: 6 }, new Set(['tocada']));
  assert.deepEqual(ranked.map((r) => r.entry.id), ['boa', 'ruim']);
  // Sem referência: começa pela menor energia.
  assert.equal(chooseNext(entries, null, new Set())[0].entry.id, 'boa');
});
