// Worker da separação de voz: a conta é pesada, então fica fora da tela.
// Baixa a rede (10 MB) uma vez e guarda no aparelho: depois funciona sem internet.
//
// Recebe { id, sampleRate, left, right, startAt } e devolve um pedaço por vez:
// { id, index, start, data, count }. Recebe { cancel: id } para desistir.

import { createSplitter, piecesInOrder } from './voice-split.js';

const CACHE = 'dj-voz-1';   // mude o número se a rede mudar
const FILES = ['../models/voz.wasm', '../models/voz.bin'];
const cancelled = new Set();
let splitter = null;
let line = Promise.resolve();   // uma música de cada vez

self.onmessage = ({ data }) => {
  if (data.cancel) { cancelled.add(data.cancel); return; }
  line = line.then(() => work(data)).catch((error) => self.postMessage({ id: data.id, error: String(error?.message ?? error) }));
};

async function work({ id, left, right, startAt }) {
  if (cancelled.has(id)) return;
  splitter ??= await createSplitter(...await Promise.all(FILES.map(load)));
  const order = piecesInOrder(left.length, startAt);
  for (const index of order) {
    // Deixa chegar um "cancelar" entre um pedaço e outro.
    await new Promise((resolve) => setTimeout(resolve));
    if (cancelled.has(id)) return;
    const { start, data } = splitter.piece(index, left, right);
    self.postMessage({ id, index, start, data, count: order.length }, [data.buffer]);
  }
}

async function load(file) {
  const url = new URL(file, import.meta.url).href;
  let cache = null;
  try { cache = await caches.open(CACHE); } catch { /* sem cache neste endereço: baixa toda vez */ }
  const saved = await cache?.match(url);
  if (saved) return saved.arrayBuffer();
  self.postMessage({ downloading: true });
  const response = await fetch(url);
  if (!response.ok) throw new Error(`Não baixou ${file} (${response.status})`);
  try { await cache?.put(url, response.clone()); } catch { /* sem espaço: segue sem guardar */ }
  return response.arrayBuffer();
}
