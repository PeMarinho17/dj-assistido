// O que o sampler lembra. Os arquivos de som ficam no IndexedDB "dj-samples"
// (chave = número do botão); nome, jeito de tocar, volume e o resto, no localStorage.

import { BANKS, PADS } from './sampler.js';
import { SOUNDS } from './sampler-sounds.js';

const KEY = 'dj-sampler';

export function defaultSettings() {
  return {
    bank: 0,
    volume: 0.8,
    onBeat: false,
    banks: ['Festa', ...Array.from({ length: BANKS - 1 }, (_, i) => `Banco ${i + 2}`)],
    // O primeiro banco já vem com os sons do app.
    pads: Object.fromEntries(SOUNDS.slice(0, PADS).map((sound, i) => [i, padFromSound(sound)])),
  };
}

export const padFromSound = ({ id, name, mode, beats = null }) => ({ sound: id, name, mode, beats, volume: 0.8 });

export function loadSettings(storage = localStorage) {
  const base = defaultSettings();
  try {
    const saved = JSON.parse(storage.getItem(KEY));
    return saved && typeof saved === 'object' ? { ...base, ...saved } : base;
  } catch {
    return base;
  }
}

export function saveSettings(settings, storage = localStorage) {
  try { storage.setItem(KEY, JSON.stringify(settings)); } catch { /* aba privada: vale só agora */ }
}

// --- Arquivos ---
let dbPromise = null;
function openDb() {
  dbPromise ??= new Promise((resolve) => {
    try {
      const request = indexedDB.open('dj-samples', 1);
      request.onupgradeneeded = () => request.result.createObjectStore('files');
      request.onsuccess = () => resolve(request.result);
      request.onerror = request.onblocked = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
  return dbPromise;
}

async function run(mode, action) {
  const db = await openDb();
  if (!db) return { ok: false };
  return new Promise((resolve) => {
    try {
      const tx = db.transaction('files', mode);
      const request = action(tx.objectStore('files'));
      tx.oncomplete = () => resolve({ ok: true, value: request.result });
      tx.onerror = tx.onabort = () => resolve({ ok: false });
    } catch {
      resolve({ ok: false });
    }
  });
}

export const saveFile = async (index, file) => (await run('readwrite', (store) => store.put(file, index))).ok;
export const loadFile = async (index) => (await run('readonly', (store) => store.get(index))).value ?? null;
export const removeFile = (index) => run('readwrite', (store) => store.delete(index));
