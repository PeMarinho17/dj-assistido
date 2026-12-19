// Contas do Auto DJ (sem tela e sem áudio: testável no Node).
//
// chooseNext: ordena as músicas da biblioteca pela que mais combina.
// planMix:    decide QUANDO e COMO a próxima entra.
//
// Como a mistura é planejada ("casar os drops"):
//   - A música que sai começa a sair no PONTO DE SAÍDA dela (começo do outro,
//     achado pela biblioteca), ajustado para cair num começo de frase.
//   - A mistura dura 32 tempos (16 se faltar música).
//   - A que entra começa 32 tempos ANTES do drop dela: assim, quando a
//     mistura termina e só ela fica tocando, cai o drop. 💥
//   - BPM muito diferente (> 8%): não acelera a música (o tom ficaria
//     esquisito). Faz um corte rápido de 4 tempos direto no drop.

import { beatIndexAt, beatTime, firstPhraseStart, nextPhraseStart } from './beatgrid.js';
import { compatibility } from './compatibility.js';
import { BIG_CHANGE, syncRate } from './tempo-sync.js';

export const MIX_BEATS = 32;
export const SHORT_MIX_BEATS = 16;
export const CUT_BEATS = 4;
const PHRASE = 16;
const LEAD_SECONDS = 0.5;          // tempo mínimo para agendar
const NO_GRID_CUT_SECONDS = 2;

// Lista de candidatas (só as já analisadas), da que mais combina para a que menos.
// Sem referência (nada tocando): começa pela de menor energia, para aquecer a pista.
export function chooseNext(entries, reference, excludedIds) {
  const ready = entries.filter((e) => e.status === 'ready' && e.summary && !excludedIds.has(e.id));
  if (!reference) {
    return ready
      .map((entry) => ({ entry, match: null }))
      .sort((a, b) => (a.entry.summary.energy ?? 5) - (b.entry.summary.energy ?? 5));
  }
  return ready
    .map((entry) => ({ entry, match: compatibility(reference, entry.summary) }))
    .sort((a, b) => (b.match?.score ?? 0) - (a.match?.score ?? 0));
}

// O começo de frase (de 16) mais perto de "time".
export function snapToPhrase(grid, time) {
  const index = beatIndexAt(grid, time) - grid.phraseOffset;
  return beatTime(grid, Math.round(index / PHRASE) * PHRASE + grid.phraseOffset);
}

// from / to: decks (grid, rate, position, duration, currentBpm, bpm)
// fromSummary / toSummary: resumos da biblioteca (mixOutTime, dropTime)
// immediate: true = "Pular" (entra na próxima frase, sem esperar o outro)
export function planMix(from, to, fromSummary, toSummary, now, { immediate = false } = {}) {
  const rate = from.currentBpm && to.bpm ? syncRate(from.currentBpm, to.bpm) : 1;
  const blend = Boolean(from.grid && to.grid) && Math.abs(rate - 1) <= BIG_CHANGE;
  const style = blend ? 'mistura' : 'corte';

  const outPoint = chooseOutPoint(from, fromSummary, immediate);
  const drop = to.grid && toSummary?.dropTime != null ? snapToPhrase(to.grid, toSummary.dropTime) : null;

  let beats = CUT_BEATS;
  let toOffset;
  let dropLanding = false;
  if (blend) {
    // Tenta 32 tempos; se faltar música (na que sai ou antes do drop da que entra), 16.
    const musicLeft = (from.duration - outPoint) / from.grid.period;
    beats = musicLeft >= MIX_BEATS ? MIX_BEATS : SHORT_MIX_BEATS;
    if (drop != null && drop - beats * to.grid.period < 0 && drop - SHORT_MIX_BEATS * to.grid.period >= 0) {
      beats = SHORT_MIX_BEATS;
    }
    const entry = drop != null ? drop - beats * to.grid.period : -1;
    dropLanding = entry >= 0;
    toOffset = dropLanding ? entry : firstPhraseStart(to.grid, PHRASE);
  } else {
    dropLanding = drop != null;
    toOffset = drop ?? (to.grid ? firstPhraseStart(to.grid, PHRASE) : 0);
  }

  const duration = from.grid ? (beats * from.grid.period) / from.rate : NO_GRID_CUT_SECONDS;
  return {
    style,
    beats,
    rate,                                 // velocidade que a música nova precisaria
    toRate: blend ? rate : 1,             // velocidade que ela vai tocar
    outPoint,                             // em segundos DA MÚSICA que sai
    startTime: now + Math.max(0, outPoint - from.position) / from.rate,
    duration,
    toOffset,
    dropLanding,
    onPhrase: Boolean(from.grid),
  };
}

function chooseOutPoint(from, summary, immediate) {
  const earliest = from.position + LEAD_SECONDS * from.rate;
  if (!from.grid) {
    const planned = immediate ? earliest : (summary?.mixOutTime ?? from.duration - 10);
    return Math.max(earliest, planned);
  }
  if (!immediate && summary?.mixOutTime != null) {
    const planned = snapToPhrase(from.grid, summary.mixOutTime);
    if (planned >= earliest) return planned;
  }
  // "Pular", ou o ponto de saída já passou: próxima frase.
  return nextPhraseStart(from.grid, earliest, PHRASE);
}
