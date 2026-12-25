// Sons de festa feitos na hora, sem nenhum arquivo:
//   SUBIDA:  ruído + tom subindo, que termina EXATAMENTE no próximo começo de frase
//   IMPACTO: a "pancada" que cai junto com o drop
//   SIRENE:  toca enquanto você segura
//   BUZINA:  a clássica de baile
// Tudo passa por um volume próprio (não mexe nas músicas).

import { getReverbImpulse } from './send-fx.js';

const BUS_GAIN = 0.5;
const FADE = 0.02;

export class Sfx {
  constructor(ctx, destination) {
    this.ctx = ctx;
    this.bus = gain(ctx, BUS_GAIN);
    this.bus.connect(destination);
    this.room = gain(ctx, 0.35);
    const reverb = ctx.createConvolver();
    reverb.buffer = getReverbImpulse(ctx);
    this.room.connect(reverb).connect(this.bus);
    this.siren = null;
    this.noise = null;
  }

  // endTime: instante (relógio do áudio) em que a subida termina e o impacto bate.
  riser(endTime) {
    const { ctx } = this;
    const start = ctx.currentTime + 0.02;
    const noise = this.#noiseSource();
    const band = ctx.createBiquadFilter();
    band.type = 'bandpass';
    band.Q.value = 1.2;
    band.frequency.setValueAtTime(300, start);
    band.frequency.exponentialRampToValueAtTime(9000, endTime);
    const level = gain(ctx, 0);
    level.gain.setValueAtTime(0.001, start);
    level.gain.exponentialRampToValueAtTime(0.7, endTime - FADE);
    level.gain.linearRampToValueAtTime(0, endTime);
    noise.connect(band).connect(level).connect(this.bus);

    const tone = ctx.createOscillator();
    tone.type = 'sawtooth';
    tone.frequency.setValueAtTime(110, start);
    tone.frequency.exponentialRampToValueAtTime(880, endTime);
    const toneLevel = gain(ctx, 0);
    toneLevel.gain.setValueAtTime(0.001, start);
    toneLevel.gain.exponentialRampToValueAtTime(0.12, endTime - FADE);
    toneLevel.gain.linearRampToValueAtTime(0, endTime);
    tone.connect(toneLevel).connect(this.bus);
    toneLevel.connect(this.room);
    for (const source of [noise, tone]) { source.start(start); source.stop(endTime + 0.05); }
    this.impact(endTime);
  }

  impact(when = this.ctx.currentTime + 0.01) {
    const { ctx } = this;
    const body = ctx.createOscillator();
    body.frequency.setValueAtTime(150, when);
    body.frequency.exponentialRampToValueAtTime(38, when + 0.35);
    const bodyLevel = gain(ctx, 0);
    bodyLevel.gain.setValueAtTime(0.9, when);
    bodyLevel.gain.exponentialRampToValueAtTime(0.001, when + 0.9);
    body.connect(bodyLevel).connect(this.bus);
    const crash = this.#noiseSource();
    const high = ctx.createBiquadFilter();
    high.type = 'highpass';
    high.frequency.value = 1500;
    const crashLevel = gain(ctx, 0);
    crashLevel.gain.setValueAtTime(0.45, when);
    crashLevel.gain.exponentialRampToValueAtTime(0.001, when + 1.1);
    crash.connect(high).connect(crashLevel).connect(this.bus);
    crashLevel.connect(this.room);
    for (const source of [body, crash]) { source.start(when); source.stop(when + 1.2); }
  }

  startSiren() {
    if (this.siren) return;
    const { ctx } = this;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    osc.type = 'square';
    osc.frequency.value = 760;
    const lfo = ctx.createOscillator();
    lfo.type = 'triangle';
    lfo.frequency.value = 3;
    const depth = gain(ctx, 260);
    lfo.connect(depth).connect(osc.frequency);
    const soft = ctx.createBiquadFilter();
    soft.frequency.value = 2600;
    const level = gain(ctx, 0);
    level.gain.setTargetAtTime(0.22, now, 0.02);
    osc.connect(soft).connect(level).connect(this.bus);
    level.connect(this.room);
    osc.start();
    lfo.start();
    this.siren = { level, stop: (t) => { osc.stop(t); lfo.stop(t); } };
  }

  stopSiren() {
    if (!this.siren) return;
    const now = this.ctx.currentTime;
    this.siren.level.gain.cancelScheduledValues(now);
    this.siren.level.gain.setTargetAtTime(0, now, 0.03);
    this.siren.stop(now + 0.3);
    this.siren = null;
  }

  // Acordes dos tons pedidos (código da roda), um por vez e depois juntos:
  // é assim que se ouve se dois tons combinam.
  chord(codes) {
    const start = this.ctx.currentTime + 0.05;
    codes.forEach((code, i) => this.#triad(code, start + i * 0.9, 0.8));
    if (codes.length > 1) for (const code of codes) this.#triad(code, start + codes.length * 0.9, 1.6);
  }

  #triad(code, when, length) {
    const { ctx } = this;
    const minor = code.endsWith('A');
    // 8B = Dó maior e 8A = Lá menor; cada número a mais sobe 7 semitons.
    const root = ((((minor ? 9 : 0) + 7 * (parseInt(code, 10) - 8)) % 12) + 12) % 12;
    const level = gain(ctx, 0);
    level.gain.setValueAtTime(0, when);
    level.gain.linearRampToValueAtTime(0.12, when + 0.03);
    level.gain.setValueAtTime(0.12, when + length * 0.6);
    level.gain.linearRampToValueAtTime(0, when + length);
    level.connect(this.bus);
    for (const step of [0, minor ? 3 : 4, 7, 12]) {
      const osc = ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.value = 220 * 2 ** ((root + step - 9) / 12);
      osc.connect(level);
      osc.start(when);
      osc.stop(when + length + 0.02);
    }
  }

  // Pa · pa · paaaa
  horn() {
    let when = this.ctx.currentTime + 0.01;
    for (const length of [0.13, 0.13, 0.75]) {
      this.#blast(when, length);
      when += length + 0.06;
    }
  }

  #blast(when, length) {
    const { ctx } = this;
    const level = gain(ctx, 0);
    level.gain.setValueAtTime(0, when);
    level.gain.linearRampToValueAtTime(0.16, when + 0.015);
    level.gain.setValueAtTime(0.16, when + length);
    level.gain.linearRampToValueAtTime(0, when + length + 0.06);
    level.connect(this.bus);
    level.connect(this.room);
    for (const hz of [466, 470, 588, 699]) {
      const osc = ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(hz, when);
      osc.frequency.linearRampToValueAtTime(hz * 0.96, when + length + 0.06);
      osc.connect(level);
      osc.start(when);
      osc.stop(when + length + 0.08);
    }
  }

  #noiseSource() {
    if (!this.noise) {
      this.noise = this.ctx.createBuffer(1, this.ctx.sampleRate * 2, this.ctx.sampleRate);
      const data = this.noise.getChannelData(0);
      for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    }
    const source = this.ctx.createBufferSource();
    source.buffer = this.noise;
    source.loop = true;
    return source;
  }
}

function gain(ctx, value) {
  const node = ctx.createGain();
  node.gain.value = value;
  return node;
}
