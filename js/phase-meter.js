// Medidor de encaixe: mostra se as BATIDAS dos dois decks caem juntas.
//
// Mesmo BPM não basta: a batida de um pode cair um pouco antes da do outro (é
// o "cavalo galopando" que o DJ ouve). O ouvido percebe assim:
//   até 10 ms: perfeito · até 20 ms: aceitável · acima: dá para ouvir dobrado

import { beatIndexAt } from './beatgrid.js';
import { areInSync } from './tempo-sync.js';

const GOOD_MS = 10;
const OK_MS = 20;

// Quanto a batida de "deck" está adiantada (+) ou atrasada (−) em relação à de
// "master", em segundos de relógio. null = não dá para comparar.
export function phaseError(deck, master) {
  if (!deck.grid || !master.grid) return null;
  const a = beatIndexAt(deck.grid, deck.position);
  const b = beatIndexAt(master.grid, master.position);
  // Dobro/metade (70 × 140): compara na batida da mais rápida.
  const ratio = deck.currentBpm / master.currentBpm;
  const [phaseA, phaseB] = ratio < 0.75 ? [a * 2, b] : ratio > 1.5 ? [a, b * 2] : [a, b];
  const beatSeconds = 60 / Math.max(deck.currentBpm, master.currentBpm);
  const diff = phaseA - phaseB;
  return (diff - Math.round(diff)) * beatSeconds;
}

// Põe a batida de "deck" em cima da de "master" (um pulinho de menos de meia batida).
export function snapPhase(deck, master) {
  const error = phaseError(deck, master);
  if (error === null || Math.abs(error) < 0.002) return 0;
  deck.shiftBy(-error * deck.rate);
  return error;
}

const isSounding = (deck) => deck.isPlaying && deck.ctx.currentTime >= deck.startedAt;

// getPair() → os dois decks que estão na tela.
export function createPhaseMeter(root, getPair) {
  const needle = root.querySelector('.phase-needle');
  const label = root.querySelector('.phase-label');

  function render() {
    const [deckA, deckB] = getPair();
    // Play agendado para daqui a pouco ainda não conta como tocando.
    const both = isSounding(deckA) && isSounding(deckB);
    const error = both && !root.classList.contains('is-hidden') ? phaseError(deckB, deckA) : null;
    let text = 'Encaixe das batidas';
    let state = '';
    if (error !== null) {
      const ms = Math.round(Math.abs(error) * 1000);
      if (!areInSync(deckA.currentBpm, deckB.currentBpm)) {
        const gap = Math.abs(deckA.currentBpm - deckB.currentBpm);
        text = `BPM diferente (${gap.toFixed(1).replace('.', ',')}): vai desencaixar`;
        state = 'is-bad';
      } else if (ms <= GOOD_MS) { text = 'Batidas encaixadas'; state = 'is-good'; }
      else {
        text = `${deckB.label} ${ms} ms ${error > 0 ? 'adiantado' : 'atrasado'}`;
        state = ms <= OK_MS ? 'is-ok' : 'is-bad';
      }
      const half = 30 / Math.max(deckA.currentBpm, deckB.currentBpm);   // meia batida
      needle.style.left = `${50 + 48 * Math.max(-1, Math.min(1, error / half))}%`;
    }
    needle.hidden = error === null;
    if (label.textContent !== text) label.textContent = text;
    if (root.dataset.state !== state) root.dataset.state = state;
  }
  return { render };
}
