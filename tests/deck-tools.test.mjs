import test from 'node:test';
import assert from 'node:assert/strict';
import {
  autoCues, beatPhase, hotCueTarget, hotCueTime, jumpTarget, loopRange, resizeLoop, snapToBeat, wrapInLoop,
} from '../js/deck-tools.js';

// 120 BPM: uma batida a cada 0,5 s, primeira batida em 0,1 s.
const grid = { bpm: 120, period: 0.5, firstBeat: 0.1, phraseOffset: 0, phraseConfidence: 1 };
const close = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, `${a} ≠ ${b}`);

test('snapToBeat e beatPhase usam a grade', () => {
  close(snapToBeat(grid, 10.3), 10.1);
  close(snapToBeat(grid, 10.4), 10.6);
  close(beatPhase(grid, 10.3), 0.2);
});

test('hot cue: com quantize gruda na batida; sem quantize fica exato', () => {
  close(hotCueTime(grid, 10.3, true), 10.1);
  close(hotCueTime(grid, 10.3, false), 10.3);
  close(hotCueTime(null, 10.3, true), 10.3);
});

test('pular para hot cue tocando mantém a fase da batida', () => {
  close(hotCueTarget(grid, 30.1, 10.3, { quantize: true, playing: true }), 30.3);
  close(hotCueTarget(grid, 30.1, 10.3, { quantize: true, playing: false }), 30.1);
  close(hotCueTarget(grid, 30.1, 10.3, { quantize: false, playing: true }), 30.1);
});

test('loop começa na batida atual e termina à frente da agulha', () => {
  const loop = loopRange(grid, 10.3, 4);
  close(loop.start, 10.1);
  close(loop.end, 12.1);
  const tiny = loopRange(grid, 10.3, 0.25); // ¼ de tempo = 0,125 s
  assert.ok(tiny.start <= 10.3 && tiny.end > 10.3);
  close(tiny.end - tiny.start, 0.125);
  const half = resizeLoop(loop, 2, grid.period);
  close(half.start, 10.1);
  close(half.end, 11.1);
});

test('dentro do loop a posição dá a volta', () => {
  const loop = { start: 10, end: 12, beats: 4 };
  close(wrapInLoop(loop, 11), 11);
  close(wrapInLoop(loop, 12.5), 10.5);
  close(wrapInLoop(loop, 15), 11);
  close(wrapInLoop(null, 15), 15);
});

test('beat jump não sai da música', () => {
  close(jumpTarget(10, 4, 0.5, 100), 12);
  close(jumpTarget(1, -4, 0.5, 100), 0);
  close(jumpTarget(99, 32, 0.5, 100), 99.95);
});

test('cues automáticos: início, entrada, drop, saída (sem repetir)', () => {
  const cues = autoCues(grid, { mixInTime: 16.1, dropTime: 32.1, mixOutTime: 160.1 });
  assert.deepEqual(cues.map((c) => c?.label), ['Início', 'Entrada', 'Drop', 'Saída']);
  const same = autoCues(grid, { mixInTime: 32.1, dropTime: 32.1, mixOutTime: undefined });
  assert.deepEqual(same.map((c) => c?.label ?? null), ['Início', 'Entrada', null, null]);
});

import { detectSections, sectionAt } from '../js/track-sections.js';
import { mixColor } from '../js/waveform-data.js';

test('partes da música: intro, drop, break, drop, outro', () => {
  // 120 BPM: frase de 16 tempos = 8 s. Grave por frase:
  const bass = [0.1, 0.1, 1, 1, 0.2, 0.9, 1, 0.1];
  const g = { bpm: 120, period: 0.5, firstBeat: 0, phraseOffset: 0 };
  const sections = detectSections(g, 64, (start) => bass[Math.floor(start / 8)]);
  assert.deepEqual(sections.map((s) => `${s.kind}:${s.start}-${s.end}`),
    ['intro:0-16', 'drop:16-32', 'break:32-40', 'drop:40-56', 'outro:56-64']);
  assert.equal(sectionAt(sections, 35).kind, 'break');
});

test('cor da waveform: grave = vermelho, agudo = azul', () => {
  assert.equal(mixColor(1, 0, 0), 'rgb(255,60,60)');
  assert.equal(mixColor(0, 0, 1), 'rgb(60,60,255)');
});
