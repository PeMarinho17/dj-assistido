// Botão CUE do deck, igual ao dos CDJs:
//   parado, fora do ponto → marca o ponto aqui (com Q, na batida mais perto)
//   parado no ponto       → toca ENQUANTO você segura; soltou, volta ao ponto
//   tocando               → volta para o ponto e para
// Segurando o CUE, apertar Play deixa a música tocando.

import { hotCueTime } from './deck-tools.js';
import { formatTime } from './format.js';

const SAME_PLACE_SECONDS = 0.005;

export function pressCue(deck) {
  if (!deck.isLoaded || deck.isLoading) return '';
  if (deck.isPlaying) {
    deck.pause();
    deck.seek(deck.cuePoint);
    return `Deck ${deck.label}: voltou para o ponto do CUE.`;
  }
  if (Math.abs(deck.position - deck.cuePoint) <= SAME_PLACE_SECONDS) {
    deck.cueHeld = true;
    deck.play();
    return '';
  }
  deck.cuePoint = hotCueTime(deck.grid, deck.position, deck.quantize);
  deck.seek(deck.cuePoint);
  return `Deck ${deck.label}: CUE marcado em ${formatTime(deck.cuePoint)}. Segure para ouvir a partir daqui.`;
}

export function releaseCue(deck) {
  if (!deck.cueHeld) return;
  deck.cueHeld = false;
  if (!deck.isPlaying) return;
  deck.pause();
  deck.seek(deck.cuePoint);
}
