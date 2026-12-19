// Biblioteca: a lista de músicas que você adicionou e a fila de análise.
// Analisa UMA música por vez (memória do iPad) e avisa a tela a cada mudança.
//
// Cada item: { id, file, name, status, summary }
//   status: 'waiting' (na fila) · 'analyzing' · 'ready' · 'error'
//   summary: resultado do track-analyzer (BPM, tom, energia, drop…)

import { fileKey, loadAnalysis, saveAnalysis } from './analysis-cache.js';
import { coverFor } from './cover-art.js';
import { trackNameFromFile } from './format.js';
import { ANALYSIS_VERSION, analyzeFile } from './track-analyzer.js';

export class Library {
  constructor(ctx, onChange) {
    this.ctx = ctx;
    this.onChange = onChange;
    this.entries = [];
    this.isWorking = false;
  }

  get pendingCount() {
    return this.entries.filter((e) => e.status === 'waiting' || e.status === 'analyzing').length;
  }

  get current() {
    return this.entries.find((e) => e.status === 'analyzing') || null;
  }

  // Devolve o item do arquivo (novo ou o que já existia).
  addFiles(files) {
    const added = [];
    for (const file of files) {
      const id = fileKey(file);
      let entry = this.entries.find((e) => e.id === id);
      if (!entry) {
        entry = { id, file, name: trackNameFromFile(file.name), status: 'waiting', summary: null };
        this.entries.push(entry);
        // Capa: lida à parte (é rápida) e a tela atualiza quando chega.
        coverFor(file).then((cover) => { entry.cover = cover; if (cover) this.onChange(); });
      }
      added.push(entry);
    }
    this.onChange();
    this.#work();
    return added;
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
