// Mapa da música frase a frase (16 tempos): quanto GRAVE e quanto VOLUME cada
// frase tem. É o que o Auto DJ "lê" para saber se vai pôr bumbo em cima de
// bumbo, onde a nova ganha peso e onde a que sai já esvaziou.
//
// Guardado no resumo da biblioteca: { start, phraseSeconds, bass: [0–1…], level: [dB…], tail: [dB…] }
//   start = instante (s) da primeira frase; bass é relativo às frases mais fortes;
//   tail = volume só dos 4 últimos tempos (a frase chega viva ao fim ou já esvaziou?).

import { beatTime } from './beatgrid.js';

const PHRASE = 16;
const FULL_BASS = 0.6;   // grave ≥ 60% das frases fortes = "tem bumbo/baixo cheio"

export function buildPhraseMap(grid, waveform, duration) {
  if (!grid || !waveform?.low) return null;
  const first = ((grid.phraseOffset % PHRASE) + PHRASE) % PHRASE;
  const bass = [];
  const level = [];
  const tail = [];
  for (let beat = first; beatTime(grid, beat + PHRASE) <= duration; beat += PHRASE) {
    const from = Math.floor(beatTime(grid, beat) * waveform.binsPerSecond);
    const to = Math.floor(beatTime(grid, beat + PHRASE) * waveform.binsPerSecond);
    let low = 0;
    const tailFrom = to - Math.floor((to - from) / 4);
    let power = 0;
    let tailPower = 0;
    for (let bin = from; bin < to; bin++) {
      low += waveform.low[bin] || 0;
      const p = (waveform.rms[bin] * waveform.level) ** 2 || 0;
      power += p;
      if (bin >= tailFrom) tailPower += p;
    }
    bass.push(low / Math.max(1, to - from));
    level.push(10 * Math.log10(1e-9 + power / Math.max(1, to - from)));
    tail.push(10 * Math.log10(1e-9 + tailPower / Math.max(1, to - tailFrom)));
  }
  if (!bass.length) return null;
  const strong = [...bass].sort((a, b) => b - a)[Math.floor(bass.length * 0.1)] || 1;
  return {
    start: beatTime(grid, first),
    phraseSeconds: PHRASE * grid.period,
    bass: bass.map((v) => round(Math.min(1, v / strong))),
    level: level.map((v) => round(v)),
    tail: tail.map((v) => round(v)),
  };
}

// Grave (0–1) da frase em que "time" cai. Antes da 1ª frase = 1ª; sem mapa = null.
export function bassAt(map, time) {
  if (!map) return null;
  const index = Math.floor((time - map.start) / map.phraseSeconds + 1e-3);
  return map.bass[Math.max(0, Math.min(map.bass.length - 1, index))];
}

export const isFullBass = (bass) => bass != null && bass >= FULL_BASS;

// Em quantos tempos a partir de "time" o grave da música entra de vez
// (múltiplo de 16, até "maxBeats"). null = não entra nesse trecho.
export function beatsUntilBass(map, time, maxBeats) {
  if (!map) return null;
  for (let beats = 0; beats <= maxBeats; beats += PHRASE) {
    if (isFullBass(bassAt(map, time + (beats / PHRASE) * map.phraseSeconds))) return beats;
  }
  return null;
}

const MIX_DROP_DB = 8;    // numa mistura, a que sai pode estar até 8 dB mais calma (outro de DJ)
const CUT_DROP_DB = 6;    // num corte, ela precisa estar cheia até o "1"
const MAX_BACK = 5;       // recua no máximo 5 frases

// SAIR ENQUANTO ELA ESTÁ VIVA. Muita música (funk, trap) não tem "outro" de DJ:
// ela esvazia ou acaba de repente. Esperar o final deixa um buraco na pista.
// A partir de "time" (um começo de frase), recua frase por frase até achar um
// ponto em que a música segue forte pelo tempo que ainda vamos precisar dela.
//   needBeats = tempos que ela ainda toca cheia depois do ponto (0 = corte)
export function liveExit(map, time, needBeats, earliest) {
  if (!map) return time;
  const full = strongLevel(map);
  const index = Math.round((time - map.start) / map.phraseSeconds);
  const need = Math.ceil(needBeats / PHRASE);
  const isAlive = (i) => {
    if (i < 1 || i + need > map.level.length) return false;
    if (need === 0) return map.level[i - 1] >= full - CUT_DROP_DB && map.tail[i - 1] >= full - CUT_DROP_DB;
    for (let k = i; k < i + need; k++) if (map.level[k] < full - MIX_DROP_DB || map.tail[k] < full - MIX_DROP_DB) return false;
    return map.tail[i - 1] >= full - MIX_DROP_DB;
  };
  for (let back = 0; back <= MAX_BACK; back++) {
    const at = time - back * map.phraseSeconds;
    if (at < earliest) break;
    if (isAlive(index - back)) return at;
  }
  return time;
}

// A frase em "time" é bem mais calma que o corpo da música?
export function isQuietAt(map, time) {
  if (!map) return false;
  const index = Math.max(0, Math.min(map.level.length - 1, Math.floor((time - map.start) / map.phraseSeconds + 1e-3)));
  return map.level[index] < strongLevel(map) - CUT_DROP_DB;
}

// Volume típico das frases fortes (o 3º quartil).
function strongLevel(map) {
  return [...map.level].sort((a, b) => b - a)[Math.floor(map.level.length * 0.25)];
}

function round(value) {
  return Math.round(value * 100) / 100;
}
