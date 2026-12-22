// Histórico do set: o que tocou, a que horas, BPM, tom e como entrou.
// Fica salvo no aparelho (localStorage) e dá para salvar como tracklist (.txt).
//
// Quando conta como "tocou"? Quando a música vira a que o público está
// ouvindo (o deck tocando que o crossfader favorece). Ir e voltar entre as
// mesmas duas músicas não repete a entrada.

const STORAGE_KEY = 'dj-history';
const MAX_ENTRIES = 300;

export class PlayHistory {
  constructor() {
    this.entries = load();   // mais antiga primeiro: { at, name, bpm, key, via }
    this.lastTrack = null;   // objeto que identifica a música atual (waveform do deck)
    this.recentTracks = [];
  }

  // Chamado a cada quadro com a música que o público ouve agora.
  observe(track, info) {
    if (!track || track === this.lastTrack) return false;
    this.lastTrack = track;
    if (this.recentTracks.includes(track)) return false; // voltou para uma das últimas
    this.recentTracks = [track, ...this.recentTracks].slice(0, 2);
    this.entries.push({ at: Date.now(), ...info });
    if (this.entries.length > MAX_ENTRIES) this.entries.splice(0, this.entries.length - MAX_ENTRIES);
    save(this.entries);
    return true;
  }

  clear() {
    this.entries = [];
    this.recentTracks = [];
    save(this.entries);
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

function load() {
  try {
    const list = JSON.parse(localStorage.getItem(STORAGE_KEY) || '[]');
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
}

function save(entries) {
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(entries)); } catch { /* sem salvar */ }
}
