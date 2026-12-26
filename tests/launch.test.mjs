import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { demoCount, demoName, isDemo, renderDemo } from '../js/demo-songs.js';
import { dropDemos } from '../js/demo-run.js';
import { deviceName, reportText } from '../js/feedback.js';

test('exemplos: têm duração de música e nada estoura', () => {
  for (let i = 0; i < demoCount; i++) {
    const { samples, rate, bpm } = renderDemo(i);
    assert.ok(samples.every((v) => Math.abs(v) <= 0.9), 'sem estourar');
    assert.ok(samples.length / rate > 80);
    assert.ok(isDemo(demoName(i)) && bpm > 100);
  }
});

test('exemplos: saem quando há música de verdade, menos os que estão tocando', () => {
  const make = (names) => ({
    entries: names.map((name) => ({ id: name, file: { name } })),
    removeMany(ids) { this.entries = this.entries.filter((e) => !ids.includes(e.id)); },
  });
  const demos = [0, 1, 2].map(demoName);
  const only = make(demos);
  dropDemos(only);
  assert.equal(only.entries.length, 3);
  const mixed = make([...demos, 'minha.mp3']);
  dropDemos(mixed, [demos[1]]);
  assert.deepEqual(mixed.entries.map((e) => e.id), [demos[1], 'minha.mp3']);
});

test('opinião: leva aparelho e erros, e reconhece o iPad que se diz Mac', () => {
  const agent = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Safari/605.1.15';
  assert.equal(deviceName(agent, true), 'iPad, Safari 18');
  assert.equal(deviceName(agent, false), 'Mac, Safari 18');
  const facts = { version: 'nº 1', mode: 'easy', songs: 1, agent, touch: true, screen: '1210×834', standalone: true };
  const text = reportText({ mood: 'Legal', text: ' oi ', facts, errors: ['quebrou'] });
  assert.match(text, /^DJ Assistido nº 1: Legal\noi\n\nAparelho: iPad, Safari 18, tela 1210×834, instalado\nModo Fácil, 1 música\nErros guardados:\n- quebrou$/);
});

test('apresentação: todos os arquivos citados existem', () => {
  const page = readFileSync(new URL('../conheca/index.html', import.meta.url), 'utf8');
  for (const [, path] of page.matchAll(/(?:src|href)="([^":#]+)(?:#[^"]*)?"/g)) {
    assert.ok(existsSync(new URL(path, new URL('../conheca/', import.meta.url))), path);
  }
});
