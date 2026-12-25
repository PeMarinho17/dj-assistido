import test from 'node:test';
import assert from 'node:assert/strict';
import { PlayHistory } from '../js/play-history.js';
import { reportLines } from '../js/report-sheet.js';
import { mostPlayed, setReport } from '../js/set-report.js';

const MIN = 60000;
const play = (minute, name, extra) => ({ at: minute * MIN, name, bpm: 128, key: '8A', via: 'manual', energy: 6, seconds: 180, ...extra });

test('relatório: médias, técnicas, tons e gravação do set', () => {
  const entries = [
    play(0, 'A', { via: 'Auto DJ', bpm: 120, energy: 4 }),
    play(3, 'B', { via: 'Troca de grave', key: '9A', energy: 8 }),
    play(6, 'C', { via: 'Troca de grave', key: '3B', bpm: 130 }),
    play(9, 'a', { via: 'Corte no 1' }),
  ];
  const report = setReport({ start: 0, entries }, [
    { at: 1 * MIN, seconds: 60, filename: 'dentro.m4a' }, { at: 60 * MIN, seconds: 60, filename: 'fora.m4a' }]);
  assert.equal(report.seconds, 12 * 60);
  assert.equal(report.songs, 4);
  assert.equal(report.different, 3);
  assert.equal(report.transitions, 3);
  assert.deepEqual(report.techniques, [{ name: 'Troca de grave', count: 2 }, { name: 'Corte no 1', count: 1 }]);
  assert.deepEqual(report.keys, { good: 1, total: 3 });
  assert.equal(report.energy.average, 6);
  assert.deepEqual(report.recordings.map((r) => r.filename), ['dentro.m4a']);
  const lines = Object.fromEntries(reportLines(report));
  assert.equal(lines['BPM médio'], '127, de 120 a 130');
  assert.equal(lines['Músicas'], '4, 3 diferentes');
});

test('relatório: set antigo não inventa energia nem tempo', () => {
  const entries = [{ at: 0, name: 'A', bpm: null, key: '', via: 'manual' }, { at: 5 * MIN, name: 'B' }];
  const lines = Object.fromEntries(reportLines(setReport({ start: 0, entries })));
  assert.deepEqual(Object.keys(lines), ['Duração', 'Músicas', 'Transições']);
  assert.match(lines['Duração'], /5 min até a última música entrar/);
});

test('mais tocadas: soma os sets', () => {
  const list = mostPlayed([play(0, 'A'), play(3, 'B'), play(900, 'a ')]);
  assert.equal(list[0].count, 2);
  assert.equal(list.length, 2);
});

test('histórico: tempo no ar soma só enquanto toca', () => {
  const history = new PlayHistory();
  const [a, b] = [{}, {}];
  for (let t = 0; t <= 10000; t += 100) history.observe(a, { name: 'A' }, t);
  // Pausou por 1 minuto e voltou.
  for (let t = 70000; t <= 75000; t += 100) history.observe(a, { name: 'A' }, t);
  history.observe(b, { name: 'B' }, 75100);
  assert.ok(Math.abs(history.entries[0].seconds - 15) < 0.2, history.entries[0].seconds);
  history.removeSet({ entries: [history.entries[0]] });
  assert.deepEqual(history.entries.map((e) => e.name), ['B']);
});
