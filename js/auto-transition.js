// Transição automática: agenda o play do deck que entra e o movimento do
// crossfader para um instante exato (o começo da próxima frase, calculado em
// phrase-timing.js). No fim, para o deck que saiu.
//
// Duas fases:  esperando a frase  →  transição em andamento  →  fim
//
// Junto com o crossfader, agenda a troca de graves e o filtro (transition-fx.js).

import {
  cancelTransitionFx, finishTransitionFx, planTransitionFx, scheduleTransitionFx, undoTransitionFx,
} from './transition-fx.js';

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
    this.startTime = 0;
    this.endTime = 0;
    this.scheduledDeck = null; // deck cujo play NÓS agendamos (para desfazer)
    this.decks = null;         // { from, to } da transição em andamento
    this.fxPlan = null;
    this.lastEntry = null; // { track, label } para o histórico (como no transition-performer.js)
  }

  get isRunning() { return this.timer !== null; }
  get isWaiting() { return this.isRunning && this.ctx.currentTime < this.startTime; }
  get secondsToStart() { return Math.max(0, this.startTime - this.ctx.currentTime); }
  get secondsLeft() { return Math.max(0, this.endTime - this.ctx.currentTime); }

  // timing = { startTime, duration, toOffset } (ver phrase-timing.js)
  start({ from, to, target }, { startTime, duration, toOffset }) {
    if (this.isRunning) return;

    this.scheduledDeck = null;
    if (!to.isPlaying) {
      to.seek(toOffset);      // começo de frase da música nova
      to.play(startTime);     // agendado no relógio do áudio
      this.scheduledDeck = to;
    }
    this.crossfader.rampTo(target, duration, startTime);
    this.fxPlan = planTransitionFx(startTime, duration, from.strip.state.low, to.strip.state.low);
    scheduleTransitionFx(from.strip, to.strip, this.fxPlan);
    this.decks = { from, to };
    this.lastEntry = { track: to.waveform, label: 'Transição automática' };
    this.startTime = startTime;
    this.endTime = startTime + duration;

    // O som já está todo agendado no motor de áudio; o timer só faz a limpeza.
    this.timer = setTimeout(() => {
      this.timer = null;
      this.crossfader.finishRamp();
      from.stop();
      finishTransitionFx(from.strip, to.strip);
    }, (this.endTime - this.ctx.currentTime) * 1000);
  }

  // O DJ assume o controle. Se ainda estava esperando a frase, a música nova
  // nem chegou a tocar: desfazemos o play agendado. Se já começou, os dois
  // decks continuam tocando e o crossfader para onde está.
  cancel() {
    if (!this.isRunning) return;
    const wasWaiting = this.isWaiting;
    clearTimeout(this.timer);
    this.timer = null;
    this.crossfader.cancelRamp();
    const { from, to } = this.decks;
    if (wasWaiting) {
      // A música nova nem começou: desfaz tudo, como se nada tivesse acontecido.
      undoTransitionFx(from.strip, to.strip, this.fxPlan);
      if (this.scheduledDeck) this.scheduledDeck.stop();
      this.lastEntry = null;
    } else {
      cancelTransitionFx(from.strip, to.strip, this.fxPlan, this.ctx.currentTime);
    }
  }
}
