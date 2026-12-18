// O Safari do iOS só deixa o áudio tocar depois de um gesto do usuário.
// Este módulo tenta "destravar" o AudioContext a cada toque/tecla, e também
// quando a aba volta a ficar visível. Assim, se o iOS pausar o áudio
// (ligação, Siri, tela bloqueada → estado "interrupted"), um toque recupera.

import { requestWakeLock } from './wake-lock.js';

const GESTURE_EVENTS = ['pointerdown', 'touchend', 'keydown'];

export function setupAudioUnlock(ctx, onStateChange) {
  let silencePlayed = false;

  function unlock() {
    if (ctx.state !== 'running') {
      ctx.resume().catch(() => { /* sem gesto válido: tentamos no próximo toque */ });
    }
    // Truque para iOS antigos: tocar 1 amostra de silêncio dentro do gesto.
    if (!silencePlayed) {
      const source = ctx.createBufferSource();
      source.buffer = ctx.createBuffer(1, 1, ctx.sampleRate);
      source.connect(ctx.destination);
      source.start(0);
      silencePlayed = true;
    }
    requestWakeLock();
  }

  for (const eventName of GESTURE_EVENTS) {
    document.addEventListener(eventName, unlock, { passive: true });
  }

  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') unlock();
  });

  ctx.addEventListener('statechange', () => onStateChange(ctx.state));
  onStateChange(ctx.state);

  return unlock;
}
