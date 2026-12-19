import test from 'node:test';
import assert from 'node:assert/strict';
import { syncRate, semitones, areInSync } from '../js/tempo-sync.js';

const close = (a, b) => Math.abs(a - b) < 1e-3;

test('house 124 entrando num 128', () => {
  assert.ok(close(syncRate(128, 124), 128 / 124));
});

test('trap lido como 70 entrando num house 140: velocidade normal', () => {
  assert.ok(close(syncRate(140, 70), 1));
});

test('house 124 entrando num trap 140: sobe ~12,9%', () => {
  assert.ok(close(syncRate(140, 124), 140 / 124));
});

test('house 128 entrando num trap lido como 70: usa 140 como alvo', () => {
  assert.ok(close(syncRate(70, 128), 140 / 128));
});

test('semitons: dobrar a velocidade = +12 (uma oitava)', () => {
  assert.ok(close(semitones(2), 12));
  assert.ok(close(semitones(1), 0));
});

test('areInSync entende dobro e metade', () => {
  assert.equal(areInSync(140, 70), true);
  assert.equal(areInSync(128, 128.01), true);
  assert.equal(areInSync(128, 124), false);
  assert.equal(areInSync(null, 128), false);
});

// --- syncDeck com decks "de mentira" (só o que a função usa) ---
import { syncDeck } from '../js/sync-deck.js';

function fakeDeck(label, bpm, rate = 1, confidenceLabel = 'alta') {
  return {
    label, rate, tempo: bpm ? { bpm, confidenceLabel } : null,
    get bpm() { return this.tempo ? this.tempo.bpm : null; },
    get currentBpm() { return this.bpm ? this.bpm * this.rate : null; },
    setRate(r) { this.rate = r; },
  };
}

test('syncDeck ajusta a velocidade e explica', () => {
  const incoming = fakeDeck('B', 124);
  const message = syncDeck(incoming, fakeDeck('A', 128));
  assert.ok(close(incoming.currentBpm, 128));
  assert.match(message, /Deck B a 128,0 BPM \(velocidade \+3,2%, tom \+0,5 semitom\)/);
});

test('syncDeck avisa mudança grande (house 128 → trap 140)', () => {
  const message = syncDeck(fakeDeck('B', 128), fakeDeck('A', 140));
  assert.match(message, /Mudança grande/);
});

test('syncDeck NÃO acelera demais (sertanejo 100 → house 128: voz fina)', () => {
  const incoming = fakeDeck('B', 100, 1.2);
  const message = syncDeck(incoming, fakeDeck('A', 128));
  assert.equal(incoming.rate, 1);
  assert.match(message, /BPM muito diferente \(100 × 128\).*voz ficaria fina \(\+28%\)/);
});

test('syncDeck NÃO freia demais (sertanejo 90 → house 128: voz grossa)', () => {
  const incoming = fakeDeck('B', 90);
  const message = syncDeck(incoming, fakeDeck('A', 128));
  assert.equal(incoming.rate, 1);
  assert.match(message, /voz ficaria grossa/);
});

test('syncDeck sem BPM não mexe e explica', () => {
  const incoming = fakeDeck('B', null);
  const message = syncDeck(incoming, fakeDeck('A', 128));
  assert.equal(incoming.rate, 1);
  assert.match(message, /falta o BPM/);
});
