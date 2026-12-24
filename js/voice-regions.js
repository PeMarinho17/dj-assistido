// Das chances de voz (voice-detect.js) aos TRECHOS com voz que o app usa.

const STEP = 0.5;       // segundos: cada chance vale meio segundo
const SURE = 0.5;       // chance a partir da qual contamos como voz
const MIN_VOICE = 2;    // "voz" mais curta que 1 s (2 passos) é engano
const MIN_GAP = 2;      // respiro mais curto que 1 s não separa a voz

// Trechos com voz: [{ start, end }] em segundos.
export function voiceRegions(chances) {
  const regions = [];
  for (let i = 0; i < (chances?.length ?? 0); i++) {
    if (chances[i] <= SURE) continue;
    const last = regions.at(-1);
    if (last && i - last.to < MIN_GAP) last.to = i + 1;
    else regions.push({ from: i, to: i + 1 });
  }
  return regions
    .filter((region) => region.to - region.from >= MIN_VOICE)
    .map((region) => ({ start: region.from * STEP, end: region.to * STEP }));
}

// A música está cantando neste instante?
export function singsNow(voice, time) {
  return Boolean(voice?.regions.some((region) => time >= region.start && time < region.end));
}
