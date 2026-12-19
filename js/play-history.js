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

  // Tracklist em texto: "22:15  Nome — 128 BPM · 8A · Troca de grave"
  toText() {
    const lines = this.entries.map((entry) => {
      const details = [entry.bpm ? `${Math.round(entry.bpm)} BPM` : '', entry.key || '', entry.via || '']
        .filter(Boolean).join(' · ');
      return `${clock(entry.at)}  ${entry.name}${details ? ` — ${details}` : ''}`;
    });
    return `Set de ${dayText(this.entries[0]?.at ?? Date.now())}\n\n${lines.join('\n')}\n`;
  }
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
