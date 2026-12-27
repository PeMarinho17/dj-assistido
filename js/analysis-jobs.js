// As contas pesadas sobre o áudio. Aqui não se mexe na tela nem no som: por isso
// rodam tanto no Worker (analysis-worker.js) quanto na página (o plano B).

import { detectTempo } from './bpm-detect.js';
import { measureLoudness } from './loudness.js';
import { songPrint } from './song-print.js';
import { summarize } from './track-analyzer.js';
import { detectVoice } from './voice-detect.js';
import { computeWaveform } from './waveform-data.js';

export const JOBS = {
  // Biblioteca: o resumo pequeno da música (BPM, tom, energia, drop…).
  summary: summarize,

  // Biblioteca: só a digital do som (músicas analisadas por uma versão antiga).
  print: songPrint,

  // Deck: o que ele precisa para desenhar, igualar o volume e sincronizar.
  async deck(buffer) {
    return { waveform: computeWaveform(buffer), loudnessDb: measureLoudness(buffer), tempo: tempoOf(buffer) };
  },

  // Deck, logo depois: onde tem voz. É a conta mais demorada, por isso vem separada.
  voice: detectVoice,
};

function tempoOf(buffer) {
  try {
    return detectTempo(buffer);
  } catch (error) {
    console.warn('Falha ao detectar BPM', error); // a música toca mesmo assim
    return null;
  }
}
