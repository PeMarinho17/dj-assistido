// Afinar a voz (js/voice-key.js) e picote de voz (js/voice-chop.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import { keyMatch, shiftCamelot } from '../js/compatibility.js';
import { planStyled } from '../js/transition-planner.js';
import { STYLES } from '../js/transition-styles.js';
import { pickSyllable } from '../js/voice-chop.js';
import { shiftWords, voiceShift } from '../js/voice-key.js';

const key = (camelot, confidenceLabel = 'alta') => ({ camelot, confidenceLabel });
const shift = (a, b, ra = 0, rb = 0) => voiceShift({ key: key(a), semitones: ra }, { key: key(b), semitones: rb });

test('afinar: depois de mudar, os tons combinam mesmo (os 24 × 24)', () => {
  const codes = Array.from({ length: 24 }, (_, i) => `${(i % 12) + 1}${i < 12 ? 'A' : 'B'}`);
  let known = 0;
  for (const a of codes) for (const b of codes) {
    const s = shift(a, b);
    if (s === null) continue;
    known += 1;
    assert.ok(Math.abs(s) <= 2, `${a}→${b}: ${s}`);
    const { score } = keyMatch(shiftCamelot(a, s), b);
    assert.ok(score >= 0.9, `${a}→${b}: ${s} semitons dá ${score}`);
  }
  assert.ok(known / 576 > 0.7, `só ${known} de 576`);
});

test('afinar: já combina não mexe; a velocidade entra na conta; sem certeza não mexe', () => {
  assert.equal(shift('8A', '8A'), 0);
  assert.equal(shift('8A', '9A'), 0);
  assert.ok(Math.abs(shift('8A', '8A', 0.5, -0.4) + 0.9) < 1e-9);   // a voz desce até a batida mais lenta
  assert.equal(voiceShift({ key: key('8A', 'baixa'), semitones: 0 }, { key: key('3A'), semitones: 0 }), null);
  assert.equal(voiceShift({ key: null, semitones: 0 }, { key: key('3A'), semitones: 0 }), null);
  assert.equal(shiftWords(-1.9), 'a voz desce 2 semitons para combinar');
  assert.equal(shiftWords(0.3), '');
});

const track = (fn, seconds = 8, sampleRate = 8000) => {
  const data = Float32Array.from({ length: seconds * sampleRate }, (_, i) => fn(i / sampleRate));
  return { sampleRate, length: data.length, numberOfChannels: 1, getChannelData: () => data };
};

test('picote: pega o ataque da sílaba forte, não o meio de uma nota', () => {
  const inside = (t, a, b) => t >= a && t < b;
  const voice = track((t) => Math.sin(2 * Math.PI * 220 * t) * (inside(t, 1, 3) ? 0.3 : inside(t, 5, 5.5) ? 0.5 : 0));
  const found = pickSyllable(voice, 0, 8, 0.3);
  assert.ok(Math.abs(found.start - 5) < 0.03, `começou em ${found.start}`);
  assert.ok(Math.abs(found.level - 0.5 / Math.SQRT2) < 0.02);
  assert.ok(Math.abs(pickSyllable(voice, 0, 4, 0.3).start - 1) < 0.03);   // só no trecho pedido
  assert.equal(pickSyllable(track(() => 0), 0, 8, 0.3), null);
});

test('picote: os pedaços não se atropelam, aceleram e deixam um respiro antes do 1', () => {
  const { chops, anchor } = STYLES.chop;
  chops.forEach(([b, size], i) => assert.ok(b + size <= (chops[i + 1]?.[0] ?? anchor - 0.2), `pedaço ${i}`));
  const gaps = chops.slice(1).map(([b], i) => b - chops[i][0]);
  assert.ok(gaps.at(-1) < gaps[0]);
});

// 120 BPM, frases de 8 s, cantada do começo ao fim.
function song(code, duration = 192) {
  const fill = (fn) => Float32Array.from({ length: duration * 100 }, (_, i) => fn(i / 100));
  return {
    grid: { bpm: 120, period: 0.5, firstBeat: 0, phraseOffset: 0 }, duration, rate: 1, position: 10, bpm: 120, currentBpm: 120, trimDb: 0, buffer: {}, keylockNode: {},
    waveform: { binsPerSecond: 100, bands: { low: fill((t) => (t % 0.5 < 0.15 ? 0.6 : 0.05)), mid: fill(() => 0.3), high: fill(() => 0.1) } },
    voice: { regions: [{ start: 0, end: duration }] }, summary: { energy: 6, key: key(code) },
  };
}
const plan = (a, b, over = {}) => planStyled(a, b, { ...a.summary, mixOutTime: 160 }, { ...b.summary, dropTime: 32 }, 0,
  { keyLabel: 'tom choca', hasVoice: () => true, ...over });

test('planejador: tons que chocam, mas a voz afinada combina', () => {
  const over = plan(song('8A'), song('10A'), { forcedStyle: 'acapella' });
  assert.equal(over.style, 'acapella');
  assert.equal(over.tune, 2);
  assert.match(over.describe, /sobe 2 semitons/);
  assert.equal(plan(song('8A'), song('10A'), { forcedStyle: 'tease' }).tune, -2);
  assert.equal(plan(song('8A'), song('10A'), { forcedStyle: 'bassSwap' }).tune, 0);
  assert.equal(plan({ ...song('8A'), keylockNode: null }, song('10A'), { forcedStyle: 'acapella' }).tune, 0);
});

test('planejador: picote cai no drop, precisa de voz, e vale com BPM diferente', () => {
  const p = plan(song('8A'), song('8A'), { forcedStyle: 'chop' });
  assert.deepEqual([p.style, p.dropLanding, p.toOffset, p.fromSings], ['chop', true, 32, true]);
  assert.equal(plan(song('8A'), song('8A'), { forcedStyle: 'chop', voiceHeard: () => 0.1 }).style === 'chop', false);
  assert.equal(plan(song('8A'), song('8A'), { forcedStyle: 'chop', hasVoice: null }).style === 'chop', false);
  const slow = song('8A');
  slow.grid = { ...slow.grid, bpm: 90, period: 60 / 90 };
  slow.bpm = slow.currentBpm = 90;
  assert.equal(plan(song('8A'), slow, { forcedStyle: 'chop' }).style, 'chop');
});
