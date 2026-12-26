// O que se faz com a mão no deck (11.6): cues guardados, botão CUE, loop na mão e tom.
import test from 'node:test';
import assert from 'node:assert/strict';
import { pressCue, releaseCue } from '../js/cue-button.js';
import { fillEmptyCues, rememberCues } from '../js/cue-memory.js';
import { manualLoop } from '../js/deck-tools.js';
import { toCamelot } from '../js/key-detect.js';
import { MAJOR_KEYS, MINOR_KEYS, keyNameOf, withFixedKey } from '../js/key-names.js';
import { deleteHotCue, pressHotCue, pressLoopIn, pressLoopOut, shiftText } from '../js/pad-actions.js';
import { SongMemory } from '../js/song-memory.js';

const grid = { bpm: 120, period: 0.5, firstBeat: 0 };
const store = () => { const data = {}; return { getItem: (k) => data[k] ?? null, setItem: (k, v) => { data[k] = v; } }; };
const fakeDeck = (extra = {}) => ({
  label: 'A', isLoaded: true, isLoading: false, isPlaying: false, grid, quantize: true, position: 0, waveform: {},
  hotCues: new Array(8).fill(null), cueEdits: {}, cuePoint: 0, cueHeld: false, loop: null, loopIn: null,
  play() { this.isPlaying = true; }, pause() { this.isPlaying = false; }, seek(t) { this.position = t; }, setLoop(l) { this.loop = l; },
  ...extra,
});
const ID = 'funk.mp3|1000|77';

test('cues: o que você salva e apaga volta na próxima vez, mesmo com o app reaberto', () => {
  const storage = store();
  const first = fakeDeck({ position: 10.1 });
  first.hotCues[2] = { time: 30, label: 'Drop', auto: true };
  rememberCues(first, ID, new SongMemory('t', storage));
  pressHotCue(first, 5);
  deleteHotCue(first, 2);
  assert.ok(rememberCues(first, ID, new SongMemory('t', storage)));

  const memory = new SongMemory('t', storage);
  const again = fakeDeck();
  rememberCues(again, 'funk.mp3|1000|99', memory);   // o iPhone muda a data do arquivo
  fillEmptyCues(again, [{ time: 0, auto: true }, null, { time: 30, auto: true }], memory.get(ID));
  assert.equal(again.hotCues[5].time, 10);
  assert.equal(again.hotCues[2], null, 'o automático apagado não volta');
  assert.equal(again.hotCues[0].time, 0);
  assert.equal(memory.get('outra.mp3|1000|77'), null);
});

test('cues: não grava na música errada enquanto outra carrega; avisa se não coube', () => {
  const memory = new SongMemory('t', store());
  const deck = fakeDeck({ isLoading: true, cueEdits: { 0: { time: 1 } } });
  rememberCues(deck, ID, memory);
  assert.equal(memory.get(ID), null);
  const full = new SongMemory('t', { getItem: () => null, setItem() { throw new Error('cheio'); } });
  assert.equal(rememberCues(fakeDeck({ cueEdits: { 0: { time: 1 } } }), ID, full), false);
});

test('CUE: marca, toca segurando, volta ao soltar, e o Play assume', () => {
  const deck = fakeDeck({ position: 7.9 });
  pressCue(deck);
  assert.equal(deck.cuePoint, 8);
  assert.equal(deck.position, 8);
  releaseCue(deck);
  pressCue(deck);
  assert.ok(deck.isPlaying);
  deck.position = 9.3;
  releaseCue(deck);
  assert.deepEqual([deck.isPlaying, deck.position], [false, 8]);
  pressCue(deck);
  deck.cueHeld = false;   // apertou Play com o CUE seguro
  deck.position = 12;
  releaseCue(deck);
  assert.deepEqual([deck.isPlaying, deck.position], [true, 12]);
  pressCue(deck);
  assert.deepEqual([deck.isPlaying, deck.position], [false, 8]);
});

test('loop na mão: gruda na batida, encurta, sai, e recusa fim antes do começo', () => {
  const deck = fakeDeck({ position: 4.1, isPlaying: true });
  assert.match(pressLoopOut(deck), /INÍCIO/);
  pressLoopIn(deck);
  deck.position = 4.05;
  assert.match(pressLoopOut(deck), /depois do começo/);
  deck.position = 5.45;
  pressLoopOut(deck);
  assert.deepEqual(deck.loop, { start: 4, end: 5.5, beats: 3 });
  assert.equal(deck.loopIn, null);
  deck.position = 5.02;
  pressLoopIn(deck);
  assert.deepEqual(deck.loop, { start: 5, end: 5.5, beats: 1 });
  pressLoopOut(deck);
  assert.equal(deck.loop, null);
  assert.deepEqual(manualLoop(null, 1, 2.3, true), { start: 1, end: 2.3, beats: null });
  assert.equal(manualLoop(grid, 4, 5.13, false).beats, 2.25);
  assert.equal(manualLoop(grid, 4, 5.19, false).beats, null);
});

test('tom: os 24 nomes batem com o detector; corrigir e voltar atrás', () => {
  const names = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'];
  for (let tonic = 0; tonic < 12; tonic++) {
    assert.equal(keyNameOf(toCamelot(tonic, true)), `${names[tonic]}m`);
    assert.equal(keyNameOf(toCamelot(tonic, false)), names[tonic]);
  }
  assert.equal(new Set([...MINOR_KEYS, ...MAJOR_KEYS].map(keyNameOf)).size, 24);
  const found = { key: { camelot: '3A', confidenceLabel: 'baixa' }, keyIn: null, keyOut: { camelot: '4A' } };
  const summary = { bpm: 130, ...found };
  const fixed = withFixedKey(summary, found, '8A');
  assert.equal(fixed.keyIn.camelot + fixed.keyOut.camelot + fixed.key.name, '8A8AAm');
  assert.equal(fixed.key.confidenceLabel, 'alta');
  assert.deepEqual(withFixedKey(fixed, found, null), summary);
  assert.deepEqual([shiftText(2), shiftText(-1.46), shiftText(0.02)], ['+2', '−1,5', '0']);
});
