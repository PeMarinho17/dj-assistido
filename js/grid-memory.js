// Lembra as correções de grade (÷2, ×2, "1 AQUI", ajuste fino) de cada música:
// você corrige uma vez e, nas próximas, ela já abre certa.

const KEY = 'dj-grids';

export class GridMemory {
  constructor() {
    this.grids = {};
    try { this.grids = JSON.parse(localStorage.getItem(KEY)) ?? {}; } catch { /* nada salvo */ }
  }

  get(id) { return this.grids[id] ?? null; }

  save(id, { bpm, firstBeat, phraseOffset }) {
    this.grids[id] = { bpm, firstBeat, phraseOffset };
    try { localStorage.setItem(KEY, JSON.stringify(this.grids)); } catch { /* sem espaço */ }
  }
}
