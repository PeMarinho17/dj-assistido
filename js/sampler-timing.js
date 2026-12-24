// Contas de tempo do sampler (sem áudio: testáveis no Node).
//
// "Relógio da música" (clock) = { beat, beatSeconds }: em que tempo a música no
// ar está (0 = começo de frase; com vírgula) e quanto dura 1 tempo agora.

const LOOP_BPM = [88, 176];     // um loop comum cai aqui, então dá para adivinhar os tempos
const LATE = 0.06;              // tocou até 60 ms depois da batida? Vale a batida que passou
const CORRECTION = 0.25;        // quanto do erro o loop tenta corrigir por vez…
const MAX_CORRECTION = 0.04;    // …sem mudar a velocidade mais que 4%

// Quantos tempos tem um loop desta duração? (1, 2, 4, 8… ou null se for curto demais)
export function guessBeats(seconds) {
  for (let beats = 1; beats <= 64; beats *= 2) {
    const bpm = (beats * 60) / seconds;
    if (bpm >= LOOP_BPM[0] && bpm < LOOP_BPM[1]) return beats;
  }
  return null;
}

// Velocidade para o loop caber na música. fold = tempos do loop por tempo da
// música: música com o dobro da velocidade toca o loop "na metade".
export function loopRate(beats, seconds, beatSeconds) {
  let fold = 1;
  let rate = seconds / beats / beatSeconds;
  while (rate > 1.42) { rate /= 2; fold /= 2; }
  while (rate < 0.71) { rate *= 2; fold *= 2; }
  return { rate, fold };
}

// Quanto falta para o próximo múltiplo de "every" tempos. late = segundos que já
// passaram dele (dedo um pouquinho atrasado: começa já, mas adiantado no som).
export function waitFor(clock, every) {
  const past = mod(clock.beat, every) * clock.beatSeconds;
  if (past <= LATE) return { delay: 0, late: past };
  return { delay: every * clock.beatSeconds - past, late: 0 };
}

// Loop e música se afastaram (pitch, empurrão, troca de música)? Acelera ou
// freia um pouco até a batida de um cair em cima da do outro.
export function correction(loopBeat, musicBeat) {
  const error = mod(loopBeat - musicBeat + 0.5, 1) - 0.5;
  return 1 - Math.max(-MAX_CORRECTION, Math.min(MAX_CORRECTION, error * CORRECTION));
}

const mod = (a, n) => ((a % n) + n) % n;
