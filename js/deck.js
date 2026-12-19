// Um deck = uma música decodificada na memória + controles de tocar/pausar/parar.
//
// Por que AudioBuffer (decodeAudioData) e não <audio>? Porque nas próximas etapas
// vamos analisar o arquivo inteiro (BPM, beatgrid) e mudar playbackRate com
// precisão. Detalhe: um AudioBufferSourceNode só pode tocar UMA vez, então
// a cada play criamos um novo e guardamos a posição por conta própria.

import { smoothSetParam } from './audio-params.js';
import { trackNameFromFile } from './format.js';
import { computeWaveform } from './waveform-data.js';

export class Deck {
  constructor(ctx, destination, label) {
    this.ctx = ctx;
    this.label = label;
    // Saída do deck. Nas próximas etapas os filtros/efeitos entram aqui.
    this.output = ctx.createGain();
    this.output.connect(destination);

    this.buffer = null;
    this.waveform = null;  // dados para desenhar (ver waveform-data.js)
    this.name = '';
    this.isLoading = false;
    this.isPlaying = false;
    this.source = null;
    this.offset = 0;       // posição (s) na música quando pausada
    this.startedAt = 0;    // ctx.currentTime do último play
    this.onEnded = null;   // callback quando a música acaba sozinha
    this.volume = 1;       // posição do fader de volume do canal (0 a 1)
  }

  get isLoaded() { return this.buffer !== null; }
  get duration() { return this.buffer ? this.buffer.duration : 0; }

  get position() {
    if (!this.isPlaying) return this.offset;
    const elapsed = this.ctx.currentTime - this.startedAt;
    return Math.min(this.offset + elapsed, this.duration);
  }

  // Volume do canal. O ouvido percebe volume de forma logarítmica, então
  // elevar ao quadrado deixa o fader mais "natural" que uma reta: o meio do
  // fader fica bem mais baixo que o topo, como num mixer de verdade.
  // O máximo é 1 (volume original): não amplificamos, para não distorcer.
  setVolume(level) {
    this.volume = Math.min(1, Math.max(0, level));
    smoothSetParam(this.output.gain, this.volume * this.volume, this.ctx);
  }

  async load(file) {
    this.stop();
    this.isLoading = true;
    try {
      const data = await file.arrayBuffer();
      const buffer = await decode(this.ctx, data);
      this.waveform = computeWaveform(buffer);
      this.buffer = buffer;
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

  // Pula para um ponto da música (em segundos). Se estiver tocando, continua
  // tocando de lá: paramos a fonte atual e criamos outra no novo ponto.
  seek(seconds) {
    if (!this.buffer) return;
    const wasPlaying = this.isPlaying;
    if (wasPlaying) this.#stopSource();
    this.offset = Math.min(this.duration, Math.max(0, seconds));
    if (wasPlaying) this.play();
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
