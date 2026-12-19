// Encaixe na hora da mistura: "ouve" as duas músicas no trecho em que vão
// tocar juntas e acerta a entrada da nova, como o DJ faz no fone.
//
// Por que precisa: duas grades certas ainda podem diferir por alguns
// milissegundos (cada música tem o ataque num ponto um pouco diferente).
// Acima de ~20 ms o ouvido percebe o bumbo "dobrado" (flam).
//
// Como: mede os ataques (subidas de volume) de cada uma, na hora do relógio
// em que vão soar, e procura o atraso (até 1/16 de batida) que mais faz os
// ataques coincidirem: o ajuste fino de alguns milissegundos.
// Grade meia batida fora (no chimbal) é corrigida antes, na análise da
// música inteira (beat-phase.js): no trecho curto da mistura (às vezes a intro)
// dá para errar essa decisão.
//
// Sem tela e sem áudio ao vivo: só contas em cima do AudioBuffer (testável no Node).

const HOP_SECONDS = 0.006;     // resolução: ~6 ms
const FINE = 1 / 16;           // ajuste fino: até 1/16 de batida para cada lado
const FINE_WINS = 1.05;        // ajuste fino precisa encaixar 5% melhor
const MAX_SECONDS = 30;        // não precisa ouvir mais que isso

// a / b: { buffer, start (s da música), rate }. seconds e beatSeconds: no relógio.
// Retorna { shift, kind }: shift > 0 = a nova está ATRASADA (começar shift s adiante).
export function alignShift(a, b, seconds, beatSeconds) {
  const length = Math.floor(Math.min(seconds, MAX_SECONDS) / HOP_SECONDS);
  const envA = attackEnvelope(a, length);
  const envB = attackEnvelope(b, length);
  const beat = beatSeconds / HOP_SECONDS;
  const fine = Math.max(1, Math.round(beat * FINE));

  const best = (center) => {
    let lag = center;
    let score = correlate(envA, envB, center);
    for (let l = center - fine; l <= center + fine; l++) {
      const s = correlate(envA, envB, l);
      if (s > score) { score = s; lag = l; }
    }
    return { lag, score };
  };

  const zero = correlate(envA, envB, 0);
  const near = best(0);
  if (near.lag !== 0 && near.score > FINE_WINS * Math.max(zero, 1e-12)) {
    return { shift: near.lag * HOP_SECONDS, kind: 'fino' };
  }
  return { shift: 0, kind: 'ok' };
}

// Ataques no relógio: em cada janela de HOP_SECONDS, quanto o som SOBE.
// Soma dois sinais: o grave (bumbo/808, em energia linear: o que é forte pesa
// mais) e o som todo (em log: pega também caixa e palmas). O grave manda mais,
// porque o DJ alinha pelo bumbo, não pelo chimbal.
const BASS_HZ = 150;
export function attackEnvelope({ buffer, start, rate }, length) {
  const left = buffer.getChannelData(0);
  const right = buffer.numberOfChannels > 1 ? buffer.getChannelData(1) : left;
  const sr = buffer.sampleRate;
  const step = HOP_SECONDS * rate * sr;
  const alpha = 1 - Math.exp(-2 * Math.PI * BASS_HZ * rate / sr);
  const full = new Float32Array(length);
  const low = new Float32Array(length);
  let lp1 = 0;
  let lp2 = 0;
  let prevFull = null;
  let prevLow = 0;
  for (let frame = 0; frame < length; frame++) {
    const from = Math.floor(start * sr + frame * step);
    const to = Math.floor(from + step);
    let energy = 0;
    let bass = 0;
    for (let i = Math.max(0, from); i < Math.min(to, left.length); i++) {
      const x = (left[i] + right[i]) / 2;
      lp1 += alpha * (x - lp1);
      lp2 += alpha * (lp1 - lp2);
      energy += x * x;
      bass += lp2 * lp2;
    }
    const level = Math.log(1e-9 + energy);
    full[frame] = prevFull === null ? 0 : Math.max(0, level - prevFull);
    low[frame] = frame === 0 ? 0 : Math.max(0, bass - prevLow);
    prevFull = level;
    prevLow = bass;
  }
  normalize(low);
  normalize(full);
  for (let i = 0; i < length; i++) low[i] = 2 * low[i] + full[i];
  return low;
}

// Divide pela média: assim grave e som todo ficam na mesma escala.
function normalize(values) {
  let sum = 0;
  for (const v of values) sum += v;
  const mean = sum / Math.max(1, values.length) || 1;
  for (let i = 0; i < values.length; i++) values[i] /= mean;
}

// Quanto os ataques coincidem com b atrasado "lag" janelas.
function correlate(envA, envB, lag) {
  let sum = 0;
  for (let i = Math.max(0, -lag); i < envA.length && i + lag < envB.length; i++) sum += envA[i] * envB[i + lag];
  return sum;
}

// --- Atalhos para quem usa (Auto DJ e botão Transição automática) ---

// Auto DJ: só nas misturas (nos cortes as duas não tocam juntas).
// Devolve o plano com a entrada da nova corrigida (e .align com o que mudou).
export function alignPlan(plan, from, to) {
  if (plan.kind !== 'mix' || plan.style === 'fade' || !from.buffer || !to.buffer) return plan;
  const fromAt = plan.musicStart + (plan.toStartTime - plan.startTime) * from.rate;
  const align = alignShift(
    { buffer: from.buffer, start: fromAt, rate: from.rate },
    { buffer: to.buffer, start: plan.toOffset, rate: plan.toRate },
    plan.endTime - plan.toStartTime,
    plan.beatClock,
  );
  return { ...plan, toOffset: shifted(plan.toOffset, align.shift * plan.toRate, to), align };
}

// Botão Transição automática: timing vem de planEntry (phrase-timing.js).
export function alignEntry(from, to, timing, now) {
  if (!timing.onPhrase || !from.buffer || !to.buffer || !from.grid) return { ...timing, align: null };
  const fromAt = from.position + (timing.startTime - now) * from.rate;
  const align = alignShift(
    { buffer: from.buffer, start: fromAt, rate: from.rate },
    { buffer: to.buffer, start: timing.toOffset, rate: to.rate },
    timing.duration,
    from.grid.period / from.rate,
  );
  return { ...timing, toOffset: shifted(timing.toOffset, align.shift * to.rate, to), align };
}

// Não deixa a entrada cair antes do começo da música (pula uma batida dela).
function shifted(offset, delta, to) {
  const result = offset + delta;
  if (result >= 0) return result;
  return result + (to.grid ? to.grid.period : -result);
}

// Frase curta para mostrar ao DJ (vazia se nada mudou).
export function alignText(align) {
  if (!align || align.kind === 'ok') return '';
  return `Encaixe fino das batidas: ${Math.round(Math.abs(align.shift) * 1000)} ms.`;
}
