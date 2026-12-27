// Toca um show do mashup: agenda tudo de uma vez no relógio do áudio, então a
// precisão não depende da tela. Serve igual num motor "fora do ar" (os testes usam).
//
// Batida e voz de cada deck são dois volumes (ver stem-source.js):
//   música × batida  +  voz separada × (voz − batida)

import { CHOPS, ENDING, HUSH, lowOutAt, spansOf } from './mashup-shows.js';
import { breath } from './mashup-mix.js';
import { KILL_DB } from './channel-strip.js';
import { pickSyllable, scheduleChops } from './voice-chop.js';

const RAMP = 0.012;            // liga e desliga em 12 ms: rápido, sem estalo
const PICKUP_BEATS = 1;        // a convidada começa a rodar um tempo antes, muda
const ECHO_LEVEL = 0.5;
const LEAVE_SECONDS = 0.15;

// cast: { host, guest, third? } → { deck, start (s da música tocando no tempo 0), beat (s da música por tempo),
//         rate, shift, levels: { beat, voice, own }, fx (SendFx; a casa não tem) }
// Devolve { startTime, endTime, beatClock, voices: [{ role, from, to }] }.
// parts: quem canta e quem dá a batida em cada pedaço (mashup-shows.js)
export function playShow(ctx, parts, cast, startTime, beatClock) {
  const beats = parts.at(-1).to + HUSH;
  const clock = (b) => startTime + b * beatClock;
  const voices = [];
  for (const [role, part] of Object.entries(cast)) {
    const turns = spansOf(parts, role, 'voice').map((span) => softEdges(span, part, beats));
    turns.forEach(([from, to]) => voices.push({ role, from, to }));
    if (role !== 'host') enter(part, startTime, beatClock);
    scheduleStems(parts, role, part, turns, clock, beats);
    scheduleLows(parts, role, part, clock, beats);
    if (part.fx) scheduleEcho(part.fx, turns, clock, beatClock, role === 'guest' ? beats - HUSH : null);
  }
  const chops = playChops(ctx, parts, cast.guest, clock, beats);
  return { startTime, endTime: clock(beats), beatClock, voices, chops };
}

// A troca de voz procura o respiro perto do tempo: entra até ¾ de tempo antes (pega
// a palavra desde o começo) e sai até ½ tempo depois (deixa a palavra acabar).
function softEdges([from, to], { deck, start, beat }, beats) {
  const near = (b, before, after) => (breath(deck.voiceTrack, start + (b - before) * beat, start + (b + after) * beat, start + b * beat) - start) / beat;
  const isChopNext = to === beats - ENDING;
  return [near(from, 0.75, 0.25), isChopNext ? to : near(to, 0.25, 0.5)];
}

function enter({ deck, start, beat, rate, shift }, startTime, beatClock) {
  deck.setRate(rate);
  deck.setKeylock(true);
  deck.setKeyShift(shift);
  deck.seek(Math.max(0, start - PICKUP_BEATS * beat));
  deck.play(startTime - PICKUP_BEATS * beatClock);
}

function scheduleStems(parts, role, { deck, levels }, turns, clock, beats) {
  const drums = spansOf(parts, role, 'beat');
  const inside = (spans, b) => spans.some(([from, to]) => b >= from && b < to);
  const isHost = role === 'host';
  const stateAt = (b) => {
    if (b >= beats) return isHost ? [1, 1] : [0, 0];
    if (isHost && b < 0) return [1, 1];
    const beat = inside(drums, b) ? levels.beat : 0;
    return [beat, inside(turns, b) ? (beat ? levels.own : levels.voice) : 0];
  };
  const edges = [0, ...drums.flat(), ...turns.flat(), beats].sort((a, b) => a - b);
  deck.stepStems(isHost ? [1, 1] : [0, 0], mergeEdges(edges, (RAMP * 1.5) / (clock(1) - clock(0)))
    .map(({ at, after }) => ({ at: clock(at), levels: stateAt(after + 1e-4) })), RAMP);
}

// Bordas quase juntas viram uma só, porque duas rampas não podem se cruzar: vale a
// hora da primeira e o estado de depois da ÚLTIMA.
export function mergeEdges(edges, gap) {
  const groups = [];
  for (const b of edges) {
    if (groups.length && b - groups.at(-1).at <= gap) groups.at(-1).after = b;
    else groups.push({ at: b, after: b });
  }
  return groups;
}

// Nos últimos 4 tempos o grave de quem segura a batida sai; volta com a música.
function scheduleLows(parts, role, { deck }, clock, beats) {
  const out = lowOutAt(beats);
  if (!spansOf(parts, role, 'beat').some(([from, to]) => from <= out && to > out)) return;
  const { low } = deck.strip.state;
  deck.strip.scheduleEq('low', low, KILL_DB, clock(out) - RAMP, RAMP);
  deck.strip.scheduleEq('low', KILL_DB, low, clock(beats) - RAMP, RAMP);
}

// A última palavra de cada vez ecoa por cima da resposta da outra.
function scheduleEcho(fx, turns, clock, beatClock, hushAt) {
  fx.cancelAutomation();
  fx.setEchoTime(beatClock * 0.75);
  const { gain } = fx.echoSend;
  gain.setValueAtTime(0, fx.ctx.currentTime);
  const throws = turns.map(([, to]) => to);
  if (hushAt !== null) throws.push(hushAt);
  for (const b of throws) {
    gain.setValueAtTime(0, clock(b - 0.75));
    gain.linearRampToValueAtTime(ECHO_LEVEL, clock(b - 0.5));
    gain.setValueAtTime(ECHO_LEVEL, clock(b));
    gain.linearRampToValueAtTime(0, clock(b) + 0.03);
  }
}

function playChops(ctx, parts, { deck, start, beat, rate, levels }, clock, beats) {
  const first = beats - ENDING;
  const range = [start, start + first * beat];
  const syllable = pickSyllable(deck.voiceTrack, ...range, Math.max(...CHOPS.map(([, size]) => size)) * beat);
  if (!syllable) return [];
  return scheduleChops(ctx, deck.voiceTrack, syllable, CHOPS.map(([b, size, volume]) => [first + b, size, volume]), {
    clock, rate, loudness: syllable.level * levels.voice, destination: deck.sourceInput,
  });
}

// Terminou (ou foi cancelado): a casa volta inteira e as convidadas saem.
export function endShow(ctx, cast, chops) {
  const now = ctx.currentTime;
  const { host, ...guests } = cast;
  host.deck.releaseStems('full');
  host.deck.strip.cancelAutomation();
  host.deck.strip.apply(host.deck.strip.state);
  for (const source of chops) { try { source.stop(now + LEAVE_SECONDS); } catch { /* já parou */ } }
  for (const { deck, fx } of Object.values(guests)) {
    deck.output.gain.cancelScheduledValues(now);
    deck.output.gain.setValueAtTime(deck.output.gain.value, now);
    deck.output.gain.linearRampToValueAtTime(0, now + LEAVE_SECONDS);
    fx?.close();
  }
}
