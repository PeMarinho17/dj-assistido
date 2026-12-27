// Quem combina com quem no mashup, e em que pedaço de cada música (só contas).

import { beatIndexAt, beatTime, isPhraseStart } from './beatgrid.js';
import { SHOWS, partsOf } from './mashup-shows.js';
import { syncRate } from './tempo-sync.js';
import { voiceShift } from './voice-key.js';

const MAX_STRETCH = 0.1;      // além de 10% a voz fica apressada (ou arrastada)
const PHRASE = 16;
const EDGE_BEATS = 2;         // folga antes e depois do pedaço
const MIN_SUNG = 0.5;         // convidada que não canta não conversa
const NEXT_BONUS = 1.3;       // a próxima da fila vira a convidada: é um anúncio dela
const MIN_FULL = 0.5;          // batida emprestada tem que ser a parte cheia da música
const UNSURE_KEY = 0.7;

// Ficha da convidada em cima da música da casa: { rate, shift, score } ou null.
// host: { bpm (o de agora), key, semitones }   song: { bpm, key }
export function pairing(host, song, { isNext = false } = {}) {
  if (!host.bpm || !song.bpm) return null;
  const rate = syncRate(host.bpm, song.bpm);
  const stretch = Math.abs(rate - 1);
  if (stretch > MAX_STRETCH) return null;
  const isUnsure = [host.key, song.key].some((key) => !key || key.confidenceLabel === 'baixa');
  // A convidada toca com o tom travado: a velocidade não mexe no tom dela.
  const shift = isUnsure ? 0 : voiceShift({ key: song.key, semitones: 0 }, { key: host.key, semitones: host.semitones });
  if (shift === null) return null;   // os tons brigam
  const tune = isUnsure ? UNSURE_KEY : 1 - Math.abs(shift) * 0.12;
  return { rate, shift, score: (1 - stretch * 4) * tune * (isNext ? NEXT_BONUS : 1) };
}

// Quanto (0 a 1) deste pedaço da música tem voz / tem a batida cheia.
export const sungShare = (song, from, to) => overlap(song.regions ?? [], from, to);
export const fullShare = (song, from, to) => overlap((song.sections ?? []).filter((s) => s.kind === 'drop'), from, to);

function overlap(ranges, from, to) {
  let sum = 0;
  for (const { start, end } of ranges) sum += Math.max(0, Math.min(end, to) - Math.max(start, from));
  return sum / Math.max(0.001, to - from);
}

// Nota de um papel com o show começando em "start" (s da música), ou null se não serve.
// beat = quantos segundos DESTA música cabem num tempo do show.
export function roleScore(kind, role, song, start, beat) {
  const at = (b) => start + b * beat;
  let [score, weight] = [0, 0];
  for (const { from, to, beat: drums, voice, chop } of partsOf(kind)) {
    const size = to - from;
    if (drums === role) {
      const full = fullShare(song, at(from), at(to));
      if (full < MIN_FULL && voice !== role && size >= 8) return null;
      score += size * full;
      weight += size;
    }
    if (voice === role && !chop) {
      const sung = sungShare(song, at(from), at(to));
      // A voz dela sem a batida dela: se não cantar, fica um buraco.
      const isAlone = drums !== role;
      if (isAlone && sung < MIN_SUNG && size >= 8) return null;
      score += size * sung * (isAlone ? 2 : 1);
      weight += size * (isAlone ? 2 : 1);
    }
  }
  return weight ? score / weight : null;
}

// Os melhores começos de frase da CONVIDADA: [{ start, score }], melhor primeiro.
export function clipStarts(kind, role, song, rate, hostBeat, avoid = [], only = null) {
  const beat = hostBeat * rate;
  const length = SHOWS[kind].beats * beat;
  const margin = EDGE_BEATS * beat;
  const list = [];
  // only: o pedaço que já está separado, se houver.
  for (const start of only !== null ? [only] : phraseStarts(song.grid, margin, song.duration - length - margin)) {
    if (avoid.some((used) => Math.abs(used - start) < length * 0.75)) continue;   // esse pedaço já foi
    const score = roleScore(kind, role, song, start, beat);
    if (score !== null) list.push({ start, score });
  }
  return list.sort((a, b) => b.score - a.score);
}

// Onde começar na música da CASA, entre "from" e "until" (s dela). O show tem que
// caber inteiro e, de preferência, a volta cai na parte cheia.
export function hostStart(kind, song, from, until) {
  const { period } = song.grid;
  const length = SHOWS[kind].beats * period;
  let best = null;
  for (const start of phraseStarts(song.grid, from, until - length)) {
    const score = roleScore(kind, 'host', song, start, period);
    if (score === null) continue;
    const landing = fullShare(song, start + length, start + length + PHRASE * period);
    const wait = (start - from) / (PHRASE * period);   // cada frase de espera custa um pouco
    const total = score + 0.6 * landing - 0.04 * wait;
    if (!best || total > best.total) best = { start, total };
  }
  return best;
}

export function phraseStarts(grid, from, until) {
  const list = [];
  for (let i = Math.ceil(beatIndexAt(grid, from) - 1e-6); beatTime(grid, i) <= until; i++) {
    if (!isPhraseStart(grid, i, PHRASE)) continue;
    list.push(beatTime(grid, i));
    i += PHRASE - 1;
  }
  return list;
}

// O pedaço da convidada que vai para o deck, em segundos da música.
export function clipRange(beats, start, beat) {
  return [start - EDGE_BEATS * beat, start + (beats + EDGE_BEATS) * beat];
}
