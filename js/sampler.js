// SAMPLER: 4 bancos de 8 botões que tocam por cima das músicas.
//
// Três jeitos de tocar (pad.mode):
//   once: toca inteiro; tocar de novo recomeça do zero
//   hold: toca enquanto você segura
//   loop: liga e desliga; entra no começo do próximo compasso e segue a batida
//         da música no ar, mesmo se você mexer na velocidade
//
// Aqui só tem som. A tela é o sampler-page.js e o que fica salvo, o sampler-store.js.

import { correction, loopRate, waitFor } from './sampler-timing.js';

export const BANKS = 4;
export const PADS = 8;              // por banco
const FADE = 0.008;                 // some em 8 ms: sem estalo
const BAR = 4;                      // tempos do compasso

export class Sampler {
  // clock(): { beat, beatSeconds } da música no ar, ou null se nada toca.
  constructor(ctx, destination, clock) {
    this.ctx = ctx;
    this.clock = clock;
    this.bus = ctx.createGain();
    this.bus.connect(destination);
    this.onBeat = false;            // sons soltos também esperam a próxima batida
    this.pads = new Array(BANKS * PADS).fill(null);   // { name, mode, volume, beats, buffer }
    this.voices = new Map();        // índice do botão → o que está tocando
  }

  setVolume(level) {
    this.volume = level;
    this.bus.gain.setTargetAtTime(level * level, this.ctx.currentTime, 0.01);
  }

  setPad(index, pad) {
    this.stop(index);
    this.pads[index] = pad;
  }

  setPadVolume(index, volume) {
    const pad = this.pads[index];
    if (!pad) return;
    pad.volume = volume;
    this.voices.get(index)?.gain.gain.setTargetAtTime(volume * volume, this.ctx.currentTime, 0.01);
  }

  press(index) {
    const pad = this.pads[index];
    if (!pad?.buffer) return;
    const wasPlaying = this.voices.has(index);
    this.stop(index);
    if (pad.mode === 'loop' && wasPlaying) return;
    this.#start(index, pad);
  }

  release(index) {
    if (this.pads[index]?.mode === 'hold') this.stop(index);
  }

  // 'waiting' (espera a batida), 'playing' ou ''.
  stateOf(index) {
    const voice = this.voices.get(index);
    if (!voice) return '';
    return voice.startAt > this.ctx.currentTime ? 'waiting' : 'playing';
  }

  stop(index) {
    const voice = this.voices.get(index);
    if (!voice) return;
    this.voices.delete(index);
    const now = this.ctx.currentTime;
    voice.gain.gain.cancelScheduledValues(now);
    voice.gain.gain.setTargetAtTime(0, now, FADE / 3);
    voice.source.stop(now + FADE * 2);
  }

  stopAll() {
    for (const index of [...this.voices.keys()]) this.stop(index);
  }

  #start(index, pad) {
    const { ctx } = this;
    const clock = this.clock();
    const isLoop = pad.mode === 'loop';
    const source = ctx.createBufferSource();
    source.buffer = pad.buffer;
    source.loop = isLoop;
    const gain = ctx.createGain();
    gain.gain.value = pad.volume * pad.volume;
    source.connect(gain).connect(this.bus);

    const waits = clock && pad.mode !== 'hold' && (isLoop || this.onBeat);
    const { delay, late } = waits ? waitFor(clock, isLoop ? BAR : 1) : { delay: 0, late: 0 };
    const voice = { source, gain, pad, startAt: ctx.currentTime + delay, rate: 1, fold: 1, beat: 0, checkedAt: 0 };
    if (isLoop && pad.beats && clock) Object.assign(voice, loopRate(pad.beats, pad.buffer.duration, clock.beatSeconds));
    voice.checkedAt = voice.startAt;
    voice.beat = late * voice.rate * beatsPerSecond(pad);
    source.playbackRate.value = voice.rate;
    source.onended = () => { if (this.voices.get(index) === voice) this.voices.delete(index); };
    source.start(delay ? voice.startAt : 0, late * voice.rate);
    this.voices.set(index, voice);
  }

  // A cada quadro da tela: os loops acompanham a batida da música no ar.
  follow() {
    if (!this.voices.size) return;
    const now = this.ctx.currentTime;
    const clock = this.clock();
    for (const voice of this.voices.values()) {
      const { pad } = voice;
      if (pad.mode !== 'loop' || !pad.beats || now <= voice.checkedAt) continue;
      voice.beat += (now - voice.checkedAt) * voice.rate * beatsPerSecond(pad);
      voice.checkedAt = now;
      if (!clock) continue;
      const base = loopRate(pad.beats, pad.buffer.duration, clock.beatSeconds);
      voice.fold = base.fold;
      voice.rate = base.rate * correction(voice.beat / base.fold, clock.beat);
      voice.source.playbackRate.value = voice.rate;
    }
  }
}

// Tempos do loop por segundo, na velocidade original dele.
const beatsPerSecond = (pad) => (pad.beats ?? 0) / pad.buffer.duration;
