// Beat FX: efeitos que andam no ritmo da música (como nos mixers Pioneer).
// Cada deck tem uma unidade, encaixada entre o EQ e o volume.
//
//   entrada ─ chop (TRANS) ─┬─ seco ──────────────────┬─ saída
//                           └─ efeito escolhido ─ wet ┘
//
// O tamanho (¼, ½, 1, 2, 4 tempos) vira tempo de verdade pelo BPM atual:
//   1 tempo a 128 BPM = 60 / 128 = 0,469 s
//
// ECO      = atraso com repetições (feedback)
// REVERB   = sala grande (reaproveita o "impulso" do send-fx.js)
// FLANGER  = atraso curtinho que varia no ritmo (som de "avião")
// TRANS    = corta o volume no ritmo (picotado), alinhado na batida
//
// Dá para juntar efeitos: o TRANS vem antes, os outros correm lado a lado.

import { getReverbImpulse } from './send-fx.js';

export const EFFECTS = [
  { id: 'echo', label: 'ECO' },
  { id: 'reverb', label: 'REVERB' },
  { id: 'flanger', label: 'FLANGER' },
  { id: 'trans', label: 'TRANS' },
];
export const DIVISIONS = [0.25, 0.5, 1, 2, 4];

const ECHO_FEEDBACK = 0.5;
const FLANGER_BASE = 0.003;   // 3 ms
const FLANGER_DEPTH = 0.0025; // varia ±2,5 ms
const FLANGER_FEEDBACK = 0.6;
const SHARED_LEVEL = 0.75;
const FALLBACK_BEAT = 0.5;    // sem BPM: finge 120 BPM

export class BeatFx {
  // beatInfo(): { beatSeconds, nextBeatTime } — duração de 1 tempo (já com a
  // velocidade) e o instante (relógio do áudio) da próxima batida.
  constructor(ctx, beatInfo) {
    this.ctx = ctx;
    this.beatInfo = beatInfo;
    this.effects = new Set(['echo']);
    this.division = 1;
    this.amount = 0.6;
    this.on = false;       // ligado pelo botão
    this.held = false;     // ligado só enquanto o dedo está no quadro
    this.appliedSeconds = null;

    this.input = ctx.createGain();
    this.output = ctx.createGain();
    this.chop = ctx.createGain();   // TRANS mexe aqui
    const dry = ctx.createGain();
    this.input.connect(this.chop);
    this.chop.connect(dry).connect(this.output);

    // ECO e REVERB: o botão abre/fecha a ENTRADA (send). Desligou, o que já
    // entrou continua soando até sumir: é o "rabo", sem corte seco.
    this.echoSend = gainOf(ctx, 0);
    this.echo = this.#wet();
    this.delay = ctx.createDelay(8);
    const feedback = gainOf(ctx, ECHO_FEEDBACK);
    this.chop.connect(this.echoSend).connect(this.delay);
    this.delay.connect(feedback).connect(this.delay);
    this.delay.connect(this.echo);

    // REVERB
    this.reverbSend = gainOf(ctx, 0);
    this.reverb = this.#wet();
    const convolver = ctx.createConvolver();
    convolver.buffer = getReverbImpulse(ctx);
    this.chop.connect(this.reverbSend).connect(convolver).connect(this.reverb);

    // FLANGER: atraso curto + oscilador lento mexendo no tempo do atraso
    this.flanger = this.#wet();
    this.flangerDelay = ctx.createDelay(0.05);
    this.flangerDelay.delayTime.value = FLANGER_BASE;
    const flangerFeedback = gainOf(ctx, FLANGER_FEEDBACK);
    this.lfo = ctx.createOscillator();
    this.lfo.frequency.value = 0.5;
    const lfoDepth = gainOf(ctx, FLANGER_DEPTH);
    this.lfo.connect(lfoDepth).connect(this.flangerDelay.delayTime);
    this.lfo.start();
    this.chop.connect(this.flangerDelay);
    this.flangerDelay.connect(flangerFeedback).connect(this.flangerDelay);
    this.flangerDelay.connect(this.flanger);

    // TRANS: onda quadrada (+1/−1) somada ao ganho do chop
    this.transDepth = gainOf(ctx, 0);
    this.transDepth.connect(this.chop.gain);
    this.transOsc = null;
  }

  #wet() {
    const wet = gainOf(this.ctx, 0);
    wet.connect(this.output);
    return wet;
  }

  get isActive() { return this.on || this.held; }

  // join: junta com os que já estão escolhidos (tocar de novo tira; sobra sempre um).
  setEffect(id, join = false) {
    const next = new Set(join ? this.effects : []);
    if (!next.has(id)) next.add(id);
    else if (next.size > 1) next.delete(id);
    this.effects = next;
    this.#apply();
  }

  applyPreset({ effects, division, amount }) {
    this.effects = new Set(effects);
    this.division = division;
    this.amount = amount;
    this.#apply();
  }

  hold(on) {
    if (this.held === on) return;
    this.held = on;
    this.#apply();
  }

  setDivision(beats) {
    this.division = beats;
    this.appliedSeconds = null;
    if (this.transOsc) this.#setTrans(true);   // renasce alinhado na batida
    this.update();
  }

  setAmount(x) {
    this.amount = Math.min(1, Math.max(0, x));
    this.#applyLevels();
  }

  toggle() {
    this.on = !this.on;
    this.#apply();
    return this.on;
  }

  // Liga/desliga cada caminho conforme os efeitos escolhidos.
  #apply() {
    this.#applyLevels();
    this.#setTrans(this.#isOn('trans'));
    this.appliedSeconds = null;
    this.update();
  }

  #isOn(id) { return this.isActive && this.effects.has(id); }

  // Só volumes: arrastar a quantidade não reinicia o ritmo do TRANS.
  #applyLevels() {
    const now = this.ctx.currentTime;
    const set = (param, value) => param.setTargetAtTime(value, now, 0.015);
    // Juntos, cada um cede um pouco para a soma não estourar.
    const amount = this.amount * (this.effects.size > 1 ? SHARED_LEVEL : 1);
    set(this.echoSend.gain, this.#isOn('echo') ? 1 : 0);
    set(this.reverbSend.gain, this.#isOn('reverb') ? 1 : 0);
    set(this.echo.gain, amount);
    set(this.reverb.gain, amount * 1.2);
    set(this.flanger.gain, this.#isOn('flanger') ? amount : 0);
    const depth = this.#isOn('trans') ? this.amount / 2 : 0;
    set(this.chop.gain, 1 - depth);
    set(this.transDepth.gain, depth);
  }

  // TRANS: o volume fica entre 1 (aberto) e 1 − quantidade (fechado), trocando
  // a cada meia divisão. O oscilador nasce alinhado na próxima batida.
  #setTrans(on) {
    const now = this.ctx.currentTime;
    if (this.transOsc) {
      this.transOsc.stop(now + 0.02);
      this.transOsc = null;
    }
    if (!on) return;
    const { beatSeconds, nextBeatTime } = this.#beat();
    const osc = this.ctx.createOscillator();
    osc.type = 'square';
    osc.frequency.value = 1 / (this.division * beatSeconds);
    osc.connect(this.transDepth);
    osc.start(Math.max(now, nextBeatTime ?? now));
    this.transOsc = osc;
  }

  #beat() {
    const info = this.beatInfo() || {};
    return {
      beatSeconds: info.beatSeconds || FALLBACK_BEAT,
      nextBeatTime: info.nextBeatTime ?? null,
    };
  }

  // Chamado a cada quadro: se o BPM mudou (SYNC, pitch), reajusta os tempos.
  update() {
    const seconds = this.division * this.#beat().beatSeconds;
    if (this.appliedSeconds !== null && Math.abs(seconds - this.appliedSeconds) < 1e-4) return;
    this.appliedSeconds = seconds;
    const now = this.ctx.currentTime;
    this.delay.delayTime.setTargetAtTime(Math.min(7.9, seconds), now, 0.02);
    this.lfo.frequency.setTargetAtTime(1 / (seconds * 4), now, 0.02); // 1 volta a cada 4 divisões
    if (this.transOsc) this.transOsc.frequency.setTargetAtTime(1 / seconds, now, 0.02);
  }

  off() {
    this.held = false;
    if (this.on) this.toggle();
    else this.#apply();
  }
}

function gainOf(ctx, value) {
  const node = ctx.createGain();
  node.gain.value = value;
  return node;
}
