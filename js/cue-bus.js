// Pré-escuta no fone (CUE / PFL): ouvir a próxima música antes do público.
//
// O iPad só tem UMA saída estéreo. O truque dos apps de DJ é dividir:
//   - modo "normal":   master em estéreo nos dois lados (sem fone)
//   - modo "dividido": lado ESQUERDO = master (caixa), lado DIREITO = fone (cue)
//                      → com um cabo divisor, cada lado vai para um aparelho
//   - modo "4 saídas": placa de som com 4 canais (PC): 1-2 = master, 3-4 = fone
//
// Grafo:
//   strip do deck A ─ cueA ─┐
//   strip do deck B ─ cueB ─┴─ cueSum ─ cueLevel ─┐
//   master ──────────────────────── masterInCue ──┴─ fone ─ phones ─┐
//   master ─ masterOut ──────────────────────────────────────────────┴─ merger ─ splitOut ─ saída
//   master ─ direct ─ saída  (modo normal)
//
// A prévia de uma troca (mix-preview.js) também sai por aqui: no fone, sozinha; sem
// fone, direto na saída, com a festa bem baixinha enquanto ela toca.
//
// O cue pega o som DEPOIS do EQ (e do efeito) e ANTES do volume e do crossfader (como num
// mixer de verdade): dá para ouvir uma música com o volume dela no zero.

import { smoothSetParam } from './audio-params.js';

export const CUE_MODES = ['normal', 'split', 'quad'];
const DUCKED = 0.06;   // volume da festa durante a prévia sem fone

export class CueBus {
  constructor(ctx, master, decks) {
    this.ctx = ctx;
    this.mode = 'normal';
    this.mix = 0;         // 0 = só o cue no fone … 1 = só o master no fone
    this.volume = 1;
    this.cueOn = new Map();
    this.preview = null;  // { source, startedAt, offset }

    this.canQuad = ctx.destination.maxChannelCount >= 4;

    // A partir daqui o CueBus decide como o master chega na saída.
    master.disconnect();
    this.direct = gain(ctx, 1);
    master.connect(this.direct).connect(ctx.destination);

    this.cueTaps = new Map();
    this.cueSum = gain(ctx, 1);
    for (const deck of decks) this.addDeck(deck);

    this.cueLevel = gain(ctx, 1);
    this.masterInCue = gain(ctx, 0);
    this.phones = gain(ctx, 1);
    this.cueSum.connect(this.cueLevel).connect(this.phones);
    master.connect(this.masterInCue).connect(this.phones);

    this.masterOut = gain(ctx, 1);
    master.connect(this.masterOut);
    // Sempre estéreo antes de separar canais (música mono sai nos dois lados).
    for (const node of [this.masterOut, this.phones]) {
      node.channelCount = 2;
      node.channelCountMode = 'explicit';
    }

    // O merger junta canais separados numa saída só: entrada 0 = esquerda, 1 = direita…
    // Um de 2 canais (modo dividido) e, se a placa deixar, um de 4.
    this.splitOut = gain(ctx, 0);
    this.splitOut.connect(ctx.destination);
    this.merger = ctx.createChannelMerger(2);
    this.merger.connect(this.splitOut);
    if (this.canQuad) {
      this.merger4 = ctx.createChannelMerger(4);
      this.merger4.connect(this.splitOut);
    }

    // Divisores para separar esquerda/direita (usados no modo 4 saídas).
    this.masterSplitter = ctx.createChannelSplitter(2);
    this.phonesSplitter = ctx.createChannelSplitter(2);

    this.#wire();
  }

  addDeck(deck) {
    const tap = gain(this.ctx, 0);
    deck.preFader.connect(tap);
    tap.connect(this.cueSum);
    this.cueTaps.set(deck, tap);
    this.cueOn.set(deck, false);
  }

  // Liga o CUE de um deck (o botão 🎧 do canal).
  toggleCue(deck) {
    const on = !this.cueOn.get(deck);
    this.cueOn.set(deck, on);
    smoothSetParam(this.cueTaps.get(deck).gain, on ? 1 : 0, this.ctx);
    return on;
  }

  isCued(deck) {
    return this.cueOn.get(deck);
  }

  get anyCue() {
    return [...this.cueOn.values()].some(Boolean);
  }

  // Toca a prévia a partir de "offset" segundos (uma por vez).
  playPreview(buffer, offset = 0) {
    this.stopPreview();
    const source = this.ctx.createBufferSource();
    source.buffer = buffer;
    source.connect(this.mode === 'normal' ? this.ctx.destination : this.phones);
    source.onended = () => { if (this.preview?.source === source) this.stopPreview(); };
    source.start(0, Math.min(buffer.duration, Math.max(0, offset)));
    this.preview = { source, startedAt: this.ctx.currentTime, offset: Math.max(0, offset) };
    this.#applyLevels();
  }

  stopPreview() {
    if (!this.preview) return;
    const { source } = this.preview;
    this.preview = null;
    source.onended = null;
    source.stop();
    source.disconnect();
    this.#applyLevels();
  }

  // Em que segundo da prévia estamos (null = não está tocando).
  get previewTime() {
    return this.preview && this.preview.offset + this.ctx.currentTime - this.preview.startedAt;
  }

  // Modos disponíveis neste aparelho (4 saídas só com placa de som).
  get modes() {
    return this.canQuad ? CUE_MODES : CUE_MODES.slice(0, 2);
  }

  setMode(mode) {
    if (!this.modes.includes(mode)) return;
    this.stopPreview();
    this.mode = mode;
    this.#wire();
  }

  nextMode() {
    const list = this.modes;
    this.setMode(list[(list.indexOf(this.mode) + 1) % list.length]);
    return this.mode;
  }

  // Mistura no fone: 0 = só a pré-escuta, 1 = só o que a festa ouve.
  setMix(x) {
    this.mix = Math.min(1, Math.max(0, x));
    this.#applyLevels();
  }

  setVolume(x) {
    this.volume = Math.min(1, Math.max(0, x));
    this.#applyLevels();
  }

  #applyLevels() {
    // Curva de potência constante: no meio, os dois soam na mesma altura.
    // Com uma prévia no fone, só ela.
    const open = this.preview ? 0 : 1;
    smoothSetParam(this.cueLevel.gain, open * Math.cos(this.mix * Math.PI / 2), this.ctx);
    smoothSetParam(this.masterInCue.gain, open * Math.sin(this.mix * Math.PI / 2), this.ctx);
    smoothSetParam(this.direct.gain, this.mode !== 'normal' ? 0 : this.preview ? DUCKED : 1, this.ctx);
    smoothSetParam(this.phones.gain, this.volume * this.volume, this.ctx);
  }

  #wire() {
    const { ctx } = this;
    this.masterOut.disconnect();
    this.phones.disconnect();
    this.masterSplitter.disconnect();
    this.phonesSplitter.disconnect();

    if (this.mode === 'quad') {
      // A saída passa a ter 4 canais separados (sem misturar entre eles).
      ctx.destination.channelCount = 4;
      ctx.destination.channelInterpretation = 'discrete';
      this.masterOut.connect(this.masterSplitter);
      this.phones.connect(this.phonesSplitter);
      this.masterSplitter.connect(this.merger4, 0, 0);
      this.masterSplitter.connect(this.merger4, 1, 1);
      this.phonesSplitter.connect(this.merger4, 0, 2);
      this.phonesSplitter.connect(this.merger4, 1, 3);
    } else {
      if (this.canQuad) {
        ctx.destination.channelCount = 2;
        ctx.destination.channelInterpretation = 'speakers';
      }
      // Cada entrada do merger vira mono sozinha (média de esquerda e direita).
      this.masterOut.connect(this.merger, 0, 0);
      this.phones.connect(this.merger, 0, 1);
    }

    const split = this.mode !== 'normal';
    smoothSetParam(this.splitOut.gain, split ? 1 : 0, ctx);
    this.#applyLevels();
  }
}

function gain(ctx, value) {
  const node = ctx.createGain();
  node.gain.value = value;
  return node;
}
