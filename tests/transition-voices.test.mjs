// A voz separada dentro das transições: receitas, planejador e preparo do trecho.
import test from 'node:test';
import assert from 'node:assert/strict';
import { planStyled } from '../js/transition-planner.js';
import { STYLES, STYLE_IDS } from '../js/transition-styles.js';
import { TransitionVoices } from '../js/transition-voices.js';
import { KILL_DB } from '../js/channel-strip.js';

const FLAT = { low: 0, mid: 0, high: 0, filter: 0 };
const voiceOf = (side) => side.voice ?? 1;
const beatOf = (side) => side.beat ?? 1;

// 120 BPM, frases de 8 s, batida reta. sings = trechos cantados (s).
function song(sings, duration = 192) {
  const fill = (fn) => Float32Array.from({ length: duration * 100 }, (_, i) => fn(i / 100));
  return {
    grid: { bpm: 120, period: 0.5, firstBeat: 0, phraseOffset: 0 }, duration, rate: 1, position: 10, bpm: 120, currentBpm: 120, trimDb: 0, buffer: {},
    waveform: { binsPerSecond: 100, bands: { low: fill((t) => (t % 0.5 < 0.15 ? 0.6 : 0.05)), mid: fill(() => 0.3), high: fill(() => 0.1) } },
    voice: { regions: sings.map(([start, end]) => ({ start, end })) },
  };
}
const plan = (from, to, over = {}) => planStyled(from, to, { mixOutTime: 160, energy: 6 }, { dropTime: 32, energy: 6 }, 0,
  { keyLabel: 'mesmo tom', hasVoice: () => true, ...over });
const ALL = [[0, 192]];

test('todas as técnicas usam a voz separada, e nenhuma deixa duas vozes juntas', () => {
  for (const id of STYLE_IDS) {
    const style = STYLES[id];
    const isCut = style.kind === 'cut';
    const swapBeat = isCut ? null : 16;
    const p = { stems: true, fromSings: true, swapBeat, anchor: style.anchor ?? 0, dropLanding: true, lengthBeats: isCut ? style.anchor + style.tail : id === 'acapella' ? 32 : 24 };
    let used = false;
    for (let b = 0; b <= p.lengthBeats; b += 0.125) {
      const s = style.state(b, p, FLAT);
      if (voiceOf(s.from) !== 1 || beatOf(s.from) !== 1 || voiceOf(s.to) !== 1) used = true;
      if (isCut) continue;
      const together = Math.min(voiceOf(s.from) * s.level.from, voiceOf(s.to) * s.level.to);
      assert.ok(b < 1 || Math.abs(b - 16) <= 0.5 || b > p.lengthBeats - 1 || together < 0.05, `${id}: duas vozes no tempo ${b}`);
      assert.ok(Math.min(s.from.low, s.to.low) <= -12, `${id}: dois graves no tempo ${b}`);
      const beats = Math.max(beatOf(s.from) * s.level.from, beatOf(s.to) * s.level.to);
      assert.ok(beats > 0.6 || Math.abs(b - 16) <= 1, `${id}: sem batida no tempo ${b}`);
    }
    assert.ok(used, `${id} não usa a voz separada`);
    const end = style.state(p.lengthBeats, p, FLAT);
    assert.deepEqual([voiceOf(end.to), beatOf(end.to), end.to.low], [1, 1, 0], `${id}: a nova termina inteira`);
  }
});

test('corte: a batida some e a voz fica sozinha; sem ninguém cantando, nada some', () => {
  const at = (id, b, over) => STYLES[id].state(b, { anchor: STYLES[id].anchor, stems: true, fromSings: true, ...over }, FLAT);
  assert.equal(beatOf(at('cut', 3).from), 0);
  assert.ok(voiceOf(at('cut', 3).from) >= 1);
  assert.equal(beatOf(at('cut', 3, { fromSings: false }).from), 1);
  assert.equal(beatOf(at('cut', 3, { stems: false }).from), 1);
  assert.equal(voiceOf(at('brake', 3.5).from), 0);   // no freio é o contrário: a voz não fica grossa
});

test('voz por cima: depois da troca, só a voz da que sai com a batida da nova', () => {
  const p = { stems: true, fromSings: true, swapBeat: 16, lengthBeats: 32, dropLanding: true, anchor: 0 };
  const s = STYLES.acapella.state(20, p, FLAT);
  assert.deepEqual([beatOf(s.from), voiceOf(s.to), beatOf(s.to), s.from.low, s.level.from], [0, 0, 1, KILL_DB, 1]);
  assert.ok(voiceOf(s.from) > 1);
});

test('planejador: voz por cima só se a que sai canta depois da troca', () => {
  const yes = plan(song(ALL), song([[40, 180]]), { forcedStyle: 'acapella' });
  assert.equal(yes.style, 'acapella');
  assert.equal(yes.lengthBeats, yes.swapBeat + 16);
  assert.equal(yes.dropLanding, true);
  assert.ok(yes.voices < 2, `vozes juntas ${yes.voices}`);
  const no = plan(song([]), song(ALL), { forcedStyle: 'acapella' });
  assert.notEqual(no.style, 'acapella');
  assert.match(no.reason, /cantando na hora certa/);
});

test('planejador: voz na frente só se a nova canta antes do drop', () => {
  assert.equal(plan(song(ALL), song([[0, 100]]), { forcedStyle: 'tease' }).style, 'tease');
  assert.notEqual(plan(song(ALL), song([[40, 100]]), { forcedStyle: 'tease' }).style, 'tease');
});

test('planejador: sem a voz separada nada muda, e tons que chocam não ganham voz por cima', () => {
  const without = plan(song(ALL), song(ALL), { hasVoice: null });
  assert.equal(without.stems, false);
  assert.ok(!STYLES[without.style].needsVoice);
  assert.ok(!STYLES[plan(song(ALL), song(ALL), { keyLabel: 'tom choca' }).style].needsVoice);
});

test('planejador: a que sai não canta? a voz da nova aparece desde o começo', () => {
  const p = plan(song([]), song(ALL), { forcedStyle: 'bassSwap' });
  assert.deepEqual([p.stems, p.fromSings], [true, false]);
  assert.equal(voiceOf(STYLES.bassSwap.state(2, p, FLAT).to), 1);
  const sung = plan(song(ALL), song(ALL), { forcedStyle: 'bassSwap' });
  assert.equal(sung.fromSings, true);
  assert.ok(sung.voices < 2, `vozes juntas ${sung.voices}`);
});

test('preparo: pede só os trechos da troca, e desligado não pede nada', () => {
  const asked = [];
  const maker = { broken: false, jobOf: () => null, prepare: (...args) => asked.push(args), covers: () => false, forgetCalm() {} };
  const saved = {};
  const storage = { getItem: (k) => saved[k] ?? null, setItem: (k, v) => { saved[k] = v; } };
  const voices = new TransitionVoices(maker, storage);
  const [a, b] = [song(ALL), song(ALL)];
  const mix = plan(a, b, { forcedStyle: 'bassSwap', hasVoice: voices.hope });
  voices.prepare(mix, a, b);
  assert.equal(asked.length, 2);
  const [[, from, to]] = asked;
  assert.ok(from <= mix.musicStart && to >= mix.musicStart + mix.lengthBeats * 0.5 && to - from < 30);
  assert.equal(voices.isReady(mix, a, b), false);
  asked.length = 0;
  voices.prepare(plan(a, b, { forcedStyle: 'cut', hasVoice: voices.hope }), a, b);
  assert.equal(asked.length, 1);   // no corte, a nova entra inteira
  voices.setEnabled(false);
  assert.equal(voices.hope(a), false);
  assert.equal(new TransitionVoices(maker, storage).enabled, false);
});

test('voz medida manda no palpite: trecho separado sem voz não fica sozinho', () => {
  const rate = 1000;
  const tone = (from, to) => ({ sampleRate: rate, getChannelData: () => Float32Array.from({ length: 192 * rate }, (_, i) => (i >= from * rate && i < to * rate ? 0.5 : 0.001)) });
  const deck = { ...song(ALL), buffer: tone(0, 192) };
  const track = tone(100, 104);
  const maker = { jobOf: () => ({ track }), covers: (_, from) => from >= 90, forgetCalm() {} };
  const voices = new TransitionVoices(maker, null);
  assert.equal(voices.heard(deck, 50, 60), null);
  assert.equal(voices.heard(deck, 100, 104), 1);
  assert.equal(voices.heard(deck, 104, 108), 0);
  assert.equal(voices.heard(deck, 102, 106), 0.5);
  const cut = (voiceHeard) => plan(song(ALL), song(ALL), { forcedStyle: 'cut', voiceHeard }).fromSings;
  assert.deepEqual([cut(() => 0), cut(() => null), cut(() => 1)], [false, true, true]);
});

test('voz pronta só no trecho da troca já basta para a voz por cima', () => {
  const [a, b] = [song(ALL), song([[40, 180]])];
  const { voiceParts } = plan(a, b, { forcedStyle: 'acapella' });
  const hasVoice = (deck, [from, to]) => {
    const [start, end] = deck === a ? voiceParts.from : voiceParts.to;
    return from >= start && to <= end;
  };
  assert.equal(plan(a, b, { forcedStyle: 'acapella', hasVoice }).style, 'acapella');
});
