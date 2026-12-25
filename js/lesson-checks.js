// Contas do treino: cada critério é uma medida com uma meta, sem "nota".
// { ok, text }: o text diz o que foi medido e, se faltou, o que fazer.

import { beatIndexAt } from './beatgrid.js';
import { formatDecimal } from './format.js';

export const LIMITS = { bpm: 0.3, beatMs: 45, alignMs: 20, pitchBpm: 0.1, pitchPerSecond: 0.015, swapBeats: 2, phraseBeats: 1, fadeMin: 8, fadeMax: 64 };

const check = (ok, text, advice) => ({ ok, text: ok ? text : `${text} ${advice}` });
const beatsText = (beats) => `${formatDecimal(Math.abs(beats))} ${Math.abs(beats) < 1.95 ? 'tempo' : 'tempos'}`;

// Em que tempo da frase o deck está: 0 = começo de uma frase de 16.
export const phraseBeat = (deck, position = deck.position) => beatIndexAt(deck.grid, position) - deck.grid.phraseOffset;
// Distância até o começo de bloco mais perto: + atrasado, − adiantado.
export const offBlock = (beat, block = 16) => beat - Math.round(beat / block) * block;
export const beatsToPhrase = (deck) => Math.ceil(16 - (((phraseBeat(deck) % 16) + 16) % 16));

export function checkSpeed(gap, limit = LIMITS.bpm) {
  return check(gap <= limit, `Velocidade: ${formatDecimal(gap, 2)} BPM de diferença (meta: até ${formatDecimal(limit)}).`,
    'As batidas ainda se afastam: mexa no pitch.');
}

export function checkPhase(ms, limit) {
  return check(ms <= limit, `Encaixe: ${Math.round(ms)} ms (meta: até ${limit}).`,
    'Segure o empurrão (as setas) até os bumbos virarem um só.');
}

export function checkSmooth(perSecond) {
  return check(perSecond <= LIMITS.pitchPerSecond, `Suavidade: no máximo ${formatDecimal(perSecond * 100)}% por segundo (meta: até ${formatDecimal(LIMITS.pitchPerSecond * 100)}%).`,
    'Rápido assim a pista percebe: arraste mais devagar.');
}

export function checkOnPhrase(what, beat, limit) {
  const off = offBlock(beat);
  const side = Math.abs(off) < 0.05 ? 'em cima' : `${beatsText(off)} ${off > 0 ? 'depois' : 'antes'}`;
  return check(Math.abs(off) <= limit, `${what}: ${side} do começo da frase (meta: até ${limit}).`, 'Conte 16 tempos e mexa no 1.');
}

export function checkSwap({ both, none, beat }) {
  return [
    checkOnPhrase('Troca', beat, LIMITS.swapBeats),
    check(both <= LIMITS.swapBeats, `Dois graves juntos por ${beatsText(both)} (meta: até ${LIMITS.swapBeats}).`, 'Tire o do A antes de devolver o do B: dois graves embolam.'),
    check(none <= LIMITS.swapBeats, `Sem grave nenhum por ${beatsText(none)} (meta: até ${LIMITS.swapBeats}).`, 'Devolva o do B logo depois, senão a pista esfria.'),
  ];
}

export function checkFilter({ top, rise, beat }) {
  return [
    check(top >= 0.7, `Filtro foi até ${Math.round(top * 100)}% (meta: 70% ou mais).`, 'Leve mais para a direita, até sobrar só o agudo.'),
    check(rise >= 8, `Subida de ${beatsText(rise)} (meta: 8 ou mais).`, 'Abra mais devagar: a tensão vem da demora.'),
    checkOnPhrase('Soltou', beat, LIMITS.phraseBeats),
  ];
}

export function checkMix({ entered, phaseMs, fadeBeats }) {
  if (entered === null) return [check(false, 'O deck B não estava tocando.', 'Dê Play no B no começo de uma frase do A, depois leve o crossfader.')];
  return [
    checkOnPhrase('O B entrou', entered, LIMITS.phraseBeats),
    checkPhase(phaseMs, LIMITS.beatMs),
    check(fadeBeats >= LIMITS.fadeMin && fadeBeats <= LIMITS.fadeMax, `Passagem de ${beatsText(fadeBeats)} (meta: de ${LIMITS.fadeMin} a ${LIMITS.fadeMax}).`,
      fadeBeats < LIMITS.fadeMin ? 'Foi um corte: leve o crossfader mais devagar.' : 'Longa demais: a pista fica sem dona.'),
  ];
}

export function checkLoop({ beats, startBeat, laps }) {
  return [
    check(beats === 4, `Loop de ${formatDecimal(beats, beats % 1 ? 2 : 0)} ${beats === 1 ? 'tempo' : 'tempos'} (meta: 4).`, 'Escolha o 4 na aba LOOP do deck.'),
    check(Math.abs(offBlock(startBeat, 4)) < 0.15, `Começou no tempo ${Math.round((((startBeat % 4) + 4) % 4)) % 4 + 1} do compasso (meta: 1).`, 'Ligue logo que ouvir o "1".'),
    check(laps >= 2, `Deu ${formatDecimal(laps)} voltas (meta: 2 ou mais).`, 'Segure mais um pouco antes de sair.'),
  ];
}

export function checkTaps(taps) {
  return taps.map((beat, i) => checkOnPhrase(`Toque ${i + 1}`, beat, LIMITS.phraseBeats));
}
