// Duas músicas da biblioteca são a MESMA? O arquivo pode mudar de data, de nome
// ("Vegana (1).mp3") ou de formato, mas para a pista é a mesma música.
// Quem decide é o som (song-print.js). Enquanto a digital não está pronta, ou em
// música curta demais, valem o nome e as medidas.

import { SAME_ERROR, printError } from './song-print.js';

const SAME_LENGTH_SECONDS = 0.3;
const SAME_BPM = 0.05;
const NEAR_LENGTH_SECONDS = 3;   // "Artista - Música" e "Música": só com duração parecida
const PRINT_LENGTH_SHARE = 0.2;  // duração 20% diferente: nem compara o som
const MAX_PAIRS = 200000;
// "(1)", "(Clipe Oficial)", "[Official Video]", "320kbps": não fazem parte do nome.
const NOISE = /[([](?:\d{1,2}|[^)\]]*(?:oficial|official|v[ií]deo|[aá]udio|clipe|lyrics?|letra|kbps|\bhd\b)[^)\]]*)[)\]]|\b\d{2,3} ?kbps\b| - c[oó]pia$| copy$/gi;

// O nome sem enfeites: "Vegana (1)" e "VEGANA [Clipe Oficial]" → "vegana".
export function plainTitle(name) {
  return name.replace(NOISE, ' ').normalize('NFD').toLowerCase()
    .replace(/\p{M}/gu, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
}

// Só a música, sem o artista: "DJ Arana - Vegana" → "vegana".
const coreTitle = (name) => (name.includes(' - ') ? plainTitle(name.slice(name.lastIndexOf(' - ') + 3)) : '');

// O que identifica uma música (pequeno, dá para guardar no aparelho).
export function songIdentity(entry) {
  const { duration = null, bpm = null, key, energy = null } = entry.summary ?? {};
  const name = entry.name ?? '';
  return { id: entry.id, title: plainTitle(name), core: coreTitle(name), duration, bpm, camelot: key?.camelot ?? null, energy, print: entry.summary?.print ?? '' };
}

export function isSameSong(a, b) {
  if (a.id === b.id) return true;
  if (a.title && a.title === b.title) return true;
  const length = Math.abs(a.duration - b.duration);
  if (a.duration && b.duration && length < NEAR_LENGTH_SECONDS && ((a.core && a.core === b.title) || (b.core && b.core === a.title))) return true;
  if (a.print && b.print) return length <= PRINT_LENGTH_SHARE * Math.max(a.duration, b.duration) && soundsSame(a, b);
  // Nome diferente, mas tudo que foi medido é igual: arquivo renomeado ou convertido.
  if (!a.duration || !b.duration || !a.bpm || !b.bpm) return false;
  return length < SAME_LENGTH_SECONDS && Math.abs(a.bpm - b.bpm) < SAME_BPM
    && a.camelot === b.camelot && a.energy === b.energy;
}

// Comparar o som custa um pouco e a pergunta se repete muito: guarda a resposta.
const answers = new Map();
function soundsSame(a, b) {
  const key = a.id < b.id ? `${a.id}\n${b.id}` : `${b.id}\n${a.id}`;
  let answer = answers.get(key);
  if (answer === undefined) {
    if (answers.size > MAX_PAIRS) answers.clear();
    answer = printError(a.print, b.print) < SAME_ERROR;
    answers.set(key, answer);
  }
  return answer;
}
