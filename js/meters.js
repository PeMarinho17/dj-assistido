// Medidores de volume (VU) e limitador do master.
//
// LIMITADOR: um compressor bem forte e rápido no fim do master. Quando o som
// passa de −1 dB, ele abaixa na hora: a caixa não "estoura" (distorção feia),
// mesmo com dois decks altos ou o auto-ganho subindo uma música baixa.
//
// VU: um AnalyserNode copia as últimas amostras; a cada quadro pegamos o pico
// e convertemos para dB. O pico desce devagar (como num medidor de verdade).

const FLOOR_DB = -48;     // ponto zero da barra
const FALL_DB_PER_SECOND = 24;

export function createLimiter(ctx) {
  const limiter = ctx.createDynamicsCompressor();
  limiter.threshold.value = -1;
  limiter.knee.value = 0;
  limiter.ratio.value = 20;
  limiter.attack.value = 0.001;
  limiter.release.value = 0.1;
  return limiter;
}

// Quanto o limitador está abaixando agora (dB, número positivo).
export function limiterReduction(limiter) {
  const value = limiter.reduction;
  return Math.abs(typeof value === 'number' ? value : value?.value ?? 0);
}

export class LevelMeter {
  // output: qual saída do nó medir (0 = esquerda num divisor de canais).
  constructor(ctx, node, output = 0) {
    this.analyser = ctx.createAnalyser();
    this.analyser.fftSize = 1024;
    this.data = new Float32Array(this.analyser.fftSize);
    node.connect(this.analyser, output);
    this.shownDb = FLOOR_DB;
    this.lastRead = performance.now();
  }

  // Nível para desenhar (dB), com queda suave.
  read() {
    this.analyser.getFloatTimeDomainData(this.data);
    let peak = 0;
    for (const sample of this.data) {
      const abs = Math.abs(sample);
      if (abs > peak) peak = abs;
    }
    const db = peak > 0 ? Math.max(FLOOR_DB, 20 * Math.log10(peak)) : FLOOR_DB;
    const now = performance.now();
    const fallen = this.shownDb - ((now - this.lastRead) / 1000) * FALL_DB_PER_SECOND;
    this.lastRead = now;
    this.shownDb = Math.max(db, fallen);
    return this.shownDb;
  }
}

// dB → largura da barra (0 a 1) e cor (verde, amarelo, vermelho).
export function meterLook(db) {
  const fill = Math.min(1, Math.max(0, (db - FLOOR_DB) / -FLOOR_DB));
  const level = db >= -1 ? 'red' : db >= -9 ? 'yellow' : 'green';
  return { fill, level };
}

// Liga um medidor a uma barra da tela (.meter > .meter-fill).
export function createMeterBar(meter, element) {
  const fillEl = element.querySelector('.meter-fill');
  let lastLevel = '';
  return function render() {
    const { fill, level } = meterLook(meter.read());
    fillEl.style.transform = `scaleX(${fill.toFixed(3)})`;
    if (level !== lastLevel) {
      element.dataset.level = level;
      lastLevel = level;
    }
  };
}
