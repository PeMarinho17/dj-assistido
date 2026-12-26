// Modo Pro: a troca que você vai ouvir antes de aprovar (mix-preview-card.js).
// Diferente do botão "Transição automática", que entra na próxima frase: aqui o
// ponto fica mais para a frente, para dar tempo de ouvir e decidir.

import { MixChoice } from './mix-choice.js';
import { retimePlan } from './transition-planner.js';

const LISTEN_SECONDS = 50;     // quanto falta para o ponto quando a prévia abre
const LEAST_SECONDS = 12;
const ROOM_SECONDS = 25;       // música que precisa sobrar para a troca

// decks: { from, to, target }; make(opções) → plano; start(plano) agenda
export function createProMixSession({ from, to, target }, { ctx, make, start }) {
  const choice = new MixChoice();
  const { buffer: fromSong } = from;
  const { buffer: toSong } = to;
  let count = 0;
  let mix = null;
  let error = '';

  function plan(forcedStyle = null) {
    const left = (from.duration - from.position) / from.rate - ROOM_SECONDS;
    if (left < LEAST_SECONDS) return null;
    return make({ from, to }, { leadSeconds: Math.min(LISTEN_SECONDS, left), forcedStyle });
  }
  function use(next, moved = false) {
    count += 1;
    mix = { plan: { ...next, mixId: count }, from, to, target, moved };
  }

  return {
    current() {
      if (error) return { error };
      if (from.buffer !== fromSong || to.buffer !== toSong || !from.isPlaying || to.isPlaying) {
        error = 'Os decks mudaram. Feche e abra de novo.';
        return { error };
      }
      const same = mix && retimePlan(mix.plan, from, ctx.currentTime);
      if (same) { mix = { ...mix, plan: same }; return mix; }
      const next = plan(mix?.plan.style);
      if (!next) { error = 'A música está acabando: não dá tempo de ouvir antes.'; return { error }; }
      use(next, mix !== null);
      return mix;
    },
    other() {
      const next = choice.next(mix.plan, plan);
      if (next) use(next);
      return Boolean(next);
    },
    accept() {
      const same = retimePlan(mix.plan, from, ctx.currentTime);
      if (!same) return 'Passou do ponto agora mesmo. Já preparo outro.';
      start(same, { from, to, target });
      return '';
    },
    isLate: () => false,
  };
}
