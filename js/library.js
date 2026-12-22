// Biblioteca: a lista de músicas que você adicionou e a fila de análise.
// Analisa UMA música por vez (memória do iPad) e avisa a tela a cada mudança.
//
// Cada item: { id, file, name, status, summary }
//   status: 'waiting' (na fila) · 'analyzing' · 'ready' · 'error'
//   summary: resultado do track-analyzer (BPM, tom, energia, drop…)

import { fileKey, loadAnalysis, saveAnalysis } from './analysis-cache.js';
import { coverFor } from './cover-art.js';
import { trackNameFromFile } from './format.js';
import { clearSongs, loadSongs, removeSong, saveSong } from './song-store.js';
import { ANALYSIS_VERSION, analyzeFile } from './track-analyzer.js';

export class Library {
  // onReady(entry): chamado quando uma análise fica pronta (corrige a grade salva)
  constructor(ctx, onChange, onReady = () => {}) {
    this.ctx = ctx;
    this.onChange = onChange;
    this.onReady = onReady;
    this.savedIds = new Set();   // já guardadas no aparelho
    this.entries = [];
    this.isWorking = false;
  }

  get pendingCount() {
    return this.entries.filter((e) => e.status === 'waiting' || e.status === 'analyzing').length;
  }

  get current() {
    return this.entries.find((e) => e.status === 'analyzing') || null;
  }

  // Traz de volta as músicas guardadas na última vez. Devolve quantas.
  async restore() {
    const files = await loadSongs();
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

  remove(id) {
    this.entries = this.entries.filter((e) => e.id !== id);
    this.savedIds.delete(id);
    removeSong(id);
    this.onChange();
  }

  clear() {
    this.entries = [];
    this.savedIds.clear();
    clearSongs();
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
        entry = { id, file, name: trackNameFromFile(file.name), status: 'waiting', summary: null };
        this.entries.push(entry);
        this.#save(entry);
        // Capa: lida à parte (é rápida) e a tela atualiza quando chega.
        coverFor(file).then((cover) => { entry.cover = cover; if (cover) this.onChange(); });
      }
      added.push(entry);
    }
    this.onChange();
    this.#work();
    return added;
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
          const cached = await loadAnalysis(entry.id);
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
  }
}
