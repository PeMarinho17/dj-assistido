// Ajudantes para mexer em AudioParams (ganho, frequência...) sem "estalos".
//
// Mudar um ganho de uma vez gera um degrau na onda sonora, que soa como um clique.
// Uma rampa curtinha (15 ms) é rápida demais para o ouvido notar o atraso,
// mas suave o bastante para não estalar.

const SMOOTHING_SECONDS = 0.015;

export function smoothSetParam(param, target, ctx) {
  const now = ctx.currentTime;
  param.cancelScheduledValues(now);         // apaga automações pendentes
  param.setValueAtTime(param.value, now);   // parte do valor atual
  param.linearRampToValueAtTime(target, now + SMOOTHING_SECONDS);
}
