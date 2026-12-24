// Contas de um set montado antes da festa: quando cada música entra, como ela
// emenda na anterior, que técnica cabe ali, as fases da noite e o que trocar.
// Só matemática: a tela é a set-view.js.

import { compatibility, scoreLabel } from './compatibility.js';
import { formatDecimal, formatLong, formatTime } from './format.js';
import { isSameSong, songIdentity } from './same-song.js';
import { referenceOf } from './set-brain.js';
import { STYLES, rankStyles } from './transition-styles.js';

const FLAT_RANGE = 2;        // energia variando menos que isto: set estável
const WARM_SHARE = 0.4;      // até aqui da variação, no começo, ainda é aquecimento

// Quanto da música o público ouve antes da próxima assumir.
export const playSeconds = (entry, isLast) => (isLast ? entry.summary.duration : entry.summary.mixOutTime ?? entry.summary.duration);

// entries: na ordem do set, todas já analisadas.
// Devolve { items: [{ entry, start, match, style }], seconds }.
// match e style: a passagem da anterior para esta (null na primeira).
export function planTimeline(entries) {
  const history = [];
  let seconds = 0;
  const items = entries.map((entry, i) => {
    const start = seconds;
    seconds += playSeconds(entry, i === entries.length - 1);
    const before = entries[i - 1];
    const match = before ? passage(before, entry) : null;
    const style = match ? suggestStyle(before, entry, match, history) : null;
    if (style) history.unshift(style.id);
    return { entry, start, match, style };
  });
  return { items, seconds };
}

export const passage = (from, to) => compatibility(referenceOf(from.summary), to.summary);

// A técnica que combina com esta passagem. É uma sugestão: na hora, o Auto DJ
// ainda ensaia as opções com o som de verdade.
function suggestStyle(from, to, match, history) {
  const [a, b] = [from.summary, to.summary];
  const best = rankStyles({
    gap: Math.abs(match.rate - 1),
    hasGrids: true,
    keyLabel: match.keyLabel,
    energyDelta: match.energyDelta,
    hasDrop: b.dropTime != null,
    outroBeats: a.mixOutTime != null ? ((a.duration - a.mixOutTime) * a.bpm) / 60 : 0,
    introBeats: b.dropTime != null ? (b.dropTime * b.bpm) / 60 : 0,
  }, history).find((option) => option.possible);
  return best && { id: best.id, label: STYLES[best.id].label, reason: best.reason };
}

// Fases da noite, só para ler o desenho: [{ label, count }] na ordem.
export function phasesOf(energies) {
  if (!energies.length) return [];
  const max = Math.max(...energies);
  const range = max - Math.min(...energies);
  if (energies.length < 3 || range < FLAT_RANGE) return [{ label: 'Estável', count: energies.length }];
  const top = range >= 4 ? max - 1 : max;
  const first = energies.findIndex((e) => e >= top);
  const last = energies.findLastIndex((e) => e >= top);
  const warm = max - range + range * WARM_SHARE;
  let warming = true;
  const labels = energies.map((energy, i) => {
    if (i < first) {
      warming &&= energy <= warm;
      return warming ? 'Aquecimento' : 'Subida';
    }
    if (i > last) return 'Fechamento';
    return energy >= top ? 'Pico' : 'Respiro';
  });
  const phases = [];
  for (const label of labels) {
    if (phases.at(-1)?.label === label) phases.at(-1).count += 1;
    else phases.push({ label, count: 1 });
  }
  return phases;
}

// As que melhor cabem entre "before" e "after" (um dos dois pode faltar).
// Devolve [{ entry, match, score, label }], melhor primeiro. match = before → ela
// (ou ela → after); score e label contam os dois lados.
export function fitsBetween(pool, before, after, excluded, count = 6) {
  const taken = excluded.map(songIdentity);
  return pool
    .filter((entry) => entry.status === 'ready' && entry.summary?.bpm && !taken.some((song) => isSameSong(song, songIdentity(entry))))
    .map((entry) => {
      const into = before && passage(before, entry);
      const out = after && passage(entry, after);
      const scores = [into, out].filter(Boolean).map((m) => m.score);
      const score = scores.reduce((product, s) => product * s, 1) ** (1 / Math.max(1, scores.length));
      return { entry, match: into || out, score, label: scoreLabel(score) };
    })
    .sort((a, b) => b.score - a.score)
    .slice(0, count);
}

export function setToText(name, { items, seconds }) {
  const lines = items.map(({ entry, start }, i) => {
    const s = entry.summary;
    const facts = [s.bpm && `${formatDecimal(s.bpm)} BPM`, s.key?.camelot, `energia ${s.energy}`].filter(Boolean).join(', ');
    return `${String(i + 1).padStart(2, '0')}. ${formatTime(start)}  ${entry.name} (${facts})`;
  });
  return `${name}\n${items.length} músicas, cerca de ${formatLong(seconds)}\n\n${lines.join('\n')}\n`;
}
