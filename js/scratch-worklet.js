// SCRATCH — a agulha do toca-discos, rodando no processador de áudio.
//
// O deck normal só sabe tocar para a frente. Aqui a música fica numa "janela" de
// alguns segundos e uma agulha anda nela em qualquer velocidade, para os dois
// lados, seguindo o dedo. Três jeitos de andar:
//   hold:  persegue o ponto onde o dedo está (parou o dedo, parou o som)
//   spin:  velocidade fixa (o REVERSO usa −1)
//   ramp:  soltou: volta à velocidade normal, como o motor puxando o prato
//
// Devagar, o som abaixa, como na agulha de verdade. Rápido, lemos vários pontos
// por amostra e tiramos a média: sem isso o agudo vira chiado.

const REPORT_FRAMES = 512;       // de quanto em quanto contamos a posição para a tela
const SMOOTH_SECONDS = 0.002;    // a velocidade não muda aos degraus
const SETTLE_SECONDS = 0.006;    // dedo parado: chega no ponto e para
const RAMP_SECONDS = 0.08;
const FULL_LEVEL_SPEED = 0.2;    // abaixo disto o som vai sumindo
const MAX_READS = 8;

class ScratchProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this.mode = 'off';
    this.channels = [new Float32Array(1), new Float32Array(1)];
    this.base = 0;        // que amostra da música é a primeira da janela
    this.position = 0;    // agulha (amostras da música)
    this.speed = 0;
    this.goal = 0;
    this.target = 0;
    this.remain = 0;      // amostras até o próximo toque do dedo ser esperado
    this.interval = 0.016;
    this.stopAt = Infinity;
    this.sinceReport = 0;
    this.port.onmessage = ({ data }) => this.receive(data);
  }

  receive(data) {
    if (data.type === 'window') {
      this.channels = data.channels;
      this.base = data.base;
    } else if (data.type === 'grab') {
      if (data.position !== undefined) { this.position = data.position * sampleRate; this.speed = data.speed; }
      this.target = this.position;
      this.remain = 0;
      this.mode = 'hold';
      this.stopAt = Infinity;
    } else if (data.type === 'move') {
      this.target = data.target * sampleRate;
      // Um pouco mais que o intervalo do dedo: se o próximo toque atrasar, não engasga.
      // E o intervalo vai pela média: os toques chegam irregulares, a mão não.
      this.interval += (data.dt - this.interval) * (data.dt < 0.03 ? 0.15 : 0);
      this.remain = 1.5 * this.interval * sampleRate;
    } else if (data.type === 'spin') {
      this.goal = data.speed;
      this.mode = 'spin';
    } else if (data.type === 'release') {
      this.goal = data.speed;
      this.step = (data.speed - this.speed) / (RAMP_SECONDS * sampleRate);
      this.mode = 'ramp';
    } else if (data.type === 'stop') {
      this.stopAt = data.at ?? 0;
    }
  }

  process(inputs, outputs) {
    const output = outputs[0];
    if (this.mode === 'off') return true;
    const frames = output[0].length;
    const smooth = 1 - Math.exp(-1 / (SMOOTH_SECONDS * sampleRate));
    if (this.mode === 'hold') {
      this.goal = (this.target - this.position) / Math.max(this.remain, SETTLE_SECONDS * sampleRate);
      this.remain -= frames;
    }
    for (let i = 0; i < frames; i++) {
      if (this.mode === 'ramp') {
        const left = this.goal - this.speed;
        if (Math.abs(left) <= Math.abs(this.step)) {
          this.speed = this.goal;
          this.mode = 'steady';
          this.port.postMessage({ type: 'steady', time: currentTime + i / sampleRate, position: this.position / sampleRate });
        } else this.speed += this.step;
      } else if (this.mode !== 'steady') this.speed += (this.goal - this.speed) * smooth;

      const pace = Math.abs(this.speed);
      const level = Math.min(1, pace / FULL_LEVEL_SPEED);
      const reads = Math.min(MAX_READS, Math.max(1, Math.ceil(pace)));
      for (let c = 0; c < output.length; c++) {
        const samples = this.channels[Math.min(c, this.channels.length - 1)];
        let sum = 0;
        for (let r = 0; r < reads; r++) sum += readAt(samples, this.position - this.base + (this.speed * r) / reads);
        output[c][i] = (sum / reads) * level;
      }
      this.position += this.speed;
    }
    if (currentTime + frames / sampleRate >= this.stopAt) this.mode = 'off';
    this.sinceReport += frames;
    if (this.sinceReport >= REPORT_FRAMES && this.mode !== 'off') {
      this.sinceReport = 0;
      this.port.postMessage({ type: 'at', position: this.position / sampleRate });
    }
    return true;
  }
}

// Lê entre duas amostras com curva suave (Hermite). Fora da janela: silêncio.
function readAt(samples, position) {
  const base = Math.floor(position);
  if (base < 1 || base + 2 >= samples.length) return 0;
  const t = position - base;
  const y0 = samples[base - 1];
  const y1 = samples[base];
  const y2 = samples[base + 1];
  const y3 = samples[base + 2];
  const c1 = 0.5 * (y2 - y0);
  const c2 = y0 - 2.5 * y1 + 2 * y2 - 0.5 * y3;
  const c3 = 0.5 * (y3 - y0) + 1.5 * (y1 - y2);
  return ((c3 * t + c2) * t + c1) * t + y1;
}

registerProcessor('scratch', ScratchProcessor);
