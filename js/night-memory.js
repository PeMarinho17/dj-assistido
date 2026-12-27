// O que já tocou HOJE, para o Auto DJ não repetir música.
//   - vale para tudo que a pista ouviu: Auto DJ, transição do Modo Pro, na mão;
//   - fica guardado no aparelho: fechar e abrir o app no meio da festa não apaga;
//   - depois de 8 horas sem tocar, a música volta a ser novidade.

import { isSameSong, songIdentity } from './same-song.js';

const KEY = 'dj-night';
const NIGHT_MS = 8 * 60 * 60 * 1000;
const MAX_PLAYS = 300;

export class NightMemory {
  constructor(storage = safeStorage(), now = () => Date.now()) {
    this.storage = storage;
    this.now = now;
    this.version = 0;       // muda a cada música: quem guarda contas sabe que precisa refazer
    this.plays = [];        // [{ ...identidade, at }], a mais antiga primeiro
    try {
      const saved = JSON.parse(storage?.getItem(KEY) ?? '[]');
      if (Array.isArray(saved)) this.plays = saved.filter((p) => p?.id && this.#isTonight(p));
    } catch { /* nada salvo ainda */ }
  }

  mark(entry) {
    const song = songIdentity(entry);
    // A mesma de novo em seguida (parou e voltou): é a mesma vez.
    const last = this.plays.at(-1);
    if (last && isSameSong(last, song)) this.plays.pop();
    this.plays = [...this.plays.filter((p) => this.#isTonight(p)), { ...song, at: this.now() }].slice(-MAX_PLAYS);
    this.#save();
  }

  // Posição da última vez que tocou (maior = mais recente); −1 = não tocou hoje.
  lastPlay(entry) {
    const song = songIdentity(entry);
    for (let i = this.plays.length - 1; i >= 0; i--) {
      if (this.#isTonight(this.plays[i]) && isSameSong(this.plays[i], song)) return i;
    }
    return -1;
  }

  has(entry) { return this.lastPlay(entry) >= 0; }

  // Quando tocou por último (ms), ou null.
  heardAt(entry) { return this.plays[this.lastPlay(entry)]?.at ?? null; }

  // A digital do som ficou pronta depois de a música tocar: completa a anotação.
  learn(entry) {
    for (const play of this.plays) if (play.id === entry.id) play.print = entry.summary.print;
    this.#save();
  }

  // Festa nova: tudo volta a ser novidade.
  clear() { this.plays = []; this.#save(); }

  #save() {
    this.version += 1;
    try { this.storage?.setItem(KEY, JSON.stringify(this.plays)); } catch { /* sem espaço */ }
  }

  #isTonight(play) { return this.now() - play.at < NIGHT_MS; }
}

// Quais músicas o Auto DJ pode escolher agora: { entries, repeating }.
// Só entram as que não tocaram. Acabaram? A lista fica vazia: repetir é decisão sua
// (repeatOk). Aí voltam as que tocaram há mais tempo (metade da lista), nunca a que
// acabou de sair.
export function playable(entries, memory, current = null, repeatOk = false) {
  const ready = entries.filter((e) => e.status === 'ready' && e.summary);
  const playing = current && songIdentity(current);
  const others = ready.filter((e) => !playing || !isSameSong(songIdentity(e), playing));
  const fresh = others.filter((e) => !memory.has(e));
  if (fresh.length || !repeatOk) return { entries: fresh, repeating: false };
  // Só há cópias da mesma música: melhor repetir do que ficar em silêncio.
  if (!others.length) return { entries: ready.filter((e) => e !== current), repeating: true };
  const oldest = others.map((entry) => ({ entry, at: memory.lastPlay(entry) })).sort((a, b) => a.at - b.at);
  return { entries: oldest.slice(0, Math.ceil(oldest.length / 2)).map((o) => o.entry), repeating: true };
}

function safeStorage() {
  try { return globalThis.localStorage ?? null; } catch { return null; }
}
