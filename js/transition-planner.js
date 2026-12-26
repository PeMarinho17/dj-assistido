// Planeja a próxima transição do Auto DJ: QUAL técnica e QUANDO (sem áudio:
// testável no Node). O executor é o transition-performer.js.
//
// Como decide:
//   1. dá nota para as técnicas neste contexto (transition-styles.js);
//   2. lista as opções: onde sair (algumas frases antes ou depois do previsto),
//      onde a nova entra (casando o drop, ou por um começo de frase) e por
//      quantos tempos as duas ficam juntas;
//   3. ENSAIA cada opção (rehearsal.js) e fica com a que vai soar melhor.
//
// Tempos (b = batidas da música que sai, contadas do começo da transição):
//   MISTURA: começa no ponto de saída. swapBeat = o "1" em que o GRAVE troca de
//            dono (no drop da nova, se der). Depois a que sai some em 8 tempos.
//   A nova chega no DROP só quando a batida dela é reta (house). Em funk, trap e
//   sertanejo (groove.js) ela entra pela intro: a troca é antes do drop
//   (buildBeats) e ele cai sozinho, com a preparação que o produtor fez.
//   CORTE:   o corte ("o 1") cai no ponto de saída; a preparação (eco, roll…)
//            vem antes. A nova entra na velocidade original dela.

import { entryDrop, firstFall, snapToPhrase } from './auto-dj-plan.js';
import { firstPhraseStart, nextPhraseStart } from './beatgrid.js';
import { MIX_LIMIT } from './compatibility.js';
import { isSteadyBeat } from './groove.js';
import { isBusy, rehearse, singingShare, voicesTogether } from './rehearsal.js';
import { STYLES, VOICE_TAIL_BEATS, rankStyles } from './transition-styles.js';
import { semitones, syncRate } from './tempo-sync.js';
import { voiceShift } from './voice-key.js';
import { voiceParts } from './transition-voices.js';

const LEAD_SECONDS = 0.5;
const FADE_SECONDS = 4;
const HURRY_LIMIT = 0.06;      // "Pular": sem tempo de encontrar no meio, a nova só anda até 6%
const MIX_LENGTHS = { blend: [64, 32, 16], bassSwap: [32, 16], filter: [16, 32] };
const VOICE_LENGTHS = { acapella: [16, 8], tease: [16, 32, 8] };
const TAIL_BEATS = 8;          // depois da troca, a que sai some em 8 tempos
const PHRASE = 16;
const PHRASES_BEFORE = 6;      // sai até 6 frases antes do previsto…
const PHRASES_AFTER = 2;       // …ou 2 depois, se soar melhor
const ENTRY_PHRASES = 8;       // entradas testadas: as 8 primeiras frases da nova…
const ENTRY_MAX_SHARE = 0.35;  // …sem pular mais de 35% dela
const COST = { early: 0.03, late: 0.05, shorter: 0.05, quick: 0.15, noDrop: 0.12, entry: 0.03 };
const BUILD_BEATS = [16, 32, 8, 4];   // espera entre a troca e o drop da nova (batida quebrada)
const BUILD_MIXES = [16, 32, 8];   // tempos juntas antes disso: a voz da nova sobre a batida da outra
const SINGS_SOLO = 0.6;        // para a voz segurar sozinha, tem que cantar em 60% do trecho
const SINGS_CHOP = 0.35;       // para picotar basta uma sílaba boa
const SINGS_A_BIT = 0.1;       // menos que isto a que sai não canta: a voz da nova já pode aparecer
const WORTH_HEARING = 0.2;     // "Outro jeito" oferece técnicas a partir desta parte da nota da melhor
const CLOSE_ENOUGH = 0.5;      // técnicas com menos de metade da nota da melhor nem são ensaiadas

// options: { immediate, history, forcedStyle, keyLabel,
//            leadSeconds (não começar antes disto), exitAt (s: sair antes do final), styleWeight(id) (gosto aprendido),
//            hasVoice(deck, [de, até]): dá para contar com a voz separada ali?
//            voiceHeard(deck, de, até): voz medida no trecho separado, 0 a 1 (null = não sei) }
export function planStyled(from, to, fromSummary, toSummary, now, options = {}) {
  const { immediate = false, history = [], forcedStyle = null, keyLabel = 'tom ?', exitAt = null, styleWeight, hasVoice = null, voiceHeard = null, leadSeconds = LEAD_SECONDS } = options;
  // Relógio e posição têm que ser do MESMO instante. O ensaio leva dezenas de
  // milésimos e o áudio não espera: ler a posição depois atrasaria a entrada.
  const position = from.position;
  if (!from.grid) return planFade(from, to, fromSummary, now, immediate);

  const rate = from.currentBpm && to.bpm ? syncRate(from.currentBpm, to.bpm) : 1;
  const period = from.grid.period;
  const steady = isSteadyBeat(to);
  const dropTime = steady ? entryDrop(toSummary) : firstFall(toSummary);
  const drop = to.grid && dropTime != null ? snapToPhrase(to.grid, dropTime, steady ? PHRASE : 4) : null;
  const energyDelta = (toSummary?.energy ?? 5) - (fromSummary?.energy ?? 5);
  const mixOut = exitAt ?? outroStart(from, fromSummary);
  // Dá para misturar? Vale a diferença entre as velocidades ORIGINAIS: até a
  // hora, a que toca já andou metade do caminho (ver meetingRate).
  const gap = immediate || !from.bpm || !to.bpm ? Math.abs(rate - 1) : Math.abs(syncRate(from.bpm, to.bpm) - 1);
  const tooFast = immediate && gap > HURRY_LIMIT;

  // Quanto afinar a voz de uma para cantar sobre a batida da outra (voice-key.js).
  const tune = tunings(from, to, fromSummary, toSummary, rate);
  const clash = keyLabel === 'tom choca';

  const ranking = rankStyles({
    gap: tooFast ? MIX_LIMIT + gap : gap,
    hasGrids: Boolean(to.grid),
    keyLabel,
    energyDelta,
    hasDrop: drop != null,
    outroBeats: mixOut != null ? (from.duration - mixOut) / period : 0,
    introBeats: drop != null ? drop / to.grid.period : 0,
    canTune: tune.from != null && tune.to != null,
    stems: Boolean(hasVoice),   // se ela serve em cada ponto, quem vê é withVoice
  }, history, styleWeight).filter((option) => option.possible);

  const forced = forcedStyle && ranking.find((option) => option.id === forcedStyle);
  const context = { from, to, position, rate, drop, steady, mixOut, immediate, leadSeconds, energyDelta, hasVoice, voiceHeard, clash };
  const choice = (forced && rehearseAll([forced], context)) ?? rehearseAll(ranking, context);
  const style = STYLES[choice.id];
  const { anchor, outPoint, toOffset, swapBeat, lengthBeats, dropLanding, buildBeats = 0, busy, stems, fromSings } = choice.option;
  const shift = style.tunes ? tune[style.tunes.side] ?? 0 : 0;
  const toStartBeat = anchor;
  const toRate = style.kind === 'mix' ? rate : 1;   // no corte ela entra sozinha: velocidade (e tom) original

  const beatClock = period / from.rate;
  const musicStart = outPoint - anchor * period;
  const startTime = now + (musicStart - position) / from.rate;
  return {
    style: choice.id,
    label: style.label,
    kind: style.kind,
    reason: choice.id === forcedStyle ? 'escolhida por você'
      : forcedStyle ? `${STYLES[forcedStyle].label} não dá aqui (${STYLES[forcedStyle].needsVoice ? `precisa ${STYLES[forcedStyle].kind === 'mix' ? 'do mesmo BPM, ' : ''}da voz separada e de alguém cantando na hora certa` : 'BPM muito diferente para misturar'}), então: ${choice.reason}`
        : choice.reason,
    alternatives: ranking.filter((o) => o.id !== choice.id).slice(0, 2).map((o) => STYLES[o.id].label),
    others: ranking.filter((o) => o.id !== choice.id && o.score >= ranking[0].score * WORTH_HEARING).map((o) => o.id),
    anchor,
    lengthBeats,
    period,
    beatClock,
    fromRate: from.rate,     // velocidade da que sai quando esta conta foi feita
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
    buildBeats,              // tempos entre a troca e o drop da nova (0 = não se aplica)
    busy,
    clash,
    tune: shift,             // semitons da voz enquanto ela canta sobre a outra
    stems,                   // usa a voz separada?
    fromSings,               // a que sai está cantando na hora da troca?
    voiceParts: choice.option.voiceParts,
    voices: voicesTogether(from, to, choice.option, choice.option.fold),   // tempos com voz nas duas (null = não sei)
    quality: choice.quality,   // nota do ensaio (0 a 1)
    onPhrase: true,
    describe: style.describe({ lengthBeats, swapBeat, dropLanding, buildBeats, stems, fromSings, tune: shift })
      + (style.kind === 'cut' && buildBeats ? `, ${buildBeats} tempos antes do drop dela` : ''),
  };
}

// O mesmo plano começando noutro instante do relógio (e, se a velocidade da que
// sai mudou, andando no ritmo dela).
export function movePlan(plan, startTime, speed = 1) {
  const at = (time) => (time == null ? time : startTime + (time - plan.startTime) / speed);
  const sameTempo = plan.kind === 'mix' && plan.onPhrase;
  return {
    ...plan,
    startTime, cutTime: at(plan.cutTime), endTime: at(plan.endTime), toStartTime: at(plan.toStartTime), dropTime: at(plan.dropTime),
    duration: plan.duration / speed, beatClock: plan.beatClock / speed,
    fromRate: plan.fromRate * speed, rate: plan.rate * speed, toRate: sameTempo ? plan.toRate * speed : plan.toRate,
  };
}

// Um plano guardado, com a hora certa de agora. null = o ponto já passou.
const TOO_LATE_SECONDS = 0.3;
export function retimePlan(plan, from, now) {
  const wait = (plan.musicStart - from.position) / from.rate;
  return wait < TOO_LATE_SECONDS ? null : movePlan(plan, now + wait, from.rate / plan.fromRate);
}

// Semitons para a voz da que sai (from) e para a da nova (to). null = não dá.
function tunings(from, to, fromSummary, toSummary, rate) {
  if (!from.keylockNode || !to.keylockNode) return { from: null, to: null };   // navegador sem o processador
  const out = { key: fromSummary?.keyOut ?? fromSummary?.key, semitones: (from.keylock ? 0 : semitones(from.rate)) + (from.keyShift ?? 0) };
  const into = { key: toSummary?.keyIn ?? toSummary?.key, semitones: (to.keylock ? 0 : semitones(rate)) + (to.keyShift ?? 0) };
  return { from: voiceShift(out, into), to: voiceShift(into, out) };
}

function planFade(from, to, summary, now, immediate) {
  const earliest = from.position + LEAD_SECONDS * from.rate;
  const outPoint = immediate ? earliest : Math.max(earliest, summary?.mixOutTime ?? from.duration - 10);
  const startTime = now + (outPoint - from.position) / from.rate;
  const lengthBeats = 8;
  const beatClock = FADE_SECONDS / lengthBeats;
  return {
    style: 'fade', label: STYLES.fade.label, kind: 'mix', reason: 'sem grade de batidas nesta música',
    alternatives: [], others: [], fromRate: from.rate, anchor: 0, lengthBeats, period: beatClock * from.rate, beatClock,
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

// Ensaia as técnicas mais bem cotadas em todos os pontos possíveis e devolve a
// melhor: { ...técnica, option, quality }.
function rehearseAll(ranking, context) {
  const top = ranking[0].score;
  let best = null;
  for (const candidate of ranking) {
    if (best && candidate.score < top * CLOSE_ENOUGH) break;
    for (const option of optionsFor(candidate.id, context)) {
      const quality = rehearse(context.from, context.to, option, option.fold);
      const total = candidate.score * quality * Math.exp(-option.cost);
      if (!best || total > best.total + 1e-9) best = { ...candidate, option, quality, total };
    }
  }
  return best;
}

// Todas as opções de uma técnica: ponto de saída × entrada da nova.
function optionsFor(id, context) {
  const { from, to, rate, drop, steady, energyDelta, clash } = context;
  const style = STYLES[id];
  const anchor = style.kind === 'cut' ? style.anchor : 0;
  const list = [];
  for (const out of outPoints(context, anchor)) {
    const musicLeft = (from.duration - out.time) / from.grid.period;
    const add = (option, cost) => {
      const full = withVoice({
        style: id, anchor, outPoint: out.time, clash, busy: false, swapBeat: null, cost: out.cost + cost, ...option,
      }, context);
      if (full) list.push(full);
    };
    if (style.kind === 'cut') {
      const fold = to.bpm && from.currentBpm ? to.bpm / from.currentBpm : 1;
      const lengthBeats = anchor + style.tail;
      // (No picote a preparação é ele mesmo: a nova já pode cair no drop.)
      if (drop != null && !steady && !style.needsVoice) {
        for (const build of builds(to, drop)) add({ toOffset: build.time, dropLanding: false, buildBeats: build.beats, lengthBeats, fold }, build.cost);
        continue;
      }
      if (drop != null) add({ toOffset: drop, dropLanding: true, lengthBeats, fold }, 0);
      // Quando a energia desce, entrar pelo começo da música é até melhor.
      const noDrop = energyDelta <= -2 && (id === 'reverb' || id === 'echo') ? -0.1 : COST.noDrop;
      for (const entry of entries(to)) add({ toOffset: entry.time, dropLanding: false, lengthBeats, fold }, noDrop + entry.cost);
      continue;
    }
    const fold = to.bpm * rate > from.currentBpm * 1.5 ? 2 : to.bpm * rate < from.currentBpm * 0.75 ? 0.5 : 1;
    const addMix = (toOffset, swapBeat, dropLanding, cost, buildBeats = 0) => {
      const room = Math.floor(musicLeft - swapBeat);
      const tail = id === 'acapella' ? VOICE_TAIL_BEATS : Math.min(TAIL_BEATS, room);
      if (tail < 1 || tail > room) return;
      add({
        toOffset, swapBeat, dropLanding, buildBeats, fold, lengthBeats: swapBeat + tail,
        busy: isBusy(from, to, out.time, toOffset, swapBeat, fold),
      }, cost + (buildBeats || style.needsVoice ? leaveCost(out, swapBeat) - out.cost : 0));
    };
    // Com a voz de uma e a batida da outra não falta preparação: a troca é no
    // drop da nova, mesmo em funk.
    if (style.needsVoice) {
      VOICE_LENGTHS[id].forEach((L, index) => {
        const toOffset = drop - L * fold * to.grid.period;
        if (drop != null && toOffset >= 0) addMix(toOffset, L, true, index * COST.shorter);
      });
      if (drop == null) for (const entry of entries(to)) addMix(entry.time, 16, false, COST.noDrop + entry.cost);
      continue;
    }
    if (drop != null && !steady) {
      BUILD_MIXES.forEach((L, index) => {
        if (clash && L > 16) return;
        for (const build of builds(to, drop, L * fold)) addMix(build.time, L, false, build.cost + index * COST.shorter, build.beats);
      });
      continue;
    }
    const lengths = MIX_LENGTHS[id].filter((L) => (L !== 64 || Math.abs(energyDelta) <= 1) && (L <= 16 || !clash));
    lengths.forEach((L, index) => {
      const toOffset = drop - L * fold * to.grid.period;
      if (drop != null && toOffset >= 0) addMix(toOffset, L, true, index * COST.shorter);
    });
    for (const entry of entries(to)) {
      for (const L of id === 'blend' ? [32, 16] : [16, 8]) {
        addMix(entry.time, L, false, COST.noDrop + entry.cost + (L === 8 ? COST.quick : 0));
      }
    }
  }
  return list;
}

// Completa a opção com o que a voz separada permite. null = a técnica depende da
// voz e ela não serve aqui (ninguém canta na hora certa, ou ainda não separou).
function withVoice(option, { from, to, hasVoice, voiceHeard }) {
  const singing = (deck, start, end) => voiceHeard?.(deck, start, end) ?? singingShare(deck, start, end);
  const { kind, needsVoice } = STYLES[option.style];
  const { period } = from.grid;
  const parts = voiceParts(option, kind, period, to.grid?.period ?? 0);
  const stems = Boolean(hasVoice && hasVoice(from, parts.from) && (!parts.to || hasVoice(to, parts.to)));
  if (!stems) return needsVoice ? null : { ...option, stems: false };
  const swapTime = option.outPoint + (option.swapBeat ?? 0) * period;
  const sings = (beats) => singing(from, swapTime - beats * period, swapTime);
  if (option.style === 'acapella') {
    const share = singing(from, swapTime, swapTime + VOICE_TAIL_BEATS * period);
    if (share == null || share < SINGS_SOLO) return null;
  }
  if (option.style === 'chop' && (sings(option.anchor) ?? 0) < SINGS_CHOP) return null;
  if (option.style === 'tease') {
    const share = singing(to, option.toOffset, option.toOffset + option.swapBeat * option.fold * to.grid.period);
    if (share == null || share < SINGS_SOLO) return null;
  }
  // Não sei onde tem voz? Na mistura, conta que tem; no corte, não arrisca o vazio.
  const fromSings = option.style === 'chop' || (kind === 'cut' ? (sings(2) ?? 0) >= SINGS_SOLO : (sings(Math.min(16, option.swapBeat)) ?? 1) >= SINGS_A_BIT);
  return { ...option, stems, fromSings, voiceParts: parts, busy: false };
}

// Começos de frase por onde a nova pode entrar.
function entries(to) {
  if (!to.grid) return [{ time: 0, cost: 0 }];
  const first = firstPhraseStart(to.grid, PHRASE);
  const list = [{ time: first, cost: 0 }];
  for (let k = 1; k < ENTRY_PHRASES; k++) {
    const time = first + k * PHRASE * to.grid.period;
    if (time > ENTRY_MAX_SHARE * to.duration) break;
    list.push({ time, cost: k * COST.entry });
  }
  return list;
}

// Entrando pela intro, a voz da nova vai POR CIMA da batida da que sai. Então o
// certo é a troca (e não o começo) cair no fim da parte cheia dela.
function leaveCost(out, swapBeat) {
  if (out.k == null) return out.cost;
  const away = out.k + swapBeat / PHRASE;
  return away < 0 ? -away * COST.early : away * COST.late;
}

// Batida quebrada: entradas pela intro, contadas de trás para frente a partir do
// drop. "together" = tempos em que as duas tocam juntas (0 no corte).
function builds(to, drop, together = 0) {
  const list = BUILD_BEATS
    .map((beats, index) => ({ beats, time: drop - (beats + together) * to.grid.period, cost: index * COST.shorter }))
    .filter((build) => build.time >= 0);
  // Intro menor que isso: no corte, a nova entra do comecinho.
  if (!list.length && together === 0) list.push({ beats: Math.round(drop / to.grid.period), time: 0, cost: 0 });
  return list;
}

// Pontos de saída possíveis (s da música que sai), sempre em começo de frase.
// "anchor" = tempos de preparação que vêm ANTES dele (precisam caber no futuro).
function outPoints({ from, position, mixOut, immediate, leadSeconds }, anchor) {
  const { grid } = from;
  const earliest = position + leadSeconds * from.rate + anchor * grid.period;
  const near = (time) => time < from.duration - grid.period;
  if (!immediate && mixOut != null) {
    const planned = snapToPhrase(grid, mixOut);
    const list = [];
    for (let k = -PHRASES_BEFORE; k <= PHRASES_AFTER; k++) {
      const time = planned + k * PHRASE * grid.period;
      if (time >= earliest && near(time)) list.push({ time, k, cost: k < 0 ? -k * COST.early : k * COST.late });
    }
    if (list.length) return list.sort((x, y) => x.cost - y.cost);
  }
  // "Pular": a cada 8 tempos (resposta rápida). Ponto já passou: próxima frase de 16.
  const size = immediate ? 8 : PHRASE;
  const first = nextPhraseStart(grid, earliest, size);
  return [0, 1, 2, 3]
    .map((k) => ({ time: first + k * size * grid.period, cost: k * COST.late }))
    .filter((point, k) => k === 0 || near(point.time));
}
