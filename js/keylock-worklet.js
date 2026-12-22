// KEYLOCK (trava de tom) — roda no processador de áudio (AudioWorklet), fora da tela.
//
// Problema: acelerar a música (playbackRate 1,05) também sobe o tom (+0,8 semitom).
// Solução: depois de acelerar, um "pitch shifter" baixa o tom de volta (× 1/1,05).
//
// Como funciona: o som entra numa fita circular e uma cabeça de leitura lê a fita
// num ritmo um pouco diferente. Com isso ela vai se atrasando (ou adiantando) e,
// de tempos em tempos, precisa PULAR para não sair da janela.
//
// O segredo está no pulo. Pular em qualquer lugar faz a onda "dobrar" e o som
// fica metálico e tremido. Aqui a cabeça procura, em volta do destino, o ponto em
// que a onda é mais PARECIDA com a que está tocando (correlação) e emenda ali em
// 8 ms. Com ±3% de velocidade é só um pulo por segundo; no resto o som é intacto.
//
// Com pitch = 1 o som passa só com um atraso fixo (~23 ms), igual nos dois decks:
// a sincronia não muda. O atraso médio com o keylock ligado é o mesmo.

const RING = 8192;            // fita circular
const MASK = RING - 1;
const CENTER = 1024;          // atraso médio (~23 ms a 44,1 kHz)
const REACH = 620;            // a cabeça passeia de CENTER − REACH a CENTER + REACH
const JUMP_MIN = 420;         // pulo: de ~10 a ~28 ms (cabe um ciclo inteiro do bumbo)
const JUMP_MAX = 1240;
const COMPARE = 512;          // trecho comparado para achar a emenda
const FADE = 352;             // emenda de ~8 ms
const BYPASS_FADE = 1 / 1024; // velocidade da troca entre "ligado" e "passa direto"

class KeylockProcessor extends AudioWorkletProcessor {
  static get parameterDescriptors() {
    return [{ name: 'pitch', defaultValue: 1, minValue: 0.25, maxValue: 4, automationRate: 'k-rate' }];
  }

  constructor() {
    super();
    this.rings = [new Float32Array(RING), new Float32Array(RING)];
    this.mono = new Float32Array(RING);   // para comparar as ondas
    this.write = 0;
    this.delay = CENTER;    // atraso da cabeça que toca
    this.oldDelay = CENTER; // atraso da cabeça que está saindo (durante a emenda)
    this.fade = 0;          // amostras que faltam da emenda
    this.bypass = 1;        // 1 = passa direto (só atraso fixo), 0 = mudando o tom
  }

  process(inputs, outputs, parameters) {
    const input = inputs[0];
    const output = outputs[0];
    const pitch = parameters.pitch[0];
    const shifting = Math.abs(pitch - 1) > 1e-4;
    const frames = output[0].length;
    const drift = 1 - pitch;   // quanto o atraso muda por amostra

    for (let i = 0; i < frames; i++) {
      const left = input[0] ? input[0][i] : 0;
      const right = input[1] ? input[1][i] : left;
      this.rings[0][this.write] = left;
      this.rings[1][this.write] = right;
      this.mono[this.write] = left + right;

      this.bypass += shifting ? -BYPASS_FADE : BYPASS_FADE;
      if (this.bypass <= 0) this.bypass = 0;
      if (this.bypass >= 1) {
        this.bypass = 1;
        this.delay = CENTER;   // ninguém está ouvindo a cabeça: volta ao centro
        this.fade = 0;
      }

      if (this.bypass < 1) {
        this.delay += drift;
        this.oldDelay += drift;
        if (this.fade > 0) this.fade--;
        else if (this.delay > CENTER + REACH) this.jump(-1);
        else if (this.delay < CENTER - REACH) this.jump(1);
      }

      const gainOld = this.fade > 0 ? 0.5 - 0.5 * Math.cos((Math.PI * this.fade) / FADE) : 0;
      for (let c = 0; c < output.length; c++) {
        const ring = this.rings[Math.min(c, 1)];
        const straight = ring[(this.write - CENTER) & MASK];
        if (this.bypass === 1) { output[c][i] = straight; continue; }
        let shifted = read(ring, this.write - this.delay);
        if (gainOld > 0) shifted += (read(ring, this.write - this.oldDelay) - shifted) * gainOld;
        output[c][i] = shifted * (1 - this.bypass) + straight * this.bypass;
      }
      this.write = (this.write + 1) & MASK;
    }
    return true;
  }

  // Pula para o ponto em que a onda mais se parece com a atual.
  // direction: −1 = diminuir o atraso, +1 = aumentar.
  jump(direction) {
    const here = this.write - Math.round(this.delay);
    let bestJump = 1024;
    let bestScore = -Infinity;
    const test = (jump, stride) => {
      const there = here - direction * jump;
      let cross = 0;
      let energy = 1e-9;
      for (let k = 0; k < COMPARE; k += stride) {   // compara o que acabou de tocar
        const a = this.mono[(here - k) & MASK];
        const b = this.mono[(there - k) & MASK];
        cross += a * b;
        energy += b * b;
      }
      const score = cross / Math.sqrt(energy);
      if (score > bestScore) { bestScore = score; bestJump = jump; }
    };
    for (let jump = JUMP_MIN; jump <= JUMP_MAX; jump += 8) test(jump, 8);   // por alto
    const rough = bestJump;
    bestScore = -Infinity;
    for (let jump = rough - 8; jump <= rough + 8; jump++) test(jump, 2);    // no detalhe
    this.oldDelay = this.delay;
    this.delay += direction * bestJump;
    this.fade = FADE;
  }
}

// Lê a fita numa posição quebrada, com curva suave por 4 amostras (Hermite):
// interpolar em linha reta come o agudo.
function read(ring, position) {
  const base = Math.floor(position);
  const t = position - base;
  const y0 = ring[(base - 1) & MASK];
  const y1 = ring[base & MASK];
  const y2 = ring[(base + 1) & MASK];
  const y3 = ring[(base + 2) & MASK];
  const c1 = 0.5 * (y2 - y0);
  const c2 = y0 - 2.5 * y1 + 2 * y2 - 0.5 * y3;
  const c3 = 0.5 * (y3 - y0) + 1.5 * (y1 - y2);
  return ((c3 * t + c2) * t + c1) * t + y1;
}

registerProcessor('keylock', KeylockProcessor);
