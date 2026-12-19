// Auto-ganho: deixa todas as músicas com o volume parecido.
//
// Cada música vem masterizada de um jeito: um funk pode estar muito mais alto
// que um house antigo. Sem correção, a troca de música dá um "pulo" de volume.
//
// Como medimos: pegamos o volume (RMS) em janelas de 0,4 s e fazemos a média
// das 40% mais altas. Assim intro e break (partes calmas) não puxam a conta
// para baixo: vale o volume do "corpo" da música.
// Depois: ganho = alvo − volume medido (limitado a −9 … +6 dB).
// O limitador do master segura os picos se o ganho positivo exagerar.

const WINDOW_SECONDS = 0.4;
const LOUD_SHARE = 0.4;
export const TARGET_DB = -14;
const MIN_TRIM_DB = -9;
const MAX_TRIM_DB = 6;

// Volume do "corpo" da música em dBFS (0 = máximo digital).
export function measureLoudnessDb(waveform) {
  const { rms, binsPerSecond, level } = waveform;
  if (!rms?.length || !level) return null;
  const binsPerWindow = Math.max(1, Math.round(WINDOW_SECONDS * binsPerSecond));
  const windows = [];
  for (let start = 0; start + binsPerWindow <= rms.length; start += binsPerWindow) {
    let sum = 0;
    for (let bin = start; bin < start + binsPerWindow; bin++) {
      const value = rms[bin] * level; // volta para a escala real
      sum += value * value;
    }
    windows.push(sum / binsPerWindow);
  }
  if (!windows.length) return null;
  windows.sort((a, b) => b - a);
  const loud = windows.slice(0, Math.max(1, Math.round(windows.length * LOUD_SHARE)));
  const meanSquare = loud.reduce((a, b) => a + b, 0) / loud.length;
  return meanSquare > 0 ? 10 * Math.log10(meanSquare) : null;
}

export function autoTrimDb(loudnessDb) {
  if (loudnessDb === null || !Number.isFinite(loudnessDb)) return 0;
  return Math.min(MAX_TRIM_DB, Math.max(MIN_TRIM_DB, TARGET_DB - loudnessDb));
}
