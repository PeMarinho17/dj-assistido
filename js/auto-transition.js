// Transição automática: dá play no deck que entra e leva o crossfader
// até ele em N segundos. No fim, para o deck que saiu.

export const TRANSITION_SECONDS = 8;

// Decide de qual deck para qual. Retorna { from, to, target } ou { error }.
export function planTransition(deckA, deckB, crossfaderPosition) {
  if (!deckA.isLoaded || !deckB.isLoaded) {
    return { error: 'Carregue uma música em cada deck primeiro.' };
  }
  const aPlaying = deckA.isPlaying;
  const bPlaying = deckB.isPlaying;
  if (!aPlaying && !bPlaying) {
    return { error: 'Dê play em um deck; a transição vai para o outro.' };
  }

  // Se os dois tocam, sai o deck que o crossfader está favorecendo.
  const fromA = aPlaying && (!bPlaying || crossfaderPosition <= 0.5);
  return fromA
    ? { from: deckA, to: deckB, target: 1 }
    : { from: deckB, to: deckA, target: 0 };
}

export class AutoTransition {
  constructor(ctx, crossfader) {
    this.ctx = ctx;
    this.crossfader = crossfader;
    this.timer = null;
    this.endTime = 0;
  }

  get isRunning() { return this.timer !== null; }

  get secondsLeft() {
    return Math.max(0, this.endTime - this.ctx.currentTime);
  }

  start({ from, to, target }, duration = TRANSITION_SECONDS) {
    if (this.isRunning) return;
    to.play();
    this.crossfader.rampTo(target, duration);
    this.endTime = this.ctx.currentTime + duration;

    // O som já está agendado no motor de áudio; o timer só faz a limpeza final.
    this.timer = setTimeout(() => {
      this.timer = null;
      this.crossfader.finishRamp();
      from.stop();
    }, duration * 1000);
  }

  // O DJ assume o controle: o crossfader para onde está e os dois decks
  // continuam tocando. Nada é desfeito "escondido".
  cancel() {
    if (!this.isRunning) return;
    clearTimeout(this.timer);
    this.timer = null;
    this.crossfader.cancelRamp();
  }
}
