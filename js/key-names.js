// Nomes dos 24 tons: o código da roda (8A) e o nome musical (Am).

import { NOTE_NAMES } from './key-detect.js';

export const MINOR_KEYS = Array.from({ length: 12 }, (_, i) => `${i + 1}A`);
export const MAJOR_KEYS = Array.from({ length: 12 }, (_, i) => `${i + 1}B`);

// 8B = Dó maior e 8A = Lá menor; cada número a mais sobe 7 semitons.
export function keyNameOf(camelot) {
  const minor = camelot.endsWith('A');
  const note = ((((minor ? 9 : 0) + 7 * (parseInt(camelot, 10) - 8)) % 12) + 12) % 12;
  return NOTE_NAMES[note] + (minor ? 'm' : '');
}

// O tom que você corrigiu vale para a música inteira (entrada e saída).
// found: o que o app achou, para poder voltar atrás.
export function withFixedKey(summary, found, camelot) {
  if (!camelot) return { ...summary, ...found };
  const key = { camelot, name: keyNameOf(camelot), confidence: 1, confidenceLabel: 'alta', fixed: true };
  return { ...summary, key, keyIn: key, keyOut: key };
}
