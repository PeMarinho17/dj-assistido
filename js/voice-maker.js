// Pede ao Worker a voz separada de uma música e junta os pedaços que chegam.
// Cada música é feita uma vez só (enquanto ela estiver na memória).
//
// Trabalho (job): { track, covered: { from, to } em segundos, progress 0–1, done, error }
//   track   = AudioBuffer mono com a voz (o que ainda não chegou fica em silêncio)
//   covered = trecho sem buracos, a partir de onde a música estava

import { PIECE } from './voice-split.js';

const IDLE_MS = 30000;   // sem trabalho: fecha o Worker e devolve ~110 MB

export class VoiceMaker {
  constructor(ctx, { onDownload } = {}) {
    this.ctx = ctx;
    this.onDownload = onDownload;
    this.byBuffer = new WeakMap();
    this.running = new Map();   // id → { job, buffer }
    this.nextId = 1;
    this.worker = null;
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
    this.byBuffer.set(buffer, job);
    this.running.set(id, { job, buffer });
    try {
      job.track = this.ctx.createBuffer(1, length, sampleRate);
      const left = buffer.getChannelData(0).slice();
      const right = buffer.numberOfChannels > 1 ? buffer.getChannelData(1).slice() : left;
      this.#start().postMessage({ id, left, right, startAt: Math.floor(startAt * sampleRate) },
        right === left ? [left.buffer] : [left.buffer, right.buffer]);
    } catch (error) { this.#fail(id, error); }
    return job;
  }

  // Trocaram a música antes de terminar: não gasta bateria à toa.
  cancel(buffer) {
    const job = this.jobOf(buffer);
    if (!job || job.done || job.error) return;
    this.worker?.postMessage({ cancel: job.id });
    this.byBuffer.delete(buffer);
    this.#finish(job.id);
  }

  #start() {
    clearTimeout(this.idleTimer);
    if (this.worker) return this.worker;
    this.worker = new Worker(new URL('./voice-split-worker.js', import.meta.url), { type: 'module' });
    this.worker.onmessage = ({ data }) => this.#receive(data);
    this.worker.onerror = (event) => {
      this.worker?.terminate();
      this.worker = null;
      for (const id of [...this.running.keys()]) this.#fail(id, new Error(event.message || 'O Worker da voz parou'));
    };
    return this.worker;
  }

  #receive({ id, downloading, error, index, start, data, count }) {
    if (downloading) { this.onDownload?.(); return; }
    const waiting = this.running.get(id);
    if (!waiting) return;
    if (error) { this.#fail(id, new Error(error)); return; }
    const { job } = waiting;
    const { length, sampleRate } = job.track;
    const voice = job.track.getChannelData(0);
    // As pontas dos pedaços se cruzam: por isso soma.
    for (let i = Math.max(0, -start); i < data.length && start + i < length; i++) voice[start + i] += data[i];
    job.pieces = (job.pieces ?? 0) + 1;
    job.progress = job.pieces / count;
    job.done = job.pieces === count;
    // O pedaço seguinte ainda vai somar na emenda: o trecho pronto acaba um pouco antes.
    const from = job.covered && index * PIECE > job.covered.from * sampleRate ? job.covered.from : index === 0 ? 0 : (index * PIECE + 1024) / sampleRate;
    const to = ((index + 1) * PIECE - 1024) / sampleRate;
    if (job.done) job.covered = { from: 0, to: Infinity };
    else if (!job.covered || index * PIECE > job.covered.from * sampleRate) job.covered = { from, to };
    if (job.done) this.#finish(id);
  }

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
    this.idleTimer = setTimeout(() => { this.worker?.terminate(); this.worker = null; }, IDLE_MS);
  }
}
