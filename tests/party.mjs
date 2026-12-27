// Festa simulada: o Auto DJ de verdade com decks de mentira, horas em segundos.
// Alguém mexe o tempo todo (põe música, troca, monta fila, pula, para e volta) e um
// fiscal anota cada música que a pista ouviu. O fiscal sabe a verdade (entry.song),
// que o app não vê: duas cópias têm o mesmo "song".

import { AutoDj } from '../js/auto-dj.js';
import { NightMemory } from '../js/night-memory.js';
import { referenceOf } from '../js/set-brain.js';

const STEP = 0.25;

export function dice(seed) {
  let state = seed * 7919 + 1;
  return () => { state = (state * 48271) % 2147483647; return state / 2147483647; };
}

export function makeEntry(song, { copy = 0, print = '', name = null, status = 'ready', duration = 150 + ((song * 37) % 60) } = {}) {
  const bpm = 124 + (song % 7);
  return {
    id: `m${song}-${copy}`, song, status, name: name ?? `Musica ${words(song)}${copy ? ` (${copy})` : ''}`, file: { name: `m${song}-${copy}.mp3` },
    summary: { duration: duration + copy * 0.05, bpm, energy: 3 + (song % 6), dropTime: 30, mixOutTime: duration - 30, sections: [], key: { camelot: `${1 + (song % 12)}A`, confidenceLabel: 'alta' }, print },
  };
}
// Nome sem número, para o app não achar que "3" é a 3ª parte de "Musica".
const words = (n) => [...String(n)].map((d) => 'abcdefghij'[d]).join('x');

// Digital de mentira: a mesma para a mesma música, com 10% dos bits trocados em cada cópia.
export function fakePrint(song, copy = 0) {
  const base = dice(song + 1000);
  const noise = dice(song * 31 + copy + 5);
  let text = '';
  for (let i = 0; i < 400; i++) {
    let bits = 0;
    for (let b = 0; b < 16; b++) bits = (bits << 1) | ((base() < 0.5) !== (copy > 0 && noise() < 0.1) ? 1 : 0);
    text += bits.toString(16).padStart(4, '0');
  }
  return text;
}

export class Party {
  constructor(entries, { storage = null } = {}) {
    this.ctx = { currentTime: 0 };
    this.aired = [];        // { entry, at, how }
    this.said = [];
    this.silence = 0;
    this.library = { entries, find: (id) => this.library.entries.find((e) => e.id === id) || null };
    this.ids = { A: null, B: null };
    this.decks = ['A', 'B'].map((label) => this.#deck(label));
    this.memory = new NightMemory(storage, () => this.ctx.currentTime * 1000);
    this.performer = this.#performer();
    this.auto = new AutoDj({
      ctx: this.ctx, decks: this.decks, crossfader: { setPosition() {} }, performer: this.performer, library: this.library,
      loadIntoDeck: (entry, label) => this.#load(entry, label), entryIdOf: (label) => this.ids[label],
      reference: () => { const entry = this.library.find(this.ids[this.auto.current?.label]); return entry ? { ...referenceOf(entry.summary), deck: this.auto.current.label } : null; },
      onMessage: (text) => this.said.push(text), memory: this.memory,
    });
  }

  #deck(label) {
    const party = this;
    return {
      label, isPlaying: false, isLoaded: false, isLoading: false, position: 0, duration: 0, rate: 1, bpm: null, grid: null, name: '',
      get currentBpm() { return this.bpm * this.rate; },
      play() { if (!this.isPlaying) party.aired.push({ entry: party.library.find(party.ids[label]) ?? this.entry, at: party.ctx.currentTime }); this.isPlaying = true; },
      pause() { this.isPlaying = false; },
      seek(time) { this.position = time; }, setRate(rate) { this.rate = rate; }, glideTo() {}, updateGlide() {},
    };
  }

  async #load(entry, label) {
    const deck = this.decks.find((d) => d.label === label);
    this.ids[label] = entry.id;
    const { bpm, duration } = entry.summary;
    Object.assign(deck, { entry, isLoaded: true, name: entry.name, position: 0, duration, rate: 1, bpm, grid: { bpm, period: 60 / bpm, firstBeat: 0, phraseOffset: 0, phraseConfidence: 1 } });
  }

  #performer() {
    const { ctx } = this;
    return {
      job: null,
      get isRunning() { return Boolean(this.job); },
      get isWaiting() { return Boolean(this.job) && ctx.currentTime < this.job.plan.startTime; },
      get secondsLeft() { return 0; },
      start(plan, from, to) { this.job = { plan, from, to, entered: false }; },
      cancel() { this.job = null; },
      update() {
        if (!this.job || this.isWaiting) return;
        const { plan, from, to } = this.job;
        if (!this.job.entered) { this.job.entered = true; to.setRate(plan.toRate); to.seek(plan.toOffset); to.play(); }
        if (ctx.currentTime >= plan.startTime + plan.duration) { from.pause(); this.job = null; }
      },
    };
  }

  // Passa o tempo. O áudio anda mesmo com a pessoa mexendo.
  async run(seconds) {
    for (let t = 0; t < seconds; t += STEP) {
      this.ctx.currentTime += STEP;
      for (const deck of this.decks) {
        if (!deck.isPlaying) continue;
        deck.position += STEP * deck.rate;
        if (deck.position >= deck.duration) { deck.isPlaying = false; deck.onEnded?.(); }
      }
      this.performer.update();
      this.auto.tick();
      if (!this.decks.some((deck) => deck.isPlaying)) this.silence += STEP;
      await null; await null; await null;
    }
  }

  // Músicas que a pista ouviu mais de uma vez: [nome, minutos depois].
  repeats() {
    const heard = new Map();
    const list = [];
    for (const { entry, at } of this.aired) {
      if (heard.has(entry.song)) list.push([entry.name, Math.round((at - heard.get(entry.song)) / 60)]);
      heard.set(entry.song, at);
    }
    return list;
  }
}
