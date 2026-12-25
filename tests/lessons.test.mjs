import test from 'node:test';
import assert from 'node:assert/strict';
import { keyMatch } from '../js/compatibility.js';
import { LESSONS, keyQuestion } from '../js/lessons.js';
import { phraseBeat } from '../js/lesson-checks.js';
import { Trainer } from '../js/trainer.js';

// Dois decks de mentira que andam com um relógio que o teste controla.
const PERIOD = 0.5;   // 120 BPM: 2 tempos por segundo
function rig() {
  const clock = { currentTime: 0 };
  const deck = () => ({
    ctx: clock, isLoaded: true, isPlaying: false, position: 0, rate: 1, nudge: 1, volume: 0.8, keylock: true, loop: null, bpm: 120,
    grid: { firstBeat: 0, period: PERIOD, phraseOffset: 0 },
    strip: { state: { low: 0, mid: 0, high: 3, filter: 0 }, setEq(band, db) { this.state[band] = db; }, apply(state) { this.state = { ...state }; } },
    get currentBpm() { return 120 * this.rate; },
    play() { this.isPlaying = true; }, stop() { this.isPlaying = false; this.position = 0; this.loop = null; }, seek(t) { this.position = t; },
    setRate(r) { this.rate = r; }, setNudge(n) { this.nudge = n; }, setKeylock(k) { this.keylock = k; }, setVolume(v) { this.volume = v; },
  });
  const [deckA, deckB] = [deck(), deck()];
  const crossfader = { position: 0.3, setPosition(p) { this.position = p; } };
  const saved = {};
  const storage = { getItem: (k) => saved[k] ?? null, setItem: (k, v) => { saved[k] = v; } };
  const trainer = new Trainer({ deckA, deckB, crossfader, chord() {}, cloneDeck() {}, onMixer() {}, onChange() {} }, storage);
  // Anda o relógio; "each" é o que o DJ faz a cada passo.
  const run = (seconds, each = () => {}) => {
    for (let t = 0; t < seconds && !trainer.result; t += 0.02) {
      clock.currentTime += 0.02;
      for (const d of [deckA, deckB]) if (d.isPlaying) d.position += 0.02 * d.rate;
      each(phraseBeat(deckA));
      trainer.tick();
    }
  };
  return { trainer, deckA, deckB, crossfader, run, storage };
}
const missing = (trainer) => trainer.result.filter((c) => !c.ok).map((c) => c.text).join(' | ');

test('treino: lições de ouvido só passam com BPM e encaixe no lugar', () => {
  const { trainer, deckA, deckB, crossfader } = rig();
  for (const id of ['beat', 'bpm', 'align']) {
    assert.equal(trainer.start(id), '');
    trainer.press();
    assert.ok(!trainer.passed, `${id} passou sem fazer nada`);
    trainer.again();
    deckB.rate = deckA.rate;
    deckB.position = deckA.position;
    trainer.press();
    assert.ok(trainer.passed, `${id}: ${missing(trainer)}`);
    assert.equal(trainer.done[id], 1);
  }
  trainer.stop();
  // O mixer volta como estava antes do treino.
  assert.equal(crossfader.position, 0.3);
  assert.deepEqual([deckA.strip.state.high, deckA.volume, deckA.keylock, deckA.rate], [3, 0.8, true, 1]);
});

test('treino: pitch devagar passa, de uma vez não', () => {
  const { trainer, deckA, run } = rig();
  trainer.start('pitch');
  const goal = () => trainer.state.target / 120;
  run(1); deckA.rate = goal(); run(1); trainer.press();
  assert.match(missing(trainer), /Suavidade/);
  trainer.again();
  run(8, () => { const step = goal() - deckA.rate; deckA.rate += Math.sign(step) * Math.min(Math.abs(step), 0.0002); });
  trainer.press();
  assert.ok(trainer.passed, missing(trainer));
});

test('treino: troca de grave no 1 passa; fora dele ou com dois graves, não', () => {
  const swap = (killAt, returnAt) => {
    const { trainer, deckA, deckB, run } = rig();
    trainer.start('eq');
    const from = Math.ceil(phraseBeat(deckA) / 16 + 0.5) * 16;
    run(30, (beat) => {
      if (beat >= from + killAt) deckA.strip.state.low = -26;
      if (beat >= from + returnAt) deckB.strip.state.low = 0;
    });
    return trainer;
  };
  assert.ok(swap(0, 0.5).passed, missing(swap(0, 0.5)));
  assert.match(missing(swap(8, 8)), /Troca: 8,0 tempos/);
  assert.match(missing(swap(0, -5)), /Dois graves juntos/);
  assert.match(missing(swap(-5, 0)), /Sem grave nenhum/);
});

test('treino: filtro sobe devagar e solta na frase', () => {
  const sweep = (beats, top) => {
    const { trainer, deckA, run } = rig();
    trainer.start('filter');
    const end = Math.ceil(phraseBeat(deckA) / 16) * 16 + 32;
    run(40, (beat) => { deckA.strip.state.filter = beat < end - beats || beat >= end ? 0 : top * (beat - end + beats) / beats; });
    return trainer;
  };
  assert.ok(sweep(14, 0.9).passed, missing(sweep(14, 0.9)));
  assert.match(missing(sweep(3, 0.9)), /Subida de/);
  assert.match(missing(sweep(14, 0.5)), /Filtro foi até/);
});

test('treino: transição completa', () => {
  const mix = ({ enter = 0, late = 0, fade = 16 }) => {
    const { trainer, deckA, deckB, crossfader, run } = rig();
    trainer.start('mix');
    const at = Math.ceil(phraseBeat(deckA) / 16) * 16 + 16;
    run(60, (beat) => {
      if (!deckB.isPlaying && beat >= at + enter) { deckB.isPlaying = true; deckB.position = deckA.position + late; }
      crossfader.position = Math.max(0, Math.min(1, (beat - at - 8) / fade));
    });
    return trainer;
  };
  assert.ok(mix({}).passed, missing(mix({})));
  assert.match(missing(mix({ enter: 5 })), /O B entrou: 5,\d tempos depois/);
  assert.match(missing(mix({ late: 0.1 })), /Encaixe: 100 ms/);
  assert.match(missing(mix({ fade: 2 })), /corte/);
  const { trainer, crossfader, run } = rig();
  trainer.start('mix'); run(1, () => { crossfader.position = 1; });
  assert.match(missing(trainer), /não estava tocando/);
});

test('treino: loop e contagem de frases', () => {
  const loop = (startBeat, beats, seconds) => {
    const { trainer, deckA, run } = rig();
    trainer.start('loop');
    deckA.loop = { start: startBeat * PERIOD, end: (startBeat + beats) * PERIOD, beats };
    run(seconds); deckA.loop = null; run(1);
    return trainer;
  };
  assert.ok(loop(20, 4, 5).passed, missing(loop(20, 4, 5)));
  assert.match(missing(loop(22, 8, 5)), /Loop de 8.*tempo 3 do compasso.*Deu 1,3/);

  const tap = (error) => {
    const { trainer, run } = rig();
    trainer.start('phrase');
    let next = null;
    run(60, (beat) => { next ??= Math.ceil(beat / 16 + 0.6) * 16 + error; if (beat >= next) { trainer.press(); next += 16; } });
    return trainer;
  };
  assert.ok(tap(0.5).passed, missing(tap(0.5)));
  assert.equal(tap(4).result.filter((c) => !c.ok).length, 4);
});

test('treino: na pergunta de tom só uma opção combina', () => {
  for (let i = 0; i < 300; i++) {
    const { from, right, options } = keyQuestion();
    assert.equal(new Set(options).size, 4);
    assert.deepEqual(options.filter((code) => keyMatch(from, code).score > 0.15), [right]);
  }
  const { trainer } = rig();
  trainer.start('key');
  for (let i = 0; i < 5; i++) trainer.choose(trainer.state.questions[i].right);
  assert.ok(trainer.passed);
});

test('treino: não começa por cima de uma música tocando', () => {
  const { trainer, deckA } = rig();
  deckA.isPlaying = true;
  assert.match(trainer.start('beat'), /pare a música/);
  assert.ok(!trainer.active);
  assert.equal(LESSONS.length, 10);
});
