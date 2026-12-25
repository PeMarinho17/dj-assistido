// TREINO: roda uma lição (lessons.js) nos dois decks e diz o que faltou.
//
// Antes de começar guarda o mixer do jeito que estava, e devolve ao sair.
// Não existe "nota": cada critério é uma medida com uma meta. Passou em todos,
// a lição conta como feita (fica salvo no aparelho).

import { LESSONS } from './lessons.js';

const KEY = 'dj-practice';
const NEUTRAL = { low: 0, mid: 0, high: 0, filter: 0 };

export class Trainer {
  // env: { deckA, deckB, crossfader, chord(tons), cloneDeck(from, to), onMixer(), onChange() }
  constructor(env, storage = safeStorage()) {
    this.env = env;
    this.storage = storage;
    this.lesson = null;
    this.state = null;
    this.result = null;    // critérios da última tentativa: [{ ok, text }]
    this.before = null;    // como o mixer estava
    this.done = {};        // lição → quantas vezes você passou
    try { this.done = JSON.parse(storage?.getItem(KEY) ?? '{}') || {}; } catch { /* nada salvo */ }
    this.stage = {
      deckA: env.deckA,
      deckB: env.deckB,
      crossfader: env.crossfader,
      chord: env.chord,
      now: () => env.deckA.ctx.currentTime,
      setEq: (deck, band, db) => { deck.strip.setEq(band, db); env.onMixer(); },
    };
  }

  get active() { return this.lesson !== null; }

  // Começa uma lição. Devolve o motivo se não der.
  start(id) {
    const { deckA, deckB } = this.env;
    const lesson = LESSONS.find((l) => l.id === id);
    const base = [deckA, deckB].find((d) => d.isLoaded && d.grid);
    if (!lesson.noMusic && !base) return 'Treino: carregue uma música com batida clara num dos decks.';
    if (!this.active && !lesson.noMusic && (deckA.isPlaying || deckB.isPlaying || this.env.extraPlaying?.())) return 'Treino: pare a música antes (ele usa os dois decks).';
    if (this.active) this.stop();
    this.lesson = lesson;
    if (!lesson.noMusic) {
      this.before = this.#saveMixer();
      if (base !== deckA) this.env.cloneDeck(base, deckA);
      deckA.stop();
      this.env.cloneDeck(deckA, deckB);
    }
    this.again();
    return '';
  }

  // Outra tentativa, com outro sorteio.
  again() {
    const { deckA, deckB } = this.env;
    if (!this.lesson.noMusic) {
      if (!deckA.grid) { this.stop(); return; }   // trocaram a música por uma sem batida
      for (const deck of [deckA, deckB]) {
        deck.stop();
        deck.setNudge(1);
        deck.setKeylock(false);
        deck.setVolume(1);
        deck.strip.apply(NEUTRAL);
      }
      this.env.onMixer();
    }
    this.result = null;
    this.state = this.lesson.setup(this.stage) ?? {};
    this.env.onChange();
  }

  // A cada quadro: a lição observa o que você faz.
  tick() {
    if (!this.active || this.result) return;
    if (!this.lesson.noMusic && !this.env.deckA.isPlaying) {
      this.#finish([{ ok: false, text: 'O deck A parou. Toque em "Outra vez" para recomeçar.' }]);
      return;
    }
    this.#finish(this.lesson.watch?.(this.stage, this.state));
  }

  press() { if (!this.result) this.#finish(this.lesson.press?.(this.stage, this.state)); }
  choose(option) { if (!this.result) this.#finish(this.lesson.choose?.(this.stage, this.state, option)); }

  get hint() { return this.lesson?.hint?.(this.stage, this.state) ?? ''; }
  get choices() { return this.result ? [] : this.lesson?.choices?.(this.stage, this.state) ?? []; }
  get passed() { return Boolean(this.result?.every((c) => c.ok)); }

  // O Auto DJ assumiu: sai sem mexer no som.
  leave() {
    this.lesson = null;
    this.result = null;
    this.env.onChange();
  }

  stop() {
    if (!this.active) return;
    const { deckA, deckB } = this.env;
    if (!this.lesson.noMusic) {
      for (const deck of [deckA, deckB]) { deck.stop(); deck.setNudge(1); deck.setRate(1); }
      this.#restoreMixer(this.before);
    }
    this.lesson = null;
    this.result = null;
    this.env.onChange();
  }

  #finish(checks) {
    if (!checks) return;
    this.result = checks;
    if (this.passed) {
      this.done[this.lesson.id] = (this.done[this.lesson.id] ?? 0) + 1;
      try { this.storage?.setItem(KEY, JSON.stringify(this.done)); } catch { /* sem espaço */ }
    }
    this.env.onChange();
  }

  #saveMixer() {
    const { deckA, deckB, crossfader } = this.env;
    return { position: crossfader.position, decks: [deckA, deckB].map((d) => ({ eq: { ...d.strip.state }, volume: d.volume, keylock: d.keylock })) };
  }

  #restoreMixer({ position, decks }) {
    const { deckA, deckB, crossfader } = this.env;
    crossfader.setPosition(position);
    [deckA, deckB].forEach((deck, i) => {
      deck.strip.apply(decks[i].eq);
      deck.setVolume(decks[i].volume);
      deck.setKeylock(decks[i].keylock);
    });
    this.env.onMixer();
  }
}

function safeStorage() {
  try { return globalThis.localStorage ?? null; } catch { return null; }
}
