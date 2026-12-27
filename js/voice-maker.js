// Separa a voz de uma música: corta em pedaços, divide entre alguns Workers e junta
// o que volta. Cada pedaço é feito uma vez só (enquanto a música estiver na memória).
//
// Dois jeitos de pedir:
//   request(música)            você tocou em Voz ou Base: a música toda, com pressa
//   prepare(música, de, até)   só um trecho, com calma (as transições, ver transition-voices.js)
//
// Trabalho (job): { track, progress 0–1, done, error }
//   track = AudioBuffer com a voz (o que ainda não chegou fica em silêncio)

import { FADE, PIECE, listenTo, piecesInOrder } from './voice-split.js';
import { loadVoiceFiles } from './voice-files.js';

const IDLE_MS = 30000;   // sem trabalho: fecha os Workers e devolve ~230 MB de cada

// Mais Workers = pronto antes, mas gasta memória: o iPhone fica com 2.
function crewSize() {
  const cores = navigator.hardwareConcurrency || 4;
  const isPhone = Math.min(screen.width, screen.height) < 600;
  return cores < 4 ? 1 : cores < 8 || isPhone ? 2 : 3;
}

export class VoiceMaker {
  constructor(ctx, { onDownload } = {}) {
    this.ctx = ctx;
    this.onDownload = onDownload;
    this.byBuffer = new WeakMap();
    this.running = new Map();   // id → { job, buffer, urgent, soon, calm: [pedaços] }
    this.nextId = 1;
    this.files = null;
    this.crew = [];             // { worker, task: { id, index, isCalm } ou null }
    this.idleTimer = 0;
    this.calmHands = 1;         // Workers no que é só preparação (o mashup pede 2, ver mashup-dj.js)
    this.pieceSeconds = null;   // quanto este aparelho leva em cada pedaço (média)
    this.broken = false;        // falhou uma vez: não insiste sozinho, só se você pedir
  }

  // Dá para usar mais um Worker na preparação sem apertar o aparelho?
  static spareHands() { return Math.max(1, crewSize() - 1); }

  jobOf(buffer) { return buffer ? this.byBuffer.get(buffer) ?? null : null; }

  // startAt = onde a música está (segundos): esse pedaço vem primeiro.
  request(buffer, startAt = 0) {
    this.broken = false;
    if (this.jobOf(buffer)?.error) this.byBuffer.delete(buffer);
    const job = this.jobOf(buffer) ?? this.#newJob(buffer);
    if (job.done || job.error) return job;
    const run = this.#runOf(job, buffer);
    const started = this.crew.filter(({ task }) => task?.id === job.id).map(({ task }) => task.index);
    run.calm = [];
    run.soon = [];
    run.urgent = piecesInOrder(buffer.length, Math.floor(startAt * buffer.sampleRate))
      .filter((index) => !job.have.has(index) && !started.includes(index));
    this.#work(crewSize());
    return job;
  }

  // Só o trecho (segundos), sem pressa: um Worker, e o que você pedir passa na frente.
  // soon = vai ao ar já já (o show do mashup): passa na frente das outras preparações.
  prepare(buffer, from, to, { soon = false } = {}) {
    if (this.broken || this.jobOf(buffer)?.error) return;
    const job = this.jobOf(buffer) ?? this.#newJob(buffer);
    const known = this.running.get(job.id);
    if (soon && known) {   // o que já esperava com calma muda de fila
      const wanted = piecesOf(buffer, from, to);
      const moved = known.calm.filter((index) => wanted.includes(index));
      known.calm = known.calm.filter((index) => !moved.includes(index));
      known.soon.push(...moved);
    }
    const taken = (index) => job.have.has(index) || known?.urgent.includes(index) || known?.soon.includes(index) || known?.calm.includes(index)
      || this.crew.some(({ task }) => task?.id === job.id && task.index === index);
    const missing = piecesOf(buffer, from, to).filter((index) => !taken(index));
    if (!missing.length || job.error) return;
    this.#runOf(job, buffer)[soon ? 'soon' : 'calm'].push(...missing);
    this.#work(this.calmHands);
  }

  // Em volta deste ponto (segundos), que trecho já tem a voz pronta?
  // { from, to, done } ou null.
  coverAt(buffer, position) {
    const job = this.jobOf(buffer);
    if (!job || job.error) return null;
    if (job.done) return { from: 0, to: Infinity, done: true };
    return coverOf(job.have, job.count, buffer.sampleRate, position);
  }

  covers(buffer, from, to) {
    const cover = this.coverAt(buffer, Math.max(0, from));
    return Boolean(cover) && cover.to >= Math.min(to, buffer.duration);
  }

  // Quantos pedaços ainda faltam para este trecho ficar pronto?
  missing(buffer, from, to) {
    const job = this.jobOf(buffer);
    if (job?.done) return 0;
    return piecesOf(buffer, from, to).filter((index) => !job?.have.has(index)).length;
  }

  // Trocaram a música antes de terminar: não gasta bateria à toa.
  cancel(buffer) {
    const job = this.jobOf(buffer);
    if (!job || job.done || job.error) return;
    this.byBuffer.delete(buffer);
    this.#finish(job.id);
  }

  // Desiste do que era só preparação (o que você pediu continua).
  forgetCalm() { this.#forget('calm', 'soon'); }

  // O show caiu: os pedaços dele não furam mais a fila.
  forgetSoon() { this.#forget('soon'); }

  #forget(...lists) {
    for (const [id, run] of [...this.running]) {
      for (const list of lists) run[list] = [];
      const isBusy = this.crew.some(({ task }) => task?.id === id);
      if (!isBusy && !run.urgent.length && !run.soon.length && !run.calm.length) this.#finish(id);
    }
  }

  dismiss() {
    for (const { worker } of this.crew) worker.terminate();
    this.crew = [];
  }

  #newJob(buffer) {
    const count = Math.ceil(buffer.length / PIECE);
    const job = { id: this.nextId++, track: null, have: new Set(), count, progress: 0, done: false, error: null };
    this.byBuffer.set(buffer, job);
    try {
      job.track = this.ctx.createBuffer(Math.min(2, buffer.numberOfChannels), buffer.length, buffer.sampleRate);
    } catch (error) { job.error = error; this.broken = true; }
    return job;
  }

  #runOf(job, buffer) {
    if (!this.running.has(job.id)) this.running.set(job.id, { job, buffer, urgent: [], soon: [], calm: [] });
    clearTimeout(this.idleTimer);
    return this.running.get(job.id);
  }

  async #work(size) {
    try {
      this.files ??= loadVoiceFiles(this.onDownload);
      const files = await this.files;
      while (this.running.size && this.crew.length < size) this.#hire(files);
    } catch (error) {
      this.files = null;
      this.#failAll(error);
    }
    this.crew.forEach((member) => this.#feed(member));
  }

  #hire(files) {
    const member = { worker: new Worker(new URL('./voice-split-worker.js', import.meta.url), { type: 'module' }), task: null };
    member.worker.onmessage = ({ data }) => (data.error ? this.#lose(member, data.error) : this.#receive(member, data));
    member.worker.onerror = (event) => this.#lose(member, event.message);
    member.worker.postMessage(files);
    this.crew.push(member);
  }

  // Primeiro o que tem pressa. O resto, com calmHands Workers: sobra aparelho para a música.
  #feed(member) {
    if (member.task) return;
    const runs = [...this.running.values()];
    let run = runs.find(({ urgent }) => urgent.length);
    const isCalm = !run;
    if (isCalm && this.crew.filter(({ task }) => task?.isCalm).length < this.calmHands) run = runs.find(({ soon }) => soon.length) ?? runs.find(({ calm }) => calm.length);
    if (!run) return;
    const { job, buffer } = run;
    const index = (!isCalm ? run.urgent : run.soon.length ? run.soon : run.calm).shift();
    member.task = { id: job.id, index, isCalm, since: performance.now() };
    const sides = [0, 1].map((side) => listenTo(buffer.getChannelData(Math.min(side, buffer.numberOfChannels - 1)), index));
    member.worker.postMessage({ id: job.id, index, left: sides[0], right: sides[1] }, sides.map((side) => side.buffer));
  }

  #receive(member, { id, index, start, left, right }) {
    const seconds = (performance.now() - member.task.since) / 1000;
    this.pieceSeconds = this.pieceSeconds === null ? seconds : this.pieceSeconds * 0.7 + seconds * 0.3;
    member.task = null;
    const run = this.running.get(id);
    if (run) {
      const { job } = run;
      const { length, numberOfChannels } = job.track;
      [left, right].slice(0, numberOfChannels).forEach((data, side) => {
        const voice = job.track.getChannelData(side);
        // As pontas dos pedaços se cruzam: por isso soma.
        for (let i = Math.max(0, -start); i < data.length && start + i < length; i++) voice[start + i] += data[i];
      });
      job.have.add(index);
      job.progress = job.have.size / job.count;
      job.done = job.have.size === job.count;
      const isBusy = this.crew.some(({ task }) => task?.id === id);
      if (job.done || (!run.urgent.length && !run.soon.length && !run.calm.length && !isBusy)) this.#finish(id);
    }
    this.crew.forEach((other) => this.#feed(other));
  }

  // Um Worker caiu (em geral, faltou memória): os outros assumem o pedaço dele.
  #lose(member, reason) {
    member.worker.terminate();
    this.crew = this.crew.filter((other) => other !== member);
    const { task } = member;
    const run = task && this.running.get(task.id);
    if (run) (task.isCalm ? run.calm : run.urgent).unshift(task.index);
    if (!this.crew.length) this.#failAll(new Error(reason || 'O Worker da voz parou'));
    else this.crew.forEach((other) => this.#feed(other));
  }

  #failAll(error) {
    console.warn('Não deu para separar a voz', error);
    this.broken = true;
    for (const [id, { job }] of [...this.running]) {
      job.error = error;
      job.track = null;
      this.#finish(id);
    }
  }

  #finish(id) {
    this.running.delete(id);
    if (this.running.size) return;
    clearTimeout(this.idleTimer);
    this.idleTimer = setTimeout(() => this.dismiss(), IDLE_MS);
  }
}

// Os pedaços que fazem falta para um trecho (as emendas pedem o vizinho).
export function piecesOf({ sampleRate, length }, from, to) {
  const last = Math.ceil(length / PIECE) - 1;
  const first = Math.max(0, Math.floor((from * sampleRate - FADE / 2) / PIECE));
  const end = Math.min(last, Math.floor((to * sampleRate + FADE / 2) / PIECE));
  return Array.from({ length: Math.max(0, end - first + 1) }, (_, i) => first + i);
}

// Pedaços prontos em volta de um ponto, sem buraco. Perto da emenda o vizinho
// ainda vai somar, então a beirada fica de fora.
export function coverOf(have, count, sampleRate, position) {
  let first = Math.min(count - 1, Math.floor((position * sampleRate) / PIECE));
  let last = first;
  if (!have.has(first)) return null;
  while (have.has(first - 1)) first -= 1;
  while (have.has(last + 1)) last += 1;
  const from = first === 0 ? 0 : (first * PIECE + FADE / 2) / sampleRate;
  const to = last === count - 1 ? Infinity : ((last + 1) * PIECE - FADE / 2) / sampleRate;
  return position >= from && position < to ? { from, to, done: false } : null;
}
