// Encaixe na hora da mistura: põe o BUMBO da nova em cima do bumbo da que
// toca, como o DJ faz no fone.
//
// Por que precisa: duas grades certas ainda podem diferir alguns milésimos no
// trecho que vai tocar. Acima de ~20 ms o ouvido percebe o bumbo "dobrado".
//
// Como: mede onde o bumbo de cada uma cai nesse trecho (kick-phase.js) e
// desloca a entrada da nova pela diferença. Bumbo pouco claro numa delas (break,
// voz sozinha)? Não inventa: fica com a grade, que já está em cima do bumbo.

import { kickOffset } from './kick-phase.js';

const MIN_SHIFT = 0.002;   // menos que 2 ms ninguém ouve
const TRUST_OFFSET = 0.03; // a grade já está no bumbo: diferença maior que isso só vale…
const SURE_CONTRAST = 4.5; // …se o bumbo for claríssimo no trecho

// a / b: { buffer, start (s da música, os dois soam no mesmo instante), period, rate }.
// Retorna { shift (s do relógio), kind }: shift > 0 = a nova está ATRASADA.
export function alignShift(a, b) {
  const kickA = measure(a);
  const kickB = measure(b);
  if (!kickA || !kickB) return { shift: 0, kind: 'ok' };
  const shift = kickB.offset / b.rate - kickA.offset / a.rate;
  return Math.abs(shift) < MIN_SHIFT ? { shift: 0, kind: 'ok' } : { shift, kind: 'fino' };
}

// Primeiro no trecho da mistura; não achou, ouve um pedaço maior.
function measure({ buffer, start, period }) {
  const kick = kickOffset(buffer, start, period, 64) ?? kickOffset(buffer, start, period, 160);
  return kick && (Math.abs(kick.offset) <= TRUST_OFFSET || kick.contrast >= SURE_CONTRAST) ? kick : null;
}

// --- Atalhos para quem usa (Auto DJ e botão Transição automática) ---

// Auto DJ: só nas misturas (nos cortes as duas não tocam juntas).
// Devolve o plano com a entrada da nova corrigida (e .align com o que mudou).
export function alignPlan(plan, from, to) {
  if (plan.kind !== 'mix' || plan.style === 'fade' || !from.buffer || !to.buffer || !to.grid) return plan;
  const align = alignShift(
    { buffer: from.buffer, start: plan.musicStart, period: from.grid.period, rate: from.rate },
    { buffer: to.buffer, start: plan.toOffset, period: to.grid.period, rate: plan.toRate },
  );
  return { ...plan, toOffset: shifted(plan.toOffset, align.shift * plan.toRate, to), align };
}

// Botão Transição automática (motor antigo): timing vem de planEntry (phrase-timing.js).
export function alignEntry(from, to, timing, now) {
  if (!timing.onPhrase || !from.buffer || !to.buffer || !from.grid || !to.grid) return { ...timing, align: null };
  const align = alignShift(
    { buffer: from.buffer, start: from.position + (timing.startTime - now) * from.rate, period: from.grid.period, rate: from.rate },
    { buffer: to.buffer, start: timing.toOffset, period: to.grid.period, rate: to.rate },
  );
  return { ...timing, toOffset: shifted(timing.toOffset, align.shift * to.rate, to), align };
}

// Não deixa a entrada cair antes do começo da música (pula uma batida dela).
function shifted(offset, delta, to) {
  const result = offset + delta;
  if (result >= 0) return result;
  return result + (to.grid ? to.grid.period : -result);
}

// Frase curta para mostrar ao DJ (vazia se nada mudou).
export function alignText(align) {
  if (!align || align.kind === 'ok') return '';
  return `Bumbos encaixados: ajuste de ${Math.round(Math.abs(align.shift) * 1000)} ms.`;
}
