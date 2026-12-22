// Contas do Auto DJ sobre UMA música (sem tela e sem áudio: testável no Node):
//   entryDrop:    dá para entrar direto no drop?
//   exitTime:     onde sair dela
//   snapToPhrase: o começo de frase mais perto de um instante
// (Qual música vem depois: set-brain.js. Como misturar: transition-planner.js.)

import { beatIndexAt, beatTime } from './beatgrid.js';

const PHRASE = 16;
// Entrar direto no drop só faz sentido se ele está no começo da música.
// Ex.: "Revoada do Tubarão 3" (11 min) tem o 1º drop detectado aos 8 min:
// entrar ali pularia quase a música toda.
const DROP_MAX_SHARE = 0.35;
const DROP_MAX_SECONDS = 90;

// Quanto tempo de cada música tocar. O DJ de festa quase nunca toca a música
// inteira: sai depois de um refrão/drop, antes de a pista cansar.
export const LENGTHS = [
  { id: 'short', label: 'Curta', hint: 'cerca de 1 min 30', min: 60, max: 110 },
  { id: 'normal', label: 'Normal', hint: 'até uns 4 min', min: 150, max: 240 },
  { id: 'full', label: 'Inteira', hint: 'até o final', min: Infinity, max: Infinity },
];

// O drop da música, se der para entrar nele; senão null.
export function entryDrop(summary) {
  const drop = summary?.dropTime;
  if (drop == null) return null;
  const duration = summary.duration ?? Infinity;
  return drop <= DROP_MAX_SECONDS && drop <= DROP_MAX_SHARE * duration ? drop : null;
}

// Onde a intro acaba e a batida cai pela primeira vez (s), ou null.
// Mais atento que entryDrop: vale também a queda que não é um "drop" tão claro.
export function firstFall(summary) {
  const sections = summary?.sections ?? [];
  const first = sections.findIndex((s) => s.kind === 'drop');
  const time = first > 0 ? sections[first].start : null;
  return time == null ? entryDrop(summary) : entryDrop({ ...summary, dropTime: time });
}

// Onde sair da música que está tocando (s), ou null = no final dela.
// Procura o FIM DE UM DROP entre min e max segundos depois da entrada: ali a
// música esvazia sozinha (entra o break) e abre espaço para a próxima.
export function exitTime(summary, enteredAt, lengthId = 'normal') {
  const length = LENGTHS.find((l) => l.id === lengthId) ?? LENGTHS[1];
  if (!summary || !Number.isFinite(length.max)) return null;
  const natural = summary.mixOutTime ?? summary.duration;
  const latest = enteredAt + length.max;
  if (natural <= latest) return null;
  const ends = (summary.sections ?? [])
    .filter((s) => s.kind === 'drop' && s.end >= enteredAt + length.min && s.end <= latest);
  return ends.length ? ends[0].end : latest;
}

// O começo de frase (de 16, ou de "size" tempos) mais perto de "time".
export function snapToPhrase(grid, time, size = PHRASE) {
  const index = beatIndexAt(grid, time) - grid.phraseOffset;
  return beatTime(grid, Math.round(index / size) * size + grid.phraseOffset);
}
