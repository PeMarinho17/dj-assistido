// Histórico do set: o que tocou, a que horas, BPM, tom e como entrou.
// Fica salvo no aparelho (localStorage) e dá para salvar como tracklist (.txt).
//
// Quando conta como "tocou"? Quando a música vira a que o público está
// ouvindo (o deck tocando que o crossfader favorece). Ir e voltar entre as
// mesmas duas músicas não repete a entrada.

const STORAGE_KEY = 'dj-history';
const RECORDINGS_KEY = 'dj-recordings';
const MAX_ENTRIES = 2000;       // uns 60 sets, menos de 400 KB
const SAVE_EVERY_MS = 15000;    // o tempo no ar é salvo de tempos em tempos
const MAX_GAP_MS = 5000;        // relógio parado mais que isso não conta como tocando

export class PlayHistory {
  constructor() {
    // Mais antiga primeiro: { at, name, bpm, key, energy, via, seconds (tempo no ar) }
    this.entries = load(STORAGE_KEY);
    this.recordings = load(RECORDINGS_KEY);   // gravações salvas: { at, seconds, filename }
    this.lastTrack = null;   // objeto que identifica a música atual (waveform do deck)
    this.recentTracks = [];
    this.rows = new WeakMap();   // música → a entrada dela no histórico
    this.seenAt = 0;
    this.savedAt = 0;
  }

  // Chamado o tempo todo com a música que o público ouve agora.
  observe(track, info, now = Date.now()) {
    this.#countTime(track, now);
    if (!track || track === this.lastTrack) return false;
    this.lastTrack = track;
    if (this.recentTracks.includes(track)) return false; // voltou para uma das últimas
    this.recentTracks = [track, ...this.recentTracks].slice(0, 2);
    const entry = { at: now, ...info, seconds: 0 };
    this.entries.push(entry);
    this.rows.set(track, entry);
    if (this.entries.length > MAX_ENTRIES) this.entries.splice(0, this.entries.length - MAX_ENTRIES);
    save(STORAGE_KEY, this.entries);
    return true;
  }

  // Soma o tempo no ar da música que já estava tocando.
  #countTime(track, now) {
    const passed = now - this.seenAt;
    this.seenAt = now;
    const entry = track && track === this.lastTrack && this.rows.get(track);
    if (!entry || passed <= 0 || passed > MAX_GAP_MS) return;
    entry.seconds += passed / 1000;
    if (now - this.savedAt < SAVE_EVERY_MS) return;
    this.savedAt = now;
    save(STORAGE_KEY, this.entries);
  }

  addRecording(recording) {
    this.recordings = [...this.recordings, recording].slice(-100);
    save(RECORDINGS_KEY, this.recordings);
  }

  removeSet(set) {
    this.entries = this.entries.filter((entry) => !set.entries.includes(entry));
    save(STORAGE_KEY, this.entries);
  }

  clear() {
    this.entries = [];
    this.recordings = [];
    this.recentTracks = [];
    save(STORAGE_KEY, this.entries);
    save(RECORDINGS_KEY, this.recordings);
  }

  // Tracklist em texto, um bloco por set: "22:15  Nome — 128 BPM · 8A · Troca de grave"
  toText() {
    return splitSets(this.entries).map((set) => {
      const lines = set.entries.map((entry) => {
        const details = [entry.bpm ? `${Math.round(entry.bpm)} BPM` : '', entry.key || '', entry.via || '']
          .filter(Boolean).join(' · ');
        return `${clock(entry.at)}  ${entry.name}${details ? ` — ${details}` : ''}`;
      });
      return `Set de ${dayText(set.start)}\n\n${lines.join('\n')}\n`;
    }).join('\n');
  }
}

// Separa o histórico em sets: mais de 3 h sem música nova = outro set.
const SET_GAP_MS = 3 * 60 * 60 * 1000;
export function splitSets(entries) {
  const sets = [];
  for (const entry of entries) {
    const last = sets.at(-1);
    if (last && entry.at - last.end < SET_GAP_MS) {
      last.entries.push(entry);
      last.end = entry.at;
    } else sets.push({ start: entry.at, end: entry.at, entries: [entry] });
  }
  return sets;
}

// "hoje", "ontem" ou "20/12/2026"
export function dayLabel(time, now = Date.now()) {
  const yesterday = new Date(now);
  yesterday.setDate(yesterday.getDate() - 1);
  if (dayText(time) === dayText(now)) return 'hoje';
  return dayText(time) === dayText(yesterday) ? 'ontem' : dayText(time);
}

export function clock(time) {
  const d = new Date(time);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

function dayText(time) {
  return new Date(time).toLocaleDateString('pt-BR');
}

function load(key) {
  try {
    const list = JSON.parse(localStorage.getItem(key) || '[]');
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
}

function save(key, entries) {
  try { localStorage.setItem(key, JSON.stringify(entries)); } catch { /* sem salvar */ }
}
