// Crossfader com curva "equal-power" (potência constante).
//
// Com uma curva linear (A = 1 - x, B = x), no meio os dois ficam em 0,5 e o
// volume percebido cai (~ -3 dB): parece que a música "some" no meio da mixagem.
// Com seno/cosseno, A² + B² = 1 sempre → a energia total fica constante.
//
// Posição: 0 = só deck A, 1 = só deck B.

import { smoothSetParam } from './audio-params.js';

const CURVE_POINTS = 256;   // resolução da automação durante a transição

export function equalPowerGains(position) {
  const angle = position * Math.PI / 2;
  return { a: Math.cos(angle), b: Math.sin(angle) };
}

// Curvas para usar na mão (as transições automáticas têm as delas):
//   suave: potência constante, para misturar
//   cheia: os dois no máximo no meio, para misturas longas controlando pelo EQ
//   corte: abre quase tudo logo no começo, para cortes rápidos e scratch
export const CURVES = [
  { id: 'smooth', label: 'Suave' },
  { id: 'full', label: 'Cheia' },
  { id: 'cut', label: 'Corte' },
];
const CUT_IN = 0.04;

export function curveGains(curve, position) {
  if (curve === 'full') return { a: Math.min(1, 2 * (1 - position)), b: Math.min(1, 2 * position) };
  if (curve === 'cut') return { a: Math.min(1, (1 - position) / CUT_IN), b: Math.min(1, position / CUT_IN) };
  return equalPowerGains(position);
}

export class Crossfader {
  constructor(ctx, destination) {
    this.ctx = ctx;
    this.inputA = ctx.createGain();
    this.inputB = ctx.createGain();
    this.inputA.connect(destination);
    this.inputB.connect(destination);

    this.curve = 'smooth';
    this.value = 0.5;
    this.ramp = null; // { from, to, startTime, duration } durante uma transição
    this.setPosition(0.5);
  }

  // Posição atual (durante uma rampa, calcula onde ela está agora).
  get position() {
    if (!this.ramp) return this.value;
    const { from, to, startTime, duration, positionAt } = this.ramp;
    const progress = clamp01((this.ctx.currentTime - startTime) / duration);
    if (positionAt) return positionAt(progress);
    return from + (to - from) * progress;
  }

  get isRamping() { return this.ramp !== null; }

  // Movimento manual (slider).
  setPosition(position) {
    this.ramp = null;
    this.value = clamp01(position);
    const { a, b } = curveGains(this.curve, this.value);
    smoothSetParam(this.inputA.gain, a, this.ctx);
    smoothSetParam(this.inputB.gain, b, this.ctx);
  }

  setCurve(id) {
    this.curve = id;
    if (!this.ramp) this.setPosition(this.value);
  }

  // Movimento automático. A curva é agendada direto no motor de áudio
  // (setValueCurveAtTime): fica precisa mesmo se a tela travar ou a aba
  // desacelerar a animação. A interface só "lê" a posição para desenhar.
  // startTime: quando começar (relógio do áudio). Até lá, fica parado.
  rampTo(target, duration, startTime = this.ctx.currentTime) {
    const from = this.position;
    const to = clamp01(target);
    const curveA = new Float32Array(CURVE_POINTS);
    const curveB = new Float32Array(CURVE_POINTS);
    for (let i = 0; i < CURVE_POINTS; i++) {
      const gains = equalPowerGains(from + (to - from) * (i / (CURVE_POINTS - 1)));
      curveA[i] = gains.a;
      curveB[i] = gains.b;
    }

    const now = this.ctx.currentTime;
    this.inputA.gain.cancelScheduledValues(now);
    this.inputB.gain.cancelScheduledValues(now);
    const start = Math.max(now, startTime);
    this.inputA.gain.setValueCurveAtTime(curveA, start, duration);
    this.inputB.gain.setValueCurveAtTime(curveB, start, duration);

    this.ramp = { from, to, startTime: start, duration };
    this.value = to;
  }

  // Movimento automático com qualquer formato (usado pelas técnicas do Auto DJ:
  // corte seco, mistura em etapas…). curveA/curveB = ganhos já calculados;
  // positionAt(progresso 0–1) = posição, só para a tela desenhar o slider.
  playCurve(curveA, curveB, startTime, duration, positionAt) {
    const now = this.ctx.currentTime;
    this.inputA.gain.cancelScheduledValues(now);
    this.inputB.gain.cancelScheduledValues(now);
    const start = Math.max(now, startTime);
    this.inputA.gain.setValueCurveAtTime(curveA, start, duration);
    this.inputB.gain.setValueCurveAtTime(curveB, start, duration);
    const to = positionAt(1);
    this.ramp = { from: positionAt(0), to, startTime: start, duration, positionAt };
    this.value = to;
  }

  // Chamado no fim da rampa: fixa o valor final e libera o controle manual.
  finishRamp() {
    if (this.ramp) this.setPosition(this.ramp.to);
  }

  // Interrompe a rampa no meio e congela o crossfader onde ele está agora.
  // (setPosition apaga a curva agendada no motor de áudio, inclusive uma
  // que ainda nem começou.)
  cancelRamp() {
    if (this.ramp) this.setPosition(this.position);
  }
}

function clamp01(x) {
  return Math.min(1, Math.max(0, x));
}
