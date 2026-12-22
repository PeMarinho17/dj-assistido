// Mantém a tela acesa (Screen Wake Lock API).
// Motivo: no iPad, com a tela bloqueada, o Safari pode suspender o Web Audio.
// Observação: só funciona em "contexto seguro" (https:// ou localhost).
// Acessando pelo IP da rede (http://192.168...) o navegador não oferece a API,
// então nesse caso deixe o Bloqueio Automático do iPad em "Nunca".

let wakeLock = null;

export const hasWakeLock = () => wakeLock !== null;

export async function requestWakeLock() {
  if (!('wakeLock' in navigator) || wakeLock) return;
  try {
    wakeLock = await navigator.wakeLock.request('screen');
    // O sistema solta o wake lock quando a aba some; aí liberamos para pedir de novo.
    wakeLock.addEventListener('release', () => { wakeLock = null; });
  } catch {
    wakeLock = null; // bateria fraca, aba oculta etc.
  }
}
