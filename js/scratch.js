// Mão no disco: segura a música do deck, anda com ela para os dois lados e devolve.
//
// Enquanto a mão está no disco, a fonte normal para e quem toca é o
// scratch-worklet.js. Ao soltar há dois jeitos de voltar:
//   returnInTime (SLIP do disco): a música volta para onde estaria se ninguém
//     tivesse encostado. A batida continua encaixada com a do outro deck.
//   sem ele: segue do ponto em que você soltou, como num toca-discos.

import { STEM_LEVELS } from './stem-source.js';

const WINDOW_SECONDS = 2.5;    // música para cada lado da agulha
const REFILL_SECONDS = 1.2;    // chegou perto da borda: manda mais
const FADE_SECONDS = 0.004;
const LEAD_SECONDS = 0.02;     // folga para a fonte normal começar na hora certa

export class Scratch {
  // out: ganho do scratch · gate: ganho da música normal
  constructor(deck, node, out, gate) {
    this.deck = deck;
    this.node = node;
    this.out = out;
    this.gate = gate;
    this.isActive = false;
    this.isHeld = false;
    this.position = 0;
    this.target = 0;
    this.window = null;
    this.returnInTime = true;
    node.port.onmessage = ({ data }) => this.#hear(data);
  }

  grab() {
    const { deck } = this;
    if (this.isHeld || !deck.isLoaded || deck.isLoading) return false;
    if (this.isActive) {   // pegou de novo enquanto o prato voltava
      this.node.port.postMessage({ type: 'grab' });
      this.target = this.position;
    } else {
      const speed = deck.isPlaying ? deck.rate * deck.nudge : 0;
      this.anchor = { position: deck.position, clock: deck.ctx.currentTime };
      this.position = Math.max(0, deck.position - deck.soundLag * speed);   // o que está SAINDO agora
      this.target = this.position;
      this.#sendWindow();
      this.node.port.postMessage({ type: 'grab', position: this.position, speed });
      deck.dropSource();
      this.isActive = true;
      this.#swap(deck.ctx.currentTime, true);
    }
    this.isHeld = true;
    return true;
  }

  // Anda "seconds" de música (negativo = para trás); dt = tempo desde o último toque.
  move(seconds, dt) {
    if (!this.isHeld) return;
    this.target = Math.min(this.deck.duration, Math.max(0, this.target + seconds));
    this.node.port.postMessage({ type: 'move', target: this.target, dt: Math.min(0.04, Math.max(0.005, dt)) });
  }

  // Gira sozinho numa velocidade (−1 = ao contrário).
  spin(speed) {
    if (this.isHeld) this.node.port.postMessage({ type: 'spin', speed: speed * this.deck.rate });
  }

  release() {
    if (!this.isHeld) return;
    this.isHeld = false;
    const { deck } = this;
    if (!deck.isPlaying) {
      this.node.port.postMessage({ type: 'release', speed: 0 });
      return;
    }
    this.node.port.postMessage({ type: 'release', speed: deck.rate });
    if (!this.returnInTime) return;   // espera o prato pegar velocidade ('steady')
    const at = deck.ctx.currentTime + LEAD_SECONDS;
    this.#giveBack(at, this.anchor.position + (at - this.anchor.clock) * deck.rate);
  }

  // Mudaram a velocidade com a mão no disco: a conta do "onde estaria" recomeça daqui.
  rateWillChange() {
    if (!this.isActive) return;
    const now = this.deck.ctx.currentTime;
    this.anchor = { position: this.anchor.position + (now - this.anchor.clock) * this.deck.rate, clock: now };
  }

  // Alguém mandou no deck (pause, pulo, outra música): larga na hora.
  abort() {
    if (!this.isActive) return;
    this.isActive = false;
    this.isHeld = false;
    this.#swap(this.deck.ctx.currentTime, false);
    this.node.port.postMessage({ type: 'stop', at: this.deck.ctx.currentTime + 2 * FADE_SECONDS });
  }

  #hear(data) {
    if (!this.isActive) return;
    if (data.type === 'at') {
      this.position = Math.min(this.deck.duration, Math.max(0, data.position));
      const { from, to } = this.window;
      const nearEdge = (this.position - from < REFILL_SECONDS && from > 0) || (to - this.position < REFILL_SECONDS && to < this.deck.duration);
      if (nearEdge) this.#sendWindow();
      return;
    }
    if (data.type !== 'steady' || this.isHeld) return;
    const { deck } = this;
    if (!deck.isPlaying) {
      const position = this.position;
      this.abort();
      deck.offset = position;
      return;
    }
    // O disco já anda na velocidade certa: a fonte normal entra na mesma amostra.
    const at = deck.ctx.currentTime + LEAD_SECONDS;
    this.#giveBack(at, data.position + (at + deck.soundLag - data.time) * deck.rate);
  }

  #giveBack(at, position) {
    const { deck } = this;
    this.isActive = false;
    const heardAt = at + deck.soundLag;
    this.#swap(heardAt, false);
    this.node.port.postMessage({ type: 'stop', at: heardAt + 2 * FADE_SECONDS });
    deck.resumeAt(at, position);
  }

  // Troca quem se ouve (scratch ou música normal) num instante exato, sem estalo.
  #swap(at, toScratch) {
    const now = this.deck.ctx.currentTime;
    for (const [param, open] of [[this.out.gain, toScratch], [this.gate.gain, !toScratch]]) {
      const value = param.value;
      param.cancelScheduledValues(now);
      param.setValueAtTime(value, now);
      param.setValueAtTime(value, at);
      param.linearRampToValueAtTime(open ? 1 : 0, at + FADE_SECONDS);
    }
  }

  #sendWindow() {
    const { buffer, voiceTrack, stem, hasVoiceHere } = this.deck;
    const rate = buffer.sampleRate;
    const first = Math.max(0, Math.floor((this.position - WINDOW_SECONDS) * rate));
    const last = Math.min(buffer.length, Math.ceil((this.position + WINDOW_SECONDS) * rate));
    const levels = STEM_LEVELS[hasVoiceHere ? stem : 'full'];
    const channels = Array.from({ length: Math.min(2, buffer.numberOfChannels) }, (_, c) => cut(buffer, c, first, last));
    if (levels[1]) channels.forEach((samples, c) => mixVoice(samples, voiceTrack, c, first, levels));
    this.window = { from: first / rate, to: last / rate };
    this.node.port.postMessage({ type: 'window', base: first, channels }, channels.map((samples) => samples.buffer));
  }
}

const cut = (buffer, channel, first, last) => buffer.getChannelData(channel).slice(first, last);

// Só voz ou só base: o disco toca o mesmo que o deck estava tocando.
function mixVoice(samples, voice, channel, first, [full, level]) {
  const from = voice.getChannelData(Math.min(channel, voice.numberOfChannels - 1));
  for (let i = 0; i < samples.length; i++) samples[i] = samples[i] * full + (from[first + i] ?? 0) * level;
}
