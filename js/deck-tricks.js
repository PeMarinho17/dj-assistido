// Truques de toca-discos para a música que está tocando:
//   FREIO:  a música desacelera até parar, como desligar o motor do prato
//   REBOBINAR (spinback): o disco é puxado para trás de uma vez
// Os dois terminam com o deck PARADO: solte a outra música no "1".

const BRAKE_SECONDS = 1.1;
const SPIN_SECONDS = 1.3;
const SPIN_SPEED = 3;       // começa a 3× a velocidade, ao contrário
const SPIN_DECAY = 0.4;     // e vai morrendo (segundos)

export function brake(deck) {
  if (!deck.isPlaying || deck.scratch?.isActive) return false;
  const { ctx } = deck;
  const now = ctx.currentTime;
  const source = deck.releaseSource();
  source.playbackRate.cancelScheduledValues(now);
  source.playbackRate.setValueAtTime(deck.rate, now);
  source.playbackRate.linearRampToValueAtTime(0.02, now + BRAKE_SECONDS);
  source.stop(now + BRAKE_SECONDS);
  return true;
}

export function spinback(deck) {
  if (!deck.isPlaying || deck.scratch?.isActive) return false;
  const { ctx, soundingBuffer: buffer } = deck;
  const now = ctx.currentTime;
  const reversed = reversedSlice(ctx, buffer, deck.position, SPIN_SPEED * SPIN_DECAY + 0.3);
  deck.releaseSource().stop(now);
  const source = ctx.createBufferSource();
  source.buffer = reversed;
  source.playbackRate.setValueAtTime(SPIN_SPEED, now);
  source.playbackRate.setTargetAtTime(0.01, now, SPIN_DECAY);
  source.connect(deck.sourceInput);
  source.start(now);
  source.stop(now + SPIN_SECONDS);
  return true;
}

// Os últimos "seconds" antes de "position", de trás para frente (o navegador
// não toca ao contrário, então invertemos o pedaço na mão).
export function reversedSlice(ctx, buffer, position, seconds) {
  const rate = buffer.sampleRate;
  const end = Math.max(1, Math.min(buffer.length, Math.floor(position * rate)));
  const length = Math.min(end, Math.floor(seconds * rate));
  const out = ctx.createBuffer(buffer.numberOfChannels, length, rate);
  for (let c = 0; c < buffer.numberOfChannels; c++) {
    const from = buffer.getChannelData(c);
    const to = out.getChannelData(c);
    for (let i = 0; i < length; i++) to[i] = from[end - 1 - i];
  }
  return out;
}
