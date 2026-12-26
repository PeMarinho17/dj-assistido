// Lembra uma coisa sobre cada música (os seus hot cues, o tom que você corrigiu)
// mesmo depois de fechar o app. Fica só neste aparelho.
//
// Usa a mesma chave da biblioteca (nome + tamanho do arquivo): tirar a música e
// pôr de volta não perde nada.

import { safeStorage, songKey } from './library-meta.js';

export class SongMemory {
  constructor(name, storage = safeStorage()) {
    this.name = name;
    this.storage = storage;
    this.songs = {};
    try { this.songs = JSON.parse(storage?.getItem(name) ?? 'null') ?? {}; } catch { /* nada salvo */ }
  }

  get(id) { return this.songs[songKey(id)] ?? null; }

  // null = esquecer. Devolve false se o aparelho não deixou salvar.
  set(id, value) {
    if (value === null) delete this.songs[songKey(id)];
    else this.songs[songKey(id)] = value;
    try {
      this.storage?.setItem(this.name, JSON.stringify(this.songs));
      return Boolean(this.storage);
    } catch { return false; }   // sem espaço
  }
}
