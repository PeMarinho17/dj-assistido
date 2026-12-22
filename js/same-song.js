// Duas músicas da biblioteca são a MESMA? O arquivo pode mudar de data, de nome
// ("Vegana (1).mp3") ou de formato, mas para a pista é a mesma música.
// Se errar, o prejuízo é pequeno: uma delas só espera as outras tocarem.

const SAME_LENGTH_SECONDS = 0.3;
const SAME_BPM = 0.05;
// "(1)", "(Clipe Oficial)", "[Official Video]", "320kbps": não fazem parte do nome.
const NOISE = /[([](?:\d{1,2}|[^)\]]*(?:oficial|official|v[ií]deo|[aá]udio|clipe|lyrics?|letra|kbps|\bhd\b)[^)\]]*)[)\]]|\b\d{2,3} ?kbps\b| - c[oó]pia$| copy$/gi;

// O nome sem enfeites: "Vegana (1)" e "VEGANA [Clipe Oficial]" → "vegana".
export function plainTitle(name) {
  return name.replace(NOISE, ' ').normalize('NFD').toLowerCase()
    .replace(/\p{M}/gu, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
}

// O que identifica uma música (pequeno, dá para guardar no aparelho).
export function songIdentity(entry) {
  const { duration = null, bpm = null, key, energy = null } = entry.summary ?? {};
  return { id: entry.id, title: plainTitle(entry.name ?? ''), duration, bpm, camelot: key?.camelot ?? null, energy };
}

export function isSameSong(a, b) {
  if (a.id === b.id) return true;
  if (a.title && a.title === b.title) return true;
  // Nome diferente, mas tudo que foi medido é igual: arquivo renomeado ou convertido.
  if (!a.duration || !b.duration || !a.bpm || !b.bpm) return false;
  return Math.abs(a.duration - b.duration) < SAME_LENGTH_SECONDS && Math.abs(a.bpm - b.bpm) < SAME_BPM
    && a.camelot === b.camelot && a.energy === b.energy;
}
