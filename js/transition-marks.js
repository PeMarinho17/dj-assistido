// Onde a troca acontece dentro de cada música, para desenhar nas ondas.
// Serve para o Auto DJ (já planejada ou só prevista) e para a transição do Modo Pro.
// Devolve { start, end, kind: 'out' | 'in' } em segundos da música, ou null.

export function transitionMark(deck, { performer, autoTransition, autoDj, now }) {
  if (performer.isRunning) return fromPlan(deck, performer.current);
  if (autoTransition.isRunning) return fromClock(deck, autoTransition, now);
  if (autoDj.enabled && autoDj.preview) return fromPlan(deck, { plan: autoDj.preview, from: autoDj.current, to: autoDj.nextDeck });
  return null;
}

function fromPlan(deck, { plan, from, to }) {
  if (deck === from) return { start: plan.musicStart, end: plan.musicStart + plan.lengthBeats * plan.period, kind: 'out' };
  if (deck !== to) return null;
  return { start: plan.toOffset, end: plan.toOffset + (plan.endTime - plan.toStartTime) * plan.toRate, kind: 'in' };
}

function fromClock(deck, transition, now) {
  const { from, to } = transition.decks;
  if (deck !== from && deck !== to) return null;
  // Agendado e ainda parado: a agulha já está no ponto de entrada.
  const waiting = deck === transition.scheduledDeck && transition.isWaiting;
  const start = waiting ? deck.position : deck.position + (transition.startTime - now) * deck.rate;
  return { start, end: start + (transition.endTime - transition.startTime) * deck.rate, kind: deck === from ? 'out' : 'in' };
}
