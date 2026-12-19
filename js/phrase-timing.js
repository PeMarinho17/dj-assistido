// Calcula QUANDO a música nova entra e DE ONDE ela começa, para as frases
// das duas músicas começarem juntas.
//
//   1. Na música que está tocando (from): acha o próximo começo de frase.
//   2. Converte para o relógio do áudio: faltam (frase − posição) segundos DE MÚSICA;
//      com a velocidade "rate", isso leva (frase − posição) / rate segundos de relógio.
//   3. A música nova (to) começa no 1º começo de frase dela, nesse instante exato.
//   4. A transição dura uma frase inteira da música que está tocando.

import { firstPhraseStart, nextPhraseStart } from './beatgrid.js';

export const FALLBACK_SECONDS = 8;   // sem beatgrid, volta ao comportamento da etapa 1
const MIN_LEAD_SECONDS = 0.25;        // tempo mínimo para preparar o agendamento

export function planEntry(from, to, phraseBeats, now) {
  const toOffset = to.grid ? firstPhraseStart(to.grid, phraseBeats) : 0;

  if (!from.grid || !from.isPlaying) {
    return { startTime: now + 0.05, duration: FALLBACK_SECONDS, toOffset, onPhrase: false };
  }

  const position = from.position;
  const boundary = nextPhraseStart(from.grid, position + MIN_LEAD_SECONDS * from.rate, phraseBeats);
  return {
    startTime: now + (boundary - position) / from.rate,
    duration: (phraseBeats * from.grid.period) / from.rate,
    toOffset,
    onPhrase: true,
  };
}
