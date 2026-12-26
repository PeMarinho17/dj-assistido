// O que acontece quando você toca num pad do deck.
// Cada função devolve uma frase curta para a barra de mensagens.

import {
  hotCueTarget, hotCueTime, jumpTarget, loopLabel, loopRange, manualLoop, resizeLoop,
} from './deck-tools.js';
import { formatTime } from './format.js';

// Hot cue: vazio → salva aqui. Cheio → pula para lá.
export function pressHotCue(deck, index) {
  if (!deck.isLoaded) return '';
  const cue = deck.hotCues[index];
  if (!cue) {
    const time = hotCueTime(deck.grid, deck.position, deck.quantize);
    deck.hotCues[index] = deck.cueEdits[index] = { time, label: '', auto: false };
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
  deck.hotCues[index] = deck.cueEdits[index] = null;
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

// Loop na mão. INÍCIO marca onde começa; FIM fecha e já repete.
// Com o loop rodando, INÍCIO encurta (começa daqui) e SAIR segue a música.
export function pressLoopIn(deck) {
  if (!deck.isLoaded) return '';
  const start = hotCueTime(deck.grid, deck.position, deck.quantize);
  if (deck.loop) {
    const shorter = manualLoop(deck.grid, start, deck.loop.end, false);
    if (shorter) deck.setLoop(shorter);
    return shorter ? `Deck ${deck.label}: o loop agora começa aqui.` : '';
  }
  deck.loopIn = start;
  return `Deck ${deck.label}: começo do loop em ${formatTime(start)}. Toque em FIM para fechar.`;
}

export function pressLoopOut(deck) {
  if (!deck.isLoaded) return '';
  if (deck.loop) {
    deck.setLoop(null);
    return `Deck ${deck.label}: saiu do loop.`;
  }
  if (deck.loopIn === null) return 'Toque primeiro em INÍCIO, onde o loop começa.';
  const loop = manualLoop(deck.grid, deck.loopIn, deck.position, deck.quantize);
  if (!loop) return 'O fim do loop precisa ficar depois do começo.';
  deck.loopIn = null;
  deck.setLoop(loop);
  return `Deck ${deck.label}: loop fechado. Toque em SAIR para seguir a música.`;
}

// Tom na mão: um semitom por toque.
export function stepKey(deck, step) {
  const target = step ? Math.round(deck.keyShift) + step : 0;
  if (!deck.setKeyShift(target)) return 'Mudar o tom não funciona neste navegador (precisa de AudioWorklet).';
  return deck.keyShift ? `Deck ${deck.label}: tom ${shiftText(deck.keyShift)}. A velocidade não muda.` : `Deck ${deck.label}: tom original.`;
}

// "+2", "−1,5" ou "0".
export function shiftText(semitones) {
  const value = Math.round(semitones * 10) / 10;
  return value ? `${value > 0 ? '+' : '−'}${String(Math.abs(value)).replace('.', ',')}` : '0';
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
