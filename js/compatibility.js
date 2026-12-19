// Diz o quanto uma música "combina" com a que está tocando (0 a 1).
//
// Três partes:
//   BPM (45%): quanto a música precisa acelerar/frear para o SYNC (dobro/metade valem).
//   Tom (40%): pela roda de Camelot. Mesmo número ou vizinho (±1) combina.
//   Energia (15%): perto da atual é mais suave; muito longe dá "tranco".
//
// Detalhe de DJ: sem keylock, acelerar a música muda o tom dela. Então o tom
// comparado é o tom DEPOIS do sync (+1 semitom = +7 na roda de Camelot).

import { semitones, syncRate } from './tempo-sync.js';

const WEIGHTS = { bpm: 0.45, key: 0.4, energy: 0.15 };

export function parseCamelot(code) {
  const match = /^(\d{1,2})([AB])$/.exec(code || '');
  return match ? { number: Number(match[1]), letter: match[2] } : null;
}

// Tom depois de mudar a velocidade em "semis" semitons.
export function shiftCamelot(code, semis) {
  const key = parseCamelot(code);
  if (!key) return null;
  const steps = Math.round(semis);
  const number = (((key.number - 1 + 7 * steps) % 12) + 12) % 12 + 1;
  return `${number}${key.letter}`;
}

export function keyMatch(codeA, codeB) {
  const a = parseCamelot(codeA);
  const b = parseCamelot(codeB);
  if (!a || !b) return { score: 0.5, label: 'tom ?' };
  const distance = Math.min((a.number - b.number + 12) % 12, (b.number - a.number + 12) % 12);
  const sameLetter = a.letter === b.letter;
  if (distance === 0 && sameLetter) return { score: 1, label: 'mesmo tom' };
  if (distance === 0) return { score: 0.9, label: 'tom relativo' };
  if (distance === 1 && sameLetter) return { score: 0.9, label: 'tom vizinho' };
  if (distance === 1 || (distance === 2 && sameLetter)) return { score: 0.5, label: 'tom aceitável' };
  return { score: 0.1, label: 'tom choca' };
}

function bpmScore(change) {
  if (change <= 0.02) return 1;
  if (change <= 0.04) return 0.8;
  if (change <= 0.06) return 0.55;
  if (change <= 0.08) return 0.3;
  return 0.05;
}

// reference: { bpm, camelot, energy } da música tocando (bpm = o atual, com a velocidade)
// candidate: resumo da biblioteca { bpm, key: { camelot, confidenceLabel }, energy }
export function compatibility(reference, candidate) {
  if (!reference?.bpm || !candidate?.bpm) return null;
  const rate = syncRate(reference.bpm, candidate.bpm);
  const change = Math.abs(rate - 1);
  const bpm = bpmScore(change);

  const trustKey = candidate.key && candidate.key.confidenceLabel !== 'baixa';
  const shiftedKey = trustKey ? shiftCamelot(candidate.key.camelot, semitones(rate)) : null;
  const key = keyMatch(reference.camelot, shiftedKey);

  const energyGap = Math.abs((reference.energy ?? 5) - (candidate.energy ?? 5));
  const energy = 1 - energyGap / 9;

  const score = WEIGHTS.bpm * bpm + WEIGHTS.key * key.score + WEIGHTS.energy * energy;
  return {
    score,
    label: score >= 0.8 ? 'ótima' : score >= 0.6 ? 'boa' : score >= 0.4 ? 'ok' : 'arriscada',
    rate,
    shiftedKey,
    keyLabel: key.label,
  };
}
