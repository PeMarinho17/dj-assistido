// Ação de sincronizar: ajusta a velocidade de um deck para o BPM do outro e
// devolve uma frase curta explicando o que mudou (a proposta pede que o
// assistente sempre diga o que fez, sem mudar o tom "escondido").

import { formatDecimal, formatSigned } from './format.js';
import { BIG_CHANGE, semitones, syncRate } from './tempo-sync.js';

export function syncDeck(deck, master) {
  if (!deck.bpm || !master.currentBpm) {
    return `Não dá para sincronizar o deck ${deck.label}: falta o BPM de um dos decks.`;
  }

  const rate = syncRate(master.currentBpm, deck.bpm);
  deck.setRate(rate);

  const parts = [
    `Deck ${deck.label} a ${formatDecimal(deck.currentBpm)} BPM`,
    `(velocidade ${formatSigned((rate - 1) * 100, 1, '%')}, tom ${formatSigned(semitones(rate), 1)} semitom).`,
  ];
  if (Math.abs(rate - 1) > BIG_CHANGE) {
    parts.push('Mudança grande: o tom vai ficar bem diferente.');
  }
  if (isUnsure(deck) || isUnsure(master)) {
    parts.push('BPM com confiança baixa: confira de ouvido.');
  }
  return parts.join(' ');
}

function isUnsure(deck) {
  return deck.tempo && deck.tempo.confidenceLabel === 'baixa';
}
