// A capa ilumina a cabine: as cores da capa de cada deck são a luz de fundo.
// A luz fica do lado do deck (A esquerda, B direita) e segue o SOM: na mistura,
// ela passa de um lado para o outro junto com as músicas.
//
// Leve para o iPad: a "luz" é a capa reduzida a 12×12 pixels e esticada (fica
// desfocada sozinha, sem filtro) e só a opacidade muda.

import { peekCover } from './cover-art.js';

const IDLE = 0.4;      // nada tocando: meia-luz
const WAITING = 0.12;  // carregado, mas a pista não está ouvindo

// getDecks() → o deck que ilumina cada lado.
// levelOf(deck) → 0 a 1: quanto a pista está ouvindo este deck.
export function createStageLight(root, getDecks, levelOf) {
  const lights = ['A', 'B'].map((side) => ({
    element: root.querySelector(`[data-light="${side}"]`), glow: null, opacity: null,
  }));

  function render() {
    const decks = getDecks();
    const anyPlaying = decks.some((deck) => deck.isPlaying);
    for (const [side, light] of lights.entries()) {
      const deck = decks[side];
      const { element } = light;
      const glow = deck.isLoaded ? peekCover(deck.file)?.glow ?? '' : '';
      if (glow !== light.glow) {
        light.glow = glow;
        element.style.backgroundImage = glow ? `url("${glow}")` : '';
      }
      const level = anyPlaying ? Math.max(deck.isLoaded ? WAITING : 0, levelOf(deck)) : IDLE;
      const opacity = Math.round(level * 20) / 20; // 20 degraus: a tela só repinta quando muda
      if (opacity !== light.opacity) {
        light.opacity = opacity;
        element.style.opacity = opacity;
      }
    }
  }
  return { render };
}

// Tela inicial: o selo dos dois discos vira a capa das músicas guardadas.
export function createStartRecords(overlay, library) {
  const labels = [...overlay.querySelectorAll('.record-label')];
  let shown = '';
  return {
    render() {
      if (overlay.classList.contains('is-hidden')) return;
      const covers = library.entries.map((entry) => entry.cover?.thumb).filter(Boolean).slice(0, 2);
      if (covers.join() === shown) return;
      shown = covers.join();
      labels.forEach((label, i) => { label.style.backgroundImage = covers[i] ? `url("${covers[i]}")` : ''; });
    },
  };
}
