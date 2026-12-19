// Guarda os resumos das análises no aparelho (IndexedDB), para não analisar
// a mesma música de novo quando você adicionar ela outra vez.
// Chave = nome + tamanho + data do arquivo (o mesmo arquivo dá a mesma chave).
// Se o navegador não deixar guardar (modo privado, página dentro de outra),
// tudo continua funcionando, só sem lembrar.

const DB_NAME = 'dj-app';
const STORE = 'analysis';

let dbPromise = null;

function openDb() {
  if (!dbPromise) {
    dbPromise = new Promise((resolve) => {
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
  }
  return dbPromise;
}

export function fileKey(file) {
  return `${file.name}|${file.size}|${file.lastModified}`;
}

export async function loadAnalysis(key) {
  const db = await openDb();
  if (!db) return null;
  return new Promise((resolve) => {
    try {
      const request = db.transaction(STORE).objectStore(STORE).get(key);
      request.onsuccess = () => resolve(request.result || null);
      request.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function saveAnalysis(key, summary) {
  const db = await openDb();
  if (!db) return;
  try {
    db.transaction(STORE, 'readwrite').objectStore(STORE).put(summary, key);
  } catch {
    // sem espaço ou sem permissão: segue sem guardar
  }
}
