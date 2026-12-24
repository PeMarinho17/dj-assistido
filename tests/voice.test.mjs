// Voz: a rede (js/voice-detect.js), os trechos e o que o planejador faz com eles.
import test from 'node:test';
import assert from 'node:assert/strict';
import { detectVoice } from '../js/voice-detect.js';
import { singsNow, voiceRegions } from '../js/voice-regions.js';
import { rehearse, voicesTogether } from '../js/rehearsal.js';
import { planStyled } from '../js/transition-planner.js';
import { voiceWords } from '../js/auto-dj-words.js';

const RATE = 44100;
const asBuffer = (data) => ({ sampleRate: RATE, length: data.length, duration: data.length / RATE, numberOfChannels: 1, getChannelData: () => data });

// Batida de computador; "sing" põe uma voz de mentira (nota que treme e desliza,
// com as ressonâncias da boca mudando a cada sílaba) entre from e to segundos.
function beatWith(seconds, sing) {
  const out = new Float32Array(seconds * RATE);
  let noise = 1;
  let phase = 0;
  for (let i = 0; i < out.length; i++) {
    const t = i / RATE;
    const beat = t % 0.5;
    noise = (noise * 16807) % 2147483647;
    out[i] = 0.5 * Math.sin(2 * Math.PI * (50 * beat + 4 * (1 - Math.exp(-beat * 30)))) * Math.exp(-beat * 9)
      + 0.1 * (noise / 1073741824 - 1) * Math.exp(-((t + 0.25) % 0.5) * 40);
    if (!sing || t < sing.from || t > sing.to) continue;
    const syllable = Math.floor(t / 0.28);
    const inside = (t % 0.28) / 0.28;
    const note = 220 * 2 ** ([0, 3, 5, 3, 7, 5, 2, 0][syllable % 8] / 12);
    phase += (2 * Math.PI * note * (1 + 0.012 * Math.sin(2 * Math.PI * 5.5 * t) - 0.06 * Math.exp(-inside * 12))) / RATE;
    const [f1, f2] = [[730, 1090], [270, 2290], [570, 840], [530, 1840], [300, 870]][syllable % 5];
    let voice = 0;
    for (let k = 1; k <= 18; k++) {
      const hz = k * note;
      const mouth = Math.exp(-(((hz - f1) / 130) ** 2)) + 0.6 * Math.exp(-(((hz - f2) / 180) ** 2)) + 0.25 * Math.exp(-(((hz - 2900) / 300) ** 2));
      voice += (mouth + 0.02) * Math.sin(k * phase);
    }
    out[i] += 0.35 * voice * Math.min(1, inside * 12, (1 - inside) * 6);
  }
  return out;
}

test('voz: não vê voz na batida pura e acha a parte cantada', () => {
  const dry = detectVoice(asBuffer(beatWith(24)));
  assert.equal(dry.length, 47);
  assert.ok(voiceRegions(dry).length === 0, `achou ${JSON.stringify(voiceRegions(dry))}`);
  const sung = detectVoice(asBuffer(beatWith(24, { from: 8, to: 16 })));
  const mean = (from, to) => sung.slice(from * 2, to * 2).reduce((a, v) => a + v, 0) / ((to - from) * 2);
  assert.ok(mean(9, 15) > 0.6, `cantando ${mean(9, 15).toFixed(2)}`);
  assert.ok(mean(1, 7) < 0.4 && mean(17, 23) < 0.4, `sem cantar ${mean(1, 7).toFixed(2)} e ${mean(17, 23).toFixed(2)}`);
});

test('voz: arquivo curtinho ou mudo não quebra', () => {
  assert.equal(detectVoice(asBuffer(new Float32Array(1000))).length, 0);
  assert.ok(detectVoice(asBuffer(new Float32Array(RATE * 5))).every(Number.isFinite));
});

test('voz: junta respiros curtos e ignora estalos', () => {
  const chances = [0, 0.9, 0.9, 0.2, 0.9, 0.9, 0, 0, 0, 0.9, 0, 0, 0];
  assert.deepEqual(voiceRegions(chances), [{ start: 0.5, end: 3 }]);
  const voice = { regions: voiceRegions(chances) };
  assert.equal(singsNow(voice, 1), true);
  assert.equal(singsNow(voice, 3), false);
  assert.equal(singsNow(null, 1), false);
});

// 120 BPM, frases de 8 s, sempre cheias. voice = trechos com voz.
function song(phrases, regions) {
  const duration = phrases * 8;
  const fill = (k) => new Float32Array(duration * 100).fill(k);
  return {
    grid: { bpm: 120, period: 0.5, firstBeat: 0, phraseOffset: 0 }, duration, rate: 1, position: 0, bpm: 120, currentBpm: 120, trimDb: 0,
    voice: regions ? { regions } : null,
    waveform: { binsPerSecond: 100, bands: { low: fill(0.5), mid: fill(0.3), high: fill(0.1) } },
  };
}
const mix = { style: 'bassSwap', anchor: 0, swapBeat: 16, lengthBeats: 24, dropLanding: true, outPoint: 32, toOffset: 0 };

test('ensaio: duas vozes juntas pesam mais que voz com batida', () => {
  const both = rehearse(song(8, [{ start: 0, end: 64 }]), song(8, [{ start: 0, end: 64 }]), mix);
  const one = rehearse(song(8, [{ start: 0, end: 64 }]), song(8, []), mix);
  assert.ok(both < one * 0.8, `duas vozes ${both}, uma ${one}`);
  assert.equal(voicesTogether(song(8), song(8, []), mix), null);
  assert.equal(voicesTogether(song(8, [{ start: 0, end: 64 }]), song(8, []), mix), 0);
});

test('ensaio: a voz pode chegar depois da primeira conta', () => {
  const from = song(8);
  const to = song(8);
  const before = rehearse(from, to, mix);
  from.voice = { regions: [{ start: 0, end: 64 }] };
  to.voice = { regions: [{ start: 0, end: 64 }] };
  assert.notEqual(rehearse(from, to, mix), before);
});

test('planejador: a nova entra onde a que sai já parou de cantar', () => {
  const from = song(20, [{ start: 0, end: 128 }]);
  const to = song(20, [{ start: 0, end: 160 }]);
  const plan = planStyled(from, to, { mixOutTime: 120, energy: 6 }, { dropTime: null, energy: 6 }, 0, { keyLabel: 'mesmo tom' });
  assert.ok(plan.musicStart >= 128, `entrou aos ${plan.musicStart}`);
  assert.equal(plan.voices, 0);
  assert.equal(voiceWords(plan), 'Sem duas vozes brigando.');
  assert.equal(voiceWords({ voices: null }), '');
});
