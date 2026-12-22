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

test('tons chocando: mistura curta com a nova atrás, sem precisar de truque', () => {
  const first = rankStyles({ ...ctxBase, keyLabel: 'tom choca' });
  assert.equal(first[0].id, 'filter');
  assert.equal(first[1].id, 'bassSwap');
});

test('dá para misturar? os truques ficam bem abaixo das misturas', () => {
  for (const keyLabel of ['tom vizinho', 'tom ?', 'tom choca']) {
    for (const energyDelta of [-1, 0, 1]) {
      const ranking = rankStyles({ ...ctxBase, keyLabel, energyDelta });
      assert.equal(STYLES[ranking[0].id].kind, 'mix');
      assert.equal(STYLES[ranking[1].id].kind, 'mix');
    }
  }
});

test('BPM muito diferente: eco (e nunca uma mistura)', () => {
  const ranking = rankStyles({ ...ctxBase, gap: 0.2 });
  assert.equal(ranking[0].id, 'echo');
  for (const id of ['blend', 'bassSwap', 'filter']) assert.equal(ranking.find((r) => r.id === id).possible, false);
});

test('BPM longe duas vezes seguidas: alterna eco e corte limpo', () => {
  assert.equal(best({ gap: 0.2 }, ['echo']), 'cut');
});

test('energia despencando: reverb', () => {
  assert.ok(rankStyles({ ...ctxBase, energyDelta: -3, gap: 0.2 }, ['echo']).slice(0, 2).some((r) => r.id === 'reverb'));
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

test('misturas: um grave por vez, nada oco e nenhum buraco', () => {
  const base = { low: 0, mid: 0, high: 0, filter: 0 };
  for (const id of ['blend', 'bassSwap', 'filter']) {
    for (const p of [{ lengthBeats: 40, swapBeat: 32, dropLanding: true }, { lengthBeats: 16, swapBeat: 8, dropLanding: false },
      { lengthBeats: 24, swapBeat: 16, dropLanding: true, clash: true }]) {
      for (let b = 0; b <= p.lengthBeats; b += 0.125) {
        const s = STYLES[id].state(b, p, base);
        assert.ok(Math.min(s.from.low, s.to.low) <= -12, `${id} dois graves no tempo ${b}`);
        assert.ok(Math.max(s.level.from, s.level.to) > 0.99, `${id} buraco no tempo ${b}`);
        const loud = b < p.swapBeat ? s.from : s.to;   // quem segura a pista
        assert.ok(loud.mid >= -3.6 && loud.high >= -3, `${id} oco no tempo ${b}`);
      }
      const end = STYLES[id].state(p.lengthBeats, p, base);
      assert.deepEqual([end.level.from, end.level.to, end.to.low, end.to.mid, end.to.high, end.to.filter], [0, 1, 0, 0, 0, 0], id);
    }
  }
});

test('troca no drop: 1 tempo sem grave antes, para o drop bater mais', () => {
  const p = { lengthBeats: 40, swapBeat: 32, dropLanding: true };
  const s = (b) => STYLES.bassSwap.state(b, p, { low: 0, mid: 0, high: 0, filter: 0 });
  assert.equal(s(30.9).from.low, 0);
  assert.equal(s(31.5).from.low, KILL_DB);
  assert.equal(s(31.5).to.low, KILL_DB);
  assert.equal(s(32.2).to.low, 0);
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

test('planejador, mistura: começa no outro e o grave troca no drop', () => {
  const plan = planStyled(deck(), deck({ position: 0 }), { mixOutTime: 150.3, energy: 6 }, { dropTime: 32.1, energy: 6 }, 1000,
    { forcedStyle: 'bassSwap', keyLabel: 'mesmo tom' });
  assert.equal(plan.style, 'bassSwap');
  assert.equal(plan.outPoint, 152);
  assert.equal(plan.startTime, 1000 + 142);
  assert.equal(plan.swapBeat, 32);
  assert.equal(plan.lengthBeats, 40);            // + 8 tempos para a que sai sumir
  assert.equal(plan.toOffset, 16);               // 32 tempos antes do drop (32 s)
  assert.equal(plan.toStartTime + (32 - plan.toOffset), plan.dropTime);
  assert.equal(plan.dropTime, plan.startTime + 32 * plan.beatClock);
});

test('planejador, mistura longa de 64 quando cabe', () => {
  const plan = planStyled(deck(), deck(), { mixOutTime: 150, energy: 6 }, { dropTime: 40, energy: 6 }, 0,
    { forcedStyle: 'blend', keyLabel: 'mesmo tom' });
  assert.equal(plan.swapBeat, 64);
  assert.equal(plan.toOffset, 8);
});

test('planejador, corte: o 1 cai no ponto de saída, a preparação vem antes', () => {
  const plan = planStyled(deck(), deck(), { mixOutTime: 152, energy: 6 }, { dropTime: 40, energy: 6 }, 0,
    { forcedStyle: 'echo' });
  assert.equal(plan.outPoint, 152);
  assert.equal(plan.cutTime, 152 - 10);          // posição 10 s
  assert.equal(plan.startTime, plan.cutTime - 4 * 0.5);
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
  // agora: tempo 20; precisa de 4 tempos + folga → corte no tempo 32 (16 s)
  assert.equal(plan.outPoint, 16);
  assert.ok(plan.startTime >= 0.5);
});

test('planejador, sem grade: fade simples', () => {
  const plan = planStyled(deck({ grid: null }), deck({ grid: null }), { mixOutTime: 150 }, {}, 0);
  assert.equal(plan.style, 'fade');
  assert.equal(plan.duration, 4);
});

test('planejador, sem drop: entra pelo começo e a que sai some depois da troca', () => {
  const plan = planStyled(deck(), deck(), { mixOutTime: 152, energy: 6 }, { dropTime: null, energy: 6 }, 0,
    { forcedStyle: 'bassSwap', keyLabel: 'mesmo tom' });
  assert.equal(plan.toOffset, 0);
  assert.equal(plan.swapBeat, 16);
  assert.equal(plan.lengthBeats, 24);
});

test('planejador: exitAt manda sair antes do final', () => {
  const plan = planStyled(deck(), deck(), { mixOutTime: 180, energy: 6 }, { dropTime: 40, energy: 6 }, 0,
    { exitAt: 96, forcedStyle: 'cut' });
  assert.equal(plan.outPoint, 96);
});

test('gosto aprendido muda a escolha da técnica', () => {
  const liked = rankStyles(ctxBase, [], (id) => (id === 'bassSwap' ? 1.3 : 0.8));
  assert.equal(liked[0].id, 'bassSwap');
});
