// Baixa a rede que separa a voz (7 MB) uma vez e guarda no aparelho: depois
// funciona sem internet. Mude o número do CACHE e dos arquivos se a rede mudar.

const CACHE = 'dj-voz-2';
const OLD_CACHES = ['dj-voz-1'];
const FAST = 'voz2-rapido.wasm';   // só para navegadores com "relaxed SIMD"
const COMMON = 'voz2.wasm';
const MODEL = 'voz2.bin';

export async function loadVoiceFiles(onDownload) {
  let cache = null;
  try {
    for (const old of OLD_CACHES) await caches.delete(old);
    cache = await caches.open(CACHE);
  } catch { /* sem cache neste endereço: baixa toda vez */ }
  const load = async (name) => {
    const url = new URL(`../models/${name}`, import.meta.url).href;
    const saved = await cache?.match(url);
    if (saved) return saved.arrayBuffer();
    if (name === MODEL) onDownload?.();
    const response = await fetch(url);
    if (!response.ok) throw new Error(`Não baixou ${name} (${response.status})`);
    try { await cache?.put(url, response.clone()); } catch { /* sem espaço: segue sem guardar */ }
    return response.arrayBuffer();
  };
  const [model, fast] = await Promise.all([load(MODEL), load(FAST)]);
  return { model, wasm: WebAssembly.validate(fast) ? fast : await load(COMMON) };
}
