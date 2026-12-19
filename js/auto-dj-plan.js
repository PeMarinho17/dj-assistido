// Contas do Auto DJ (sem tela e sem áudio: testável no Node).
//
// chooseNext:    ordena as músicas da biblioteca pela que mais combina.
// snapToPhrase:  acha o começo de frase mais perto de um instante.
// (QUANDO e COMO a próxima entra fica em transition-planner.js.)

import { beatIndexAt, beatTime } from './beatgrid.js';
import { compatibility } from './compatibility.js';

const PHRASE = 16;

// Lista de candidatas (só as já analisadas), da que mais combina para a que menos.
// Sem referência (nada tocando): começa pela de menor energia, para aquecer a pista.
export function chooseNext(entries, reference, excludedIds) {
  const ready = entries.filter((e) => e.status === 'ready' && e.summary && !excludedIds.has(e.id));
  if (!reference) {
    return ready
      .map((entry) => ({ entry, match: null }))
      .sort((a, b) => (a.entry.summary.energy ?? 5) - (b.entry.summary.energy ?? 5));
  }
  return ready
    .map((entry) => ({ entry, match: compatibility(reference, entry.summary) }))
    .sort((a, b) => (b.match?.score ?? 0) - (a.match?.score ?? 0));
}

// O começo de frase (de 16) mais perto de "time".
export function snapToPhrase(grid, time) {
  const index = beatIndexAt(grid, time) - grid.phraseOffset;
  return beatTime(grid, Math.round(index / PHRASE) * PHRASE + grid.phraseOffset);
}
