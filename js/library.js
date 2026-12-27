// Biblioteca: a lista de músicas que você adicionou e a fila de análise.
// Analisa UMA música por vez (memória do iPad) e avisa a tela a cada mudança.
//
// Cada item: { id, file, name, status, summary, cover, tags }
//   status: 'waiting' (na fila) · 'analyzing' · 'ready' · 'error'
//   summary: resultado do track-analyzer (BPM, tom, energia, drop…)

import { fileKey, loadAnalysis, saveAnalysis } from './analysis-cache.js';
import { coverFor } from './cover-art.js';
import { trackNameFromFile } from './format.js';
import { loadSongs, removeSong, saveSong } from './song-store.js';
import { readTags } from './song-tags.js';
import { ANALYSIS_VERSION, analyzeFile, printFile } from './track-analyzer.js';

export class Library {
  // onReady(entry): chamado quando uma análise fica pronta (corrige a grade salva)
  // meta: o que você disse sobre cada música (ver library-meta.js)
  constructor(ctx, onChange, onReady, meta) {
    this.meta = meta;
    this.ctx = ctx;
    this.onChange = onChange;
    this.onReady = onReady;
    this.savedIds = new Set();   // já guardadas no aparelho
    this.entries = [];
    this.isWorking = false;
    this.prints = 0;             // muda quando chega a digital de uma música antiga
  }

  get pendingCount() {
    return this.entries.filter((e) => e.status === 'waiting' || e.status === 'analyzing').length;
  }

  get current() {
    return this.entries.find((e) => e.status === 'analyzing') || null;
  }

  // Traz de volta as músicas guardadas na última vez. Devolve quantas.
  async restore() {
    const songs = await loadSongs();
    const files = songs.map((song) => song.file);
    for (const { file, addedAt } of songs) this.meta.added(fileKey(file), addedAt);
    for (const file of files) this.savedIds.add(fileKey(file));
    if (files.length) this.addFiles(files);
    // Cópias do mesmo arquivo, de versões antigas do app: fica uma só guardada.
    for (const id of [...this.savedIds]) {
      if (this.find(id)) continue;
      this.savedIds.delete(id);
      removeSong(id);
    }
    return this.entries.length;
  }

  remove(id) { this.removeMany([id]); }

  removeMany(ids) {
    const gone = new Set(ids);
    this.entries = this.entries.filter((e) => !gone.has(e.id));
    for (const id of gone) {
      this.savedIds.delete(id);
      removeSong(id);
    }
    this.onChange();
  }

  async #save(entry) {
    if (this.savedIds.has(entry.id)) return;
    if (await saveSong(entry.id, entry.file)) {
      this.savedIds.add(entry.id);
      this.onChange();
    }
  }

  // Devolve o item do arquivo (novo ou o que já existia).
  addFiles(files) {
    const added = [];
    for (const file of files) {
      let entry = this.#findFile(file);
      if (!entry) {
        const id = fileKey(file);
        entry = { id, file, name: this.#nameOf(id, file), status: 'waiting', summary: null };
        this.meta.added(id);
        this.entries.push(entry);
        this.#save(entry);
        // Capa: lida à parte (é rápida) e a tela atualiza quando chega.
        coverFor(file).then((cover) => { entry.cover = cover; if (cover) this.onChange(); });
        readTags(file).then((tags) => { entry.tags = tags; this.onChange(); });
      }
      added.push(entry);
    }
    this.onChange();
    this.#work();
    return added;
  }

  // O nome que você corrigiu, ou o do arquivo.
  #nameOf(id, file) {
    const { title, artist } = this.meta.song(id);
    if (!title) return trackNameFromFile(file.name);
    return artist ? `${artist} - ${title}` : title;
  }

  rename(id, { title, artist }) {
    const entry = this.find(id);
    if (!entry || !title) return;
    this.meta.update(id, { title, artist });
    entry.name = this.#nameOf(id, entry.file);
    this.onChange();
  }

  // Analisa de novo, sem usar o resultado guardado.
  reanalyze(ids) {
    for (const id of ids) {
      const entry = this.find(id);
      if (!entry || entry.status === 'waiting' || entry.status === 'analyzing') continue;
      entry.status = 'waiting';
      entry.fresh = true;
    }
    this.onChange();
    this.#work();
  }

  // O mesmo arquivo pode voltar com outra data (o iPhone faz isso ao escolher de
  // novo): mesmo nome e mesmo tamanho já bastam.
  #findFile(file) {
    const id = fileKey(file);
    return this.entries.find((e) => e.id === id)
      ?? this.entries.find((e) => e.file.name === file.name && e.file.size === file.size);
  }

  find(id) {
    return this.entries.find((e) => e.id === id) || null;
  }

  async #work() {
    if (this.isWorking) return;
    this.isWorking = true;
    try {
      let entry;
      while ((entry = this.entries.find((e) => e.status === 'waiting'))) {
        entry.status = 'analyzing';
        this.onChange();
        try {
          const cached = entry.fresh ? null : await loadAnalysis(entry.id);
          entry.fresh = false;
          entry.summary = cached && cached.version === ANALYSIS_VERSION
            ? cached
            : await analyzeFile(entry.file, this.ctx);
          if (entry.summary !== cached) saveAnalysis(entry.id, entry.summary);
          entry.status = 'ready';
          this.onReady(entry);
        } catch (error) {
          console.warn('Falha ao analisar', entry.name, error);
          entry.status = 'error';
        }
        this.onChange();
      }
    } finally {
      this.isWorking = false;
    }
    this.#addPrint();
  }

  // Ninguém na fila: faz a digital de uma que ainda não tem (versão antiga do app).
  async #addPrint() {
    const entry = this.entries.find((e) => e.status === 'ready' && e.summary.print === undefined);
    if (!entry || this.isWorking) return;
    this.isWorking = true;
    let print = '';
    try {
      print = await printFile(entry.file, this.ctx);
      const cached = await loadAnalysis(entry.id);
      if (cached) saveAnalysis(entry.id, { ...cached, print });
    } catch { /* fica valendo o nome e as medidas */ }
    entry.summary = { ...entry.summary, print };
    this.prints += 1;
    this.onPrint?.(entry);
    this.onChange();
    this.isWorking = false;
    this.#work();   // chegou música nova enquanto isso? Ela vai primeiro.
  }
}
