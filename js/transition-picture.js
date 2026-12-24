// Desenho da transição: o volume de cada música, do começo ao fim da troca.
// Não é enfeite: as curvas saem da mesma receita que o áudio usa
// (transition-styles.js). O risco branco anda junto com o som.

import { equalPowerGains } from './crossfader.js';
import { STYLES } from './transition-styles.js';

const STEPS = 96;
const FLAT = { low: 0, mid: 0, high: 0, filter: 0 };

// [{ from, to }] de 0 a 1, em STEPS + 1 pontos ao longo da transição.
export function loudness(plan) {
  const points = [];
  for (let i = 0; i <= STEPS; i++) {
    const state = STYLES[plan.style].state((plan.lengthBeats * i) / STEPS, plan, FLAT);
    const gains = equalPowerGains(state.xf);
    points.push(state.level ? { from: state.level.from, to: state.level.to } : { from: gains.a, to: gains.b });
  }
  return points;
}

export function createTransitionPicture(root) {
  const canvas = root.querySelector('canvas');
  const head = root.querySelector('.mix-picture-head');
  const ctx = canvas.getContext('2d');
  let shown = '';

  // colors: { from, to } (cor de cada deck); progress: 0 a 1, ou null se ainda não começou
  function render(plan, colors, progress) {
    root.hidden = !plan;
    if (!plan) { shown = ''; return; }
    head.hidden = progress == null;
    if (progress != null) head.style.left = `${100 * Math.min(1, Math.max(0, progress))}%`;
    const width = canvas.clientWidth;
    const height = canvas.clientHeight;
    const key = [plan.style, plan.lengthBeats, plan.swapBeat, plan.clash, colors.from, width, height].join('|');
    if (!width || key === shown) return;
    shown = key;
    const scale = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = Math.round(width * scale);
    canvas.height = Math.round(height * scale);
    ctx.scale(scale, scale);
    const points = loudness(plan);
    ctx.globalCompositeOperation = 'lighter';
    for (const side of ['from', 'to']) {
      ctx.fillStyle = colors[side];
      ctx.globalAlpha = 0.62;
      ctx.beginPath();
      ctx.moveTo(0, height);
      points.forEach((p, i) => ctx.lineTo((width * i) / STEPS, height - p[side] * (height - 2)));
      ctx.lineTo(width, height);
      ctx.fill();
    }
  }
  return { render };
}
