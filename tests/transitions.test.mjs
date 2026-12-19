import test from 'node:test';
import assert from 'node:assert/strict';
import { rankStyles, STYLES, STYLE_IDS } from '../js/transition-styles.js';
import { planStyled } from '../js/transition-planner.js';
import { KILL_DB } from '../js/channel-strip.js';

// 120 BPM → 0,5 s por tempo; frases começam no tempo 0.
const grid120 = { bpm: 120, period: 0.5, firstBeat: 0, phraseOffset: 0, phraseConfidence: 1 };
const deck = (over) => ({ grid: grid120, rate: 1, position: 10, duration: 200, currentBpm: 120, bpm: 120, ...over });
const ctxBase = { gap: 0, hasGrids: true, keyLabel: 'tom vizinho', energyDelta: 0, hasDrop: true, outroBeats: 48, introBeats: 64 };
const best = (ctx, history) => rankStyles({ ...ctxBase, ...ctx }, history)[0].id;

test('mesmo BPM, tom combinando: mistura longa', () => {
  assert.equal(best({}), 'blend');
});

test('tons chocando: filtro cruzado', () => {
  assert.equal(best({ keyLabel: 'tom choca' }), 'filter');
});

test('BPM muito diferente: eco (e nunca uma mistura)', () => {
  const ranking = rankStyles({ ...ctxBase, gap: 0.2 });
  assert.equal(ranking[0].id, 'echo');
  for (const id of ['blend', 'bassSwap', 'filter']) assert.equal(ranking.find((r) => r.id === id).possible, false);
});

test('energia subindo: loop roll', () => {
  assert.equal(best({ energyDelta: 2, keyLabel: 'tom choca', gap: 0.2 }, ['echo']), 'roll');
});

test('energia despencando: reverb', () => {
  assert.equal(best({ energyDelta: -3, gap: 0.2 }, ['echo']), 'reverb');
});

test('variedade: não repete a mesma técnica seguida', () => {
  const first = best({});
  const second = best({}, [first]);
  assert.notEqual(first, second);
});

test('todas as receitas: valores dentro dos limites, do começo ao fim', () => {
  const base = { low: 0, mid: 0, high: 0, filter: 0 };
  for (const id of [...STYLE_IDS, 'fade']) {
    const style = STYLES[id];
    const p = { lengthBeats: style.kind === 'cut' ? style.anchor + style.tail : 32, anchor: style.anchor ?? 0 };
    for (let b = 0; b <= p.lengthBeats; b += 0.25) {
      const s = style.state(b, p, base);
      assert.ok(s.xf >= 0 && s.xf <= 1, `${id} xf`);
      for (const side of ['from', 'to']) {
        for (const band of ['low', 'mid', 'high']) assert.ok(s[side][band] >= KILL_DB && s[side][band] <= 6, `${id} ${side}.${band}`);
        assert.ok(s[side].filter >= -1 && s[side].filter <= 1, `${id} ${side}.filter`);
      }
    }
    const end = style.state(p.lengthBeats, p, base);
    assert.equal(end.xf, 1, `${id} termina só na nova`);
    assert.equal(end.to.low, 0, `${id} termina com o grave da nova`);
  }
});

test('mistura longa: agudos, depois médios, depois graves', () => {
  const s = (b) => STYLES.blend.state(b, { lengthBeats: 32 }, { low: 0, mid: 0, high: 0, filter: 0 });
  assert.equal(s(8).to.high, 0);         // 1/4: agudos da nova já entraram
  assert.equal(s(8).to.mid, KILL_DB);    //      médios ainda não
  assert.equal(s(16).to.mid, 0);         // 1/2: médios entraram
  assert.equal(s(20).to.low, KILL_DB);   //      grave ainda não
  assert.equal(s(24.1).to.low, 0);       // 3/4: troca de grave
  assert.equal(s(24.1).from.low, KILL_DB);
});

test('nos cortes, a que sai está inteira até o 1 e some no 1', () => {
  for (const id of ['echo', 'roll', 'brake', 'cut']) {
    const style = STYLES[id];
    const p = { lengthBeats: style.anchor + style.tail, anchor: style.anchor };
    const base = { low: 0, mid: 0, high: 0, filter: 0 };
    assert.equal(style.state(style.anchor - 0.1, p, base).xf, 0, `${id} antes do 1`);
    assert.equal(style.state(style.anchor + 0.1, p, base).xf, 1, `${id} depois do 1`);
  }
});

test('planejador, mistura: começa no outro e o drop cai no fim', () => {
  const plan = planStyled(deck(), deck({ position: 0 }), { mixOutTime: 150.3, energy: 6 }, { dropTime: 32.1, energy: 6 }, 1000,
    { forcedStyle: 'bassSwap', keyLabel: 'mesmo tom' });
  assert.equal(plan.style, 'bassSwap');
  assert.equal(plan.outPoint, 152);
  assert.equal(plan.startTime, 1000 + 142);
  assert.equal(plan.lengthBeats, 32);
  assert.equal(plan.toOffset, 16);               // 32 tempos antes do drop (32 s)
  assert.equal(plan.toStartTime + (32 - plan.toOffset), plan.endTime);
});

test('planejador, mistura longa de 64 quando cabe', () => {
  const plan = planStyled(deck(), deck(), { mixOutTime: 150, energy: 6 }, { dropTime: 40, energy: 6 }, 0,
    { forcedStyle: 'blend', keyLabel: 'mesmo tom' });
  assert.equal(plan.lengthBeats, 64);
  assert.equal(plan.toOffset, 8);
});

test('planejador, corte: o 1 cai no ponto de saída, a preparação vem antes', () => {
  const plan = planStyled(deck(), deck(), { mixOutTime: 152, energy: 6 }, { dropTime: 40, energy: 6 }, 0,
    { forcedStyle: 'echo' });
  assert.equal(plan.outPoint, 152);
  assert.equal(plan.cutTime, 152 - 10);          // posição 10 s
  assert.equal(plan.startTime, plan.cutTime - 8 * 0.5);
  assert.equal(plan.toStartTime, plan.cutTime);
  assert.equal(plan.toOffset, 40);               // entra direto no drop
  assert.equal(plan.toRate, 1);
});

test('planejador, BPM muito diferente: escolhe um corte e não acelera a nova', () => {
  const plan = planStyled(deck({ currentBpm: 128 }), deck({ bpm: 100 }), { mixOutTime: 150, energy: 6 }, { dropTime: 40, energy: 6 }, 0);
  assert.equal(plan.kind, 'cut');
  assert.equal(plan.toRate, 1);
});

test('planejador, Pular: corte na próxima marca de 8 tempos com espaço para a preparação', () => {
  const plan = planStyled(deck({ position: 10 }), deck(), { mixOutTime: 150 }, { dropTime: 40 }, 0,
    { forcedStyle: 'cut', immediate: true });
  // agora: tempo 20; precisa de 8 tempos + folga → corte no tempo 32 (16 s)
  assert.equal(plan.outPoint, 16);
  assert.ok(plan.startTime >= 0.5);
});

test('planejador, sem grade: fade simples', () => {
  const plan = planStyled(deck({ grid: null }), deck({ grid: null }), { mixOutTime: 150 }, {}, 0);
  assert.equal(plan.style, 'fade');
  assert.equal(plan.duration, 4);
});
