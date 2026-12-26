// Guarda no aparelho os últimos erros do app. Nada é enviado sozinho: eles só
// saem daqui se a pessoa tocar em "Mandar opinião" (feedback.js).

const KEY = 'dj-errors';
const KEPT = 8;
const MAX_LENGTH = 200;

export function noteError(message, at = new Date()) {
  const text = `${at.toISOString().slice(0, 16)} ${String(message).replace(/\s+/g, ' ').slice(0, MAX_LENGTH)}`;
  try { localStorage.setItem(KEY, JSON.stringify([...recentErrors(), text].slice(-KEPT))); } catch { /* sem espaço */ }
}

export function recentErrors() {
  try { return JSON.parse(localStorage.getItem(KEY)) ?? []; } catch { return []; }
}

export function watchErrors() {
  addEventListener('error', (event) => { if (event.message) noteError(`${event.message} (${(event.filename ?? '').split('/').pop()}:${event.lineno})`); });
  addEventListener('unhandledrejection', (event) => noteError(event.reason?.message ?? event.reason));
}
