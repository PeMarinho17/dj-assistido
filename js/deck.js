// Um deck = uma música decodificada na memória + controles de tocar/pausar/parar.
//
// Por que AudioBuffer (decodeAudioData) e não <audio>? Porque nas próximas etapas
// vamos analisar o arquivo inteiro (BPM, beatgrid) e mudar playbackRate com
// precisão. Detalhe: um AudioBufferSourceNode só pode tocar UMA vez, então
// a cada play criamos um novo e guardamos a posição por conta própria.

import { trackNameFromFile } from './format.js';

export class Deck {
  constructor(ctx, destination, label) {
    this.ctx = ctx;
    this.label = label;
    // Saída do deck. Nas próximas etapas os filtros/efeitos entram aqui.
    this.output = ctx.createGain();
    this.output.connect(destination);

    this.buffer = null;
    this.name = '';
    this.isLoading = false;
    this.isPlaying = false;
    this.source = null;
    this.offset = 0;       // posição (s) na música quando pausada
    this.startedAt = 0;    // ctx.currentTime do último play
    this.onEnded = null;   // callback quando a música acaba sozinha
  }

  get isLoaded() { return this.buffer !== null; }
  get duration() { return this.buffer ? this.buffer.duration : 0; }

  get position() {
    if (!this.isPlaying) return this.offset;
    const elapsed = this.ctx.currentTime - this.startedAt;
    return Math.min(this.offset + elapsed, this.duration);
  }

  async load(file) {
    this.stop();
    this.isLoading = true;
    try {
      const data = await file.arrayBuffer();
      this.buffer = await decode(this.ctx, data);
      this.name = trackNameFromFile(file.name);
      this.offset = 0;
    } finally {
      this.isLoading = false;
    }
  }

  play() {
    if (!this.buffer || this.isPlaying) return;
    const source = this.ctx.createBufferSource();
    source.buffer = this.buffer;
    source.connect(this.output);
    source.onended = () => this.#handleEnded(source);
    source.start(0, this.offset);

    this.source = source;
    this.startedAt = this.ctx.currentTime;
    this.isPlaying = true;
  }

  pause() {
    if (!this.isPlaying) return;
    this.offset = this.position;
    this.#stopSource();
  }

  stop() {
    this.#stopSource();
    this.offset = 0;
  }

  #stopSource() {
    const source = this.source;
    this.source = null; // marca como parada manual, para o onended ignorar
    this.isPlaying = false;
    if (source) {
      source.onended = null;
      source.stop();
      source.disconnect();
    }
  }

  #handleEnded(source) {
    if (source !== this.source) return; // foi um stop manual
    this.source = null;
    this.isPlaying = false;
    this.offset = 0;
    if (this.onEnded) this.onEnded(this);
  }
}

// Usa a forma com callbacks porque funciona em Safari antigo e novo.
function decode(ctx, arrayBuffer) {
  return new Promise((resolve, reject) => {
    ctx.decodeAudioData(arrayBuffer, resolve, reject);
  });
}
