// TROCA DE GRAVE num toque (para mixar na mão): no próximo compasso, o grave
// sai de um deck e entra no outro, no "1" exato.
//
// É o truque mais importante da mixagem: dois bumbos juntos embolam e estouram;
// trocando os dois no mesmo instante, a pista só sente a energia mudar de dono.

import { KILL_DB } from './channel-strip.js';
import { nextPhraseStart } from './beatgrid.js';

const RAMP_SECONDS = 0.015;
const LEAD_SECONDS = 0.08;
const BAR = 4;

export class BassSwap {
  constructor(ctx) {
    this.ctx = ctx;
    this.pending = null;   // { time, timer }
  }

  get secondsLeft() { return this.pending ? Math.max(0, this.pending.time - this.ctx.currentTime) : null; }

  // Dá o grave para o deck que está sem ele. Devolve a frase para mostrar.
  swap(deckA, deckB, master) {
    if (this.pending) return 'A troca já está marcada para o próximo compasso.';
    if (!deckA.isPlaying || !deckB.isPlaying) return 'Troca de grave: precisa dos dois decks tocando.';
    const aHasBass = deckA.strip.state.low > deckB.strip.state.low
      || (deckA.strip.state.low === deckB.strip.state.low && master === deckA);
    const [out, into] = aHasBass ? [deckA, deckB] : [deckB, deckA];
    const now = this.ctx.currentTime;
    const time = out.grid
      ? now + (nextPhraseStart(out.grid, out.position + LEAD_SECONDS * out.rate, BAR) - out.position) / out.rate
      : now + LEAD_SECONDS;
    out.strip.scheduleEq('low', out.strip.state.low, KILL_DB, time, RAMP_SECONDS);
    into.strip.scheduleEq('low', into.strip.state.low, 0, time, RAMP_SECONDS);
    const timer = setTimeout(() => {
      this.pending = null;
      out.strip.state.low = KILL_DB;
      into.strip.state.low = 0;
      this.onDone?.();
    }, (time - now) * 1000 + 40);
    this.pending = { time, timer };
    return `Grave: passa do ${out.label} para o ${into.label} no próximo compasso.`;
  }
}
