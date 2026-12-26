// ENSAIO: antes de misturar, o DJ ouve no fone e procura o ponto que encaixa.
// Aqui o app faz o mesmo: para cada opção (onde sair, onde entrar, técnica),
// prevê tempo a tempo como a mistura vai soar e dá uma nota de 0 a 1.
//
// A previsão usa a energia de grave, médio e agudo de cada meio tempo das duas
// músicas (tirada da waveform) × os ganhos da receita. Sem áudio: só contas.
//
// O que tira nota:
//   - buraco: o volume (ou uma das bandas) cai abaixo do normal das duas;
//   - estufa: as duas somadas ficam altas demais;
//   - duas vozes: gente cantando nas duas ao mesmo tempo (voice-detect.js). Se
//     ainda não sabemos onde tem voz, vale "médios das duas cheios";
//   - a nova chega na troca e não segura a pista sozinha.

import { beatTime } from './beatgrid.js';
import { filterFrequencies } from './channel-strip.js';
import { STYLES } from './transition-styles.js';

const STEP = 0.5;              // resolução: meio tempo
const AFTER_BEATS = 16;        // depois da troca, a nova tem que continuar firme
const BANDS = ['low', 'mid', 'high'];
const FLAT = { low: 0, mid: 0, high: 0, filter: 0 };
const OK_DIP_DB = 3.5;
const OK_BAND_DIP_DB = 5;
const OK_BUMP_DB = 2.5;
const BUILD_DIP_DB = 6;         // a intro que prepara o drop pode ser mais vazia (é a tensão)
const TWO_VOICES = 3;           // duas pessoas cantando pesa o triplo de "duas cheias"…
const FAINT_VOICE = 2;          // …uma cantando baixinho por trás da outra também confunde…
const LOUD = 0.16;              // as duas a menos de 8 dB do normal
const FAINT = 0.02;             // a mais baixa ainda se ouve (17 dB abaixo)
const NO_VOICES = 0.3;          // …e voz com batida, ou batida com batida, quase nada
const BUSY_VOICES = 0.2;        // vozes juntas em mais de 1/5 do trecho: a nova espera atrás
const HEARD_VOICE = 0.15;       // voz separada abaixo disso não se ouve
// Alguém cantando: quanto do médio e do agudo é a voz (o resto é a batida).
const VOICE_SHARE = { low: 0, mid: 0.6, high: 0.35 };
const SOLO_DIP_DB = 7;          // voz sozinha antes do corte: vazio de propósito
const cache = new WeakMap();   // grade → energia por meio tempo

// Energia (potência) de cada banda em cada meio tempo da música.
export function beatEnergy(deck) {
  const { grid, waveform } = deck;
  if (!grid || !waveform?.bands) return null;
  const known = cache.get(grid);
  if (known && known.voice === (deck.voice ?? null)) return known;
  const count = Math.max(1, Math.floor((deck.duration - grid.firstBeat) / (grid.period * STEP)));
  const energy = { count, voice: deck.voice ?? null, sings: singsAt(deck, count) };
  for (const band of BANDS) {
    const source = waveform.bands[band];
    const out = new Float32Array(count);
    for (let i = 0; i < count; i++) {
      const from = Math.max(0, Math.floor(beatTime(grid, i * STEP) * waveform.binsPerSecond));
      const to = Math.max(from + 1, Math.floor(beatTime(grid, (i + 1) * STEP) * waveform.binsPerSecond));
      let sum = 0;
      for (let bin = from; bin < to; bin++) sum += (source[bin] || 0) ** 2;
      out[i] = sum / (to - from);
    }
    energy[band] = out;
    energy[`${band}Ref`] = strong(out);
  }
  energy.memo = new Map();
  cache.set(grid, energy);
  return energy;
}

// Em cada meio tempo, tem voz? (null = ainda não sabemos)
function singsAt(deck, count) {
  if (!deck.voice) return null;
  const out = new Uint8Array(count);
  for (const { start, end } of deck.voice.regions) {
    for (let i = Math.max(0, Math.ceil(beatOf(deck.grid, start) / STEP)); i < count && beatTime(deck.grid, i * STEP) < end; i++) out[i] = 1;
  }
  return out;
}

const beatOf = (grid, time) => (time - grid.firstBeat) / grid.period;

// Que parte deste trecho (em segundos da música) tem voz, de 0 a 1. null = não sei.
export function singingShare(deck, from, to) {
  const energy = beatEnergy(deck);
  if (!energy?.sings) return null;
  const first = Math.round(beatOf(deck.grid, from) / STEP);
  const last = Math.max(first + 1, Math.round(beatOf(deck.grid, to) / STEP));
  let sung = 0;
  for (let i = first; i < last; i++) sung += energy.sings[i] ?? 0;
  return sung / (last - first);
}

// Nota (0 a 1) da opção. option: { style, outPoint, toOffset, lengthBeats, swapBeat,
// anchor, dropLanding, buildBeats, busy, clash, stems, fromSings }; fold = tempos da nova por tempo da que sai.
export function rehearse(from, to, option, fold = 1) {
  const a = beatEnergy(from);
  const b = beatEnergy(to);
  if (!a || !b) return 1;
  const key = [option.style, option.outPoint.toFixed(2), option.toOffset.toFixed(2), option.lengthBeats, option.swapBeat,
    option.clash, option.stems, option.fromSings, (from.trimDb - to.trimDb).toFixed(1), fold].join('|');
  // A memória fica na música que entra e vale enquanto a que sai for a mesma.
  if (b.memoFor !== a) { b.memo.clear(); b.memoFor = a; }
  if (!b.memo.has(key)) b.memo.set(key, Math.exp(-cost(a, b, from, to, option, fold).total));
  return b.memo.get(key);
}

// Quantos tempos da mistura têm voz nas duas, altas o bastante para brigar.
// null = ainda não sabemos onde tem voz.
export function voicesTogether(from, to, option, fold = 1) {
  const a = beatEnergy(from);
  const b = beatEnergy(to);
  if (!a?.sings || !b?.sings) return null;
  return cost(a, b, from, to, option, fold).voices * STEP;
}

function cost(a, b, from, to, option, fold) {
  const style = STYLES[option.style];
  const gainA = 10 ** ((from.trimDb ?? 0) / 10);
  const gainB = 10 ** ((to.trimDb ?? 0) / 10);
  const isCut = style.kind === 'cut';
  const startBeat = (option.outPoint - from.grid.firstBeat) / from.grid.period - option.anchor;
  const toBeat = (option.toOffset - to.grid.firstBeat) / to.grid.period;
  const steps = Math.round((option.lengthBeats + AFTER_BEATS) / STEP);
  const levels = { low: new Float32Array(steps), mid: new Float32Array(steps), high: new Float32Array(steps) };
  let clash = 0;
  let voices = 0;
  const heardVoices = a.sings && b.sings;
  const midRef = Math.min(a.midRef * gainA, b.midRef * gainB);

  for (let i = 0; i < steps; i++) {
    const beat = i * STEP;
    const state = beat < option.lengthBeats ? style.state(beat + STEP / 2, option, FLAT) : null;
    const { volumeA, volumeB } = volumes(state);
    const ia = Math.round((startBeat + beat) / STEP);
    const ib = Math.round((toBeat + (isCut ? beat - option.anchor : beat) * fold) / STEP);
    const singsA = Boolean(a.sings?.[ia]);
    const singsB = Boolean(b.sings?.[ib]);
    let midA = 0;
    let midB = 0;
    for (const band of BANDS) {
      const pa = ia >= 0 && ia < a.count ? a[band][ia] * gainA * volumeA * power(state?.from, band, singsA) : 0;
      const heard = isCut ? beat >= option.anchor : true;
      const pb = heard && ib >= 0 && ib < b.count ? b[band][ib] * gainB * volumeB * power(state?.to, band, singsB) : 0;
      levels[band][i] = pa + pb;
      if (band === 'mid') { midA = pa; midB = pb; }
    }
    const weaker = Math.min(midA, midB);
    const both = heardVoices && singsA && singsB && (state?.from.voice ?? 1) > HEARD_VOICE && (state?.to.voice ?? 1) > HEARD_VOICE;
    if (weaker > LOUD * midRef) {
      if (both) voices++;
      clash += both ? TWO_VOICES : heardVoices ? NO_VOICES : 1;
    } else if (both && weaker > FAINT * midRef) {
      clash += FAINT_VOICE;
    }
  }

  let total = 0;
  const all = new Float32Array(steps);
  let quietest = 0;
  let loudest = 0;
  for (const band of BANDS) for (let i = 0; i < steps; i++) all[i] += levels[band][i];
  const refA = BANDS.reduce((sum, band) => sum + a[`${band}Ref`] * gainA, 0);
  const refB = BANDS.reduce((sum, band) => sum + b[`${band}Ref`] * gainB, 0);
  // Entre a troca e o drop da nova, a pista espera o drop: vazio ali é de propósito.
  const swap = (option.swapBeat ?? option.anchor) / STEP;
  const drop = swap + (option.buildBeats ?? 0) / STEP / fold;
  const waiting = (window, size) => (window + size > swap && window < drop ? BUILD_DIP_DB
    : isCut && option.stems && option.fromSings && window < swap ? SOLO_DIP_DB : 0);
  const dips = windows(all, 4).map((p, i) => db(Math.min(refA, refB)) - db(p) - waiting(i, 4));
  quietest = Math.max(...dips);
  loudest = Math.max(...windows(all, 8).map((p) => db(p) - db(Math.max(refA, refB))));
  total += 0.09 * Math.max(0, quietest - OK_DIP_DB);
  total += 0.12 * mean(dips.map((d) => Math.max(0, d - OK_DIP_DB)));
  total += 0.12 * Math.max(0, loudest - OK_BUMP_DB);
  for (const band of ['mid', 'high']) {
    const ref = db(Math.min(a[`${band}Ref`] * gainA, b[`${band}Ref`] * gainB));
    const worst = Math.max(...windows(levels[band], 8).map((p, i) => ref - db(p) - waiting(i, 8)));
    total += 0.05 * Math.max(0, worst - OK_BAND_DIP_DB);
  }
  return { total: total + (0.5 * clash) / steps, voices };
}

// As duas têm voz/synth cheios na maior parte do trecho juntas? Então a nova
// espera mais atrás (receita com p.busy).
export function isBusy(from, to, outPoint, toOffset, beats, fold = 1) {
  const a = beatEnergy(from);
  const b = beatEnergy(to);
  if (!a || !b) return false;
  const startA = (outPoint - from.grid.firstBeat) / from.grid.period;
  const startB = (toOffset - to.grid.firstBeat) / to.grid.period;
  let both = 0;
  let sung = 0;
  for (let beat = 0; beat < beats; beat++) {
    const ia = Math.round((startA + beat) / STEP);
    const ib = Math.round((startB + beat * fold) / STEP);
    const pa = a.mid[ia] ?? 0;
    const pb = b.mid[ib] ?? 0;
    if (a.sings?.[ia] && b.sings?.[ib]) sung++;
    if (pa > 0.35 * a.midRef && pb > 0.35 * b.midRef) both++;
  }
  return both > beats * 0.4 || sung > beats * BUSY_VOICES;
}

function volumes(state) {
  if (!state) return { volumeA: 0, volumeB: 1 };
  if (state.level) return { volumeA: state.level.from ** 2, volumeB: state.level.to ** 2 };
  return { volumeA: Math.cos((state.xf * Math.PI) / 2) ** 2, volumeB: Math.sin((state.xf * Math.PI) / 2) ** 2 };
}

// Ganho (potência) do EQ, da voz separada e, por alto, do filtro nesta banda.
function power(eq, band, sings) {
  if (!eq) return 1;
  const { beat = 1, chop = 0 } = eq;
  const voice = Math.max(chop, eq.voice ?? 1);
  const share = sings ? VOICE_SHARE[band] : 0;
  const p = 10 ** (eq[band] / 10) * ((1 - share) * beat ** 2 + share * voice ** 2);
  if (eq.filter > 0.05) return p * (band === 'low' ? lowLeft(eq.filter) : band === 'mid' ? 1 - 0.6 * eq.filter : 1);
  if (eq.filter < -0.05) return p * (band === 'high' ? 0.1 : band === 'mid' ? 1 + 0.7 * eq.filter : 1);
  return p;
}
// O bumbo mora perto de 80 Hz: o filtro só o apaga quando passa daí.
const lowLeft = (filter) => 1 / (1 + (filterFrequencies(filter).highpassHz / 80) ** 4);

function windows(values, size) {
  const out = [];
  let sum = 0;
  for (let i = 0; i < values.length; i++) {
    sum += values[i];
    if (i >= size) sum -= values[i - size];
    if (i >= size - 1) out.push(Math.max(0, sum) / size);
  }
  return out;
}

const db = (p) => 10 * Math.log10(p + 1e-9);
const mean = (values) => values.reduce((sum, v) => sum + v, 0) / Math.max(1, values.length);

// Nível normal das partes cheias: média do quarto mais forte… sem os picos.
function strong(values) {
  const sorted = Array.from(values).sort((x, y) => y - x);
  return mean(sorted.slice(Math.floor(sorted.length * 0.1), Math.ceil(sorted.length * 0.4))) || 1e-9;
}
