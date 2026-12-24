import test from 'node:test';
import assert from 'node:assert/strict';
import { howItEnters, matchWarning, matchWords, whyThisSong } from '../js/auto-dj-words.js';
import { compatibility } from '../js/compatibility.js';
import { forecast } from '../js/set-queue.js';
import { loudness } from '../js/transition-picture.js';
import { FEELS, feelWeight, rankStyles, STYLE_IDS, STYLES } from '../js/transition-styles.js';

const song = (id, energy, bpm = 128, camelot = '8A', duration = 100 + id.length * 17 + id.charCodeAt(0) * 3) => ({
  id, name: id, status: 'ready', summary: { bpm, energy, duration, key: { camelot, confidenceLabel: 'alta' } },
});
const ids = (list) => list.map((o) => o.entry.id);

test('fila: as escolhidas vêm primeiro, na ordem, e nada se repete', () => {
  const [now, a, b, c, d] = [song('Agora', 5), song('Bola', 5), song('Dedo', 6), song('Gato', 7), song('Mala', 6)];
  const copy = { ...song('Dedo (1)', 6), summary: { ...b.summary } };
  const list = forecast([now, a, b, c, d, copy], { from: now, first: [{ entry: d, chosen: true }, { entry: b, chosen: true }], energies: [5, 5, 6, 7, 6] });
  assert.deepEqual(ids(list).slice(0, 2), ['Mala', 'Dedo']);
  assert.deepEqual(list.map((o) => o.chosen), [true, true, false, false]);
  assert.deepEqual(new Set(ids(list)), new Set(['Mala', 'Dedo', 'Bola', 'Gato']));   // nem a atual nem a cópia
});

test('fila: a direção escolhida muda a previsão', () => {
  const pool = [3, 4, 5, 6, 7, 8].map((energy, i) => song('ACEGIK'[i], energy));
  const from = song('Z', 5);
  const first = (intent) => forecast(pool, { from, intent, energies: [3, 4, 5, 6, 7, 8], count: 2 })[0].entry.summary.energy;
  assert.ok(first('up') > first('down'), `${first('up')} ${first('down')}`);
});

test('fila: 400 músicas sem engasgar a tela', () => {
  const pool = Array.from({ length: 400 }, (_, i) => song(`m${i}`, 1 + (i % 10), 90 + (i % 60), `${1 + (i % 12)}A`, 100 + i));
  const start = performance.now();
  assert.equal(forecast(pool, { from: pool[0], energies: pool.map((e) => e.summary.energy) }).length, 6);
  const ms = performance.now() - start;
  console.log(`previsão com 400 músicas: ${ms.toFixed(0)} ms`);
  assert.ok(ms < 400);
});

test('palavras: explica sem termo técnico e avisa quando não combina', () => {
  const ref = { bpm: 128, camelot: '8A', energy: 5 };
  const good = compatibility(ref, song('a', 7).summary);
  assert.equal(matchWords(good), 'mesma velocidade, tons que combinam, mais animada');
  assert.match(whyThisSong(good, true), /^Você escolheu/);
  assert.equal(matchWarning(good), '');
  assert.match(matchWarning(compatibility(ref, song('b', 5, 100).summary)), /velocidades/);
  assert.match(matchWarning(compatibility(ref, song('c', 5, 128, '2A').summary)), /tons/);
  assert.match(matchWarning(good, true), /Não tenho certeza/);
  assert.equal(whyThisSong(null, false), '');
  for (const style of [...STYLE_IDS, 'fade']) {
    const words = howItEnters({ style, lengthBeats: 32, swapBeat: 16, beatClock: 0.5 });
    assert.ok(words.length > 10 && !/NaN|undefined/.test(words), `${style}: ${words}`);
  }
});

test('desenho da troca: toda técnica começa na de agora e termina na nova', () => {
  for (const style of [...STYLE_IDS, 'fade']) {
    const { kind, anchor = 0, tail = 0 } = STYLES[style];
    const lengthBeats = kind === 'cut' ? anchor + tail : 32;
    const points = loudness({ style, lengthBeats, swapBeat: kind === 'cut' ? null : 16, anchor });
    assert.ok(points[0].from > 0.95 && points[0].to < 0.05, `${style} começo`);
    assert.ok(points.at(-1).from < 0.05 && points.at(-1).to > 0.95, `${style} fim`);
    assert.ok(points.every((p) => p.from >= -0.01 && p.from <= 1.01 && p.to >= -0.01 && p.to <= 1.01), style);
  }
});

test('jeito das trocas: suaves misturam, marcantes cortam, BPM longe nunca mistura', () => {
  const context = { gap: 0.01, hasGrids: true, keyLabel: 'mesmo tom', energyDelta: 1, hasDrop: true, outroBeats: 64, introBeats: 64 };
  const best = (feel, extra = {}) => rankStyles({ ...context, ...extra }, [], (id) => feelWeight(feel, id)).find((o) => o.possible).id;
  assert.equal(STYLES[best('soft')].kind, 'mix');
  assert.equal(STYLES[best('bold')].kind, 'cut');
  assert.equal(best('normal'), rankStyles(context)[0].id);   // equilibradas = como sempre foi
  for (const { id } of FEELS) assert.equal(STYLES[best(id, { gap: 0.3 })].kind, 'cut');
});
