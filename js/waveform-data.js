// Transforma o áudio decodificado em dados leves para desenhar a waveform.
//
// Uma música de 5 min tem ~13 milhões de amostras: desenhar isso a cada quadro
// seria impossível. Então dividimos a música em "fatias" (bins) de 1/150 s e,
// para cada fatia, guardamos dois números:
//   - peak: o maior volume da fatia (o contorno da onda)
//   - rms:  o volume médio "sentido" (o corpo da onda)
// Isso é feito UMA vez, logo depois de carregar a música.
//
// Cores por frequência (etapa 8b): separamos grave / médio / agudo com filtros
// bem simples ("one-pole") e medimos cada um por fatia.
//   vermelho = grave (bumbo, baixo) · verde = médio (voz, synth) · azul = agudo (chimbal)
// Assim dá para VER onde está o bumbo, onde o grave some (break) etc.

const DEFAULT_BINS_PER_SECOND = 150;
const LOW_HZ = 200;
const HIGH_HZ = 2500;

export function computeWaveform(buffer, binsPerSecond = DEFAULT_BINS_PER_SECOND) {
  const left = buffer.getChannelData(0);
  const right = buffer.numberOfChannels > 1 ? buffer.getChannelData(1) : left;
  const samplesPerBin = Math.max(1, Math.floor(buffer.sampleRate / binsPerSecond));
  const binCount = Math.ceil(buffer.length / samplesPerBin);

  const peaks = new Float32Array(binCount);
  const rms = new Float32Array(binCount);
  const bands = { low: new Float32Array(binCount), mid: new Float32Array(binCount), high: new Float32Array(binCount) };
  const lowCoef = onePoleCoef(LOW_HZ, buffer.sampleRate);
  const highCoef = onePoleCoef(HIGH_HZ, buffer.sampleRate);
  let lowState = 0;
  let midState = 0;
  let loudest = 0;

  for (let bin = 0; bin < binCount; bin++) {
    const start = bin * samplesPerBin;
    const end = Math.min(start + samplesPerBin, buffer.length);
    let peak = 0;
    let sumOfSquares = 0;
    let lowSum = 0;
    let midSum = 0;
    let highSum = 0;
    for (let i = start; i < end; i++) {
      const sample = (left[i] + right[i]) / 2; // mistura estéreo em mono
      const abs = Math.abs(sample);
      if (abs > peak) peak = abs;
      sumOfSquares += sample * sample;
      // Filtros passa-baixas de 1 polo: "seguem" o sinal devagar = tiram o agudo.
      lowState += lowCoef * (sample - lowState);
      midState += highCoef * (sample - midState);
      const mid = midState - lowState;
      const high = sample - midState;
      lowSum += lowState * lowState;
      midSum += mid * mid;
      highSum += high * high;
    }
    const count = end - start;
    peaks[bin] = peak;
    rms[bin] = Math.sqrt(sumOfSquares / count);
    bands.low[bin] = Math.sqrt(lowSum / count);
    bands.mid[bin] = Math.sqrt(midSum / count);
    bands.high[bin] = Math.sqrt(highSum / count);
    if (peak > loudest) loudest = peak;
  }

  // Normaliza: músicas mais baixas também ficam com uma onda bem visível.
  if (loudest > 0) {
    for (let bin = 0; bin < binCount; bin++) {
      peaks[bin] /= loudest;
      rms[bin] /= loudest;
    }
  }

  return {
    binsPerSecond: buffer.sampleRate / samplesPerBin, // valor exato (≈150)
    peaks,
    rms,
    level: loudest, // pico real antes de normalizar (o auto-ganho usa)
    low: normalized(bands.low),
    bands,          // grave/médio/agudo sem normalizar (o ensaio da mistura usa)
    colors: binColors(bands),
  };
}

function onePoleCoef(hz, sampleRate) {
  return 1 - Math.exp((-2 * Math.PI * hz) / sampleRate);
}

function normalized(values) {
  let max = 0;
  for (const v of values) if (v > max) max = v;
  return max > 0 ? values.map((v) => v / max) : values;
}

// Uma cor por fatia. Cada faixa é comparada com o máximo DELA na música
// (o agudo tem bem menos energia que o grave; sem isso tudo ficaria vermelho).
export function binColors(bands) {
  const low = normalized(bands.low);
  const mid = normalized(bands.mid);
  const high = normalized(bands.high);
  const colors = new Array(low.length);
  for (let bin = 0; bin < low.length; bin++) {
    colors[bin] = mixColor(low[bin], mid[bin], high[bin]);
  }
  return colors;
}

export function mixColor(low, mid, high) {
  const top = Math.max(low, mid, high, 1e-6);
  // O canal mais forte vai a 100%; um pouco de branco para não ficar escuro.
  const channel = (v) => Math.round(60 + 195 * (v / top) ** 1.5);
  return `rgb(${channel(low)},${channel(mid)},${channel(high)})`;
}
