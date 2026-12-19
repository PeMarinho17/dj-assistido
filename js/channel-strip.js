// Um "canal" do mixer: EQ de 3 bandas + filtro. Fica entre a música e o volume.
//
//   entrada → Grave → Médio → Agudo → Passa-baixas → Passa-altas → saída
//
// - EQ: BiquadFilter com ganho em dB. −26 dB ≈ "matar" a banda (kill); +6 dB no máximo.
//     Grave: lowshelf (mexe em tudo abaixo de ~200 Hz)
//     Médio: peaking (um "morro" em volta de 1 kHz)
//     Agudo: highshelf (tudo acima de ~2,5 kHz)
// - Filtro de um botão só (como nos mixers de DJ): −1 = abafado (passa-baixas
//   em 200 Hz), 0 = desligado, +1 = fininho (passa-altas em 5 kHz).
//   Os dois filtros ficam sempre ligados; "desligado" = frequência tão extrema
//   que não afeta nada.

import { smoothSetParam } from './audio-params.js';

export const KILL_DB = -26;
export const MAX_BOOST_DB = 6;
const NEUTRAL_LOWPASS_HZ = 20000;
const NEUTRAL_HIGHPASS_HZ = 10;
const FILTER_DEAD_ZONE = 0.03;   // perto do meio conta como desligado
const FILTER_Q = 1;              // um pouco de ressonância, som "de DJ"
const SWEEP_MIN_HZ = 40;

export const BANDS = ['low', 'mid', 'high'];

// Slider do EQ (−1 a 1) → dB. Meio = 0 dB; esquerda vai até o kill, direita até +6.
export function eqDbFromSlider(x) {
  return x < 0 ? x * -KILL_DB : x * MAX_BOOST_DB;
}

export function sliderFromEqDb(db) {
  return db < 0 ? db / -KILL_DB : db / MAX_BOOST_DB;
}

// Posição do filtro (−1 a 1) → frequências dos dois filtros.
// Escala exponencial porque o ouvido percebe frequência em "oitavas".
export function filterFrequencies(x) {
  if (x < -FILTER_DEAD_ZONE) {
    return { lowpassHz: NEUTRAL_LOWPASS_HZ * (200 / NEUTRAL_LOWPASS_HZ) ** -x, highpassHz: NEUTRAL_HIGHPASS_HZ };
  }
  if (x > FILTER_DEAD_ZONE) {
    return { lowpassHz: NEUTRAL_LOWPASS_HZ, highpassHz: 20 * (5000 / 20) ** x };
  }
  return { lowpassHz: NEUTRAL_LOWPASS_HZ, highpassHz: NEUTRAL_HIGHPASS_HZ };
}

export class ChannelStrip {
  constructor(ctx) {
    this.ctx = ctx;
    this.bands = {
      low: makeFilter(ctx, 'lowshelf', 200),
      mid: makeFilter(ctx, 'peaking', 1000, 0.7),
      high: makeFilter(ctx, 'highshelf', 2500),
    };
    this.lowpass = makeFilter(ctx, 'lowpass', NEUTRAL_LOWPASS_HZ, FILTER_Q);
    this.highpass = makeFilter(ctx, 'highpass', NEUTRAL_HIGHPASS_HZ, FILTER_Q);

    const chain = [this.bands.low, this.bands.mid, this.bands.high, this.lowpass, this.highpass];
    for (let i = 0; i < chain.length - 1; i++) chain[i].connect(chain[i + 1]);
    this.input = chain[0];
    this.output = chain[chain.length - 1];

    // Valores "oficiais" (o que a tela mostra). Durante a automação o som pode
    // estar diferente; a transição atualiza isto quando termina ou é cancelada.
    this.state = { low: 0, mid: 0, high: 0, filter: 0 };
  }

  setEq(band, db) {
    this.state[band] = db;
    smoothSetParam(this.bands[band].gain, db, this.ctx);
  }

  setFilter(x) {
    this.state.filter = x;
    const { lowpassHz, highpassHz } = filterFrequencies(x);
    smoothSetParam(this.lowpass.frequency, lowpassHz, this.ctx);
    smoothSetParam(this.highpass.frequency, highpassHz, this.ctx);
  }

  // --- Automação (usada pela transição) ---

  // Muda o EQ num instante exato, com uma rampa curtinha (evita clique).
  scheduleEq(band, fromDb, toDb, time, rampSeconds) {
    const gain = this.bands[band].gain;
    gain.setValueAtTime(fromDb, time);
    gain.linearRampToValueAtTime(toDb, time + rampSeconds);
  }

  // Varre o filtro passa-altas de uma posição a outra entre dois instantes.
  scheduleFilterSweep(fromX, toX, startTime, endTime) {
    // Abaixo de ~40 Hz o passa-altas não faz diferença audível: começa dali.
    const from = Math.max(SWEEP_MIN_HZ, filterFrequencies(fromX).highpassHz);
    const to = filterFrequencies(toX).highpassHz;
    this.highpass.frequency.setValueAtTime(from, startTime);
    this.highpass.frequency.exponentialRampToValueAtTime(to, endTime);
  }

  // Apaga toda automação pendente (a partir de agora).
  cancelAutomation() {
    const now = this.ctx.currentTime;
    for (const band of BANDS) this.bands[band].gain.cancelScheduledValues(now);
    this.lowpass.frequency.cancelScheduledValues(now);
    this.highpass.frequency.cancelScheduledValues(now);
  }

  // Aplica um estado completo (com suavização).
  apply(state) {
    for (const band of BANDS) this.setEq(band, state[band]);
    this.setFilter(state.filter);
  }
}

function makeFilter(ctx, type, frequency, Q) {
  const filter = ctx.createBiquadFilter();
  filter.type = type;
  filter.frequency.value = frequency;
  if (Q !== undefined) filter.Q.value = Q;
  return filter;
}
