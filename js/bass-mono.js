// Grave em mono (abaixo de 120 Hz) na saída.
//
// Caixa de festa costuma ter um subwoofer só. Se o grave da música vem
// "aberto" no estéreo, parte dele se cancela quando os lados são somados.
// Aqui separamos o som em centro (M) e lados (S) e tiramos o grave só dos lados:
//   M = (E + D) / 2     S = (E − D) / 2     E = M + S     D = M − S

const MONO_BELOW_HZ = 120;

export function createBassMono(ctx) {
  const input = ctx.createGain();
  input.channelCount = 2;
  input.channelCountMode = 'explicit';   // música mono vira estéreo igual dos dois lados
  const output = ctx.createChannelMerger(2);
  const split = ctx.createChannelSplitter(2);
  input.connect(split);
  const mid = ctx.createGain();
  const side = ctx.createGain();
  connect(split, 0, mid, 0.5);
  connect(split, 1, mid, 0.5);
  connect(split, 0, side, 0.5);
  connect(split, 1, side, -0.5);
  const cut = ctx.createBiquadFilter();
  cut.type = 'highpass';
  cut.frequency.value = MONO_BELOW_HZ;
  side.connect(cut);
  mid.connect(output, 0, 0);
  mid.connect(output, 0, 1);
  cut.connect(output, 0, 0);
  const inverted = ctx.createGain();
  inverted.gain.value = -1;
  cut.connect(inverted).connect(output, 0, 1);
  return { input, output };

  function connect(source, channel, target, amount) {
    const g = ctx.createGain();
    g.gain.value = amount;
    source.connect(g, channel);
    g.connect(target);
  }
}
