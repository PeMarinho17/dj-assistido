// Efeitos de "rabo" para as transições: ECO e REVERB.
//
// Ficam num caminho paralelo ("send"), que vai direto para o master, sem
// passar pelo crossfader:
//
//   deck ─┬─────────────► crossfader ─► master      (som "seco")
//         └─► envio ─► eco/reverb ───► master      (o "rabo")
//
// Por isso dá para cortar o som seco no crossfader e o eco continuar
// ecoando sozinho: é o "echo out" dos DJs.

const ECHO_FEEDBACK = 0.55;        // quanto cada repetição volta (0,55 = ~8 repetições audíveis)
const ECHO_LOW_CUT_HZ = 300;       // eco sem grave: não embola com o bumbo da próxima
const ECHO_HIGH_CUT_HZ = 4000;     // e um pouco abafado, como eco de fita
const REVERB_SECONDS = 3.5;

let reverbImpulse = null;

export class SendFx {
  constructor(ctx, destination) {
    this.ctx = ctx;
    this.input = ctx.createGain();

    // Eco: atraso com realimentação (o som volta para o atraso de novo).
    this.echoSend = ctx.createGain();
    this.echoSend.gain.value = 0;
    this.delay = ctx.createDelay(4);
    this.delay.delayTime.value = 0.5;
    const feedback = ctx.createGain();
    feedback.gain.value = ECHO_FEEDBACK;
    const lowCut = ctx.createBiquadFilter();
    lowCut.type = 'highpass';
    lowCut.frequency.value = ECHO_LOW_CUT_HZ;
    const highCut = ctx.createBiquadFilter();
    highCut.type = 'lowpass';
    highCut.frequency.value = ECHO_HIGH_CUT_HZ;
    this.input.connect(this.echoSend);
    this.echoSend.connect(lowCut);
    lowCut.connect(this.delay);
    this.delay.connect(highCut);
    highCut.connect(feedback);
    feedback.connect(this.delay);
    highCut.connect(destination);

    // Reverb: "sala" feita de ruído que vai sumindo (gerado aqui, sem arquivo).
    this.reverbSend = ctx.createGain();
    this.reverbSend.gain.value = 0;
    const convolver = ctx.createConvolver();
    convolver.buffer = getReverbImpulse(ctx);
    const reverbLowCut = ctx.createBiquadFilter();
    reverbLowCut.type = 'highpass';
    reverbLowCut.frequency.value = 200;
    this.input.connect(this.reverbSend);
    this.reverbSend.connect(reverbLowCut);
    reverbLowCut.connect(convolver);
    convolver.connect(destination);
  }

  // Tempo do eco (ex.: 1 batida). Só muda quando o envio está fechado.
  setEchoTime(seconds) {
    const time = Math.min(3.9, Math.max(0.05, seconds));
    this.delay.delayTime.setValueAtTime(time, this.ctx.currentTime);
  }

  cancelAutomation() {
    const now = this.ctx.currentTime;
    this.echoSend.gain.cancelScheduledValues(now);
    this.reverbSend.gain.cancelScheduledValues(now);
  }

  // Fecha os envios (o que já entrou continua ecoando até sumir).
  close() {
    this.cancelAutomation();
    const now = this.ctx.currentTime;
    this.echoSend.gain.setTargetAtTime(0, now, 0.02);
    this.reverbSend.gain.setTargetAtTime(0, now, 0.02);
  }
}

// "Sala" gerada aqui. O que faz soar como sala e não como chiado:
//   - os primeiros 20 ms são silêncio (o som ainda não bateu na parede);
//   - os agudos morrem antes dos graves (o ar e as paredes comem agudo): um
//     passa-baixas que vai fechando de 9 kHz até 1,2 kHz;
//   - a queda é exponencial, como numa sala de verdade.
const PREDELAY_SECONDS = 0.02;
const BRIGHT_START_HZ = 9000;
const BRIGHT_END_HZ = 1200;

export function getReverbImpulse(ctx) {
  if (reverbImpulse && reverbImpulse.sampleRate === ctx.sampleRate) return reverbImpulse;
  const rate = ctx.sampleRate;
  const length = Math.floor(REVERB_SECONDS * rate);
  const buffer = ctx.createBuffer(2, length, rate);
  const silent = Math.floor(PREDELAY_SECONDS * rate);
  let seed = 7;
  for (let channel = 0; channel < 2; channel++) {
    const data = buffer.getChannelData(channel);
    let smooth = 0;
    for (let i = silent; i < length; i++) {
      const t = (i - silent) / (length - silent);
      seed = (seed * 16807) % 2147483647;
      const noise = (seed / 2147483647) * 2 - 1;
      const cutoff = BRIGHT_START_HZ * (BRIGHT_END_HZ / BRIGHT_START_HZ) ** t;
      smooth += (1 - Math.exp((-2 * Math.PI * cutoff) / rate)) * (noise - smooth);
      const attack = Math.min(1, (i - silent) / (0.012 * rate));
      data[i] = smooth * attack * 10 ** (-3 * t) * (1 - t) * 0.8;   // −60 dB no fim
    }
  }
  reverbImpulse = buffer;
  return buffer;
}
