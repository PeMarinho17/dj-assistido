// Executa uma transição planejada (transition-planner.js) no motor de áudio.
//
// A receita da técnica (transition-styles.js) diz como tudo deve estar em
// cada instante. Aqui a gente "amostra" a receita a cada 10 ms e agenda as
// curvas de uma vez (setValueCurveAtTime): crossfader, EQ e filtro dos dois
// canais, volume da batida e da voz, envio de eco e de reverb. Fica preciso mesmo
// se a tela travar.
// Loop roll, freio e picote de voz são agendados à parte (mexem na fonte do som).
//
// Mesma "cara" do AutoTransition: start, cancel, isRunning, isWaiting…

import { equalPowerGains } from './crossfader.js';
import { filterFrequencies } from './channel-strip.js';
import { STEM_LEVELS, createStemSource } from './stem-source.js';
import { STYLES } from './transition-styles.js';
import { pickSyllable, scheduleChops } from './voice-chop.js';

const SAMPLE_SECONDS = 0.01;
const MAX_POINTS = 8192;
const NEUTRAL = { low: 0, mid: 0, high: 0, filter: 0 };
const BRAKE_END_RATE = 0.03;
const EDGE_SECONDS = 0.004;

export class TransitionPerformer {
  // fxOf(deck) → SendFx do deck (eco / reverb)
  // voices → TransitionVoices (a voz separada do trecho da troca)
  constructor(ctx, crossfader, fxOf, voices = null) {
    this.voices = voices;
    this.ctx = ctx;
    this.crossfader = crossfader;
    this.fxOf = fxOf;
    this.timer = null;
    this.current = null;   // { plan, from, to, stateAt, extraSources }
    this.lastEntry = null; // { track, label }: a última música que entrou e como (vai para o histórico)
  }

  get isRunning() { return this.timer !== null; }
  get isWaiting() { return this.isRunning && this.ctx.currentTime < this.current.plan.startTime; }
  get secondsToStart() { return this.current ? Math.max(0, this.current.plan.startTime - this.ctx.currentTime) : 0; }
  get secondsLeft() { return this.current ? Math.max(0, this.current.plan.endTime - this.ctx.currentTime) : 0; }
  // O corte (ou o fim da mistura) já passou? A nova já é "a música".
  get isPastCut() { return this.isRunning && this.ctx.currentTime >= this.current.plan.cutTime; }

  // target: posição final do crossfader (1 = deck B, 0 = deck A)
  start(plan, from, to, target) {
    if (this.isRunning) return;
    const base = { ...from.strip.state };
    const style = STYLES[plan.style];
    const stateAt = (b) => style.state(b, plan, base);
    const fromPos = 1 - target;
    const xfToPosition = (v) => fromPos + (target - fromPos) * v;
    const fx = this.fxOf(from);

    from.strip.cancelAutomation();
    to.strip.cancelAutomation();
    to.strip.apply(NEUTRAL);
    fx.cancelAutomation();
    // Eco de ¾ de tempo: o balanço clássico de dub, menos "metralhadora" que ½.
    fx.setEchoTime(plan.beatClock * (plan.style === 'roll' ? 0.5 : 0.75));

    if (plan.stems) this.voices.attach(plan, from, to);
    // A que sai já estava em "só voz" ou "só base"? A receita parte daí.
    const stemBase = STEM_LEVELS[from.stem];
    this.#scheduleCurves(plan, stateAt, from, to, fx, xfToPosition);

    to.setRate(plan.toRate);
    to.seek(plan.toOffset);
    to.play(plan.toStartTime);
    if (plan.stems) this.#scheduleStems(plan, stateAt, from, to, stemBase);

    const extraSources = [];
    if (style.rolls) extraSources.push(...this.#scheduleRoll(plan, style.rolls, from));
    if (style.brake) this.#scheduleBrake(plan, style.brake, from);
    if (style.chops) extraSources.push(...this.#scheduleChops(plan, style.chops, from));
    if (plan.tune) {
      const [start, end] = style.tunes.beats(plan).map((b) => plan.startTime + b * plan.beatClock);
      (style.tunes.side === 'from' ? from : to).tuneBetween(plan.tune, start, end);
    }

    this.current = { plan, from, to, stateAt, base, fx, extraSources, xfToPosition };
    this.lastEntry = { track: to.waveform, label: style.label };
    this.timer = setTimeout(() => this.#finish(), (plan.endTime - this.ctx.currentTime) * 1000);
  }

  // Cancelar: se ainda nem começou, desfaz tudo; se está no meio, congela
  // o som como está agora e o controle volta para você.
  cancel() {
    if (!this.isRunning) return;
    const { plan, from, to, stateAt, base, fx, extraSources } = this.current;
    const wasWaiting = this.isWaiting;
    clearTimeout(this.timer);
    this.timer = null;
    this.crossfader.cancelRamp();
    from.strip.cancelAutomation();
    to.strip.cancelAutomation();
    fx.close();
    for (const source of extraSources) stopQuietly(source);
    for (const deck of [from, to]) deck.clearTuning();
    if (from.source) {
      from.source.playbackRate.cancelScheduledValues(this.ctx.currentTime);
      from.source.playbackRate.setValueAtTime(from.rate, this.ctx.currentTime);
    }
    if (plan.stems) for (const [deck, side] of [[from, 'from'], [to, 'to']]) {
      deck.releaseStems(wasWaiting ? 'full' : nearestStem(stateAt((this.ctx.currentTime - plan.startTime) / plan.beatClock)[side]));
    }
    if (STYLES[plan.style].rolls) restartAfterRoll(from, plan, this.ctx.currentTime);
    if (wasWaiting) {
      from.strip.apply(base);
      to.strip.apply(NEUTRAL);
      to.stop();
      this.lastEntry = null;
    } else {
      const state = stateAt((this.ctx.currentTime - plan.startTime) / plan.beatClock);
      from.strip.apply(state.from);
      to.strip.apply(state.to);
    }
  }

  #finish() {
    const { plan, from, to, fx, extraSources } = this.current;
    this.timer = null;
    this.crossfader.finishRamp();
    for (const source of extraSources) stopQuietly(source);
    from.stop();
    for (const deck of [from, to]) deck.clearTuning();
    if (plan.stems) { from.releaseStems(); to.releaseStems(); }
    from.strip.cancelAutomation();
    to.strip.cancelAutomation();
    from.strip.apply(NEUTRAL);
    to.strip.apply(NEUTRAL);
    fx.close();
  }

  // Amostra a receita e agenda todas as curvas de uma vez.
  #scheduleCurves(plan, stateAt, from, to, fx, xfToPosition) {
    const points = Math.min(MAX_POINTS, Math.max(2, Math.ceil(plan.duration / SAMPLE_SECONDS) + 1));
    const curves = {};
    const names = ['xfA', 'xfB', 'echo', 'reverb'];
    for (const side of ['from', 'to']) {
      for (const band of ['low', 'mid', 'high']) names.push(`${side}.${band}`);
      names.push(`${side}.lp`, `${side}.hp`);
    }
    for (const name of names) curves[name] = new Float32Array(points);

    for (let i = 0; i < points; i++) {
      const b = (plan.lengthBeats * i) / (points - 1);
      const state = stateAt(b);
      const { a, b: gainB } = channelGains(state, xfToPosition);
      curves.xfA[i] = a;
      curves.xfB[i] = gainB;
      curves.echo[i] = state.echo;
      curves.reverb[i] = state.reverb;
      for (const side of ['from', 'to']) {
        for (const band of ['low', 'mid', 'high']) curves[`${side}.${band}`][i] = state[side][band];
        const { lowpassHz, highpassHz } = filterFrequencies(state[side].filter);
        curves[`${side}.lp`][i] = lowpassHz;
        curves[`${side}.hp`][i] = highpassHz;
      }
    }

    const { startTime: start, duration } = plan;
    this.crossfader.playCurve(curves.xfA, curves.xfB, start, duration,
      (progress) => xfToPosition(stateAt(progress * plan.lengthBeats).xf));
    fx.echoSend.gain.setValueCurveAtTime(curves.echo, start, duration);
    fx.reverbSend.gain.setValueCurveAtTime(curves.reverb, start, duration);
    for (const [side, deck] of [['from', from], ['to', to]]) {
      for (const band of ['low', 'mid', 'high']) {
        deck.strip.bands[band].gain.setValueCurveAtTime(curves[`${side}.${band}`], start, duration);
      }
      deck.strip.lowpass.frequency.setValueCurveAtTime(curves[`${side}.lp`], start, duration);
      deck.strip.highpass.frequency.setValueCurveAtTime(curves[`${side}.hp`], start, duration);
    }
  }

  // Batida e voz de cada lado. A voz separada toca junto com a música inteira
  // (stem-source.js): batida = música − voz, então a voz sai com a diferença.
  #scheduleStems(plan, stateAt, from, to, [baseFull, baseVoice]) {
    const points = Math.min(MAX_POINTS, Math.max(2, Math.ceil(plan.duration / SAMPLE_SECONDS) + 1));
    for (const [side, deck] of [['from', from], ['to', to]]) {
      const [full, voice] = [new Float32Array(points), new Float32Array(points)];
      const [beatNow, voiceNow] = side === 'from' ? [baseFull, baseFull + baseVoice] : [1, 1];
      for (let i = 0; i < points; i++) {
        const state = stateAt((plan.lengthBeats * i) / (points - 1))[side];
        full[i] = (state.beat ?? 1) * beatNow;
        voice[i] = (state.voice ?? 1) * voiceNow - full[i];
      }
      if (deck.voiceTrack) deck.automateStems(full, voice, plan.startTime, plan.duration);
    }
  }

  // Loop roll: a fonte normal para, e entram pedaços em loop cada vez menores,
  // todos começando na mesma batida (o "gaguejar" clássico).
  #scheduleRoll(plan, rolls, from) {
    const clock = (b) => plan.startTime + b * plan.beatClock;
    const loopStart = plan.musicStart + rolls[0][0] * plan.period;
    if (from.source) from.source.stop(clock(rolls[0][0]));
    return rolls.map(([b0, b1, size]) => {
      // Entra e sai em 4 ms: pedaço cortado a seco estala.
      const edges = [from.fullGain, from.voiceGain].map((destination) => {
        const edge = this.ctx.createGain();
        edge.gain.setValueAtTime(0, clock(b0));
        edge.gain.linearRampToValueAtTime(1, clock(b0) + EDGE_SECONDS);
        edge.gain.setValueAtTime(1, clock(b1) - EDGE_SECONDS);
        edge.gain.linearRampToValueAtTime(0, clock(b1));
        edge.connect(destination);
        return edge;
      });
      const source = createStemSource(this.ctx, from.buffer, from.voiceTrack, ...edges);
      source.loop = true;
      source.loopStart = loopStart;
      source.loopEnd = loopStart + size * plan.period;
      source.playbackRate.value = from.rate;
      source.start(clock(b0), loopStart);
      source.stop(clock(b1));
      return source;
    });
  }

  // Picote: uma sílaba da voz deste trecho, repetida no ritmo (voice-chop.js).
  #scheduleChops(plan, hits, from) {
    const longest = Math.max(...hits.map(([, size]) => size)) * plan.period;
    const syllable = pickSyllable(from.voiceTrack, plan.musicStart, plan.outPoint, longest);
    if (!syllable) return [];
    return scheduleChops(this.ctx, from.voiceTrack, syllable, hits, {
      clock: (b) => plan.startTime + b * plan.beatClock,
      rate: from.rate,
      loudness: this.voices.loudnessOf(from),
      destination: from.sourceInput,
    });
  }

  // Freio de vinil: a velocidade cai até quase zero (o tom despenca junto).
  #scheduleBrake(plan, [b0, b1], from) {
    if (!from.source) return;
    const rate = from.source.playbackRate;
    rate.setValueAtTime(from.rate, plan.startTime + b0 * plan.beatClock);
    rate.exponentialRampToValueAtTime(BRAKE_END_RATE, plan.startTime + b1 * plan.beatClock);
  }
}

// Volume dos lados A e B do crossfader neste instante da receita.
function channelGains(state, xfToPosition) {
  if (!state.level) return equalPowerGains(xfToPosition(state.xf));
  const fromIsA = xfToPosition(0) === 0;
  return fromIsA ? { a: state.level.from, b: state.level.to } : { a: state.level.to, b: state.level.from };
}

// O roll agenda a parada da fonte normal. Cancelou? Recria a fonte, no ponto
// certo da música, para ela continuar tocando.
function restartAfterRoll(from, plan, now) {
  if (!from.buffer) return;
  const position = plan.musicStart + ((now - plan.startTime) / plan.beatClock) * plan.period;
  if (from.isPlaying) from.seek(from.position);          // apaga a parada agendada
  else from.seek(Math.max(0, Math.min(from.duration, position)));
  if (!from.isPlaying) from.play();
}

// Cancelou no meio: fica no jeito mais parecido com o que está soando.
function nearestStem({ beat = 1, voice = 1, chop = 0 }) {
  if (chop) return 'full';
  return beat < 0.5 && voice > 0.5 ? 'voice' : voice < 0.5 && beat > 0.5 ? 'base' : 'full';
}

function stopQuietly(source) {
  try { source.stop(); } catch { /* já parou */ }
  source.disconnect();
}
