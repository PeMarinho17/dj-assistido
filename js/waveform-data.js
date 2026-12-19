// Transforma o áudio decodificado em dados leves para desenhar a waveform.
//
// Uma música de 5 min tem ~13 milhões de amostras: desenhar isso a cada quadro
// seria impossível. Então dividimos a música em "fatias" (bins) de 1/150 s e,
// para cada fatia, guardamos dois números:
//   - peak: o maior volume da fatia (o contorno da onda)
//   - rms:  o volume médio "sentido" (o corpo da onda)
// Isso é feito UMA vez, logo depois de carregar a música.

const DEFAULT_BINS_PER_SECOND = 150;

export function computeWaveform(buffer, binsPerSecond = DEFAULT_BINS_PER_SECOND) {
  const left = buffer.getChannelData(0);
  const right = buffer.numberOfChannels > 1 ? buffer.getChannelData(1) : left;
  const samplesPerBin = Math.max(1, Math.floor(buffer.sampleRate / binsPerSecond));
  const binCount = Math.ceil(buffer.length / samplesPerBin);

  const peaks = new Float32Array(binCount);
  const rms = new Float32Array(binCount);
  let loudest = 0;

  for (let bin = 0; bin < binCount; bin++) {
    const start = bin * samplesPerBin;
    const end = Math.min(start + samplesPerBin, buffer.length);
    let peak = 0;
    let sumOfSquares = 0;
    for (let i = start; i < end; i++) {
      const sample = (left[i] + right[i]) / 2; // mistura estéreo em mono
      const abs = Math.abs(sample);
      if (abs > peak) peak = abs;
      sumOfSquares += sample * sample;
    }
    peaks[bin] = peak;
    rms[bin] = Math.sqrt(sumOfSquares / (end - start));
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
  };
}
