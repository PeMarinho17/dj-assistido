// As lições do treino. Cada uma arruma os decks (setup), observa o que você
// faz (watch, a cada quadro) e devolve critérios medidos (ver lesson-checks.js).
//
//   ear: true   → esconde BPM, ondas, SYNC e medidores: é para ouvir
//   button      → texto do botão que confere na hora (sem ele, a lição percebe sozinha)
//   watch/press → devolvem a lista de critérios quando a lição terminou
//
// stage: { deckA, deckB, crossfader, setEq(deck, banda, dB), chord(tons), now() }

import { beatTime } from './beatgrid.js';
import { keyMatch } from './compatibility.js';
import { formatDecimal } from './format.js';
import {
  LIMITS, beatsToPhrase, checkFilter, checkLoop, checkMix, checkPhase, checkSmooth, checkSpeed, checkSwap, checkTaps, offBlock, phraseBeat,
} from './lesson-checks.js';
import { phaseError } from './phase-meter.js';

const KILLED_DB = -12;          // grave abaixo disto conta como tirado
const QUESTIONS = 5;
const PHRASE_TAPS = 4;
const between = (min, max) => min + Math.random() * (max - min);
const either = () => (Math.random() < 0.5 ? -1 : 1);

// Um começo de frase um pouco depois do início da música.
function startPoint(deck) {
  const phrase = Math.max(1, Math.ceil(phraseBeat(deck, 6) / 16));
  return beatTime(deck.grid, deck.grid.phraseOffset + phrase * 16);
}

function playBoth({ deckA, deckB, crossfader }, { rateA = 1, shift = 0 }) {
  crossfader.setPosition(0.5);
  deckA.setRate(rateA);
  deckB.setRate(1);
  const start = startPoint(deckA);
  deckA.seek(start);
  deckB.seek(start + shift * deckB.grid.period);
  deckA.play();
  deckB.play();
}

function playA({ deckA, crossfader }) {
  crossfader.setPosition(0);
  deckA.setRate(1);
  deckA.seek(startPoint(deckA));
  deckA.play();
}

const speedGap = ({ deckA, deckB }) => Math.abs(deckA.currentBpm - deckB.currentBpm);
const phaseMs = ({ deckA, deckB }) => Math.abs(phaseError(deckB, deckA)) * 1000;
const countdown = ({ deckA }) => `Próxima frase em ${beatsToPhrase(deckA)}.`;

export const LESSONS = [
  {
    id: 'beat', title: 'Beatmatching', about: 'Velocidade e encaixe, só de ouvido', ear: true, button: 'Conferir',
    text: 'O A é a referência. Acerte o B: pitch para a velocidade, setas para o encaixe.',
    setup: (stage) => playBoth(stage, { rateA: 1 + either() * between(0.01, 0.04), shift: between(0.2, 0.8) }),
    press: (stage) => [checkSpeed(speedGap(stage), 0.4), checkPhase(phaseMs(stage), LIMITS.beatMs)],
  },
  {
    id: 'bpm', title: 'Igualar o BPM', about: 'Só a velocidade: mexa no pitch do B', ear: true, button: 'Conferir',
    text: 'O A está mais rápido ou mais lento? Mexa no pitch do B até as batidas pararem de se afastar.',
    setup: (stage) => playBoth(stage, { rateA: 1 + either() * between(0.01, 0.05) }),
    press: (stage) => [checkSpeed(speedGap(stage))],
  },
  {
    id: 'align', title: 'Encaixar as batidas', about: 'Mesmo BPM, batida fora: use as setas', ear: true, button: 'Conferir',
    text: 'O BPM já é igual. Segure as setas do B até os dois bumbos virarem um só.',
    setup: (stage) => playBoth(stage, { shift: between(0.2, 0.8) }),
    press: (stage) => [checkPhase(phaseMs(stage), LIMITS.alignMs)],
  },
  {
    id: 'pitch', title: 'Controle do pitch', about: 'Mudar o BPM sem a pista perceber', button: 'Conferir',
    text: 'Use o pitch do deck A, devagar.',
    setup: (stage) => {
      playA(stage);
      return { target: Math.round(stage.deckA.bpm * (1 + either() * between(0.02, 0.05)) * 10) / 10, trail: [], fastest: 0 };
    },
    watch: ({ deckA, now }, state) => {
      const time = now();
      state.trail = [...state.trail.filter((p) => time - p.time < 1), { time, rate: deckA.rate }];
      const rates = state.trail.map((p) => p.rate);
      state.fastest = Math.max(state.fastest, Math.max(...rates) - Math.min(...rates));
    },
    hint: ({ deckA }, state) => `Leve de ${formatDecimal(deckA.bpm)} para ${formatDecimal(state.target)} BPM. Agora: ${formatDecimal(deckA.currentBpm)}.`,
    press: ({ deckA }, state) => [checkSpeed(Math.abs(deckA.currentBpm - state.target), LIMITS.pitchBpm), checkSmooth(state.fastest)],
  },
  {
    id: 'eq', title: 'Troca de grave', about: 'Um grave de cada vez, no 1 da frase',
    text: 'Os dois tocam, o B sem grave. No começo da frase, zere o Grave do A e devolva o do B.',
    setup: (stage) => {
      playBoth(stage, {});
      stage.setEq(stage.deckB, 'low', -26);
      return { both: 0, none: 0, last: phraseBeat(stage.deckA), doneAt: null };
    },
    hint: countdown,
    watch: ({ deckA, deckB }, state) => {
      const beat = phraseBeat(deckA);
      const passed = Math.max(0, beat - state.last);
      state.last = beat;
      const [a, b] = [deckA, deckB].map((deck) => deck.strip.state.low > KILLED_DB);
      if (a && b) state.both += passed;
      if (!a && !b) state.none += passed;
      if (a || !b) { state.doneAt = null; return null; }
      state.doneAt ??= beat;
      return beat - state.doneAt > 2 ? checkSwap({ ...state, beat: state.doneAt }) : null;
    },
  },
  {
    id: 'filter', title: 'Subida com filtro', about: 'Criar tensão e soltar no 1',
    text: 'Abra o Filtro do A para a direita, devagar, e volte ao meio no 1 da frase (toque no nome "Filtro").',
    setup: (stage) => { playA(stage); return { from: null, top: 0 }; },
    hint: countdown,
    watch: ({ deckA }, state) => {
      const beat = phraseBeat(deckA);
      const amount = Math.max(0, deckA.strip.state.filter);
      if (amount < 0.05) {
        // Voltou ao meio: valeu se tinha aberto de verdade; um toque de leve não conta.
        if (state.top >= 0.3) return checkFilter({ top: state.top, rise: state.topAt - state.from, beat });
        Object.assign(state, { from: null, top: 0 });
        return null;
      }
      state.from ??= beat;
      if (amount >= state.top) Object.assign(state, { top: amount, topAt: beat });
      return null;
    },
  },
  {
    id: 'mix', title: 'Transição completa', about: 'Entrar no 1, encaixar e passar',
    text: 'Dê Play no B no começo de uma frase do A, encaixe e leve o crossfader até o B.',
    setup: (stage) => {
      playA(stage);
      stage.deckB.setRate(1);
      stage.deckB.seek(startPoint(stage.deckB));
      return { entered: null, phaseMs: 0, from: null };
    },
    hint: ({ deckA, deckB }) => (deckB.isPlaying ? 'Agora leve o crossfader, devagar.' : countdown({ deckA })),
    watch: (stage, state) => {
      const { deckA, deckB, crossfader } = stage;
      const beat = phraseBeat(deckA);
      const position = crossfader.position;
      if (!deckB.isPlaying) state.entered = null;
      else state.entered ??= beat;
      if (position < 0.03) state.from = null;
      else state.from ??= beat;
      if (position <= 0.6 && deckB.isPlaying) state.phaseMs = phaseMs(stage);   // a última medida perto do meio
      if (position < 0.97) return null;
      return checkMix({ ...state, fadeBeats: beat - state.from });
    },
  },
  {
    id: 'loop', title: 'Loop no lugar certo', about: '4 tempos, no 1 do compasso',
    text: 'No deck A, abra LOOP e ligue o de 4 tempos no "1" do compasso. Deixe dar 2 voltas e desligue.',
    setup: (stage) => { playA(stage); return { loop: null, since: 0 }; },
    watch: ({ deckA, now }, state) => {
      if (deckA.loop) {
        if (!state.loop) state.since = now();
        state.loop = deckA.loop;
        return null;
      }
      if (!state.loop) return null;
      const { start, beats } = state.loop;
      const seconds = (beats * deckA.grid.period) / deckA.rate;
      return checkLoop({ beats, startBeat: phraseBeat(deckA, start), laps: (now() - state.since) / seconds });
    },
  },
  {
    id: 'phrase', title: 'Contar as frases', about: 'Sentir o 1 de cada 16 tempos', ear: true, button: 'É agora!',
    text: 'Feche os olhos e conte. Toque no botão no começo de cada frase de 16 tempos.',
    setup: (stage) => { playA(stage); return { taps: [] }; },
    hint: (stage, state) => `Toque ${state.taps.length + 1} de ${PHRASE_TAPS}.${state.note ? ` ${state.note}` : ''}`,
    press: ({ deckA }, state) => {
      const beat = phraseBeat(deckA);
      const phrase = Math.round(beat / 16);
      if (phrase === state.phrase) { state.note = 'Essa já foi: espere a próxima.'; return null; }
      const off = offBlock(beat);
      state.phrase = phrase;
      state.note = Math.abs(off) <= LIMITS.phraseBeats ? 'No ponto!' : `Foi ${Math.round(Math.abs(off))} tempos ${off > 0 ? 'depois' : 'antes'}.`;
      state.taps.push(beat);
      return state.taps.length === PHRASE_TAPS ? checkTaps(state.taps) : null;
    },
  },
  {
    id: 'key', title: 'Mixagem harmônica', about: 'Qual tom combina com o que toca', noMusic: true,
    text: 'Na roda de tons combinam: um número vizinho com a mesma letra, ou o mesmo número com a outra letra.',
    setup: (stage) => {
      const state = { questions: Array.from({ length: QUESTIONS }, keyQuestion), answers: [] };
      stage.chord([state.questions[0].from]);
      return state;
    },
    hint: (stage, state) => `${state.note ?? ''} ${state.answers.length + 1} de ${QUESTIONS}: está tocando ${state.questions[state.answers.length].from}. Qual combina?`.trim(),
    choices: (stage, state) => state.questions[state.answers.length].options,
    choose: (stage, state, option) => {
      const { from, right } = state.questions[state.answers.length];
      const ok = option === right;
      const why = `${from} com ${right}: ${keyMatch(from, right).label}`;
      state.answers.push({ ok, text: ok ? `${why}.` : `${why}. Você marcou ${option}, que choca.` });
      state.note = ok ? 'Certo!' : `Era ${right}.`;
      stage.chord([from, option]);   // ouça as duas juntas
      return state.answers.length === QUESTIONS ? state.answers : null;
    },
  },
];

// Uma pergunta: um tom e quatro opções, das quais só uma combina.
export function keyQuestion() {
  const all = Array.from({ length: 24 }, (_, i) => `${(i % 12) + 1}${i < 12 ? 'A' : 'B'}`);
  const pick = (list) => list[Math.floor(Math.random() * list.length)];
  const from = pick(all);
  const right = pick(all.filter((code) => code !== from && keyMatch(from, code).score >= 0.9));
  const wrong = all.filter((code) => keyMatch(from, code).score <= 0.15);
  const options = [right];
  while (options.length < 4) {
    const code = pick(wrong);
    if (!options.includes(code)) options.push(code);
  }
  return { from, right, options: options.sort(() => Math.random() - 0.5) };
}
