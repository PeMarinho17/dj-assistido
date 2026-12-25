// Separa a voz de uma música: corta em pedaços, divide entre alguns Workers e junta
// o que volta. Cada música é feita uma vez só (enquanto ela estiver na memória).
//
// Trabalho (job): { track, covered: { from, to } em segundos, progress 0–1, done, error }
//   track   = AudioBuffer com a voz (o que ainda não chegou fica em silêncio)
//   covered = trecho sem buracos, a partir de onde a música estava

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
    this.running = new Map();   // id → { job, buffer, waiting: [pedaços], have: Set, order }
    this.nextId = 1;
    this.files = null;
    this.crew = [];             // { worker, task: { id, index } ou null }
    this.idleTimer = 0;
  }

  jobOf(buffer) { return buffer ? this.byBuffer.get(buffer) ?? null : null; }

  // startAt = onde a música está (segundos): esse pedaço vem primeiro.
  request(buffer, startAt = 0) {
    const known = this.jobOf(buffer);
    if (known && !known.error) return known;
    const { sampleRate, length } = buffer;
    const id = this.nextId++;
    const job = { id, track: null, covered: null, progress: 0, done: false, error: null };
    const order = piecesInOrder(length, Math.floor(startAt * sampleRate));
    this.byBuffer.set(buffer, job);
    this.running.set(id, { job, buffer, order, waiting: [...order], have: new Set() });
    clearTimeout(this.idleTimer);
    try {
      job.track = this.ctx.createBuffer(Math.min(2, buffer.numberOfChannels), length, sampleRate);
      this.#hire().catch((error) => this.#failAll(error));
    } catch (error) { this.#fail(id, error); }
    return job;
  }

  // Trocaram a música antes de terminar: não gasta bateria à toa.
  cancel(buffer) {
    const job = this.jobOf(buffer);
    if (!job || job.done || job.error) return;
    this.byBuffer.delete(buffer);
    this.#finish(job.id);
  }

  dismiss() {
    for (const { worker } of this.crew) worker.terminate();
    this.crew = [];
  }

  async #hire() {
    try {
      this.files ??= loadVoiceFiles(this.onDownload);
      const files = await this.files;
      while (this.running.size && this.crew.length < crewSize()) {
        const member = { worker: new Worker(new URL('./voice-split-worker.js', import.meta.url), { type: 'module' }), task: null };
        member.worker.onmessage = ({ data }) => (data.error ? this.#lose(member, data.error) : this.#receive(member, data));
        member.worker.onerror = (event) => this.#lose(member, event.message);
        member.worker.postMessage(files);
        this.crew.push(member);
      }
    } catch (error) { this.files = null; throw error; }
    this.crew.forEach((member) => this.#feed(member));
  }

  #feed(member) {
    if (member.task) return;
    const next = [...this.running.values()].find((run) => run.waiting.length);
    if (!next) return;
    const { job, buffer, waiting } = next;
    member.task = { id: job.id, index: waiting.shift() };
    const sides = [0, 1].map((side) => listenTo(buffer.getChannelData(Math.min(side, buffer.numberOfChannels - 1)), member.task.index));
    member.worker.postMessage({ ...member.task, left: sides[0], right: sides[1] }, sides.map((side) => side.buffer));
  }

  #receive(member, { id, index, start, left, right }) {
    member.task = null;
    const run = this.running.get(id);
    if (run) {
      const { job, order, have } = run;
      const { length, sampleRate, numberOfChannels } = job.track;
      [left, right].slice(0, numberOfChannels).forEach((data, side) => {
        const voice = job.track.getChannelData(side);
        // As pontas dos pedaços se cruzam: por isso soma.
        for (let i = Math.max(0, -start); i < data.length && start + i < length; i++) voice[start + i] += data[i];
      });
      have.add(index);
      job.progress = have.size / order.length;
      job.done = have.size === order.length;
      job.covered = job.done ? { from: 0, to: Infinity } : coveredBy(have, order, sampleRate);
      if (job.done) this.#finish(id);
    }
    this.#feed(member);
  }

  // Um Worker caiu (em geral, faltou memória): os outros assumem o pedaço dele.
  #lose(member, reason) {
    member.worker.terminate();
    this.crew = this.crew.filter((other) => other !== member);
    const run = member.task && this.running.get(member.task.id);
    run?.waiting.unshift(member.task.index);
    if (!this.crew.length) this.#failAll(new Error(reason || 'O Worker da voz parou'));
    else this.crew.forEach((other) => this.#feed(other));
  }

  #failAll(error) { for (const id of [...this.running.keys()]) this.#fail(id, error); }

  #fail(id, error) {
    console.warn('Não deu para separar a voz', error);
    const { job } = this.running.get(id);
    job.error = error;
    job.track = null;
    this.#finish(id);
  }

  #finish(id) {
    this.running.delete(id);
    if (this.running.size) return;
    clearTimeout(this.idleTimer);
    this.idleTimer = setTimeout(() => this.dismiss(), IDLE_MS);
  }
}

// Os pedaços chegam fora de ordem: conta só até o primeiro buraco. Perto da emenda
// o pedaço vizinho ainda vai somar, então a beirada fica de fora.
export function coveredBy(have, order, sampleRate) {
  const [first] = order;
  let last = first;
  if (!have.has(first)) return null;
  while (have.has(last + 1)) last += 1;
  return { from: first ? (first * PIECE + FADE / 2) / sampleRate : 0, to: ((last + 1) * PIECE - FADE / 2) / sampleRate };
}
