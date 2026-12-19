// Analisa um arquivo de música e devolve só um RESUMO pequeno.
// O áudio decodificado (~100 MB por música) é jogado fora no fim: assim dá
// para analisar dezenas de músicas no iPad sem estourar a memória.

import { createBeatgrid } from './beatgrid.js';
import { detectTempo } from './bpm-detect.js';
import { detectKey } from './key-detect.js';
import { analyzeFeatures } from './track-features.js';
import { computeWaveform } from './waveform-data.js';

// Mudou o jeito de analisar? Suba o número: o cache antigo é ignorado.
export const ANALYSIS_VERSION = 2; // 2: grade no bumbo + saída/drop revisados

export async function analyzeFile(file, ctx) {
  const data = await file.arrayBuffer();
  const buffer = await decode(ctx, data);
  // Pausas curtas entre os passos: a tela (e os decks) não travam.
  await breathe();
  const tempo = detectTempo(buffer);
  await breathe();
  const grid = createBeatgrid(tempo, computeWaveform(buffer), buffer.duration);
  await breathe();
  const key = detectKey(buffer);
  await breathe();
  const features = analyzeFeatures(buffer, grid);

  return {
    version: ANALYSIS_VERSION,
    duration: buffer.duration,
    bpm: tempo ? tempo.bpm : null,
    bpmConfidence: tempo ? tempo.confidenceLabel : 'baixa',
    key,
    energy: features.energy,
    dropTime: features.dropTime,
    mixInTime: features.mixInTime,
    mixOutTime: features.mixOutTime,
  };
}

function decode(ctx, arrayBuffer) {
  return new Promise((resolve, reject) => {
    ctx.decodeAudioData(arrayBuffer, resolve, reject);
  });
}

function breathe() {
  return new Promise((resolve) => setTimeout(resolve, 15));
}
