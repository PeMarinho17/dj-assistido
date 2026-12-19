// Um deck = uma música decodificada na memória + controles de tocar/pausar/parar.
//
// Por que AudioBuffer (decodeAudioData) e não <audio>? Porque nas próximas etapas
// vamos analisar o arquivo inteiro (BPM, beatgrid) e mudar playbackRate com
// precisão. Detalhe: um AudioBufferSourceNode só pode tocar UMA vez, então
// a cada play criamos um novo e guardamos a posição por conta própria.

import { smoothSetParam } from './audio-params.js';
import { createBeatgrid, withPhraseStartAt } from './beatgrid.js';
import { detectTempo } from './bpm-detect.js';
import { ChannelStrip } from './channel-strip.js';
import { trackNameFromFile } from './format.js';
import { computeWaveform } from './waveform-data.js';

export class Deck {
  constructor(ctx, destination, label) {
    this.ctx = ctx;
    this.label = label;
    // música → canal (EQ + filtro) → volume → destino (crossfader)
    this.strip = new ChannelStrip(ctx);
    this.output = ctx.createGain(); // volume do canal
    this.strip.output.connect(this.output);
    this.output.connect(destination);

    this.buffer = null;
    this.waveform = null;  // dados para desenhar (ver waveform-data.js)
    this.name = '';
    this.isLoading = false;
    this.isAnalyzing = false;
    this.tempo = null;     // resultado do detector: { bpm, confidence, ... }
    this.grid = null;      // beatgrid: batidas e frases (ver beatgrid.js)
    this.rate = 1;         // velocidade (1 = original; 1,03 = +3%)
    this.isPlaying = false;
    this.source = null;
    this.offset = 0;       // posição (s) na música quando pausada
    this.startedAt = 0;    // ctx.currentTime do último play
    this.onEnded = null;   // callback quando a música acaba sozinha
    this.volume = 1;       // posição do fader de volume do canal (0 a 1)
  }

  get isLoaded() { return this.buffer !== null; }
  get duration() { return this.buffer ? this.buffer.duration : 0; }

  // BPM original da música (null se não detectado).
  get bpm() { return this.tempo ? this.tempo.bpm : null; }
  // BPM que está saindo agora, já com a velocidade aplicada.
  get currentBpm() { return this.bpm ? this.bpm * this.rate : null; }

  get position() {
    if (!this.isPlaying) return this.offset;
    // Com rate 1,05, a cada 1 s de relógio andamos 1,05 s na música.
    // max(0, …): se o play foi agendado para o futuro, ainda não andou.
    const elapsed = Math.max(0, this.ctx.currentTime - this.startedAt) * this.rate;
    return Math.min(this.offset + elapsed, this.duration);
  }

  // Muda a velocidade. Se estiver tocando, "fecha a conta" da posição antes,
  // porque daqui para frente o tempo da música anda num ritmo diferente.
  setRate(rate) {
    if (this.isPlaying) {
      this.offset = this.position;
      this.startedAt = this.ctx.currentTime;
      this.source.playbackRate.setValueAtTime(rate, this.ctx.currentTime);
    }
    this.rate = rate;
  }

  // Correção manual do detector (ex.: leu 70 mas a música é 140).
  multiplyBpm(factor) {
    if (!this.tempo) return;
    this.tempo = { ...this.tempo, bpm: this.tempo.bpm * factor };
    this.#updateGrid(); // BPM novo = grade nova
  }

  // Correção manual: a batida mais perto da agulha vira o começo de uma frase.
  setPhraseStartHere() {
    if (this.grid) this.grid = withPhraseStartAt(this.grid, this.position);
  }

  #updateGrid() {
    this.grid = createBeatgrid(this.tempo, this.waveform, this.duration);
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
      this.rate = 1;
      this.tempo = null;
      this.grid = null;

      // Dá um respiro para a tela mostrar "Analisando BPM…" antes do cálculo.
      this.isAnalyzing = true;
      await new Promise((resolve) => setTimeout(resolve, 30));
      try {
        this.tempo = detectTempo(buffer);
        this.#updateGrid();
      } catch (error) {
        console.warn('Falha ao detectar BPM', error); // a música toca mesmo assim
      }
    } finally {
      this.isLoading = false;
      this.isAnalyzing = false;
    }
  }

  // when = instante no relógio do áudio (ctx.currentTime) para começar.
  // 0 = agora. Agendar no futuro é o que deixa a entrada na frase precisa:
  // o motor de áudio começa naquela amostra exata, sem depender da tela.
  play(when = 0) {
    if (!this.buffer || this.isPlaying) return;
    const source = this.ctx.createBufferSource();
    source.buffer = this.buffer;
    source.playbackRate.value = this.rate;
    source.connect(this.strip.input);
    source.onended = () => this.#handleEnded(source);
    source.start(when, this.offset);

    this.source = source;
    this.startedAt = Math.max(when, this.ctx.currentTime);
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
