// Efeitos automáticos da transição ("bass swap" + filtro).
//
// Linha do tempo de uma transição que começa em S e dura D:
//
//   S ────────────── S + D/2 ────────────── S + D
//   │ nova entra SEM grave   │ TROCA DOS GRAVES │
//   │                        │ (60 ms, no compasso)
//   │                        │ a que sai vai afinando no filtro até 0,6
//
// Por que trocar os graves? Dois bumbos/baixos juntos embolam e estouram o
// som. Na troca, o grave de uma sai no mesmo instante em que o da outra entra.
// D/2 = 8 tempos (frase de 16) ou 16 (frase de 32): sempre cai num compasso.

import { KILL_DB } from './channel-strip.js';

const SWAP_RAMP_SECONDS = 0.06;
const OUTGOING_FILTER_END = 0.6;   // passa-altas em ~550 Hz no fim

// fromLowBefore/toLowBefore: como o DJ tinha deixado os graves antes (para
// partir deles e para poder desfazer).
export function planTransitionFx(startTime, duration, fromLowBefore = 0, toLowBefore = 0) {
  return {
    startTime,
    swapTime: startTime + duration / 2,
    endTime: startTime + duration,
    fromLowBefore,
    toLowBefore,
  };
}

// Como os dois canais deveriam estar no instante "time" (função pura: testável).
export function fxStateAt(plan, time) {
  if (time < plan.swapTime) {
    return { fromLow: plan.fromLowBefore, toLow: KILL_DB, fromFilter: 0 };
  }
  const progress = Math.min(1, (time - plan.swapTime) / (plan.endTime - plan.swapTime));
  return { fromLow: KILL_DB, toLow: 0, fromFilter: OUTGOING_FILTER_END * progress };
}

// Agenda tudo no motor de áudio.
export function scheduleTransitionFx(fromStrip, toStrip, plan) {
  fromStrip.cancelAutomation();
  toStrip.cancelAutomation();

  // A nova já começa sem grave (ela ainda está muda até S, ou o DJ já cortou).
  toStrip.setEq('low', KILL_DB);

  fromStrip.scheduleEq('low', plan.fromLowBefore, KILL_DB, plan.swapTime, SWAP_RAMP_SECONDS);
  toStrip.scheduleEq('low', KILL_DB, 0, plan.swapTime, SWAP_RAMP_SECONDS);
  fromStrip.scheduleFilterSweep(fromStrip.state.filter, OUTGOING_FILTER_END, plan.swapTime, plan.endTime);
}

// Cancelamento: congela o som como ele está AGORA e passa o controle ao DJ.
export function cancelTransitionFx(fromStrip, toStrip, plan, now) {
  fromStrip.cancelAutomation();
  toStrip.cancelAutomation();
  const state = fxStateAt(plan, now);
  fromStrip.setEq('low', state.fromLow);
  fromStrip.setFilter(state.fromFilter);
  toStrip.setEq('low', state.toLow);
}

// Desfazer (cancelou antes de a música nova começar): tudo volta como estava.
export function undoTransitionFx(fromStrip, toStrip, plan) {
  fromStrip.cancelAutomation();
  toStrip.cancelAutomation();
  fromStrip.apply(fromStrip.state);
  toStrip.setEq('low', plan.toLowBefore);
}

// Fim: a que saiu já parou; deixamos o canal dela neutro para a próxima música.
// A que entrou fica com o grave de volta (0 dB).
export function finishTransitionFx(fromStrip, toStrip) {
  fromStrip.cancelAutomation();
  toStrip.cancelAutomation();
  fromStrip.apply({ low: 0, mid: 0, high: 0, filter: 0 });
  toStrip.setEq('low', 0);
}
