// Roda as contas do analysis-jobs.js fora da linha da tela: enquanto uma música
// é analisada, os botões, as waveforms e o Auto DJ seguem sem travar.
// Quem manda os pedidos é o analyzer.js.

import { JOBS } from './analysis-jobs.js';

self.onmessage = async ({ data }) => {
  const { id, job, audio } = data;
  try {
    self.postMessage({ id, result: await JOBS[job](asBuffer(audio)) });
  } catch (error) {
    self.postMessage({ id, error: String(error?.message ?? error) });
  }
};

// AudioBuffer não existe no Worker: este objeto tem o que as contas usam.
function asBuffer({ sampleRate, length, channels }) {
  return {
    sampleRate,
    length,
    duration: length / sampleRate,
    numberOfChannels: channels.length,
    getChannelData: (channel) => channels[channel],
  };
}

self.postMessage({ ready: true });
