// Afinar a voz: quantos semitons subir (+) ou descer (−) a voz de uma música para
// ela combinar com a batida da outra. Só matemática; quem muda o som é o keylock.
//
// Mudar pouco soa natural; muito deixa a voz de esquilo (ou de monstro). Por isso
// o limite é de 2 semitons, e entre dois tons que servem ganha o mais perto.

import { parseCamelot } from './compatibility.js';

const MAX_SHIFT = 2.3;       // 2 semitons e um acerto fino
const MIN_SHIFT = 0.08;      // menos de 8 cents ninguém ouve: não mexe
// Tons que combinam com o alvo, em passos na roda, e quanto "custa" não ser o mesmo.
const RELATIONS = [{ steps: 0, cost: 0 }, { steps: 1, cost: 0.6, sameLetter: true }, { steps: -1, cost: 0.6, sameLetter: true }];

// voice / beat: { key: { camelot, confidenceLabel }, semitones (da velocidade) }
// Devolve os semitons (com fração) ou null: não sei o tom, ou é longe demais.
export function voiceShift(voice, beat) {
  const [a, b] = [voice, beat].map(({ key }) => (key && key.confidenceLabel !== 'baixa' ? parseCamelot(key.camelot) : null));
  if (!a || !b) return null;
  let best = null;
  for (const { steps, cost, sameLetter } of RELATIONS) {
    if (sameLetter && a.letter !== b.letter) continue;
    // Um passo na roda = 7 semitons (uma quinta); a oitava não importa.
    const raw = (b.number + steps - a.number) * 7 + beat.semitones - voice.semitones;
    const shift = raw - 12 * Math.round(raw / 12);
    const total = Math.abs(shift) + cost;
    if (Math.abs(shift) <= MAX_SHIFT && (!best || total < best.total)) best = { shift, total };
  }
  if (!best) return null;
  return Math.abs(best.shift) < MIN_SHIFT ? 0 : best.shift;
}

// "a voz sobe 2 semitons para combinar"; acerto menor que meio semitom não se conta.
export function shiftWords(shift) {
  const size = Math.round(Math.abs(shift ?? 0));
  if (!size) return '';
  return `a voz ${shift > 0 ? 'sobe' : 'desce'} ${size} ${size === 1 ? 'semitom' : 'semitons'} para combinar`;
}
