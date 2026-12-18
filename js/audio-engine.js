// Cria o AudioContext e o volume master.
// O contexto pode ser criado antes do toque: ele só nasce "suspended"
// e a gente chama resume() no primeiro toque (ver audio-unlock.js).

export function createAudioEngine() {
  // Safari 17+: "playback" diz ao iOS que isto é um player de música.
  // Assim o som toca mesmo com o modo silencioso ligado.
  if (navigator.audioSession) {
    try { navigator.audioSession.type = 'playback'; } catch { /* sem suporte */ }
  }

  const AudioContextClass = window.AudioContext || window.webkitAudioContext;
  const ctx = new AudioContextClass();

  const master = ctx.createGain();
  master.connect(ctx.destination);

  return { ctx, master };
}
