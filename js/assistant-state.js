// Junta as medidas que o assistente usa: decks, mixer, biblioteca e tempos.

import { playable } from './night-memory.js';
import { phaseError } from './phase-meter.js';
import { rankNext } from './set-brain.js';
import { planTimeline } from './set-plan.js';
import { SYNC_MAX, areInSync, syncRate } from './tempo-sync.js';
import { nextSection, sectionAt } from './track-sections.js';
import { singsNow } from './voice-regions.js';

const HEARD = 0.05;
const IDEAS = 3;

// env: { decks: [A, B], library, entryOf, keyOf(deck), faderOf(deck) (0 a 1), reference(), referenceDeck(),
//        extrasPlaying() (letras do C e D tocando, ou ''), audioOn(), autoOn(), inTransition(), limitDb(), memory, taste }
export function createAssistantState(env) {
  const loopSince = new Map();   // deck → quando o loop começou

  function deckState(deck) {
    const { loop } = deck;
    if (loop && !loopSince.has(deck)) loopSince.set(deck, performance.now());
    if (!loop) loopSince.delete(deck);
    const grid = deck.grid;
    return {
      loaded: deck.isLoaded && !deck.isLoading,
      playing: deck.isPlaying,
      name: deck.name,
      bpm: deck.currentBpm,
      key: env.keyOf(deck),
      left: Math.max(0, deck.duration - deck.position) / deck.rate,
      section: sectionAt(deck.sections, deck.position)?.kind ?? null,
      next: nextSection(deck.sections, deck.position),
      singing: singsNow(deck.voice, deck.position),
      stem: deck.stem,
      audible: deck.isPlaying && deck.volume * env.faderOf(deck) > HEARD,
      low: deck.strip.state.low,
      filter: deck.strip.state.filter,
      loop: Boolean(loop),
      unsureBpm: deck.tempo?.confidenceLabel === 'baixa',
      unsurePhrase: Boolean(grid && grid.phraseConfidence < 0.3),
    };
  }

  function read() {
    const [a, b] = env.decks;
    const onAir = env.referenceDeck();
    const next = onAir === a ? b : a;
    const both = a.isPlaying && b.isPlaying;
    const passage = onAir && mixPlan(onAir, next);
    const phase = both ? phaseError(next, onAir) : null;
    const { entries } = env.library;
    return {
      songs: entries.length,
      pending: entries.filter((e) => e.status === 'waiting' || e.status === 'analyzing').length,
      audio: env.audioOn(),
      auto: env.autoOn(),
      transition: env.inTransition(),
      limitDb: env.limitDb(),
      extras: env.extrasPlaying(),
      onAir: onAir?.label ?? null,
      decks: { A: deckState(a), B: deckState(b) },
      loopSeconds: onAir && loopSince.has(onAir) ? (performance.now() - loopSince.get(onAir)) / 1000 : 0,
      sameSpeed: areInSync(a.currentBpm, b.currentBpm),
      canSync: Boolean(onAir?.currentBpm && next.bpm) && Math.abs(syncRate(onAir.currentBpm, next.bpm) - 1) <= SYNC_MAX,
      phaseMs: phase === null ? null : phase * 1000,
      keyLabel: passage?.match?.keyLabel ?? null,
      mix: passage,
    };
  }

  // A passagem da música no ar para a que espera no outro deck.
  function mixPlan(from, to) {
    const pair = [env.entryOf(from), env.entryOf(to)];
    if (!to.isLoaded || pair[0] === pair[1] || !pair.every((e) => e?.summary?.bpm)) return null;
    const { match, style } = planTimeline(pair).items[1];
    const out = pair[0].summary.mixOutTime ?? from.duration;
    return { match, style, name: to.name, exit: Math.max(0, out - from.position) / from.rate };
  }

  // As que mais combinam com a que toca, sem repetir as de hoje: [{ entry, match }].
  function ideas() {
    const loaded = new Set(env.decks.map((deck) => env.entryOf(deck)?.id).filter(Boolean));
    const onAir = env.referenceDeck();
    const from = onAir && env.entryOf(onAir);
    const { entries } = playable(env.library.entries, env.memory, from ?? null);
    return rankNext(entries, env.reference(), loaded, {
      bonus: (entry) => (from ? env.taste.pairWeight(from.id, entry.id) : 1),
    }).slice(0, IDEAS);
  }

  return { read, ideas };
}
