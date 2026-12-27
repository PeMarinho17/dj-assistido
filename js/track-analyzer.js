// Analisa um arquivo de música e devolve só um RESUMO pequeno.
// O áudio decodificado (~100 MB por música) é jogado fora no fim: assim dá
// para analisar dezenas de músicas no iPad sem estourar a memória.

import { Analyzer } from './analyzer.js';
import { createBeatgrid } from './beatgrid.js';
import { detectTempo } from './bpm-detect.js';
import { detectKey } from './key-detect.js';
import { measureLoudness } from './loudness.js';
import { songPrint } from './song-print.js';
import { analyzeFeatures } from './track-features.js';
import { detectSections, lowLevelsFrom } from './track-sections.js';
import { computeWaveform } from './waveform-data.js';

// Mudou o jeito de analisar? Suba o número: o cache antigo é ignorado.
export const ANALYSIS_VERSION = 4; // 3: partes, mapa de graves, volume em LUFS e tom do começo/fim

const EDGE_SECONDS = 75;     // tom do começo e do fim: é ali que as músicas se encontram
const EDGE_MIN_DURATION = 200; // música curta: um tom só

export const analyzer = new Analyzer();   // um só para a biblioteca: os decks têm o deles

export async function analyzeFile(file, ctx) {
  const buffer = await decodeFile(file, ctx);
  try {
    return await analyzer.run('summary', buffer, { giveAway: true });
  } catch (error) {
    // O Worker morreu com o áudio dentro: decodifica de novo e tenta outra vez.
    console.warn('Análise falhou, tentando de novo', error);
    return analyzer.run('summary', await decodeFile(file, ctx));
  }
}

// Só a digital, para músicas analisadas antes de ela existir.
export async function printFile(file, ctx) {
  return analyzer.run('print', await decodeFile(file, ctx), { giveAway: true });
}

async function decodeFile(file, ctx) {
  return decode(ctx, await file.arrayBuffer());
}

// O resumo de uma música já decodificada (separado para dar para testar no Node).
export async function summarize(buffer) {
  // Pausas curtas entre os passos: se rodar na página, a tela não trava tanto.
  await breathe();
  const tempo = detectTempo(buffer);
  await breathe();
  const waveform = computeWaveform(buffer);
  const grid = createBeatgrid(tempo, waveform, buffer.duration);
  await breathe();
  const key = detectKey(buffer);
  await breathe();
  const features = analyzeFeatures(buffer, grid);
  await breathe();
  const loudness = measureLoudness(buffer);
  const long = buffer.duration >= EDGE_MIN_DURATION;

  return {
    version: ANALYSIS_VERSION,
    duration: buffer.duration,
    bpm: tempo ? tempo.bpm : null,
    bpmConfidence: tempo ? tempo.confidenceLabel : 'baixa',
    key,
    // Medley ou música que muda de tom: vale o tom do pedaço que vai misturar.
    keyIn: long ? sureKey(detectKey(buffer, 0, EDGE_SECONDS)) : null,
    keyOut: long ? sureKey(detectKey(buffer, buffer.duration - EDGE_SECONDS, buffer.duration)) : null,
    energy: features.energy,
    dropTime: features.dropTime,
    mixInTime: features.mixInTime,
    mixOutTime: features.mixOutTime,
    sections: detectSections(grid, buffer.duration, lowLevelsFrom(waveform)),
    loudness,
    print: songPrint(buffer),
  };
}

const sureKey = (key) => (key && key.confidenceLabel !== 'baixa' ? key : null);

function decode(ctx, arrayBuffer) {
  return new Promise((resolve, reject) => {
    ctx.decodeAudioData(arrayBuffer, resolve, reject);
  });
}

function breathe() {
  return new Promise((resolve) => setTimeout(resolve, 15));
}
