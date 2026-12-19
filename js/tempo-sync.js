// Matemática da sincronização de BPM (sem tela e sem áudio: testável no Node).
//
// Sincronizar = mudar a velocidade (playbackRate) da música que entra para o
// BPM dela ficar igual ao da que está tocando.
//   rate = BPM alvo / BPM da música     (ex.: 128 / 124 = 1,032 → +3,2%)
//
// Efeito colateral: com playbackRate o TOM muda junto (como acelerar um disco).
//   semitons = 12 × log2(rate)          (+3,2% ≈ +0,55 semitom)
//
// Dobro e metade: um trap lido como 70 contra um house a 140 não precisa tocar
// 2× mais rápido: alinhando uma batida sim e outra não já fica no tempo. Por
// isso "dobramos" ou "cortamos ao meio" o alvo até a mudança ficar a menor possível.

export const BIG_CHANGE = 0.08; // acima de ±8% o tom muda bastante (~1,3 semitom)

export function syncRate(targetBpm, trackBpm) {
  let rate = targetBpm / trackBpm;
  while (rate > Math.SQRT2) rate /= 2;
  while (rate < Math.SQRT1_2) rate *= 2;
  return rate;
}

export function semitones(rate) {
  return 12 * Math.log2(rate);
}

// Os dois decks estão no mesmo tempo (considerando dobro/metade)?
export function areInSync(bpmA, bpmB) {
  if (!bpmA || !bpmB) return false;
  return Math.abs(syncRate(bpmA, bpmB) - 1) < 0.0005;
}
