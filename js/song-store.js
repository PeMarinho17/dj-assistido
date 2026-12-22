// Guarda as MÚSICAS no aparelho (IndexedDB): você adiciona uma vez e, quando
// abrir o app de novo, a biblioteca está lá, até sem internet.
//
// O arquivo fica só no seu iPad/iPhone/PC: nada é enviado para lugar nenhum.
// Se o navegador não deixar (aba privada, pouco espaço), o app segue
// funcionando como antes, só sem lembrar.

const DB_NAME = 'dj-songs';
const STORE = 'files';

let dbPromise = null;

function openDb() {
  dbPromise ??= new Promise((resolve) => {
    try {
      const request = indexedDB.open(DB_NAME, 1);
      request.onupgradeneeded = () => request.result.createObjectStore(STORE);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => resolve(null);
      request.onblocked = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
  return dbPromise;
}

// Roda uma operação no banco. Devolve { ok, value }.
async function run(mode, action) {
  const db = await openDb();
  if (!db) return { ok: false };
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE, mode);
      const request = action(tx.objectStore(STORE));
      tx.oncomplete = () => resolve({ ok: true, value: request.result });
      tx.onerror = () => resolve({ ok: false });
      tx.onabort = () => resolve({ ok: false }); // sem espaço cai aqui
    } catch {
      resolve({ ok: false });
    }
  });
}

export async function saveSong(id, file) {
  const { ok } = await run('readwrite', (store) => store.put({ file, addedAt: Date.now() }, id));
  // Pede ao navegador para não apagar sozinho quando faltar espaço.
  if (ok) navigator.storage?.persist?.().catch(() => {});
  return ok;
}

export async function loadSongs() {
  const { ok, value } = await run('readonly', (store) => store.getAll());
  if (!ok) return [];
  return value.sort((a, b) => a.addedAt - b.addedAt).map((song) => song.file);
}

export const removeSong = (id) => run('readwrite', (store) => store.delete(id));
export const clearSongs = () => run('readwrite', (store) => store.clear());

// Espaço usado pelo app em MB (null se o navegador não conta).
export async function usedMegabytes() {
  try {
    const { usage } = await navigator.storage.estimate();
    return Math.round(usage / 1e6);
  } catch {
    return null;
  }
}
