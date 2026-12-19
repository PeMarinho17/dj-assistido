import test from 'node:test';
import assert from 'node:assert/strict';
import { detectTempo } from '../js/bpm-detect.js';
import { computeWaveform } from '../js/waveform-data.js';
import { createBeatgrid } from '../js/beatgrid.js';
import { analyzeFeatures } from '../js/track-features.js';
import { synthSongTrack, synthTrack, noiseTrack } from './synth.mjs';

function analyze(buffer) {
  const grid = createBeatgrid(detectTempo(buffer), computeWaveform(buffer), buffer.duration);
  return { grid, features: analyzeFeatures(buffer, grid) };
}

for (const [bpm, pickupBeats] of [[128, 0], [124, 4], [140, 0], [130, 8]]) {
  test(`drop, entrada e saída: ${bpm} BPM, ${pickupBeats} tempos antes`, () => {
    const { features } = analyze(synthSongTrack(bpm, { pickupBeats }));
    const beat = 60 / bpm;
    const at = (beats) => (pickupBeats + beats) * beat;
    console.log(`   ${bpm}/${pickupBeats}: drop ${features.dropTime?.toFixed(2)} (esperado ${at(64).toFixed(2)}), `
      + `entrada ${features.mixInTime.toFixed(2)}, saída ${features.mixOutTime.toFixed(2)} (esperado ${at(192).toFixed(2)}), energia ${features.energy}`);
    assert.ok(Math.abs(features.dropTime - at(64)) < 0.05, 'drop no começo do 1º drop');
    assert.ok(Math.abs(features.mixOutTime - at(192)) < 0.05, 'saída no começo do outro');
    assert.ok(features.mixInTime < at(16), 'entrada na intro');
  });
}

test('energia: mais cheia e mais rápida = maior', () => {
  const calm = analyze(synthSongTrack(110, { sections: ['intro', 'break', 'intro', 'break'] })).features.energy;
  const hot = analyze(synthSongTrack(140, { sections: ['drop', 'drop', 'drop', 'drop'] })).features.energy;
  console.log(`   calma ${calm}, pesada ${hot}`);
  assert.ok(hot > calm);
  assert.ok(calm >= 1 && hot <= 10);
});

test('sem grade (ruído): não inventa drop', () => {
  const features = analyzeFeatures(noiseTrack(30), null);
  assert.equal(features.dropTime, null);
  assert.ok(features.energy >= 1 && features.energy <= 10);
});

test('loop sem partes: não inventa drop', () => {
  const { features } = analyze(synthTrack('house', 128, 60));
  console.log(`   loop: drop ${features.dropTime}`);
  assert.equal(features.dropTime, null);
});
