// Worker da separação de voz: a conta é pesada, então fica fora da tela.
// Primeiro recebe { wasm, model }; depois, um pedaço por vez: { id, index, left, right }.
// Devolve { id, index, start, left, right } ou { error }.

import { createSplitter } from './voice-split.js';

let splitter = null;

self.onmessage = async ({ data }) => {
  try {
    if (data.wasm) { splitter = createSplitter(data.wasm, data.model); return; }
    const { id, index } = data;
    const voice = (await splitter).piece(index, data.left, data.right);
    self.postMessage({ id, index, ...voice }, [voice.left.buffer, voice.right.buffer]);
  } catch (error) { self.postMessage({ error: String(error?.message ?? error) }); }
};
