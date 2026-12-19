// KEYLOCK (trava de tom) — roda no processador de áudio (AudioWorklet), fora da tela.
//
// Problema: acelerar a música (playbackRate 1,05) também sobe o tom (+0,8 semitom).
// Solução: depois de acelerar, um "pitch shifter" baixa o tom de volta (× 1/1,05).
//
// Como o pitch shifter funciona ("cabeças giratórias", como nos samplers antigos):
// o som entra numa fita circular. Duas "cabeças de leitura" leem a fita com um
// atraso que muda aos poucos: ler cada vez mais atrasado = som mais grave.
// Quando o atraso chega no fim da janela, a cabeça volta ao começo; para não
// estalar, as duas cabeças andam defasadas e uma some (fade) enquanto a outra
// aparece. Simples e leve, bom para os ±8% de um DJ.
//
// Com pitch = 1 (sem keylock ou velocidade normal) o som passa só com um atraso
// fixo de meia janela (~23 ms), igual nos dois decks: a sincronia não muda.

const WINDOW = 2048;          // janela em amostras (~46 ms a 44,1 kHz)
const RING = 4096;            // fita circular (> janela)
const MASK = RING - 1;
const BYPASS_FADE = 1 / 1024; // velocidade da troca entre "ligado" e "passa direto"

class KeylockProcessor extends AudioWorkletProcessor {
  static get parameterDescriptors() {
    return [{ name: 'pitch', defaultValue: 1, minValue: 0.25, maxValue: 4, automationRate: 'k-rate' }];
  }

  constructor() {
    super();
    this.rings = [new Float32Array(RING), new Float32Array(RING)];
    this.write = 0;
    this.phase = 0;   // 0 a 1: posição da cabeça 1 na janela
    this.bypass = 1;  // 1 = passa direto (só atraso fixo), 0 = mudando o tom
  }

  process(inputs, outputs, parameters) {
    const input = inputs[0];
    const output = outputs[0];
    const pitch = parameters.pitch[0];
    const shifting = Math.abs(pitch - 1) > 1e-4;
    const frames = output[0].length;
    const step = (1 - pitch) / WINDOW;

    for (let i = 0; i < frames; i++) {
      // Grava a amostra na fita (mono vira estéreo).
      for (let c = 0; c < 2; c++) {
        const channel = input[c] || input[0];
        this.rings[c][this.write] = channel ? channel[i] : 0;
      }

      // Troca suave entre mudar o tom e passar direto.
      this.bypass += shifting ? -BYPASS_FADE : BYPASS_FADE;
      if (this.bypass <= 0) this.bypass = 0;
      if (this.bypass >= 1) {
        this.bypass = 1;
        this.phase = 0; // ninguém está ouvindo as cabeças: zera sem estalo
      }

      if (this.bypass < 1) {
        this.phase += step;
        this.phase -= Math.floor(this.phase); // mantém entre 0 e 1
      }
      const phase2 = (this.phase + 0.5) % 1;
      const gain1 = Math.sin(Math.PI * this.phase) ** 2;
      const gain2 = 1 - gain1; // sin² + cos² = 1: volume constante

      for (let c = 0; c < output.length; c++) {
        const ring = this.rings[Math.min(c, 1)];
        const shifted = read(ring, this.write, this.phase * WINDOW) * gain1
          + read(ring, this.write, phase2 * WINDOW) * gain2;
        const straight = read(ring, this.write, WINDOW / 2);
        output[c][i] = shifted * (1 - this.bypass) + straight * this.bypass;
      }
      this.write = (this.write + 1) & MASK;
    }
    return true;
  }
}

// Lê a fita "delay" amostras atrás, com interpolação linear entre vizinhas.
function read(ring, write, delay) {
  const position = write - delay;
  const base = Math.floor(position);
  const frac = position - base;
  const a = ring[base & MASK];
  const b = ring[(base + 1) & MASK];
  return a + (b - a) * frac;
}

registerProcessor('keylock', KeylockProcessor);
