// Que batida é essa? Duas famílias pedem viradas diferentes:
//   RETA (house, techno, eletrofunk): bumbo igual em todo tempo. As duas batidas
//     correm juntas por muito tempo e a troca no drop funciona.
//   QUEBRADA (funk, mandelão, trap, sertanejo): o bumbo desenha um ritmo e quem
//     prepara o drop é a voz do MC na intro. Entrar em cima do drop joga essa
//     preparação fora, então a nova entra ANTES e solta o drop sozinha.
//
// Como mede: nos compassos mais cheios, quanto o grave SOBE em cada um dos 16
// passos. Na dúvida diz "quebrada": entrar antes do drop também serve no house.

import { beatTime } from './beatgrid.js';

const STEPS = 16;
const ON_BEAT = 0.75;    // bumbo nos 4 tempos com força parecida…
const OFF_BEAT = 0.5;    // …e pouco grave entre eles
const cache = new WeakMap();   // grade → resposta

export function isSteadyBeat({ grid, waveform, duration }) {
  if (!grid || !waveform?.bands) return true;   // sem como medir: vale o jeito padrão
  if (!cache.has(grid)) cache.set(grid, measure(grid, waveform, duration));
  return cache.get(grid);
}

function measure(grid, waveform, duration) {
  const { low } = waveform.bands;
  const perSecond = waveform.binsPerSecond;
  const reach = Math.max(1, Math.round(0.05 * perSecond));
  const bars = [];
  for (let beat = 0; beatTime(grid, beat + 4) < duration; beat += 4) {
    const rises = [];
    for (let step = 0; step < STEPS; step++) {
      const at = Math.round(beatTime(grid, beat + step / 4) * perSecond);
      let after = 0;
      let before = Infinity;
      for (let d = 0; d <= reach; d++) {
        after = Math.max(after, low[at + d] ?? 0);
        before = Math.min(before, low[at - d] ?? 0);
      }
      rises.push(Math.max(0, after - before));
    }
    bars.push({ rises, total: rises.reduce((sum, v) => sum + v, 0) });
  }
  if (bars.length < 8) return true;
  const body = bars.sort((a, b) => b.total - a.total).slice(0, Math.ceil(bars.length / 2));
  const profile = Array.from({ length: STEPS }, (_, step) => body.reduce((sum, bar) => sum + bar.rises[step], 0));
  const strongest = Math.max(...profile) || 1;
  const on = profile.filter((_, step) => step % 4 === 0);
  const off = profile.filter((_, step) => step % 4 !== 0).sort((a, b) => a - b);
  return Math.min(...on) >= ON_BEAT * strongest && off[Math.floor(off.length / 2)] <= OFF_BEAT * strongest;
}
