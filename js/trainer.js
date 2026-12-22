// TREINO DE BATIDA (beatmatching de ouvido): a habilidade nº 1 de DJ.
//
// A mesma música toca nos dois decks, mas o A está numa velocidade sorteada e
// a batida do B começa fora do lugar. BPM, SYNC e o medidor ficam escondidos.
// Só com o ouvido, você acerta o B pelo pitch (velocidade) e pelo nudge
// (encaixe). "Conferir" mostra o quanto faltou.

import { phaseError } from './phase-meter.js';

const MAX_OFFSET = 0.04;      // A até ±4% de velocidade
const MIN_OFFSET = 0.01;
const PRACTICE_START = 16;    // começa 16 tempos depois do 1º compasso forte
const GREAT = { bpm: 0.1, ms: 20 };
const GOOD = { bpm: 0.4, ms: 45 };

// Nota de 0 a 100: metade pela velocidade, metade pelo encaixe.
export function gradeAttempt(bpmError, msError) {
  const speed = Math.max(0, 1 - bpmError / 2);
  const phase = Math.max(0, 1 - Math.max(0, msError - 10) / 150);
  const score = Math.round(100 * (0.5 * speed + 0.5 * phase));
  if (bpmError <= GREAT.bpm && msError <= GREAT.ms) return { score, text: 'Perfeito! Isso é nível de festa.' };
  if (bpmError <= GOOD.bpm && msError <= GOOD.ms) return { score, text: 'Muito bom: dá para misturar por alguns compassos.' };
  if (bpmError > GOOD.bpm) return { score, text: 'A velocidade ainda está diferente: mexa no PITCH até as batidas pararem de se afastar.' };
  return { score, text: 'A velocidade está boa, falta encaixar: segure o NUDGE até os bumbos virarem um só.' };
}

export class Trainer {
  // env: { deckA, deckB, crossfader, cloneDeck(from, to), onChange() }
  constructor(env) {
    this.env = env;
    this.active = false;
    this.message = '';
    this.best = 0;
  }

  start() {
    const { deckA, deckB, crossfader } = this.env;
    const base = [deckA, deckB].find((d) => d.grid);
    if (!base) return 'Treino: carregue uma música com batida clara num dos decks.';
    if (deckA.isPlaying && deckB.isPlaying) return 'Treino: pare os decks antes (ele usa os dois).';
    if (base !== deckA) this.env.cloneDeck(base, deckA);
    deckA.stop();
    this.env.cloneDeck(deckA, deckB);
    deckA.setKeylock(false);
    deckB.setKeylock(false);
    this.active = true;
    crossfader.setPosition(0.5);
    this.shuffle();
    return '';
  }

  // Sorteia outra velocidade e outro ponto de partida.
  shuffle() {
    const { deckA, deckB } = this.env;
    const amount = MIN_OFFSET + Math.random() * (MAX_OFFSET - MIN_OFFSET);
    deckA.stop();
    deckB.stop();
    deckA.setRate(1 + (Math.random() < 0.5 ? -amount : amount));
    deckB.setRate(1);
    const start = deckA.grid.firstBeat + (deckA.grid.phraseOffset + PRACTICE_START) * deckA.grid.period;
    deckA.seek(start);
    deckB.seek(start + (0.2 + 0.6 * Math.random()) * deckB.grid.period);
    deckA.play();
    deckB.play();
    this.#say('Escute: o A é a referência. Acerte o B: PITCH para a velocidade, NUDGE para o encaixe.');
  }

  check() {
    const { deckA, deckB } = this.env;
    if (!deckA.isPlaying || !deckB.isPlaying) {
      this.#say('Os dois decks precisam estar tocando. Toque em "Outra".');
      return;
    }
    const bpm = Math.abs(deckA.currentBpm - deckB.currentBpm);
    const ms = Math.abs(phaseError(deckB, deckA)) * 1000;
    const { score, text } = gradeAttempt(bpm, ms);
    this.best = Math.max(this.best, score);
    this.#say(`${score} pontos: ${bpm.toFixed(2).replace('.', ',')} BPM e ${Math.round(ms)} ms de diferença. ${text} (melhor: ${this.best})`);
  }

  stop() {
    if (!this.active) return;
    this.active = false;
    this.env.deckB.stop();
    this.env.deckA.setRate(1);
    this.env.deckB.setRate(1);
    this.env.onChange();
  }

  #say(text) {
    this.message = text;
    this.env.onChange();
  }
}
