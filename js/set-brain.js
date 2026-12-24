// O "cérebro" do set: pensa na NOITE inteira, não só na próxima música.
//
// Um DJ experiente não toca sempre a que mais combina: ele aquece, sobe, dá
// um respiro, leva ao pico e fecha. Aqui isso vira três contas:
//   1. ARCO: em cada ponto do set existe uma energia-alvo (aquecer → pico → fechar).
//   2. RESPIRO: depois da metade, a cada 4 músicas a energia alivia um pouco.
//      Pico só parece pico depois de um respiro.
//   3. UM PASSO À FRENTE: entre duas parecidas, ganha a que deixa boas opções
//      para DEPOIS dela (não se enfiar num beco sem saída).

import { compatibility } from './compatibility.js';
import { isSameSong, songIdentity } from './same-song.js';

export const INTENTS = [
  { id: 'auto', label: 'Noite toda', hint: 'aquece, sobe até o pico e fecha' },
  { id: 'warm', label: 'Aquecer', hint: 'energia baixa, sobe bem devagar' },
  { id: 'hold', label: 'Manter', hint: 'fica na energia de agora' },
  { id: 'up', label: 'Subir', hint: 'cada música com mais energia' },
  { id: 'down', label: 'Descer', hint: 'vai acalmando a pista' },
];

const MAX_STEP = 2;            // nunca pede mais que 2 níveis de uma vez
const RELIEF_EVERY = 4;
const RELIEF = 0.2;
const LOOKAHEAD_TOP = 10;      // só olha à frente para as 10 melhores
const LOOKAHEAD_WEIGHT = 0.2;

// Arco da noite: posição no set (0–1) → percentil de energia da SUA biblioteca.
const ARC = [[0, 0.1], [0.25, 0.4], [0.5, 0.65], [0.75, 0.95], [0.9, 0.9], [1, 0.5]];

export function arcAt(progress) {
  const x = Math.min(1, Math.max(0, progress));
  for (let i = 1; i < ARC.length; i++) {
    const [x0, y0] = ARC[i - 1];
    const [x1, y1] = ARC[i];
    if (x <= x1) return y0 + ((y1 - y0) * (x - x0)) / (x1 - x0);
  }
  return ARC.at(-1)[1];
}

// Quanto a energia deve mudar na próxima música (−2 a +2).
// energies: energia de todas as prontas; playedCount: quantas já tocaram;
// total: quantas o set vai ter (sem isso, a biblioteca inteira).
export function wantedEnergy({ intent = 'auto', current = 5, energies, playedCount, total = energies.length }) {
  if (intent === 'hold') return 0;
  if (intent === 'up') return 1;
  if (intent === 'down') return -1.5;
  const sorted = [...energies].sort((a, b) => a - b);
  if (!sorted.length) return 0;
  if (intent === 'warm') return clampStep(quantile(sorted, 0.3) - current);
  const progress = playedCount / Math.max(1, total);
  const relief = progress > 0.4 && playedCount % RELIEF_EVERY === 0 ? RELIEF : 0;
  return clampStep(quantile(sorted, Math.max(0, arcAt(progress) - relief)) - current);
}

// Candidatas (melhor primeiro): [{ entry, match, score }].
// options: { wanted, bonus(entry) } — bonus: gosto aprendido (ver taste.js)
const CALM_WEIGHT = 0.25;   // na abertura, um ponto de energia a menos vale isto

export function rankNext(entries, reference, excludedIds, options = {}) {
  const { wanted = 0, bonus = () => 1 } = options;
  const ready = entries.filter((e) => e.status === 'ready' && e.summary && !excludedIds.has(e.id));
  if (!reference) {
    // Primeira da noite: calma, mas que emende bem em alguma outra.
    return ready
      .map((entry) => ({
        entry, match: null, score: bestAfter(entry, ready) - CALM_WEIGHT * (entry.summary.energy ?? 5),
      }))
      .sort((a, b) => b.score - a.score);
  }
  const ranked = ready
    .map((entry) => {
      const match = compatibility(reference, entry.summary, wanted);
      return { entry, match, score: (match?.score ?? 0) * bonus(entry) };
    })
    .sort((a, b) => b.score - a.score);

  const top = ranked.slice(0, LOOKAHEAD_TOP).map((option) => ({
    ...option,
    score: option.score * (1 - LOOKAHEAD_WEIGHT + LOOKAHEAD_WEIGHT * bestAfter(option.entry, ready)),
  }));
  return [...top.sort((a, b) => b.score - a.score), ...ranked.slice(LOOKAHEAD_TOP)];
}

// A melhor continuação possível depois de "entry" (0 a 1).
function bestAfter(entry, ready) {
  const others = ready.filter((e) => e !== entry);
  if (!others.length) return 1;
  const from = referenceOf(entry.summary);
  return Math.max(...others.map((e) => compatibility(from, e.summary)?.score ?? 0));
}

// Como a música "sai": BPM original e o tom do final.
export function referenceOf(summary) {
  const key = summary.keyOut ?? summary.key;
  return {
    bpm: summary.bpm,
    camelot: key && key.confidenceLabel !== 'baixa' ? key.camelot : null,
    energy: summary.energy,
  };
}

// Monta a ordem do set inteiro (rascunho para a biblioteca): a cada passo,
// a melhor próxima segundo o arco. first = música que já está tocando.
// seconds: quanto tempo o set deve ter (sem isso, usa todas); secondsOf(entry) = quanto cada uma toca.
export function planSet(entries, { intent = 'auto', first = null, bonus, seconds = Infinity, secondsOf = (e) => e.summary.duration } = {}) {
  const ready = entries.filter((e) => e.status === 'ready' && e.summary);
  const energies = ready.map((e) => e.summary.energy ?? 5);
  const average = ready.reduce((sum, e) => sum + secondsOf(e), 0) / Math.max(1, ready.length);
  const total = seconds === Infinity ? ready.length : Math.min(ready.length, Math.max(1, Math.round(seconds / average)));
  let filled = 0;
  const used = new Set();
  let current = first ?? rankNext(ready, null, used)[0]?.entry;
  const order = [];
  while (current && (seconds === Infinity || filled < seconds)) {
    order.push(current);
    filled += secondsOf(current);
    // Outra cópia da mesma música não entra de novo na ordem.
    const song = songIdentity(current);
    for (const entry of ready) if (isSameSong(songIdentity(entry), song)) used.add(entry.id);
    const wanted = wantedEnergy({ intent, current: current.summary.energy, energies, playedCount: order.length, total });
    current = rankNext(ready, referenceOf(current.summary), used, { wanted, bonus })[0]?.entry;
  }
  return order;
}

function quantile(sorted, q) {
  return sorted[Math.round(q * (sorted.length - 1))];
}

function clampStep(value) {
  return Math.min(MAX_STEP, Math.max(-MAX_STEP, value));
}
