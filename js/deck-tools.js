// Contas dos pads do deck: hot cues, loops e beat jump.
// Só matemática (sem áudio): fica fácil de testar.
//
// QUANTIZE: com ele ligado, tudo "gruda" na grade de batidas. Assim um loop
// sempre tem o tamanho exato de N tempos, e pular para um hot cue não tira
// a música do ritmo (mantemos a mesma "fase" dentro da batida).

import { beatIndexAt, beatTime } from './beatgrid.js';

export const HOT_CUE_COUNT = 8;
export const LOOP_SIZES = [0.25, 0.5, 1, 2, 4, 8, 16, 32];
const MIN_LOOP_SECONDS = 0.05;
export const JUMP_SIZES = [-32, -16, -4, -1, 1, 4, 16, 32];
export const CUE_COLORS = ['#e53935', '#fb8c00', '#fdd835', '#43a047', '#00acc1', '#1e88e5', '#8e24aa', '#d81b60'];

// Batida mais perto de "time" (em segundos).
export function snapToBeat(grid, time) {
  return beatTime(grid, Math.round(beatIndexAt(grid, time)));
}

// Quanto já andamos dentro da batida atual (0 até 1 período), em segundos.
export function beatPhase(grid, time) {
  const index = beatIndexAt(grid, time);
  return (index - Math.floor(index)) * grid.period;
}

// Onde guardar um hot cue novo: na batida mais perto (com quantize) ou exato.
export function hotCueTime(grid, position, quantize) {
  if (!grid || !quantize) return position;
  return Math.max(0, snapToBeat(grid, position));
}

// Para onde pular ao tocar num hot cue. Com quantize e a música tocando,
// mantém a fase: se estávamos 0,1 s depois de uma batida, caímos 0,1 s depois
// do cue. Resultado: a batida continua no lugar, sem "tropeçar".
export function hotCueTarget(grid, cueTime, position, { quantize, playing }) {
  if (!grid || !quantize || !playing) return cueTime;
  return cueTime + beatPhase(grid, position);
}

// Loop de N tempos começando na batida em que estamos (ou na fração de
// batida, para loops menores que 1 tempo). O fim fica sempre à frente da agulha.
export function loopRange(grid, position, beats) {
  const step = Math.min(1, beats);
  const index = Math.floor(beatIndexAt(grid, position) / step + 1e-6) * step;
  const start = Math.max(0, beatTime(grid, index));
  return { start, end: start + beats * grid.period, beats };
}

// Muda o tamanho de um loop que já está rodando (mesmo começo).
export function resizeLoop(loop, beats, period) {
  return { start: loop.start, end: loop.start + beats * period, beats };
}

// Loop na mão: de onde você apertou INÍCIO até onde apertou FIM. Com quantize, o
// fim gruda na batida. null = o fim não ficou depois do começo.
export function manualLoop(grid, start, position, quantize) {
  const end = hotCueTime(grid, position, quantize);
  if (end - start < MIN_LOOP_SECONDS) return null;
  const beats = grid ? (end - start) / grid.period : 0;
  const whole = Math.round(beats * 4) / 4;   // é um tamanho "de música"?
  return { start, end, beats: whole && Math.abs(beats - whole) < 0.03 ? whole : null };
}

// Pular N tempos para frente/trás. Sem sair da música.
export function jumpTarget(position, beats, period, duration) {
  return Math.min(Math.max(0, position + beats * period), Math.max(0, duration - 0.05));
}

// Hot cues automáticos a partir da análise da música (biblioteca):
// 1 = primeira batida, 2 = ponto de entrada da mixagem, 3 = drop, 4 = saída.
export function autoCues(grid, summary) {
  const marks = [
    { label: 'Início', time: grid ? grid.firstBeat : 0 },
    { label: 'Entrada', time: summary?.mixInTime },
    { label: 'Drop', time: summary?.dropTime },
    { label: 'Saída', time: summary?.mixOutTime },
  ];
  const used = [];
  return marks.map((mark) => {
    if (!Number.isFinite(mark.time)) return null;
    if (used.some((time) => Math.abs(time - mark.time) < 0.5)) return null; // repetido
    used.push(mark.time);
    return { time: mark.time, label: mark.label, auto: true };
  });
}

// Texto do pad de loop: ¼, ½, 1, 2…
export function loopLabel(beats) {
  if (beats === 0.25) return '¼';
  if (beats === 0.5) return '½';
  return String(beats);
}

// Posição dentro do loop: depois do fim, volta para o começo (dá a volta).
export function wrapInLoop(loop, time) {
  if (!loop || time < loop.end) return time;
  const length = loop.end - loop.start;
  return loop.start + ((time - loop.start) % length);
}
