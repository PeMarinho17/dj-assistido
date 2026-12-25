import test from 'node:test';
import assert from 'node:assert/strict';
import { QUESTIONS } from '../js/assistant-help.js';
import { describe, diagnose, whenToMix } from '../js/assistant.js';
import { LESSONS } from '../js/lessons.js';

const deck = (extra) => ({
  loaded: true, playing: false, name: 'Música', bpm: 128, key: '8A', left: 180, section: 'drop', next: null, singing: false, stem: 'full',
  audible: false, low: 0, filter: 0, loop: false, unsureBpm: false, unsurePhrase: false, ...extra,
});
const on = (extra) => deck({ playing: true, audible: true, ...extra });
const state = (a, b, extra) => ({
  songs: 20, pending: 0, audio: true, auto: false, transition: false, limitDb: 0, onAir: 'A', decks: { A: a, B: b },
  loopSeconds: 0, sameSpeed: true, canSync: true, phaseMs: 0, keyLabel: 'mesmo tom', mix: null, ...extra,
});
const ids = (s) => diagnose(s).map((i) => i.action?.id ?? i.text);

test('assistente: tudo certo não inventa problema', () => {
  assert.deepEqual(diagnose(state(on(), deck({ loaded: false }))), []);
  assert.deepEqual(diagnose(state(on(), on({ low: -26 }))), []);
});

test('assistente: aponta o que está errado e o botão que resolve', () => {
  assert.deepEqual(ids(state(on(), on(), { sameSpeed: false })), ['sync', 'swap']);
  assert.deepEqual(ids(state(on(), on({ low: -26 }), { phaseMs: -70 })), ['sync']);
  assert.match(ids(state(on(), on({ low: -26 }), { sameSpeed: false, canSync: false }))[0], /corte ou eco/);
  assert.deepEqual(ids(state(on({ low: -26, filter: 0.6 }), deck())), ['eq', 'filter']);
  assert.deepEqual(ids(state(on({ left: 30 }), deck({ loaded: false }))), ['loop']);
  assert.deepEqual(ids(state(on({ left: 30 }), deck())), ['transition']);
  assert.deepEqual(ids(state(on({ loop: true }), deck(), { loopSeconds: 90 })), ['unloop']);
  assert.deepEqual(ids(state(on({ audible: false }), deck())), ['open']);
  assert.match(ids(state(on(), on({ low: -26, singing: true }), {}))[0] ?? 'nada', /nada/);
  assert.deepEqual(ids(state(on({ singing: true }), on({ low: -26, singing: true }))), ['base']);
  assert.deepEqual(ids(state(on({ singing: true }), on({ low: -26, singing: true, stem: 'base' }))), []);
});

test('assistente: urgente primeiro, no máximo quatro, e respeita o Auto DJ', () => {
  const messy = state(on({ singing: true, unsureBpm: true }), on({ singing: true }), { phaseMs: 90, keyLabel: 'tom choca', limitDb: 9 });
  const list = diagnose(messy);
  assert.equal(list.length, 4);
  assert.ok(list[0].urgent);
  // Com o Auto DJ, nenhum botão mexe nos decks.
  assert.ok(diagnose({ ...messy, auto: true }).every((i) => !i.action));
  assert.deepEqual(ids(state(deck({ loaded: false }), deck({ loaded: false }), { onAir: null, songs: 0 })), ['library']);
  assert.deepEqual(ids(state(deck({ loaded: false }), deck(), { onAir: null })), ['play']);
});

test('assistente: explica a música no ar e a hora de trocar', () => {
  const facts = describe(state(on({ left: 95, section: 'break', next: { kind: 'drop', seconds: 12 }, singing: true }), deck())).join(' ');
  assert.match(facts, /faltam 1:35/);
  assert.match(facts, /Está no respiro \(sem grave\); daqui a 0:12 vem a parte forte\./);
  assert.match(facts, /Tem voz agora/);
  const match = { canMix: true, rate: 1.01, keyLabel: 'tom vizinho', energyDelta: 0 };
  assert.match(whenToMix({ exit: 72, match, style: { label: 'Troca de grave', reason: 'tons combinam' }, name: 'X' }), /Boa saída daqui a 1:12, para "X": velocidade parecida, tons que combinam/);
});

test('assistente: toda pergunta com "Treinar isso" leva a uma lição que existe', () => {
  for (const { lesson } of QUESTIONS) if (lesson) assert.ok(LESSONS.some((l) => l.id === lesson), lesson);
});
