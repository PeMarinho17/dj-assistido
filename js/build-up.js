// VIRADA: prepara o drop sozinha, no ritmo. Nos últimos 8 tempos antes do próximo
// começo de frase, repete 1 tempo, depois ½, depois ¼, enquanto o filtro tira o
// grave e a Subida cresce. No primeiro tempo da frase tudo volta de uma vez.
//
// A música continua andando "por baixo" (SLIP): a frase chega na hora certa.

import { nextPhraseStart } from './beatgrid.js';
import { loopRange, resizeLoop } from './deck-tools.js';

export const BUILD_BEATS = 8;
const STEPS = [{ left: 8, beats: 1 }, { left: 4, beats: 0.5 }, { left: 2, beats: 0.25 }];
const FILTER_TOP = 0.62;     // quanto do grave sai no fim
const TICK_MS = 15;
const EXIT_SECONDS = 0.025;

// Tamanho da repetição quando faltam "left" tempos (null = ainda não começou).
export function rollBeats(left) {
  let beats = null;
  for (const step of STEPS) if (left <= step.left + 1e-6) beats = step.beats;
  return left > 0 ? beats : null;
}

export class BuildUp {
  // env: { ctx, riser(endTime), locked(), onMixer() }
  constructor(env) {
    this.env = env;
    this.job = null;
  }

  get isRunning() { return this.job !== null; }

  // Tocar de novo cancela. Devolve a frase da barra de mensagens.
  toggle(deck) {
    if (this.job) { this.cancel(); return 'Virada cancelada.'; }
    if (this.env.locked()) return this.env.locked();
    if (!deck?.isPlaying || !deck.grid) return 'Virada: precisa de uma música tocando, com BPM.';
    if (deck.loop) return 'Virada: saia do loop primeiro.';
    const { grid } = deck;
    const target = nextPhraseStart(grid, deck.position + (BUILD_BEATS + 0.25) * grid.period, 16);
    if (target >= deck.duration) return 'Virada: a música está acabando.';
    this.job = {
      deck, target, slip: deck.slip, filter: deck.strip.state.filter, rolling: null,
      position: deck.position, clock: this.env.ctx.currentTime, timer: setInterval(() => this.#tick(), TICK_MS),
    };
    const wait = Math.round((target - deck.position) / grid.period) - BUILD_BEATS;
    return `Virada no deck ${deck.label} ${wait > 0 ? `daqui a ${wait} tempos` : 'agora'}. Toque de novo para cancelar.`;
  }

  #tick() {
    const { job } = this;
    const { deck } = job;
    const started = job.rolling !== null;
    // Pausou, trocou de música, saiu do loop na mão ou o Auto DJ entrou: para.
    if (!deck.isPlaying || !deck.grid || this.env.locked() || (started && !deck.loop) || (!started && deck.loop)) { this.cancel(); return; }
    // Onde a música estaria: enquanto não repete, é a própria agulha.
    if (!started) Object.assign(job, { position: deck.position, clock: this.env.ctx.currentTime });
    const under = job.position + (this.env.ctx.currentTime - job.clock) * deck.rate;
    const left = (job.target - under) / deck.grid.period;
    // Sai um tiquinho antes: a primeira pancada da frase tem que soar inteira.
    if (left * deck.grid.period <= EXIT_SECONDS * deck.rate) { this.cancel(); return; }
    const beats = rollBeats(left);
    if (beats === null) return;
    if (!started) {
      deck.slip = true;
      this.env.riser(this.env.ctx.currentTime + (job.target - under) / deck.rate);
    }
    if (beats !== job.rolling) {
      job.rolling = beats;
      deck.setLoop(deck.loop ? resizeLoop(deck.loop, beats, deck.grid.period) : loopRange(deck.grid, deck.position, beats));
    }
    deck.strip.setFilter(job.filter + (FILTER_TOP - job.filter) * (1 - left / BUILD_BEATS));
  }

  // Serve para o fim normal e para desistir: solta o loop, o filtro e o SLIP.
  cancel() {
    const { job } = this;
    if (!job) return;
    this.job = null;
    clearInterval(job.timer);
    if (job.rolling === null) return;
    if (job.deck.loop) job.deck.setLoop(null);
    job.deck.slip = job.slip;
    job.deck.strip.setFilter(job.filter);
    this.env.onMixer();
  }
}
