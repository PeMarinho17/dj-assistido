// Toca a música e a voz separada dela JUNTAS, amostra por amostra, como se
// fossem uma fonte só (mesma velocidade, mesmo loop, mesmo começo e fim).
// Com as duas em pé, trocar "música / só voz / só base" é só mexer em dois volumes:
//
//   música: música 1, voz 0  ·  só voz: música 0, voz 1  ·  só base: música 1, voz −1

const RATE_ACTIONS = ['setValueAtTime', 'linearRampToValueAtTime', 'exponentialRampToValueAtTime',
  'setTargetAtTime', 'setValueCurveAtTime', 'cancelScheduledValues'];
const VOICE_BOOST = 1.3;   // sozinha, a voz fica mais baixa que a música inteira

export const STEM_LEVELS = { full: [1, 0], voice: [0, VOICE_BOOST], base: [1, -1] };

// Sem a voz pronta, devolve a fonte comum do navegador.
export function createStemSource(ctx, buffer, voice, fullGain, voiceGain) {
  const main = ctx.createBufferSource();
  main.buffer = buffer;
  main.connect(fullGain);
  if (!voice) return main;
  const twin = ctx.createBufferSource();
  twin.buffer = voice;
  twin.connect(voiceGain);
  const both = [main, twin];

  const playbackRate = {
    get value() { return main.playbackRate.value; },
    set value(rate) { for (const s of both) s.playbackRate.value = rate; },
  };
  for (const name of RATE_ACTIONS) playbackRate[name] = (...args) => { for (const s of both) s.playbackRate[name](...args); return playbackRate; };

  const source = {
    playbackRate,
    start: (...args) => { for (const s of both) s.start(...args); },
    stop: (...args) => { for (const s of both) s.stop(...args); },
    disconnect: () => { for (const s of both) s.disconnect(); },
    get onended() { return main.onended; },
    set onended(action) { main.onended = action; },
  };
  for (const name of ['loop', 'loopStart', 'loopEnd']) {
    Object.defineProperty(source, name, { get: () => main[name], set: (value) => { for (const s of both) s[name] = value; } });
  }
  return source;
}
