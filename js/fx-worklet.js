// Dois efeitos que o navegador não tem prontos, no processador de áudio.
//
// CRUSH:  "estraga" o som como um videogame antigo: segura cada amostra por mais
//         tempo (menos agudo) e arredonda o volume em poucos degraus.
// FREEZE: pega o último instante da música e o sustenta como um acorde parado,
//         somando pedacinhos dele em ordem sorteada. De tempos em tempos (o
//         tamanho escolhido) congela um instante novo.

const CLEAN_RATE = 16000;    // amostras por segundo com pouco efeito…
const DIRTY_RATE = 1800;     // …e com muito
const CLEAN_BITS = 9;
const DIRTY_BITS = 3.5;

class CrushProcessor extends AudioWorkletProcessor {
  static get parameterDescriptors() {
    return [
      { name: 'on', defaultValue: 0, automationRate: 'k-rate' },
      { name: 'amount', defaultValue: 0.6, automationRate: 'k-rate' },
      { name: 'sweep', defaultValue: 0, automationRate: 'k-rate' },   // −1 a 1: vai e vem no ritmo
    ];
  }

  constructor() {
    super();
    this.held = [0, 0];
    this.phase = 1;
  }

  process([input], [output], { on, amount, sweep }) {
    if (on[0] < 0.5 || !input.length) return true;
    const x = Math.min(1, Math.max(0, amount[0]));
    const rate = CLEAN_RATE * (DIRTY_RATE / CLEAN_RATE) ** x * 2 ** (0.6 * sweep[0]);
    const step = rate / sampleRate;
    const levels = 2 ** (CLEAN_BITS + (DIRTY_BITS - CLEAN_BITS) * x) / 2;
    for (let i = 0; i < output[0].length; i++) {
      this.phase += step;
      const fresh = this.phase >= 1;
      if (fresh) this.phase %= 1;
      for (let c = 0; c < output.length; c++) {
        if (fresh) this.held[c] = Math.round((input[c] ?? input[0])[i] * levels) / levels;
        output[c][i] = this.held[c];
      }
    }
    return true;
  }
}

const RING = 16384;             // guarda ~0,37 s do que acabou de tocar
const SLICE_SECONDS = 0.3;
const GRAIN_SECONDS = 0.2;
const GRAINS = 4;               // quantos pedacinhos soam ao mesmo tempo
const FREEZE_LEVEL = 0.85;

class FreezeProcessor extends AudioWorkletProcessor {
  static get parameterDescriptors() {
    return [{ name: 'on', defaultValue: 0, automationRate: 'k-rate' }];
  }

  constructor() {
    super();
    this.ring = [new Float32Array(RING), new Float32Array(RING)];
    this.write = 0;
    this.sliceLength = Math.min(RING, Math.floor(SLICE_SECONDS * sampleRate));
    this.grainLength = Math.floor(GRAIN_SECONDS * sampleRate);
    // Três cópias em rodízio: um pedacinho antigo termina na cópia dele.
    this.slices = Array.from({ length: 3 }, () => [0, 1].map(() => new Float32Array(this.sliceLength)));
    this.current = 0;
    this.grains = Array.from({ length: GRAINS }, () => ({ slice: 0, start: 0, age: 0 }));
    this.window = Float32Array.from({ length: this.grainLength }, (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / this.grainLength));
    this.isOn = false;
    this.every = Infinity;   // segundos entre um congelamento e outro
    this.next = Infinity;
    this.port.onmessage = ({ data }) => { this.next = data.next; this.every = data.every; };
  }

  process([input], [output], { on }) {
    const frames = output[0].length;
    const wanted = on[0] >= 0.5;
    if (wanted && !this.isOn) this.start();
    this.isOn = wanted;
    if (wanted && currentTime >= this.next) {
      this.capture();
      while (this.next <= currentTime) this.next += this.every;
    }
    for (let i = 0; i < frames; i++) {
      for (let c = 0; c < 2; c++) this.ring[c][this.write] = (input[c] ?? input[0])?.[i] ?? 0;
      this.write = (this.write + 1) % RING;
    }
    if (!wanted) return true;
    for (const grain of this.grains) {
      for (let i = 0; i < frames; i++) {
        if (grain.age >= this.grainLength) this.renew(grain);
        const level = this.window[grain.age] * FREEZE_LEVEL;
        for (let c = 0; c < output.length; c++) output[c][i] += this.slices[grain.slice][Math.min(c, 1)][grain.start + grain.age] * level;
        grain.age += 1;
      }
    }
    return true;
  }

  start() {
    this.capture();
    this.grains.forEach((grain, i) => { this.renew(grain); grain.age = Math.floor((i / GRAINS) * this.grainLength); });
  }

  // Copia o que acabou de tocar.
  capture() {
    this.current = (this.current + 1) % this.slices.length;
    for (let c = 0; c < 2; c++) {
      const slice = this.slices[this.current][c];
      for (let i = 0; i < slice.length; i++) slice[i] = this.ring[c][(this.write - slice.length + i + RING) % RING];
    }
  }

  renew(grain) {
    grain.slice = this.current;
    grain.start = Math.floor(Math.random() * (this.sliceLength - this.grainLength));
    grain.age = 0;
  }
}

registerProcessor('crush', CrushProcessor);
registerProcessor('freeze', FreezeProcessor);
