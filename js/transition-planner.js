// Planeja a próxima transição do Auto DJ: QUAL técnica e QUANDO (sem áudio:
// testável no Node). O executor é o transition-performer.js.
//
// Tempos (b = batidas da música que sai, contadas do começo da transição):
//   MISTURA: começa no ponto de saída. As duas tocam juntas por 64/32/16 tempos.
//            swapBeat = o "1" em que o GRAVE troca de dono:
//              - a nova tem drop? O grave troca NO DROP dela, e a que sai some
//                nos 8 tempos seguintes (a pista nunca fica sem peso);
//              - sem drop? Troca na frase em que o grave da nova entra.
//   CORTE:   o corte ("o 1") cai no ponto de saída; a preparação (eco, roll,
//            filtro…) vem antes. A nova entra no corte, direto no drop (ou na
//            intro, quando a energia desce), na velocidade original dela.

import { entryDrop, snapToPhrase } from './auto-dj-plan.js';
import { firstPhraseStart, nextPhraseStart } from './beatgrid.js';
import { bassAt, beatsUntilBass, isFullBass, isQuietAt, liveExit } from './phrase-map.js';
import { STYLES, rankStyles } from './transition-styles.js';
import { syncRate } from './tempo-sync.js';

const LEAD_SECONDS = 0.5;
const FADE_SECONDS = 4;
const MIX_LENGTHS = { blend: [64, 32, 16], bassSwap: [32, 16], filter: [16, 32] };
const TAIL_BEATS = 8;          // depois da troca no drop, a que sai some em 8 tempos

// options: { immediate, history, forcedStyle, keyLabel,
//            exitAt (s: sair antes do final), styleWeight(id) (gosto aprendido) }
export function planStyled(from, to, fromSummary, toSummary, now, options = {}) {
  const { immediate = false, history = [], forcedStyle = null, keyLabel = 'tom ?', exitAt = null, styleWeight } = options;
  if (!from.grid) return planFade(from, to, fromSummary, now, immediate);

  const rate = from.currentBpm && to.bpm ? syncRate(from.currentBpm, to.bpm) : 1;
  const period = from.grid.period;
  const dropTime = entryDrop(toSummary);
  const drop = to.grid && dropTime != null ? snapToPhrase(to.grid, dropTime) : null;
  const energyDelta = (toSummary?.energy ?? 5) - (fromSummary?.energy ?? 5);
  const mixOut = exitAt ?? outroStart(from, fromSummary);

  const ranking = rankStyles({
    gap: Math.abs(rate - 1),
    hasGrids: Boolean(to.grid),
    keyLabel,
    energyDelta,
    hasDrop: drop != null,
    outroBeats: mixOut != null ? (from.duration - mixOut) / period : 0,
    introBeats: drop != null ? drop / to.grid.period : 0,
    // Bumbo cheio dos dois lados? A troca tem que ser curta e seca.
    denseExit: mixOut != null && isFullBass(bassAt(fromSummary?.phrases, mixOut + period)),
  }, history, styleWeight).filter((option) => option.possible);

  const forced = forcedStyle && ranking.find((option) => option.id === forcedStyle);
  const choice = forced || ranking[0];
  const style = STYLES[choice.id];
  const anchor = style.kind === 'cut' ? style.anchor : 0;
  const earliest = from.position + LEAD_SECONDS * from.rate + anchor * period;
  const alive = (time, needBeats) => (immediate ? time : liveExit(fromSummary?.phrases, time, needBeats, earliest));
  let outPoint = chooseOutPoint(from, mixOut, immediate, anchor);

  let lengthBeats;
  let toOffset;
  let toStartBeat;
  let toRate;
  let swapBeat = null;
  let dropLanding = false;
  if (style.kind === 'mix') {
    let musicLeft = (from.duration - outPoint) / period;
    const lengths = MIX_LENGTHS[choice.id].filter((L) => L !== 64 || Math.abs(energyDelta) <= 1);
    const lands = (L) => drop != null && drop - L * to.grid.period >= 0;
    // Mistura longa só se a nova tem INTRO desse tamanho (antes do drop).
    // Sem intro conhecida, 32–64 tempos juntas = duas vozes cantando por cima
    // uma da outra. Aí a passagem é curta.
    const together = lengths.find((L) => musicLeft >= L && lands(L)) ?? 16;
    dropLanding = lands(together);
    // A que sai precisa estar viva até a troca: se for preciso, começa antes.
    outPoint = alive(outPoint, together);
    musicLeft = (from.duration - outPoint) / period;
    toOffset = dropLanding ? drop - together * to.grid.period : firstPhraseStart(to.grid, 16);
    toStartBeat = 0;
    toRate = rate;
    if (dropLanding) {
      swapBeat = together;
      lengthBeats = together + Math.max(0, Math.min(TAIL_BEATS, Math.floor(musicLeft - together)));
    } else {
      // Grave da nova já na entrada: troca no meio. Só entra depois: troca lá.
      const bassIn = beatsUntilBass(toSummary?.phrases, toOffset + to.grid.period, 16);
      swapBeat = bassIn === 16 && musicLeft >= 16 + TAIL_BEATS ? 16 : 8;
      lengthBeats = swapBeat === 16 ? 16 + TAIL_BEATS : 16;
    }
  } else {
    lengthBeats = anchor + style.tail;
    outPoint = alive(outPoint, 0);
    // Entrar pela intro só se ela tiver corpo: senão a pista esvazia no corte.
    const introAt = to.grid ? firstPhraseStart(to.grid, 16) : 0;
    const intro = choice.id === 'reverb'
      || (choice.id === 'echo' && energyDelta <= -2 && !isQuietAt(toSummary?.phrases, introAt));
    dropLanding = !intro && drop != null;
    toOffset = dropLanding ? drop : (to.grid ? firstPhraseStart(to.grid, 16) : 0);
    toStartBeat = anchor;
    toRate = 1;   // entra sozinha: toca na velocidade (e no tom) original
  }

  const beatClock = period / from.rate;
  const musicStart = outPoint - anchor * period;
  const startTime = now + (musicStart - from.position) / from.rate;
  return {
    style: choice.id,
    label: style.label,
    kind: style.kind,
    reason: forced ? 'escolhida por você'
      : forcedStyle ? `${STYLES[forcedStyle].label} não dá aqui (BPM muito diferente para misturar), então: ${choice.reason}`
        : choice.reason,
    alternatives: ranking.filter((o) => o.id !== choice.id).slice(0, 2).map((o) => STYLES[o.id].label),
    anchor,
    lengthBeats,
    period,
    beatClock,
    musicStart,              // segundos da música que sai onde a transição começa
    outPoint,                // segundos da música que sai: ponto de saída / corte
    startTime,
    cutTime: startTime + anchor * beatClock,
    duration: lengthBeats * beatClock,
    endTime: startTime + lengthBeats * beatClock,
    toStartTime: startTime + toStartBeat * beatClock,
    toOffset,
    toRate,
    rate,
    swapBeat,
    dropTime: dropLanding ? startTime + (style.kind === 'cut' ? anchor : swapBeat) * beatClock : null,
    dropLanding,
    onPhrase: true,
    describe: style.describe({ lengthBeats, swapBeat, dropLanding }),
  };
}

function planFade(from, to, summary, now, immediate) {
  const earliest = from.position + LEAD_SECONDS * from.rate;
  const outPoint = immediate ? earliest : Math.max(earliest, summary?.mixOutTime ?? from.duration - 10);
  const startTime = now + (outPoint - from.position) / from.rate;
  const lengthBeats = 8;
  const beatClock = FADE_SECONDS / lengthBeats;
  return {
    style: 'fade', label: STYLES.fade.label, kind: 'mix', reason: 'sem grade de batidas nesta música',
    alternatives: [], anchor: 0, lengthBeats, period: beatClock * from.rate, beatClock,
    musicStart: outPoint, outPoint, startTime, cutTime: startTime, duration: FADE_SECONDS,
    endTime: startTime + FADE_SECONDS, toStartTime: startTime,
    toOffset: to.grid ? firstPhraseStart(to.grid, 16) : 0, toRate: 1, rate: 1,
    dropLanding: false, onPhrase: false, describe: STYLES.fade.describe(),
  };
}

// Onde começa o final da que sai. Final achado cedo demais (medley, parte
// calma no meio da música) não vale: aí usa os últimos 32 tempos.
const MIN_OUT_SHARE = 0.6;
const OUTRO_BEATS = 32;
function outroStart(from, summary) {
  if (!summary) return null;
  const mixOut = summary.mixOutTime;
  if (mixOut != null && mixOut >= MIN_OUT_SHARE * from.duration) return mixOut;
  return Math.max(0, from.duration - OUTRO_BEATS * from.grid.period);
}

// Ponto de saída em segundos da música que sai. "anchor" = quantos tempos de
// preparação vêm ANTES dele (precisam caber no futuro).
function chooseOutPoint(from, mixOut, immediate, anchor) {
  const earliest = from.position + LEAD_SECONDS * from.rate + anchor * from.grid.period;
  if (!immediate && mixOut != null) {
    const planned = snapToPhrase(from.grid, mixOut);
    if (planned >= earliest) return planned;
  }
  // "Pular": a cada 8 tempos (resposta rápida). Ponto já passou: próxima frase de 16.
  return nextPhraseStart(from.grid, earliest, immediate ? 8 : 16);
}
