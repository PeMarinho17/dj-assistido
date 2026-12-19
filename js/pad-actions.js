// O que acontece quando você toca num pad do deck.
// Cada função devolve uma frase curta para a barra de mensagens.

import {
  hotCueTarget, hotCueTime, jumpTarget, loopLabel, loopRange, resizeLoop,
} from './deck-tools.js';
import { formatTime } from './format.js';

// Hot cue: vazio → salva aqui. Cheio → pula para lá.
export function pressHotCue(deck, index) {
  if (!deck.isLoaded) return '';
  const cue = deck.hotCues[index];
  if (!cue) {
    const time = hotCueTime(deck.grid, deck.position, deck.quantize);
    deck.hotCues[index] = { time, label: '', auto: false };
    return `Deck ${deck.label}: cue ${index + 1} salvo em ${formatTime(time)}.`;
  }
  const target = hotCueTarget(deck.grid, cue.time, deck.position, {
    quantize: deck.quantize,
    playing: deck.isPlaying,
  });
  deck.seek(target);
  return '';
}

export function deleteHotCue(deck, index) {
  if (!deck.hotCues[index]) return '';
  deck.hotCues[index] = null;
  return `Deck ${deck.label}: cue ${index + 1} apagado.`;
}

// Loop de N tempos. Tocar no mesmo tamanho de novo = sair do loop.
// Tocar em outro tamanho com o loop rodando = muda o tamanho (mesmo começo).
export function pressLoop(deck, beats) {
  if (!deck.grid) return 'Loop precisa do BPM da música.';
  if (deck.loop && deck.loop.beats === beats) {
    deck.setLoop(null);
    return `Deck ${deck.label}: saiu do loop.`;
  }
  const loop = deck.loop
    ? resizeLoop(deck.loop, beats, deck.grid.period)
    : loopRange(deck.grid, deck.position, beats);
  deck.setLoop(loop);
  return `Deck ${deck.label}: loop de ${loopLabel(beats)} ${beats > 1 ? 'tempos' : 'tempo'}.`;
}

// Beat jump: pula N tempos (mantém o ritmo, porque é um número inteiro de
// batidas). Dentro de um loop, o loop inteiro anda junto ("loop move").
export function beatJump(deck, beats) {
  if (!deck.grid) return 'Pular tempos precisa do BPM da música.';
  const { period } = deck.grid;
  const loop = deck.loop;
  if (loop) {
    const shift = beats * period;
    if (loop.start + shift < 0 || loop.end + shift > deck.duration) return '';
    const position = deck.position + shift;
    deck.loop = { ...loop, start: loop.start + shift, end: loop.end + shift };
    deck.seek(position);
    return '';
  }
  deck.seek(jumpTarget(deck.position, beats, period, deck.duration));
  return '';
}
