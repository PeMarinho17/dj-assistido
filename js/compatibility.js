// Diz o quanto uma música "combina" com a que está tocando (0 a 1) e POR QUÊ.
//
// Três critérios, cada um de 0 a 1:
//   BPM:     quanto a nova precisa acelerar/frear (dobro/metade valem).
//   Tom:     pela roda de Camelot, já contando a mudança de tom da velocidade.
//   Energia: a nova está perto da energia que o set PEDE agora (manter, subir…)?
//
// A nota é a média GEOMÉTRICA com pesos (nota = bpm^0,42 × tom^0,38 × energia^0,20).
// Diferença para a média comum: um critério péssimo derruba tudo. Tom que
// choca não "se paga" com BPM igual, assim como acontece no ouvido.
//
// Se o BPM é longe demais para misturar, a troca vai ser um CORTE: as duas
// quase não tocam juntas, então o tom pesa bem menos.

import { semitones, syncRate } from './tempo-sync.js';

const MIX_WEIGHTS = { bpm: 0.42, key: 0.38, energy: 0.2 };
const CUT_WEIGHTS = { bpm: 0.45, key: 0.1, energy: 0.45 };
export const MIX_LIMIT = 0.08;    // até 8%: cada uma anda metade (ver meetingRate)
const BPM_RANGE = 0.12;           // com 12% de mudança a nota do BPM zera…
const BPM_FLOOR = 0.2;            // …mas nunca chega a 0: dá para cortar
const FOLD_PENALTY = 0.93;        // dobro/metade: encaixa, mas o clima muda
const ENERGY_WIDTH = 2.5;
const ENERGY_FLOOR = 0.15;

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

// "Entre dois tons": quantos cents sobram depois de arredondar para o tom mais
// perto (0 a 50). Perto de 50, a música está desafinada em relação às outras.
export function centsOff(semis) {
  return Math.round(Math.abs(semis - Math.round(semis)) * 100);
}

// Combinação de tons ao passar de A para B. wantsLift: o set pede para subir
// a energia? Aí valem os "saltos" (+1 semitom = +7 na roda, +2 semitons = +2).
export function keyMatch(codeA, codeB, wantsLift = false) {
  const a = parseCamelot(codeA);
  const b = parseCamelot(codeB);
  if (!a || !b) return { score: 0.5, label: 'tom ?' };
  const up = (b.number - a.number + 12) % 12;       // passos para a frente na roda
  const distance = Math.min(up, 12 - up);
  const sameLetter = a.letter === b.letter;
  if (distance === 0 && sameLetter) return { score: 1, label: 'mesmo tom' };
  if (distance === 0) return { score: 0.9, label: 'tom relativo' };
  if (distance === 1 && sameLetter) return { score: 0.9, label: 'tom vizinho' };
  // Diagonal que compartilha quase todas as notas: 8B→9A e 8A→7B.
  if (!sameLetter && up === (a.letter === 'B' ? 1 : 11)) return { score: 0.65, label: 'tom diagonal' };
  if (wantsLift && sameLetter && (up === 2 || up === 7)) return { score: 0.6, label: 'salto de energia' };
  if (distance === 1 || (distance === 2 && sameLetter)) return { score: 0.45, label: 'tom aceitável' };
  return { score: 0.15, label: 'tom choca' };
}

export function bpmScore(change, folded = false) {
  return Math.max(BPM_FLOOR, 1 - change / BPM_RANGE) * (folded ? FOLD_PENALTY : 1);
}

// wanted: quanto a energia deve mudar (−2 a +2). 0 = manter.
export function energyScore(delta, wanted = 0) {
  return Math.max(ENERGY_FLOOR, Math.exp(-(((delta - wanted) / ENERGY_WIDTH) ** 2)));
}

export const scoreLabel = (score) => (score >= 0.8 ? 'ótima' : score >= 0.62 ? 'boa' : score >= 0.42 ? 'ok' : 'arriscada');

// reference: { bpm, camelot, energy } da música tocando (bpm = o atual, com a velocidade)
// candidate: resumo da biblioteca { bpm, key, keyIn, energy }
// wanted: mudança de energia pedida pelo set (ver set-brain.js)
export function compatibility(reference, candidate, wanted = 0) {
  if (!reference?.bpm || !candidate?.bpm) return null;
  const rate = syncRate(reference.bpm, candidate.bpm);
  const change = Math.abs(rate - 1);
  const folded = Math.abs(Math.log2(reference.bpm / candidate.bpm)) > 0.5;
  const canMix = change <= MIX_LIMIT;

  const candidateKey = candidate.keyIn ?? candidate.key;   // o tom de onde ela entra
  const trustKey = candidateKey && candidateKey.confidenceLabel !== 'baixa';
  const shiftedKey = trustKey ? shiftCamelot(candidateKey.camelot, canMix ? semitones(rate) : 0) : null;
  const key = keyMatch(reference.camelot, shiftedKey, wanted > 0);
  const energyDelta = (candidate.energy ?? 5) - (reference.energy ?? 5);

  const parts = { bpm: bpmScore(change, folded), key: key.score, energy: energyScore(energyDelta, wanted) };
  const weights = canMix ? MIX_WEIGHTS : CUT_WEIGHTS;
  const score = Object.entries(weights).reduce((product, [name, w]) => product * parts[name] ** w, 1);
  return {
    score,
    label: scoreLabel(score),
    rate,
    canMix,
    shiftedKey,
    keyLabel: key.label,
    energyDelta,
    reasons: reasons({ rate, change, folded, canMix, key, energyDelta }),
  };
}

// O "porquê" em palavras curtas: "mesmo tom · +2% BPM · mais energia".
function reasons({ rate, change, folded, canMix, key, energyDelta }) {
  const list = [];
  if (!canMix) list.push('BPM longe');
  else if (change < 0.005) list.push('mesmo BPM');
  else list.push(`${rate > 1 ? '+' : '−'}${(change * 100).toFixed(1).replace('.', ',')}% BPM`);
  if (canMix && folded) list.push('batida dobrada');
  if (canMix) list.push(key.label === 'tom ?' ? 'tom incerto' : key.label);
  if (energyDelta >= 1) list.push('sobe a energia');
  else if (energyDelta <= -1) list.push('desce a energia');
  else list.push('mesma energia');
  return list;
}
