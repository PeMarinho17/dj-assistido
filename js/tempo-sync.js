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
// Acima de ±10% (~1,7 semitom) a voz fica fina (ou grossa) demais: aí NÃO sincroniza.
// Ex.: sertanejo a 100 BPM depois de um house a 128 teria que tocar 28% mais rápido.
export const SYNC_MAX = 0.10;

export function syncRate(targetBpm, trackBpm) {
  let rate = targetBpm / trackBpm;
  while (rate > Math.SQRT2) rate /= 2;
  while (rate < Math.SQRT1_2) rate *= 2;
  return rate;
}

const MEET_FROM = 0.02;   // diferença menor que 2%: só a nova se ajusta
const MEET_MAX = 0.08;

// ENCONTRO NO MEIO: em vez de a nova entrar 7% acelerada (voz fina), a que está
// tocando anda metade do caminho, devagar, antes da mistura; a nova faz a outra
// metade. Devolve a velocidade em que a atual deve estar na hora da troca.
export function meetingRate(currentBpm, nextBpm) {
  if (!currentBpm || !nextBpm) return 1;
  const rate = syncRate(currentBpm, nextBpm);
  const gap = Math.abs(rate - 1);
  return gap < MEET_FROM || gap > MEET_MAX ? 1 : 1 / Math.sqrt(rate);
}

export function semitones(rate) {
  return 12 * Math.log2(rate);
}

// Os dois decks estão no mesmo tempo (considerando dobro/metade)?
export function areInSync(bpmA, bpmB) {
  if (!bpmA || !bpmB) return false;
  return Math.abs(syncRate(bpmA, bpmB) - 1) < 0.0005;
}
