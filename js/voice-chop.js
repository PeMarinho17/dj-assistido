// Picote de voz: escolhe uma sílaba forte da voz separada e a repete no ritmo.
//
// A sílaba é achada no som: um ponto em que a voz ATACA (estava baixa e sobe de
// repente) e continua forte logo depois. Cortar no meio de uma nota soa como defeito.

const HOP_SECONDS = 0.01;
const BEFORE_HOPS = 4;           // compara com os 40 ms anteriores
const PRE_SECONDS = 0.008;       // começa um tiquinho antes, para não comer a consoante
const ATTACK_SECONDS = 0.003;
const RELEASE_SECONDS = 0.012;
const MAX_GAIN = 3;

// Melhor sílaba entre from e to (segundos): { start, level } ou null (silêncio).
// size = quanto dela vai tocar no pedaço mais comprido.
export function pickSyllable(track, from, to, size) {
  const { sampleRate } = track;
  const hop = Math.round(HOP_SECONDS * sampleRate);
  const first = Math.max(0, Math.floor(from * sampleRate));
  const count = Math.floor((Math.min(track.length, to * sampleRate) - first) / hop);
  const sides = Array.from({ length: track.numberOfChannels }, (_, c) => track.getChannelData(c));
  const power = Array.from({ length: Math.max(0, count) }, (_, i) => {
    let sum = 0;
    for (const data of sides) for (let k = first + i * hop, end = k + hop; k < end; k += 2) sum += data[k] ** 2;
    return sum / ((hop / 2) * sides.length);
  });
  const length = Math.max(1, Math.round(size / HOP_SECONDS));
  const mean = (a, b) => { let sum = 0; for (let i = a; i < b; i++) sum += power[i]; return sum / Math.max(1, b - a); };
  let best = null;
  for (let i = BEFORE_HOPS; i + length <= power.length; i++) {
    const body = mean(i, i + length);
    const attack = body / (body + 4 * mean(i - BEFORE_HOPS, i) + 1e-9);   // 1 = saiu do silêncio
    const score = body * attack ** 2;
    if (!best || score > best.score) best = { score, body, start: (first + i * hop) / sampleRate - PRE_SECONDS };
  }
  return best && best.body > 1e-6 ? { start: Math.max(0, best.start), level: Math.sqrt(best.body) } : null;
}

// Agenda os picotes: hits = [começo, tamanho, volume] em batidas. Devolve as fontes.
// clock(b) = instante da batida b; loudness = volume médio da música, para a voz
// picotada soar tão presente quanto ela.
export function scheduleChops(ctx, track, syllable, hits, { clock, rate, loudness, destination }) {
  const gain = Math.min(MAX_GAIN, loudness / syllable.level);
  return hits.map(([beat, size, volume]) => {
    const [start, end] = [clock(beat), clock(beat + size)];
    const edge = ctx.createGain();
    edge.gain.setValueAtTime(0, start);
    edge.gain.linearRampToValueAtTime(gain * volume, start + ATTACK_SECONDS);
    edge.gain.setValueAtTime(gain * volume, end - RELEASE_SECONDS);
    edge.gain.linearRampToValueAtTime(0, end);
    edge.connect(destination);
    const source = ctx.createBufferSource();
    source.buffer = track;
    source.playbackRate.value = rate;
    source.connect(edge);
    source.start(start, syllable.start);
    source.stop(end);
    return source;
  });
}
