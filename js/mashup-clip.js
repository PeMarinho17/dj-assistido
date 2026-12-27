// A convidada do mashup: abre a música, guarda só o PEDAÇO que vai tocar e solta o
// resto. Uma música aberta ocupa ~100 MB; o pedaço, uns 10.

import { Analyzer } from './analyzer.js';
import { createBeatgrid } from './beatgrid.js';
import { decode } from './deck.js';
import { detectSections, lowLevelsFrom } from './track-sections.js';
import { voiceRegions } from './voice-regions.js';

const analyzer = new Analyzer();
const facts = new Map();   // id → { bpm, grid, sections, regions, duration }: a conta se faz uma vez

// loaded: o deck que já está com esta música aberta (a próxima do Auto DJ), se houver.
// fixedGrid: a grade que você corrigiu na mão, se houver.
export async function openSong(entry, ctx, { loaded = null, fixedGrid = null } = {}) {
  const buffer = loaded?.buffer ?? await decode(ctx, await entry.file.arrayBuffer());
  if (!facts.has(entry.id)) {
    const { waveform, tempo } = await analyzer.run('deck', buffer);
    const chances = loaded?.voice?.chances ?? await analyzer.run('voice', buffer, { onlyWorker: true });
    let grid = createBeatgrid(tempo, waveform, buffer.duration);
    if (grid && fixedGrid) grid = { ...grid, ...fixedGrid, period: 60 / fixedGrid.bpm };
    facts.set(entry.id, {
      grid, bpm: grid?.bpm ?? null, duration: buffer.duration, regions: voiceRegions(chances),
      sections: detectSections(grid, buffer.duration, lowLevelsFrom(waveform)),
    });
  }
  return { ...facts.get(entry.id), buffer };
}

// Copia de from a to (segundos) para um AudioBuffer pequeno.
export function cutClip(ctx, buffer, from, to) {
  const { sampleRate, numberOfChannels } = buffer;
  const first = Math.max(0, Math.round(from * sampleRate));
  const last = Math.min(buffer.length, Math.round(to * sampleRate));
  const clip = ctx.createBuffer(numberOfChannels, last - first, sampleRate);
  for (let c = 0; c < numberOfChannels; c++) clip.getChannelData(c).set(buffer.getChannelData(c).subarray(first, last));
  return { buffer: clip, offset: first / sampleRate };
}
