// O ASSISTENTE: olha o que está tocando AGORA e diz, em português claro, o que
// está errado, o que fazer e quando trocar. São regras de DJ em cima de medidas
// do próprio app (nada sai do aparelho e funciona sem internet).
//
// Aqui só tem conta e texto (dá para testar no Node). Quem junta as medidas é o
// assistant-state.js, e quem desenha é o assistant-view.js.

import { matchWords } from './auto-dj-words.js';
import { formatTime } from './format.js';

const HURRY = 60;           // faltando menos que isto, a próxima já devia estar pronta
const PHASE_OK_MS = 20;
const LOW_KILLED_DB = -12;
const LONG_LOOP = 45;       // segundos no mesmo loop
const HEAVY_LIMIT_DB = 4;
const SHOWN = 4;
const PARTS = { intro: 'na introdução', drop: 'na parte forte', break: 'no respiro (sem grave)', outro: 'no final' };
const NEXT_PARTS = { intro: 'a introdução', drop: 'a parte forte', break: 'um respiro', outro: 'o final, boa hora para trocar' };

// Frases sobre a música no ar.
export function describe(state) {
  const deck = state.onAir && state.decks[state.onAir];
  if (!deck) return [];
  const facts = [`"${deck.name}" no deck ${state.onAir}, faltam ${formatTime(deck.left)}.`];
  if (deck.bpm) facts.push(`${Math.round(deck.bpm)} batidas por minuto${deck.key ? `, tom ${deck.key}` : ''}.`);
  const now = PARTS[deck.section];
  const next = deck.next && `daqui a ${formatTime(deck.next.seconds)} vem ${NEXT_PARTS[deck.next.kind]}`;
  if (now || next) facts.push(`${capital([now && `Está ${now}`, next].filter(Boolean).join('; '))}.`);
  if (deck.singing) facts.push('Tem voz agora: evite soltar outra música cantada por cima.');
  return facts;
}

// O que precisa de atenção, do mais urgente para o menos: [{ text, urgent, action }].
// action: { id, label, deck } ou nada (aí é só explicação).
export function diagnose(state) {
  const list = [];
  const add = (text, action = null, urgent = false) => list.push({ text, action, urgent });
  const { decks, onAir } = state;
  const other = onAir === 'A' ? 'B' : 'A';
  const [now, next] = [decks[onAir], decks[other]];

  if (!state.audio) add('O som está pausado. Toque na tela para voltar.', null, true);
  if (!state.songs) add('Sua biblioteca está vazia. Comece pondo umas 15 músicas.', { id: 'library', label: 'Abrir biblioteca' });
  else if (state.pending) add(`Ainda analisando ${state.pending} ${state.pending === 1 ? 'música' : 'músicas'}: as sugestões melhoram quando terminar.`);

  if (!onAir) {
    if (state.extras) add(`O deck ${state.extras} está tocando. Eu acompanho só o A e o B.`);
    const ready = ['A', 'B'].find((label) => decks[label].loaded);
    if (ready) add(`O deck ${ready} está pronto: é só dar Play.`, { id: 'play', label: `Tocar o ${ready}`, deck: ready });
    else if (state.songs) add('Nenhum deck carregado. Escolha a primeira música aqui embaixo.');
    return list.slice(0, SHOWN);
  }

  if (!now.audible) add(`O deck ${onAir} toca, mas ninguém ouve: o volume ou o crossfader está fechado.`, { id: 'open', label: `Abrir o ${onAir}`, deck: onAir }, true);
  if (state.extras) add(`O deck ${state.extras} também está tocando. Eu acompanho só o A e o B.`);
  if (state.auto) add('O Auto DJ está no comando: ele escolhe e troca sozinho. Para fazer na mão, desligue ele.');
  if (state.transition) {
    add('Tem uma transição acontecendo. Espere ela terminar para mexer.');
    return list.slice(0, SHOWN);
  }

  const free = !state.auto;   // com o Auto DJ, mexer nos decks atrapalha
  const both = next.playing;
  if (free && !both && now.left < HURRY && !now.loop) {
    if (!next.loaded) add(`Faltam ${formatTime(now.left)} e o deck ${other} está vazio. Escolha a próxima ou ganhe tempo com um loop.`, { id: 'loop', label: 'Loop de 8 tempos', deck: onAir }, true);
    else add(`Faltam ${formatTime(now.left)}: hora de trocar para o ${other}.`, { id: 'transition', label: 'Transição automática' }, true);
  }

  if (free && both && now.audible && next.audible) {
    if (now.bpm && next.bpm && !state.sameSpeed) {
      add(state.canSync ? 'As duas estão em velocidades diferentes: as batidas vão se separar.' : 'As velocidades são longe demais para misturar: troque com corte ou eco, sem deixar as duas juntas.',
        state.canSync ? { id: 'sync', label: `SYNC no ${other}`, deck: other } : null, true);
    } else if (state.phaseMs !== null && Math.abs(state.phaseMs) > PHASE_OK_MS) {
      add(`Batidas desencontradas por ${Math.round(Math.abs(state.phaseMs))} ms: é o som de "cavalo galopando".`, { id: 'sync', label: `Encaixar o ${other}`, deck: other }, true);
    }
    if (now.low > LOW_KILLED_DB && next.low > LOW_KILLED_DB) add('Dois graves ao mesmo tempo embolam o som. Deixe só um.', { id: 'swap', label: 'Trocar grave' });
    if (now.singing && next.singing && now.stem === 'full' && next.stem === 'full') add('Duas vozes juntas brigam. Deixe só a base de uma delas.', { id: 'base', label: `Só a base do ${other}`, deck: other });
    if (state.keyLabel === 'tom choca') add('Os tons das duas não combinam: deixe pouco tempo juntas.');
  }

  if (free && !both) {
    if (now.low <= LOW_KILLED_DB) add(`O grave do deck ${onAir} está tirado, e ele toca sozinho: a pista sente falta.`, { id: 'eq', label: 'Devolver o grave', deck: onAir }, true);
    if (Math.abs(now.filter) > 0.1) add(`O filtro do deck ${onAir} ficou aberto.`, { id: 'filter', label: 'Fechar o filtro', deck: onAir });
    if (now.loop && state.loopSeconds > LONG_LOOP) add(`O loop do deck ${onAir} já repete há ${formatTime(state.loopSeconds)}.`, { id: 'unloop', label: 'Sair do loop', deck: onAir });
  }
  if (state.limitDb > HEAVY_LIMIT_DB) add('O som está batendo no limite e pode ficar espremido. Abaixe o volume dos canais.');
  if (free && now.unsureBpm) add(`Não tenho certeza do BPM do deck ${onAir}. Se as linhas não caem no bumbo, use ÷2, ×2 ou arraste a onda.`);
  else if (free && now.unsurePhrase) add(`Não tenho certeza de onde começam as frases do deck ${onAir}. No "1", toque em 1 AQUI.`);

  // Os urgentes primeiro, sem mudar a ordem entre eles.
  return [...list.filter((i) => i.urgent), ...list.filter((i) => !i.urgent)].slice(0, SHOWN);
}

// Quando e como passar para a música que já está no outro deck.
// exit: segundos até a saída boa da que toca · style: a técnica (ver set-plan.js)
export function whenToMix({ exit, style, match, name }) {
  if (exit === null || !match) return '';
  const when = exit > 5 ? `Boa saída daqui a ${formatTime(exit)}` : 'Já dá para trocar';
  const how = style ? ` Técnica que cabe: ${style.label.toLowerCase()}, porque ${style.reason}.` : '';
  return `${when}, para "${name}": ${matchWords(match)}.${how}`;
}

const capital = (text) => text.charAt(0).toUpperCase() + text.slice(1);
