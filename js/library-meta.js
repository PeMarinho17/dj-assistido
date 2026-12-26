// O que VOCÊ diz sobre as músicas: nome corrigido, favorita, etiquetas,
// playlists, sets montados e quantas vezes tocou. Fica separado dos arquivos (song-store.js) e
// das análises (analysis-cache.js): nada disto mexe na música guardada.
//
// Chave = nome + tamanho do arquivo, sem a data (o iPhone muda a data quando você
// escolhe o arquivo de novo). Se tirar a música e pôr de volta, tudo volta.

const KEY = 'dj-library-meta';
const EMPTY = Object.freeze({ plays: 0 });

export const songKey = (id) => id.slice(0, id.lastIndexOf('|'));

export class LibraryMeta {
  constructor(storage = safeStorage(), now = () => Date.now()) {
    this.storage = storage;
    this.now = now;
    this.songs = {};   // chave → { artist, title, favorite, tags, addedAt, plays, lastPlay }
    this.lists = [];   // { id, name, songs: [chaves] } ou, inteligente, { id, name, rule }
    this.sets = [];    // { id, name, songs: [chaves, na ordem] }
    this.version = 0;  // muda a cada alteração
    this.saveQueued = false;
    try {
      const saved = JSON.parse(storage?.getItem(KEY) ?? 'null');
      if (saved?.songs && typeof saved.songs === 'object') this.songs = saved.songs;
      if (Array.isArray(saved?.lists)) this.lists = saved.lists.filter((l) => l?.id && l.name && (Array.isArray(l.songs) || l.rule));
      if (Array.isArray(saved?.sets)) this.sets = saved.sets.filter((s) => s?.id && s.name && Array.isArray(s.songs));
    } catch { /* nada salvo ainda */ }
  }

  song(id) { return this.songs[songKey(id)] ?? EMPTY; }

  update(id, patch) {
    this.songs[songKey(id)] = { ...this.song(id), ...patch };
    this.#changed();
  }

  // Primeira vez que esta música aparece na biblioteca.
  added(id, at = this.now()) {
    if (!this.song(id).addedAt) this.update(id, { addedAt: at });
  }

  played(id) { this.update(id, { plays: (this.song(id).plays ?? 0) + 1, lastPlay: this.now() }); }

  // --- Etiquetas ---
  tagsOf(id) { return this.song(id).tags ?? []; }

  setTag(id, tag, on) {
    const clean = tag.trim();
    if (!clean) return;
    const others = this.tagsOf(id).filter((t) => t.toLowerCase() !== clean.toLowerCase());
    this.update(id, { tags: on ? [...others, clean] : others });
  }

  // Todas as etiquetas em uso nestas músicas, em ordem alfabética.
  allTags(ids) {
    return [...new Set(ids.flatMap((id) => this.tagsOf(id)))].sort((a, b) => a.localeCompare(b, 'pt-BR'));
  }

  // --- Playlists ---
  list(id) { return this.lists.find((l) => l.id === id) ?? null; }

  createList(name, { ids = [], rule = null } = {}) {
    const list = { id: this.#newId(), name: name.trim(), ...(rule ? { rule } : { songs: [...new Set(ids.map(songKey))] }) };
    this.lists.push(list);
    this.#changed();
    return list;
  }

  #newId() {
    const id = `p${Math.random().toString(36).slice(2, 10)}`;
    return this.list(id) || this.set(id) ? this.#newId() : id;
  }

  renameList(id, name) { this.#editList(id, { name: name.trim() }); }
  removeList(id) { this.lists = this.lists.filter((l) => l.id !== id); this.#changed(); }
  isInList(listId, id) { return Boolean(this.list(listId)?.songs?.includes(songKey(id))); }

  setInList(listId, ids, on) {
    const keys = ids.map(songKey);
    const songs = (this.list(listId)?.songs ?? []).filter((key) => on || !keys.includes(key));
    this.#editList(listId, { songs: on ? [...new Set([...songs, ...keys])] : songs });
  }

  // --- Sets montados ---
  set(id) { return this.sets.find((s) => s.id === id) ?? null; }

  // ids: músicas da biblioteca, ou keys: as chaves já prontas (cópia de outro set).
  createSet(name, ids = [], keys = ids.map(songKey)) {
    const set = { id: this.#newId(), name: name.trim(), songs: [...new Set(keys)] };
    this.sets.push(set);
    this.#changed();
    return set;
  }

  updateSet(id, patch) {
    this.sets = this.sets.map((s) => (s.id === id ? { ...s, ...patch } : s));
    this.#changed();
  }

  removeSet(id) { this.sets = this.sets.filter((s) => s.id !== id); this.#changed(); }

  #editList(id, patch) {
    this.lists = this.lists.map((l) => (l.id === id ? { ...l, ...patch } : l));
    this.#changed();
  }

  // Várias mudanças seguidas viram uma gravação só.
  #changed() {
    this.version += 1;
    if (this.saveQueued) return;
    this.saveQueued = true;
    queueMicrotask(() => {
      this.saveQueued = false;
      try { this.storage?.setItem(KEY, JSON.stringify({ songs: this.songs, lists: this.lists, sets: this.sets })); } catch { /* sem espaço */ }
    });
  }
}

export function safeStorage() {
  try { return globalThis.localStorage ?? null; } catch { return null; }
}
