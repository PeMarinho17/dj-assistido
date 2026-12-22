// Nomes das partes da música: INTRO, DROP, BREAK, OUTRO.
//
// Em música eletrônica (e no funk/trap) quem conta a história é o grave:
//   - frase com grave forte  = parte "cheia" (DROP)
//   - frase com grave fraco  = BREAK (respiro, a música "segura")
//   - parte fraca no começo  = INTRO; no fim = OUTRO
// Medimos o grave de cada frase de 16 tempos (usando a waveform, que já tem
// o grave de cada fatia) e juntamos frases vizinhas do mesmo tipo.
// É uma estimativa: serve de mapa, não de verdade absoluta.

import { beatTime } from './beatgrid.js';

const PHRASE = 16;
const FULL_LEVEL = 0.6;  // grave ≥ 60% da frase mais forte = parte cheia

export const SECTION_NAMES = { intro: 'INTRO', drop: 'DROP', break: 'BREAK', outro: 'OUTRO' };
export const SECTION_COLORS = { intro: '#5c6bc0', drop: '#e53935', break: '#26a69a', outro: '#7e57c2' };

// lowLevels(start, end) → grave médio (0 a 1) entre dois instantes.
export function detectSections(grid, duration, lowLevels) {
  if (!grid || !duration) return [];
  const phrases = phraseTimes(grid, duration);
  if (phrases.length < 2) return [];

  const levels = phrases.map(({ start, end }) => lowLevels(start, end));
  const max = Math.max(...levels);
  if (max <= 0) return [];
  const full = levels.map((level) => level >= FULL_LEVEL * max);

  const firstFull = full.indexOf(true);
  const lastFull = full.lastIndexOf(true);
  const kinds = full.map((isFull, i) => {
    if (isFull) return 'drop';
    if (i < firstFull) return 'intro';
    if (i > lastFull) return 'outro';
    return 'break';
  });

  // Junta frases vizinhas do mesmo tipo numa parte só.
  const sections = [];
  phrases.forEach(({ start, end }, i) => {
    const last = sections.at(-1);
    if (last && last.kind === kinds[i]) last.end = end;
    else sections.push({ kind: kinds[i], start, end });
  });
  return sections;
}

// Frases de 16 tempos alinhadas com as frases da grade. O pedaço antes da
// primeira frase vira uma frase curta (pedaços menores que 1 tempo são ignorados).
function phraseTimes(grid, duration) {
  const offset = ((grid.phraseOffset % PHRASE) + PHRASE) % PHRASE;
  const times = [];
  let index = offset;
  while (beatTime(grid, index) > 0) index -= PHRASE; // volta até antes do 0 s
  for (; beatTime(grid, index) < duration; index += PHRASE) {
    const start = Math.max(0, beatTime(grid, index));
    const end = Math.min(duration, beatTime(grid, index + PHRASE));
    if (end - start > grid.period) times.push({ start, end });
  }
  return times;
}

// Quanto falta para a próxima parte: { kind, seconds } ou null.
export function nextSection(sections, time) {
  const next = sections.find((section) => section.start > time);
  return next ? { kind: next.kind, seconds: next.start - time } : null;
}

// Em qual parte o instante "time" está (ou null).
export function sectionAt(sections, time) {
  return sections.find((section) => time >= section.start && time < section.end) || null;
}

// Grave médio entre dois instantes, a partir da waveform.
export function lowLevelsFrom(waveform) {
  return (start, end) => {
    const from = Math.max(0, Math.floor(start * waveform.binsPerSecond));
    const to = Math.min(waveform.low.length, Math.ceil(end * waveform.binsPerSecond));
    if (to <= from) return 0;
    let sum = 0;
    for (let bin = from; bin < to; bin++) sum += waveform.low[bin];
    return sum / (to - from);
  };
}
