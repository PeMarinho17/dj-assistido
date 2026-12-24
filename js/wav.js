// Transforma um AudioBuffer (ou um pedaço dele) num arquivo .wav de 16 bits.

export function wavFile(buffer, name = 'som.wav') {
  const channels = Math.min(2, buffer.numberOfChannels);
  const data = Array.from({ length: channels }, (_, c) => buffer.getChannelData(c));
  const size = buffer.length * channels * 2;
  const view = new DataView(new ArrayBuffer(44 + size));
  const text = (at, value) => { for (let i = 0; i < value.length; i++) view.setUint8(at + i, value.charCodeAt(i)); };
  text(0, 'RIFF'); view.setUint32(4, 36 + size, true); text(8, 'WAVEfmt ');
  view.setUint32(16, 16, true); view.setUint16(20, 1, true); view.setUint16(22, channels, true);
  view.setUint32(24, buffer.sampleRate, true); view.setUint32(28, buffer.sampleRate * channels * 2, true);
  view.setUint16(32, channels * 2, true); view.setUint16(34, 16, true);
  text(36, 'data'); view.setUint32(40, size, true);
  let at = 44;
  for (let i = 0; i < buffer.length; i++) {
    for (let c = 0; c < channels; c++, at += 2) {
      view.setInt16(at, Math.round(Math.max(-1, Math.min(1, data[c][i])) * 32767), true);
    }
  }
  return new File([view.buffer], name, { type: 'audio/wav' });
}

// Copia um trecho (segundos) para um AudioBuffer novo, com as pontas suaves.
export function cutBuffer(ctx, buffer, start, seconds) {
  const { sampleRate } = buffer;
  const first = Math.max(0, Math.round(start * sampleRate));
  const length = Math.max(1, Math.min(buffer.length - first, Math.round(seconds * sampleRate)));
  const out = ctx.createBuffer(buffer.numberOfChannels, length, sampleRate);
  const fade = Math.min(Math.round(0.003 * sampleRate), length >> 1);
  for (let c = 0; c < buffer.numberOfChannels; c++) {
    const data = buffer.getChannelData(c).slice(first, first + length);
    for (let i = 0; i < fade; i++) { data[i] *= i / fade; data[length - 1 - i] *= i / fade; }
    out.copyToChannel(data, c);
  }
  return out;
}
