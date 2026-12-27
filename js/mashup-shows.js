// Os SHOWS do mashup: quem dá a batida e quem canta em cada pedaço. Só dados e contas.
//
//   host  = a música que está no ar (deck A ou B)
//   guest = a convidada do deck C      third = a convidada do deck D
//
// Regra de ouro: UMA batida (com o grave dela) e UMA voz de cada vez. É o que separa
// um mashup de duas músicas tocando ao mesmo tempo.
//
// Todo show termina igual: nos últimos 8 tempos a voz é picotada, o grave sai, um
// tempo de silêncio… e a música da casa volta inteira no começo da frase.

export const ENDING = 8;          // tempos do final
export const HUSH = 1;            // silêncio antes de voltar
const LOW_OUT = 4;                // o grave sai quando faltam 4
// Picotes do final: [tempo (a partir do começo do final), tamanho, volume]
export const CHOPS = [
  [0, 0.75, 1], [1, 0.75, 1], [2, 0.75, 1], [3, 0.75, 1],
  [4, 0.5, 1], [4.5, 0.5, 1], [5, 0.5, 1], [5.5, 0.5, 1],
  [6, 0.25, 1], [6.25, 0.25, 1], [6.5, 0.25, 0.95], [6.75, 0.25, 0.9],
];

// turns: [tempo em que começa, quem dá a batida, quem canta]
export const SHOWS = {
  lend: {
    label: 'Voz emprestada', beats: 32, about: 'a voz de uma em cima da batida da outra',
    turns: [[0, 'host', 'guest']],
  },
  chat: {
    label: 'Bate-boca', beats: 32, about: 'as duas vozes respondem uma à outra',
    turns: [[0, 'host', 'guest'], [8, 'host', 'host'], [16, 'host', 'guest'], [20, 'host', 'host']],
  },
  talk: {
    label: 'Conversa', beats: 64, about: 'as duas vozes se respondem, cada vez mais rápido',
    turns: [[0, 'host', 'guest'], [16, 'host', 'host'], [32, 'host', 'guest'], [40, 'host', 'host'], [48, 'host', 'guest'], [52, 'host', 'host']],
  },
  flip: {
    label: 'Troca de corpo', beats: 64, about: 'a voz de cada uma vai para a batida da outra',
    turns: [[0, 'guest', 'host'], [16, 'host', 'guest'], [32, 'guest', 'host'], [40, 'host', 'guest'], [48, 'guest', 'host'], [52, 'host', 'guest']],
  },
  four: {
    label: 'Três em uma', beats: 64, about: 'duas vozes conversando em cima de três batidas',
    turns: [
      [0, 'host', 'guest'], [16, 'third', 'host'], [32, 'third', 'guest'], [40, 'guest', 'host'], [48, 'third', 'guest'], [52, 'host', 'host'],
    ],
  },
};

// Quanto de show por música.
export const LEVELS = [
  { id: 'off', label: 'Desligado', hint: 'só a música e as transições' },
  { id: 'light', label: 'Leve', hint: 'um momento por música, só com a voz da outra', kinds: ['lend', 'chat'], first: 64, gap: 96, most: 1 },
  { id: 'strong', label: 'Forte', hint: 'até dois por música, com as vozes conversando', kinds: ['talk', 'flip', 'chat', 'lend'], first: 32, gap: 64, most: 2 },
  { id: 'wild', label: 'Absurdo', hint: 'um atrás do outro, com três músicas ao mesmo tempo', kinds: ['four', 'flip', 'talk', 'chat', 'lend'], first: 32, gap: 32, most: 5 },
];

export const rolesOf = (kind) => ['host', 'guest', 'third'].filter((role) => SHOWS[kind].turns.some(([, beat, voice]) => beat === role || voice === role));

// Os pedaços: [{ from, to, beat, voice }]. No final (chop) quem canta são os picotes.
export function partsOf(kind) {
  const { turns, beats } = SHOWS[kind];
  const ending = beats - ENDING;
  const parts = turns.map(([from, beat, voice], i) => ({ from, to: Math.min(ending, turns[i + 1]?.[0] ?? ending), beat, voice }));
  return [...parts, { from: ending, to: beats - HUSH, beat: turns.at(-1)[1], voice: null, chop: true }];
}

// Depois de separar, o app OUVE cada pedaço e conserta a escalação: quem ia cantar está
// calado ali? Canta a outra. A batida está vazia (um break)? Entra outra batida.
// hears(papel, 'voice' | 'beat', from, to) → true se soa de verdade nesse pedaço.
// Devolve os pedaços certos, ou null se sobrar um buraco sem batida nenhuma.
export function recast(kind, hears) {
  const roles = rolesOf(kind);
  const splits = hostSplits(kind);
  // A batida da casa só serve onde a voz dela já foi tirada (ou onde é ela que canta).
  const canDrum = (role, part, voice) => role !== 'host' || voice === 'host' || splits.some(([a, b]) => part.from >= a && part.to <= b);
  const parts = [];
  for (const part of partsOf(kind)) {
    let { beat, voice } = part;
    if (voice && !hears(voice, 'voice', part.from, part.to)) {   // ninguém canta: fica a batida
      const other = voice === 'host' ? 'guest' : 'host';
      const canSing = other === 'guest' || beat === 'host' || splits.some(([a, b]) => part.from >= a && part.to <= b);
      if (canSing && hears(other, 'voice', part.from, part.to)) voice = other;
      else if (beat !== voice) voice = null;
    }
    if (!hears(beat, 'beat', part.from, part.to)) {
      beat = ['host', 'guest', 'third'].find((role) => role !== beat && roles.includes(role) && canDrum(role, part, voice) && hears(role, 'beat', part.from, part.to)) ?? null;
      if (!beat && part.to - part.from >= 8 && !part.chop) return null;
      beat ??= part.beat;
    }
    parts.push({ ...part, beat, voice });
  }
  return parts;
}

// Em quantos tempos (0 a 1) a convidada canta: um mashup sem a voz dela não é mashup.
export function guestShare(parts) {
  const sung = parts.filter((part) => part.voice === 'guest').reduce((sum, part) => sum + part.to - part.from, 0);
  return sung / (parts.at(-1).from || 1);
}

// O nome do que vai mesmo acontecer: "Conversa" em que só uma canta é voz emprestada.
export function titleOf(kind, parts) {
  const singers = new Set(parts.map((part) => part.voice).filter(Boolean));
  return singers.size < 2 && kind !== 'four' ? SHOWS.lend.label : SHOWS[kind].label;
}

// Quando um papel tem a batida ou a voz: [[começo, fim]] em tempos, já emendados.
export function spansOf(parts, role, what) {
  const spans = [];
  for (const part of parts) {
    if (part[what] !== role) continue;
    if (spans.at(-1)?.[1] === part.from) spans.at(-1)[1] = part.to;
    else spans.push([part.from, part.to]);
  }
  return spans;
}

// Onde a música da casa precisa da voz separada (com 1 tempo de folga). Onde ela toca
// inteira, batida e voz dela, não precisa: é trabalho a menos para o aparelho.
export function hostSplits(kind) {
  const spans = [];
  for (const { from, to, beat, voice, chop } of partsOf(kind)) {
    if ((beat === 'host' && voice === 'host') || (beat !== 'host' && voice !== 'host' && !chop)) continue;
    if (spans.length && from - 1 <= spans.at(-1)[1]) spans.at(-1)[1] = to + 1;
    else spans.push([from - 1, to + 1]);
  }
  return spans;
}

export const lowOutAt = (beats) => beats - LOW_OUT;
