// Põe os sons nos botões: os do app, um arquivo seu ou um pedaço da música do
// deck. Só o banco aberto fica com o áudio na memória (e o que estiver tocando).

import { barStart, beatTime } from './beatgrid.js';
import { decode } from './deck.js';
import { BANKS, PADS } from './sampler.js';
import { padFromSound, removeFile, loadFile, loadSettings, saveFile, saveSettings } from './sampler-store.js';
import { soundOf } from './sampler-sounds.js';
import { guessBeats } from './sampler-timing.js';
import { cutBuffer, wavFile } from './wav.js';

const MAX_SECONDS = 30;       // som maior que isto é cortado: sampler não é deck
const GRAB_BEATS = 8;

export class SamplerBank {
  constructor(ctx, sampler) {
    this.ctx = ctx;
    this.sampler = sampler;
    this.settings = loadSettings();
    this.tickets = new Array(BANKS * PADS).fill(0);   // só a última troca de cada botão vale
    sampler.setVolume(this.settings.volume);
    sampler.onBeat = this.settings.onBeat;
    this.openBank(this.settings.bank);
  }

  get bank() { return this.settings.bank; }
  indexOf(slot) { return this.bank * PADS + slot; }
  infoOf(index) { return this.settings.pads[index] ?? null; }

  // Devolve quando os sons do banco estão prontos.
  openBank(bank) {
    this.settings.bank = bank;
    this.#save();
    this.sampler.pads.forEach((pad, index) => {
      if (pad && Math.floor(index / PADS) !== bank && !this.sampler.voices.has(index)) this.sampler.pads[index] = null;
    });
    return Promise.all(Array.from({ length: PADS }, (_, slot) => this.#prepare(this.indexOf(slot))));
  }

  renameBank(name) {
    this.settings.banks[this.bank] = name;
    this.#save();
  }

  setVolume(level) {
    this.settings.volume = level;
    this.sampler.setVolume(level);
    this.#save();
  }

  setOnBeat(on) {
    this.settings.onBeat = this.sampler.onBeat = on;
    this.#save();
  }

  // Nome, jeito de tocar, volume ou tempos do loop.
  update(index, changes) {
    const info = this.infoOf(index);
    if (!info) return;
    Object.assign(info, changes);
    const pad = this.sampler.pads[index];
    if (pad) {
      if ('volume' in changes) this.sampler.setPadVolume(index, changes.volume);
      if ('mode' in changes || 'beats' in changes) this.sampler.stop(index);
      Object.assign(pad, changes);
    }
    this.#save();
  }

  putSound(index, id) {
    this.#set(index, padFromSound(soundOf(id)));
    removeFile(index);
    return this.#prepare(index);
  }

  // Devolve o texto para a linha de mensagem.
  async putFile(index, file) {
    const ticket = ++this.tickets[index];
    let buffer;
    try {
      buffer = await decode(this.ctx, await file.arrayBuffer());
    } catch {
      return `Não consegui abrir "${file.name}". Tente MP3, M4A/AAC ou WAV.`;
    }
    if (ticket !== this.tickets[index]) return '';
    const isLong = buffer.duration > MAX_SECONDS;
    if (isLong) buffer = cutBuffer(this.ctx, buffer, 0, MAX_SECONDS);
    const name = file.name.replace(/\.[^.]+$/, '').slice(0, 40);
    const saved = await this.#putBuffer(index, buffer, isLong ? wavFile(buffer) : file, { name, mode: 'once', beats: guessBeats(buffer.duration) });
    return `"${name}" no botão ${index % PADS + 1}${isLong ? `, só os primeiros ${MAX_SECONDS} s` : ''}.${saved}`;
  }

  // O loop ligado no deck ou, se não houver, 8 tempos a partir deste compasso.
  async grab(index, deck) {
    if (!deck.isLoaded || !deck.grid) return `Pegar do deck ${deck.label}: precisa de uma música com BPM.`;
    const { grid, loop } = deck;
    const beats = loop && loop.beats >= 1 ? loop.beats : GRAB_BEATS;
    let start = loop && loop.beats >= 1 ? loop.start : beatTime(grid, barStart(grid, deck.position));
    const seconds = beats * grid.period;
    while (start < 0) start += 4 * grid.period;
    while (start + seconds > deck.duration && start - 4 * grid.period >= 0) start -= 4 * grid.period;
    ++this.tickets[index];
    const buffer = cutBuffer(this.ctx, deck.soundingBuffer, start, seconds);
    const name = deck.name.slice(0, 40);
    const saved = await this.#putBuffer(index, buffer, wavFile(buffer), { name, mode: 'loop', beats });
    return `${beats} tempos do deck ${deck.label} no botão ${index % PADS + 1}, como loop.${saved}`;
  }

  clear(index) {
    ++this.tickets[index];
    this.#set(index, null);
    removeFile(index);
  }

  async #putBuffer(index, buffer, file, info) {
    this.#set(index, { ...info, volume: 0.8 });
    this.sampler.setPad(index, { ...this.infoOf(index), buffer });
    return await saveFile(index, file) ? '' : ' Sem espaço para guardar: vale só até fechar o app.';
  }

  #set(index, info) {
    this.settings.pads[index] = info;
    this.sampler.setPad(index, null);
    this.#save();
  }

  // Deixa o áudio de um botão pronto para tocar.
  async #prepare(index) {
    const info = this.infoOf(index);
    if (!info || this.sampler.pads[index]) return;
    const ticket = ++this.tickets[index];
    let buffer = null;
    if (info.sound) {
      const samples = soundOf(info.sound).make(this.ctx.sampleRate);
      buffer = this.ctx.createBuffer(1, samples.length, this.ctx.sampleRate);
      buffer.copyToChannel(samples, 0);
    } else {
      const file = await loadFile(index);
      try { buffer = file && await decode(this.ctx, await file.arrayBuffer()); } catch { /* arquivo estragado */ }
    }
    if (ticket !== this.tickets[index]) return;
    info.missing = !buffer;
    if (buffer) this.sampler.setPad(index, { ...info, buffer });
  }

  #save() { saveSettings(this.settings); }
}
