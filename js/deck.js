// Um deck = uma música decodificada na memória + controles de tocar/pausar/parar.
//
// Por que AudioBuffer (decodeAudioData) e não <audio>? Porque nas próximas etapas
// vamos analisar o arquivo inteiro (BPM, beatgrid) e mudar playbackRate com
// precisão. Detalhe: um AudioBufferSourceNode só pode tocar UMA vez, então
// a cada play criamos um novo e guardamos a posição por conta própria.

import { Analyzer } from './analyzer.js';
import { smoothSetParam } from './audio-params.js';
import { createBeatgrid, withPhraseStartAt } from './beatgrid.js';
import { ChannelStrip } from './channel-strip.js';
import { trackNameFromFile } from './format.js';
import { HOT_CUE_COUNT, wrapInLoop } from './deck-tools.js';
import { detectSections, lowLevelsFrom } from './track-sections.js';
import { voiceRegions } from './voice-regions.js';
import { Scratch } from './scratch.js';
import { STEM_LEVELS, createStemSource } from './stem-source.js';

// Separado do da biblioteca: carregar um deck não espera a fila de músicas.
export const analyzer = new Analyzer();

const GLIDE_PER_SECOND = 0.0008;
const GLIDE_STEP_SECONDS = 0.1;
const SHIFT_LEAD_SECONDS = 0.05;
const KEYLOCK_DELAY = 1024;       // amostras (CENTER no keylock-worklet.js)
export const MAX_KEY_SHIFT = 6;   // mais que isto e a música fica irreconhecível

export class Deck {
  constructor(ctx, destination, label) {
    this.ctx = ctx;
    this.label = label;
    // música → ganho (trim) → canal (EQ + filtro) → [efeito] → volume → destino (crossfader)
    this.input = ctx.createGain();     // ganho de entrada: deixa as músicas no mesmo volume
    this.strip = new ChannelStrip(ctx);
    this.preFader = ctx.createGain();  // depois do EQ/efeito, antes do volume (o CUE ouve daqui)
    this.output = ctx.createGain();    // volume do canal
    // Música inteira e voz separada entram aqui (ver stem-source.js).
    this.fullGain = ctx.createGain();
    this.voiceGain = ctx.createGain();
    this.voiceGain.gain.value = 0;
    this.sourceInput = ctx.createGain();   // o que toca passa por aqui antes do keylock
    this.fullGain.connect(this.sourceInput);
    this.voiceGain.connect(this.sourceInput);
    // A mão no disco troca quem se ouve: a música normal (gate) ou o scratch.
    this.gate = ctx.createGain();
    this.scratchOut = ctx.createGain();
    this.scratchOut.gain.value = 0;
    this.cutGain = ctx.createGain();       // botão CORTA
    this.sourceInput.connect(this.gate).connect(this.cutGain).connect(this.input);
    this.scratchOut.connect(this.cutGain);
    this.scratch = null;                   // ver scratch.js; null = navegador sem AudioWorklet
    this.stem = 'full';          // 'full', 'voice' (só voz) ou 'base' (sem voz)
    this.voiceTrack = null;      // a voz separada (ver voice-maker.js)
    this.voiceCover = null;      // que trecho dela já está pronto: { from, to, done }
    this.voiceTuning = null;     // voz afinada por uns segundos: { ratio, start, end } (ver tuneBetween)
    this.stemsAutomated = false; // uma transição está mexendo em música e voz?
    this.input.connect(this.strip.input);
    this.strip.output.connect(this.preFader);
    this.preFader.connect(this.output);
    this.output.connect(destination);
    this.trimDb = 0;
    this.loudnessDb = null;
    this.keylock = false;      // trava de tom (etapa 11)
    this.keylockNode = null;   // AudioWorklet (ver keylock-worklet.js), se o navegador tiver

    this.buffer = null;
    this.waveform = null;  // dados para desenhar (ver waveform-data.js)
    this.voice = null;     // onde tem voz: { chances, regions } (chega um pouco depois da música)
    this.name = '';
    this.isLoading = false;
    this.isAnalyzing = false;
    this.loadTicket = 0;         // muda a cada pedido: só o último vale
    this.tempo = null;     // resultado do detector: { bpm, confidence, ... }
    this.grid = null;      // beatgrid: batidas e frases (ver beatgrid.js)
    this.rate = 1;         // velocidade (1 = original; 1,03 = +3%)
    this.isPlaying = false;
    this.source = null;
    this.offset = 0;       // posição (s) na música quando pausada
    this.startedAt = 0;    // ctx.currentTime do último play
    this.onEnded = null;   // callback quando a música acaba sozinha
    this.volume = 1;       // posição do fader de volume do canal (0 a 1)

    // Pads (ver deck-tools.js e pad-actions.js)
    this.hotCues = emptyCues(); // 8 pontos salvos: { time, label, auto }
    this.loop = null;           // loop ativo: { start, end, beats }
    this.quantize = true;       // grudar na grade de batidas
    this.cueEdits = {};         // hot cues que você mexeu e ainda não foram guardados (cue-memory.js)
    this.cuePoint = 0;          // ponto do botão CUE (ver cue-button.js)
    this.cueHeld = false;       // tocando só enquanto o CUE está apertado?
    this.loopIn = null;         // começo marcado do loop na mão, à espera do fim
    this.keyShift = 0;          // tom na mão: semitons a mais ou a menos

    // Etapa 8b
    this.glideTarget = null; // velocidade para onde está indo devagar (ver glideTo)
    this.nudge = 1;        // empurrão temporário na velocidade (1 = nenhum)
    this.slip = false;     // slip: ao sair do loop, volta para onde a música estaria
    this.slipAnchor = null;
    this.sectionsCache = { grid: undefined, sections: [] };
  }

  // Partes da música (intro/drop/break/outro). Refaz quando a grade muda.
  get sections() {
    if (this.sectionsCache.grid !== this.grid) {
      const sections = this.waveform?.low
        ? detectSections(this.grid, this.duration, lowLevelsFrom(this.waveform))
        : [];
      this.sectionsCache = { grid: this.grid, sections };
    }
    return this.sectionsCache.sections;
  }

  // Velocidade que sai de verdade: a do pitch × o empurrão do nudge.
  get #playbackRate() {
    return this.rate * this.nudge;
  }

  // Nudge: acelera ou freia um pouquinho ENQUANTO você segura, para acertar a
  // batida na mão (como empurrar o disco). Soltou: volta para 1.
  setNudge(factor) {
    if (this.isPlaying) {
      this.offset = this.position;
      this.startedAt = this.ctx.currentTime;
    }
    this.nudge = factor;
    if (this.source) this.source.playbackRate.setValueAtTime(this.#playbackRate, this.ctx.currentTime);
    this.#updateKeylock();
  }

  // Liga o worklet do keylock no caminho: música → keylock → ganho → EQ…
  attachKeylock(node) {
    this.keylockNode = node;
    this.sourceInput.disconnect();
    this.sourceInput.connect(node).connect(this.gate);
    this.#updateKeylock();
  }

  // Liga o worklet do scratch: ele toca no lugar da música enquanto a mão está no disco.
  attachScratch(node) {
    node.connect(this.scratchOut);
    this.scratch = new Scratch(this, node, this.scratchOut, this.gate);
  }

  // Atraso entre a posição da música e o que sai do deck: o keylock guarda ~23 ms de som.
  get soundLag() { return this.keylockNode ? KEYLOCK_DELAY / this.ctx.sampleRate : 0; }

  setCut(closed) { this.cutGain.gain.setTargetAtTime(closed ? 0 : 1, this.ctx.currentTime, 0.002); }

  // A mão encostou no disco: a fonte normal para, mas para o resto do app o deck segue tocando.
  dropSource() {
    if (!this.source) return;
    this.source.onended = null;
    this.source.stop(this.ctx.currentTime + 0.01);
    this.source = null;
  }

  // Volta do scratch: a fonte normal começa no instante "at", neste ponto da música.
  resumeAt(at, position) {
    this.isPlaying = false;
    const target = Math.min(this.duration - 0.01, Math.max(0, position));
    this.offset = this.loop ? wrapInLoop(this.loop, target) : target;
    this.play(at);
  }

  // KEYLOCK: muda a velocidade sem mudar o tom.
  setKeylock(on) {
    this.keylock = on && Boolean(this.keylockNode);
    this.#updateKeylock();
  }

  // TOM NA MÃO: sobe ou desce a música em semitons sem mexer na velocidade.
  setKeyShift(semitones) {
    if (!this.keylockNode) return false;
    this.keyShift = Math.max(-MAX_KEY_SHIFT, Math.min(MAX_KEY_SHIFT, semitones));
    this.#updateKeylock();
    return true;
  }

  // Quantos semitons o som está acima (+) ou abaixo (−) da gravação original.
  get pitchSemitones() {
    return (this.keylock ? 0 : 12 * Math.log2(this.rate)) + this.keyShift;
  }

  // O keylock desfaz o efeito da velocidade no tom: tom × 1/velocidade.
  #updateKeylock() {
    if (!this.keylockNode) return;
    const pitch = (this.keylock ? 1 / this.#playbackRate : 1) * 2 ** (this.keyShift / 12);
    const param = this.keylockNode.parameters.get('pitch');
    const now = this.ctx.currentTime;
    param.cancelScheduledValues(now);
    param.setValueAtTime(pitch, now);
    if (!this.voiceTuning || now >= this.voiceTuning.end) return;
    const { ratio, start, end } = this.voiceTuning;
    param.setValueAtTime(pitch * ratio, Math.max(now, start));
    param.setValueAtTime(pitch, end);
  }

  // Sobe ou desce o tom deste deck só entre dois instantes. As transições usam
  // enquanto ele toca SÓ a voz, para ela combinar com a batida do outro.
  tuneBetween(semitones, start, end) {
    this.voiceTuning = { ratio: 2 ** (semitones / 12), start, end };
    this.#updateKeylock();
  }

  clearTuning() {
    if (!this.voiceTuning) return;
    this.voiceTuning = null;
    this.#updateKeylock();
  }

  get isLoaded() { return this.buffer !== null; }
  get duration() { return this.buffer ? this.buffer.duration : 0; }

  // BPM original da música (null se não detectado).
  get bpm() { return this.tempo ? this.tempo.bpm : null; }
  // BPM que está saindo agora, já com a velocidade aplicada.
  get currentBpm() { return this.bpm ? this.bpm * this.rate : null; }

  get position() {
    if (this.scratch?.isActive) return this.scratch.position;
    if (!this.isPlaying) return this.offset;
    // Com rate 1,05, a cada 1 s de relógio andamos 1,05 s na música.
    // max(0, …): se o play foi agendado para o futuro, ainda não andou.
    const elapsed = Math.max(0, this.ctx.currentTime - this.startedAt) * this.rate * this.nudge;
    const raw = this.offset + elapsed;
    // Num loop, a agulha dá a volta: passou do fim, volta para o começo.
    if (this.loop && this.offset < this.loop.end) return wrapInLoop(this.loop, raw);
    return Math.min(raw, this.duration);
  }

  // Muda a velocidade. Se estiver tocando, "fecha a conta" da posição antes,
  // porque daqui para frente o tempo da música anda num ritmo diferente.
  setRate(rate) {
    this.scratch?.rateWillChange();
    if (this.isPlaying) {
      this.offset = this.position;
      this.startedAt = this.ctx.currentTime;
      this.source?.playbackRate.setValueAtTime(rate * this.nudge, this.ctx.currentTime);
    }
    this.rate = rate;
    this.#updateKeylock();
  }

  // GLIDE: leva a velocidade até "target" bem devagar (0,08% por segundo), sem
  // ninguém perceber. null = para onde está. updateGlide é chamado pelo relógio do Auto DJ.
  glideTo(target) {
    this.glideTarget = target;
    this.glideClock = this.ctx.currentTime;
  }

  updateGlide() {
    if (this.glideTarget === null || !this.isPlaying) return;
    const elapsed = this.ctx.currentTime - this.glideClock;
    if (elapsed < GLIDE_STEP_SECONDS) return;
    this.glideClock = this.ctx.currentTime;
    const missing = this.glideTarget - this.rate;
    const step = Math.min(Math.abs(missing), GLIDE_PER_SECOND * elapsed);
    this.setRate(Math.abs(missing) <= step ? this.glideTarget : this.rate + Math.sign(missing) * step);
    if (this.rate === this.glideTarget) this.glideTarget = null;
  }

  // Correção manual do detector (ex.: leu 70 mas a música é 140).
  multiplyBpm(factor) {
    if (!this.tempo) return;
    this.tempo = { ...this.tempo, bpm: this.tempo.bpm * factor };
    this.#updateGrid(); // BPM novo = grade nova
    this.gridTouched = true;
  }

  // Move a grade inteira alguns milissegundos (ajuste fino, de ouvido).
  shiftGrid(seconds) {
    if (!this.grid) return;
    this.grid = { ...this.grid, firstBeat: this.grid.firstBeat + seconds };
    this.gridTouched = true;
  }

  // Grade que você corrigiu numa outra vez (ver grid-memory.js).
  applyGrid({ bpm, firstBeat, phraseOffset }) {
    if (!this.tempo) return;
    this.tempo = { ...this.tempo, bpm, confidenceLabel: 'alta' };
    this.grid = { bpm, period: 60 / bpm, firstBeat, phraseOffset, phraseConfidence: 1 };
  }

  // Correção manual: a batida mais perto da agulha vira o começo de uma frase.
  setPhraseStartHere() {
    if (!this.grid) return;
    this.grid = withPhraseStartAt(this.grid, this.position);
    this.gridTouched = true;
  }

  #updateGrid() {
    this.grid = createBeatgrid(this.tempo, this.waveform, this.duration);
  }

  // Ganho de entrada em dB (o auto-ganho usa isto). +6 dB = 2× mais alto.
  setTrimDb(db) {
    this.trimDb = db;
    smoothSetParam(this.input.gain, 10 ** (db / 20), this.ctx);
  }

  // Encaixa um efeito entre o EQ e o volume: strip → efeito → preFader.
  insertEffect(effect) {
    this.strip.output.disconnect();
    this.strip.output.connect(effect.input);
    effect.output.connect(this.preFader);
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
    const ticket = ++this.loadTicket;
    try {
      const data = await file.arrayBuffer();
      const buffer = await decode(this.ctx, data);
      if (ticket !== this.loadTicket) return;
      this.isAnalyzing = true;
      const { waveform, loudnessDb, tempo } = await analyzer.run('deck', buffer);
      if (ticket !== this.loadTicket) return;   // outra música foi pedida no meio

      // Tudo de uma vez: o deck nunca fica com pedaços de duas músicas.
      this.buffer = buffer;
      this.waveform = waveform;
      this.voice = null;
      this.#dropVoice();
      this.loudnessDb = loudnessDb; // para o auto-ganho
      this.name = trackNameFromFile(file.name);
      this.file = file; // para a capa (cover-art.js)
      this.offset = 0;
      this.rate = 1;
      this.glideTarget = null;
      this.tempo = tempo;
      this.#updateGrid();
      this.gridTouched = false;  // você corrigiu a grade? (ver grid-memory.js)
      this.loop = null;
      this.slipAnchor = null;
      this.nudge = 1;
      this.keyShift = 0;
      this.#updateKeylock();
      this.hotCues = emptyCues();
      this.cueEdits = {};
      this.cuePoint = 0;
      this.#findVoice(buffer);
    } finally {
      if (ticket === this.loadTicket) {
        this.isLoading = false;
        this.isAnalyzing = false;
      }
    }
  }

  // Não segura o carregamento: a música já toca e o desenho da voz aparece depois.
  async #findVoice(buffer) {
    try {
      const chances = await analyzer.run('voice', buffer, { onlyWorker: true });
      if (chances && this.buffer === buffer) this.voice = { chances, regions: voiceRegions(chances) };
    } catch (error) {
      console.warn('Não deu para achar a voz', error);   // a música toca mesmo assim
    }
  }

  // when = instante no relógio do áudio (ctx.currentTime) para começar.
  // 0 = agora. Agendar no futuro é o que deixa a entrada na frase precisa:
  // o motor de áudio começa naquela amostra exata, sem depender da tela.
  play(when = 0) {
    if (!this.buffer || this.isPlaying) return;
    if (this.scratch?.isActive) { this.offset = this.position; this.scratch.abort(); }
    const source = createStemSource(this.ctx, this.buffer, this.voiceTrack, this.fullGain, this.voiceGain);
    source.playbackRate.value = this.#playbackRate;
    source.onended = () => this.#handleEnded(source);
    if (this.loop) applyLoop(source, this.loop);
    source.start(when, this.offset);

    this.source = source;
    this.startedAt = Math.max(when, this.ctx.currentTime);
    this.isPlaying = true;
    this.#applyStem();   // pulou para um trecho sem a voz pronta? toca a música inteira
  }

  pause() {
    if (!this.isPlaying) return;
    this.slipAnchor = null; // pausou: a música "por baixo" também para
    this.offset = this.position;
    this.#stopSource();
  }

  // Pula para um ponto da música (em segundos). Se estiver tocando, continua
  // tocando de lá: paramos a fonte atual e criamos outra no novo ponto.
  seek(seconds) {
    if (!this.buffer) return;
    const wasPlaying = this.isPlaying;
    if (wasPlaying) this.#stopSource();
    this.scratch?.abort();
    this.offset = Math.min(this.duration, Math.max(0, seconds));
    // Pulou para fora do loop: o loop acaba.
    if (this.loop && (this.offset < this.loop.start || this.offset >= this.loop.end)) {
      this.loop = null;
      this.slipAnchor = null;
    }
    if (wasPlaying) this.play();
  }

  // Anda alguns milissegundos SEM parar o som (para encaixar a batida): a fonte
  // atual e a nova trocam no mesmo instante do relógio do áudio.
  shiftBy(seconds) {
    if (!this.source || this.loop) return;
    const at = this.ctx.currentTime + SHIFT_LEAD_SECONDS;
    const target = this.position + SHIFT_LEAD_SECONDS * this.#playbackRate + seconds;
    if (target < 0 || target >= this.duration) return;
    this.#swapSource(at, target);
  }

  // Troca a fonte sem buraco: a velha para e a nova começa no mesmo instante.
  #swapSource(at, target) {
    const old = this.source;
    old.onended = null;
    old.stop(at);
    this.source = null;
    this.isPlaying = false;
    this.offset = target;
    this.play(at);
  }

  // A voz desta música ficou pronta (toda ou um trecho): passa a tocar junto, muda.
  attachVoice(track, cover) {
    this.voiceTrack = track;
    this.voiceCover = cover;
    if (!this.source) return;   // parado, ou com a mão no disco
    const at = Math.max(this.ctx.currentTime + SHIFT_LEAD_SECONDS, this.startedAt);
    const target = this.position + (at - Math.max(this.ctx.currentTime, this.startedAt)) * this.#playbackRate;
    this.#swapSource(at, this.loop ? wrapInLoop(this.loop, target) : Math.min(target, this.duration));
  }

  // 'full' = música inteira, 'voice' = só a voz, 'base' = a música sem a voz.
  setStem(stem) {
    this.stem = this.voiceTrack ? stem : 'full';
    this.#applyStem();
  }

  // A voz deste ponto da música já está separada?
  get hasVoiceHere() {
    return Boolean(this.voiceTrack) && (this.voiceCover.done || (this.position >= this.voiceCover.from && this.position < this.voiceCover.to));
  }

  // Na transição, quem manda nestes dois volumes é a receita (transition-performer.js).
  automateStems(full, voice, start, duration) {
    this.stemsAutomated = true;
    for (const [param, curve] of [[this.fullGain.gain, full], [this.voiceGain.gain, voice]]) {
      param.cancelScheduledValues(this.ctx.currentTime);
      param.setValueCurveAtTime(curve, start, duration);
    }
  }

  // Batida e voz em degraus (mashup-player.js): steps = [{ at (instante), levels: [batida, voz] }].
  // Cada degrau acaba de subir exatamente no instante dele.
  stepStems(initial, steps, ramp) {
    this.stemsAutomated = true;
    const pair = ([beat, voice]) => [beat, voice - beat];
    [this.fullGain.gain, this.voiceGain.gain].forEach((param, i) => {
      let last = pair(initial)[i];
      param.cancelScheduledValues(this.ctx.currentTime);
      param.setValueAtTime(last, this.ctx.currentTime);
      for (const { at, levels } of steps) {
        param.setValueAtTime(last, at - ramp);
        last = pair(levels)[i];
        param.linearRampToValueAtTime(last, at);
      }
    });
  }

  releaseStems(stem = 'full') {
    this.stemsAutomated = false;
    this.setStem(stem);
  }

  #applyStem() {
    if (this.stemsAutomated) return;
    const [full, voice] = STEM_LEVELS[this.hasVoiceHere ? this.stem : 'full'];
    smoothSetParam(this.fullGain.gain, full, this.ctx);
    smoothSetParam(this.voiceGain.gain, voice, this.ctx);
  }

  #dropVoice() {
    this.voiceTrack = null;
    this.voiceCover = null;
    this.clearTuning();
    this.stemsAutomated = false;
    this.stem = 'full';
    this.#applyStem();
  }

  // Recebe um pedaço de música já pronto (as convidadas do mashup, ver mashup-dj.js).
  loadClip({ buffer, voiceTrack, name, file, bpm }) {
    this.unload();
    Object.assign(this, { buffer, voiceTrack, name, file, voiceCover: { from: 0, to: Infinity, done: true }, tempo: bpm ? { bpm } : null });
  }

  // O que está saindo deste deck, para quem copia um pedaço (sampler, rebobinar).
  get soundingBuffer() {
    return this.stem === 'voice' && this.voiceCover?.done ? this.voiceTrack : this.buffer;
  }

  // Entrega a fonte que está tocando para um efeito (freio, rebobinar) e deixa
  // o deck pausado no ponto em que estava.
  releaseSource() {
    this.offset = this.position;
    const source = this.source;
    source.onended = null;
    this.source = null;
    this.isPlaying = false;
    this.slipAnchor = null;
    this.glideTarget = null;
    return source;
  }

  // DUPLICAR (instant doubles): a mesma música do outro deck, no mesmo ponto e
  // na mesma velocidade. O áudio decodificado é compartilhado: não gasta memória.
  cloneFrom(other) {
    this.stop();
    this.loadTicket += 1;        // se estava carregando outra, desiste dela
    this.isLoading = false;
    this.isAnalyzing = false;
    for (const field of ['buffer', 'waveform', 'voice', 'loudnessDb', 'name', 'file', 'tempo', 'grid', 'rate', 'gridTouched', 'keyShift', 'cuePoint']) {
      this[field] = other[field];
    }
    this.#dropVoice();
    if (other.voiceCover?.done) { this.voiceTrack = other.voiceTrack; this.voiceCover = other.voiceCover; }
    this.hotCues = other.hotCues.map((cue) => (cue ? { ...cue } : null));
    this.cueEdits = {};
    this.cuesCheckedFor = this.waveform;
    this.nudge = 1;
    this.glideTarget = null;
    this.#updateKeylock();
    if (!other.isPlaying) {
      this.offset = other.offset;
      return;
    }
    this.offset = other.position + SHIFT_LEAD_SECONDS * other.rate;
    this.play(this.ctx.currentTime + SHIFT_LEAD_SECONDS);
  }

  stop() {
    this.#stopSource();
    this.offset = 0;
    this.loop = null;
    this.loopIn = null;
    this.slipAnchor = null;
    this.cueHeld = false;
  }

  // Esvazia o deck: solta a música da memória e volta tudo ao neutro.
  unload() {
    this.stop();
    this.loadTicket += 1;        // se estava carregando, desiste
    this.isLoading = false;
    this.isAnalyzing = false;
    for (const field of ['buffer', 'waveform', 'voice', 'loudnessDb', 'file', 'tempo', 'grid']) this[field] = null;
    this.#dropVoice();
    this.name = '';
    this.rate = 1;
    this.keyShift = 0;
    this.#updateKeylock();
    this.glideTarget = null;
    this.hotCues = emptyCues();
    this.cueEdits = {};
    this.cuePoint = 0;
    for (const band of ['high', 'mid', 'low']) this.strip.setEq(band, 0);
    this.strip.setFilter(0);
    this.setVolume(1);
  }

  // Liga, muda ou desliga (null) o loop. O motor de áudio faz o loop sozinho
  // (source.loop), então a volta é perfeita, sem buraco.
  setLoop(loop) {
    // SLIP: guarda onde a música estava ao entrar no loop. Ao sair, ela
    // continua de onde estaria se nunca tivesse entrado (como se tocasse "por baixo").
    if (loop && !this.loop && this.slip && this.isPlaying) {
      this.slipAnchor = { position: this.position, clock: this.ctx.currentTime };
    }
    if (!loop && this.slipAnchor) {
      const anchor = this.slipAnchor;
      this.slipAnchor = null;
      this.loop = null;
      const elapsed = (this.ctx.currentTime - anchor.clock) * this.rate;
      this.seek(anchor.position + elapsed);
      return;
    }
    if (this.isPlaying) {
      this.offset = this.position; // "fecha a conta" antes de mudar
      this.startedAt = this.ctx.currentTime;
    }
    this.loop = loop;
    if (!loop) {
      if (this.source) this.source.loop = false; // segue tocando reto dali
      return;
    }
    if (this.offset >= loop.end) {
      // O loop encolheu e a agulha ficou depois do fim: volta para dentro.
      this.seek(wrapInLoop(loop, this.offset));
      return;
    }
    if (this.source) applyLoop(this.source, loop);
  }

  #stopSource() {
    this.scratch?.abort();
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

function emptyCues() {
  return new Array(HOT_CUE_COUNT).fill(null);
}

function applyLoop(source, loop) {
  source.loopStart = loop.start;
  source.loopEnd = loop.end;
  source.loop = true;
}

// Usa a forma com callbacks porque funciona em Safari antigo e novo.
export function decode(ctx, arrayBuffer) {
  return new Promise((resolve, reject) => {
    ctx.decodeAudioData(arrayBuffer, resolve, reject);
  });
}
