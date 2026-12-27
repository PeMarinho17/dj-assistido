// Mashup em 4 decks: as contas, a escalação e o diretor (com decks de mentira).
import test from 'node:test';
import assert from 'node:assert/strict';
import { SHOWS, LEVELS, guestShare, hostSplits, partsOf, recast, rolesOf, spansOf, titleOf } from '../js/mashup-shows.js';
import { clipStarts, hostStart, pairing, phraseStarts } from '../js/mashup-plan.js';
import { balance, breath, listener } from '../js/mashup-mix.js';
import { mergeEdges } from '../js/mashup-player.js';

const KINDS = Object.keys(SHOWS);
const key = (camelot, confidenceLabel = 'alta') => ({ camelot, confidenceLabel });
const always = () => true;

test('todo show: uma batida e no máximo uma voz por vez, sem buraco, e termina com o final', () => {
  for (const kind of KINDS) {
    const parts = partsOf(kind);
    assert.equal(parts[0].from, 0);
    parts.forEach((part, i) => {
      assert.ok(part.beat, kind);
      if (i) assert.equal(part.from, parts[i - 1].to, kind);
    });
    assert.ok(parts.at(-1).chop && parts.at(-1).to === SHOWS[kind].beats - 1, kind);
    assert.equal(SHOWS[kind].beats % 32, 0, `${kind} fecha a frase`);
    assert.ok(guestShare(parts) >= 0.25, `${kind}: a convidada canta`);
  }
  for (const level of LEVELS.slice(1)) assert.ok(level.kinds.every((kind) => SHOWS[kind]));
});

test('a voz da casa é separada em todo pedaço em que ela perde a voz ou a batida', () => {
  for (const kind of KINDS) for (const part of partsOf(kind)) {
    const needs = (part.beat === 'host') !== (part.voice === 'host') && (part.beat === 'host' || part.voice === 'host');
    if (needs) assert.ok(hostSplits(kind).some(([a, b]) => a <= part.from && b >= part.to), `${kind} ${part.from}`);
  }
});

test('escalação: quem está calada dá a vez, e batida vazia é trocada', () => {
  assert.deepEqual(recast('talk', always).map((p) => p.voice), partsOf('talk').map((p) => p.voice));
  const mute = recast('talk', (role, what) => !(role === 'host' && what === 'voice'));
  assert.ok(mute.every((p) => p.voice !== 'host'));
  assert.equal(titleOf('talk', mute), 'Voz emprestada');
  assert.equal(titleOf('talk', recast('talk', always)), 'Conversa');
  // A convidada fica sem batida entre 32 e 40: não pode sobrar silêncio.
  const fixed = recast('flip', (role, what, from) => !(role === 'guest' && what === 'beat' && from === 32));
  assert.equal(fixed.find((p) => p.from === 32).beat, 'host');
  assert.equal(recast('flip', (role, what) => what !== 'beat'), null);
  assert.equal(guestShare(recast('lend', (role, what) => what === 'beat')), 0);
});

test('bordas coladas: vale o estado de depois da última (a voz não pode sair muda)', () => {
  assert.deepEqual(mergeEdges([0, 0.01, 16, 16.02, 32], 0.05), [{ at: 0, after: 0.01 }, { at: 16, after: 16.02 }, { at: 32, after: 32 }]);
});

test('quem combina: BPM e tom perto; a próxima da fila ganha; longe demais não entra', () => {
  const home = { bpm: 130, key: key('8A'), semitones: 0 };
  assert.equal(pairing(home, { bpm: 130, key: key('8A') }).shift, 0);
  assert.ok(Math.abs(pairing(home, { bpm: 126, key: key('8A') }).rate - 130 / 126) < 1e-9);
  assert.equal(pairing(home, { bpm: 105, key: key('8A') }), null);
  assert.equal(pairing(home, { bpm: 130, key: key('11B') }), null);              // tom briga
  assert.equal(pairing(home, { bpm: 130, key: key('11B', 'baixa') }).shift, 0);  // não sei o tom: não mexe
  assert.ok(pairing(home, { bpm: 130, key: key('8A') }, { isNext: true }).score > pairing(home, { bpm: 130, key: key('8A') }).score);
});

const grid = { bpm: 120, period: 0.5, firstBeat: 0, phraseOffset: 0 };
const song = (sung, full, duration = 200) => ({ grid, duration, regions: sung.map(([start, end]) => ({ start, end })), sections: full.map(([start, end]) => ({ kind: 'drop', start, end })) });

test('lugar do show: em frase, na parte cheia, cabe antes da troca, e a convidada canta', () => {
  const home = song([[0, 200]], [[64, 160]]);
  const { start } = hostStart('lend', home, 10, 150);
  assert.equal((start / 0.5) % 16, 0);
  assert.ok(start >= 64 && start + 16 <= 150);
  assert.equal(hostStart('talk', home, 130, 150), null);
  const [best] = clipStarts('lend', 'guest', song([[80, 110]], [[0, 200]]), 1, 0.5);
  assert.ok(best.start >= 80 && best.start <= 96, String(best.start));
  assert.deepEqual(clipStarts('lend', 'guest', song([], [[0, 200]]), 1, 0.5), []);
  assert.ok(clipStarts('lend', 'guest', song([[80, 140]], [[0, 200]]), 1, 0.5, [best.start]).every((c) => Math.abs(c.start - best.start) >= 12));
  assert.deepEqual(phraseStarts(grid, 1, 20), [8, 16]);
});

function buffer(fill, seconds = 32, sampleRate = 8000) {
  const data = Float32Array.from({ length: seconds * sampleRate }, (_, i) => fill(i / sampleRate));
  return { sampleRate, length: data.length, duration: seconds, numberOfChannels: 1, getChannelData: () => data };
}

test('ouvir a separação: percebe a voz que calou e a batida que esvaziou', () => {
  const tone = (t) => Math.sin(t * 1500);
  const track = buffer((t) => (t < 16 ? 0.2 * tone(t) : 0.0005 * tone(t)));
  const source = buffer((t) => track.getChannelData()[Math.round(t * 8000)] + (t < 24 ? 0.3 : 0.01) * Math.sin(t * 700));
  const hears = listener({ host: { source, track, start: 0, beat: 0.5 } }, 64);
  assert.ok(hears('host', 'voice', 0, 16) && !hears('host', 'voice', 40, 48));
  assert.ok(hears('host', 'beat', 0, 16) && !hears('host', 'beat', 48, 56));
});

test('respiro: a troca de voz cai no silêncio entre as palavras', () => {
  const track = buffer((t) => (Math.abs(t - 4.2) < 0.08 ? 0 : 0.3 * Math.sin(t * 2000)), 8);
  assert.ok(Math.abs(breath(track, 3.75, 4.25, 4) - 4.2) < 0.07);
  assert.ok(Math.abs(breath(buffer(() => 0, 8), 3.75, 4.25, 4) - 4) < 0.02);   // tudo quieto: no tempo
});

test('volumes: a voz convidada chega perto da batida, sem exagero', () => {
  const { host, guest } = balance({ host: { voice: -30, beat: -8 }, guest: { voice: -14, beat: -5 } }, -4);
  assert.equal(host.beat, 1);
  assert.ok(host.voice <= 10 ** (5 / 20) + 1e-9);   // voz fraca não vira chiado
  assert.ok(Math.abs(20 * Math.log10(guest.beat) - -7) < 1e-6);
  assert.ok(Math.abs(20 * Math.log10(guest.voice) - 1.5) < 1e-6);
});

test('cada papel dos shows existe', () => {
  assert.deepEqual(rolesOf('lend'), ['host', 'guest']);
  assert.deepEqual(rolesOf('four'), ['host', 'guest', 'third']);
  assert.deepEqual(spansOf(partsOf('lend'), 'host', 'beat'), [[0, 31]]);
});
