import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const tokens = Object.fromEntries([...read('css/tokens.css').matchAll(/--([\w-]+):\s*(#[0-9a-f]{6});/g)].map((m) => [m[1], m[2]]));

const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const mix = (top, bottom, amount) => rgb(top).map((v, i) => v * amount + rgb(bottom)[i] * (1 - amount));
function luminance(color) {
  const [r, g, b] = color.map((v) => { const c = v / 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
function contrast(a, b) {
  const [dark, light] = [luminance(a), luminance(b)].sort((x, y) => x - y);
  return (light + 0.05) / (dark + 0.05);
}

test('visual: toda letra tem contraste de 4,5 ou mais', () => {
  for (const back of ['bg-0', 'bg-1', 'bg-2', 'well']) {
    for (const ink of ['ink', 'ink-2']) assert.ok(contrast(rgb(tokens[ink]), rgb(tokens[back])) >= 4.5, `${ink} em ${back}`);
  }
  for (const name of ['a', 'b', 'go', 'warn', 'stop']) {
    const onColor = contrast(rgb(tokens['ink-on']), rgb(tokens[name]));
    const onTint = contrast(rgb(tokens[`${name}-ink`]), mix(tokens[name], tokens['bg-1'], 0.24));
    assert.ok(onColor >= 4.5, `preto em ${name}: ${onColor.toFixed(2)}`);
    assert.ok(onTint >= 4.5, `${name}-ink no fundo colorido: ${onTint.toFixed(2)}`);
  }
});

test('visual: tamanho de letra só o do tokens.css (7 tamanhos, o menor com 12 px)', () => {
  const sizes = [...read('css/tokens.css').matchAll(/--t-\w+:\s*([\d.]+)rem/g)].map((m) => Number(m[1]) * 16);
  assert.equal(sizes.length, 7);
  assert.ok(Math.min(...sizes) >= 12);
  for (const [, value] of read('css/ui.css').matchAll(/font(?:-size)?:\s*([^;]+);/g)) assert.match(value, /var\(--t-|inherit/);
});
