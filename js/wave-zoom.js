// Zoom das duas ondas: dois dedos na MESMA onda abrem ou fecham (no PC, a roda
// do mouse). Vale para as duas juntas, senão as batidas não se comparam mais.
// Um dedo em cada onda continua sendo o jog dos dois decks.

const MIN = 0.4;    // mais música na tela
const MAX = 4;      // batida por batida
const SNAP = 0.07;  // perto do normal, gruda no normal

let level = 1;
export const waveZoom = () => level;
export function setWaveZoom(value) {
  const limited = Math.min(MAX, Math.max(MIN, value));
  level = Math.abs(limited - 1) < SNAP ? 1 : limited;
}

// onStart: chamado quando o segundo dedo encosta (o jog solta a música).
export function setupWaveZoom(canvas, onStart) {
  const fingers = new Map();
  let startGap = 0;
  let startLevel = 1;
  const gap = () => { const [a, b] = [...fingers.values()]; return Math.max(20, Math.hypot(a.x - b.x, a.y - b.y)); };

  canvas.addEventListener('pointerdown', (event) => {
    fingers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (fingers.size !== 2) return;
    startGap = gap();
    startLevel = level;
    onStart();
  });
  canvas.addEventListener('pointermove', (event) => {
    if (!fingers.has(event.pointerId)) return;
    fingers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (fingers.size === 2) setWaveZoom(startLevel * (gap() / startGap));
  });
  const lift = (event) => fingers.delete(event.pointerId);
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) canvas.addEventListener(type, lift);
  canvas.addEventListener('wheel', (event) => {
    event.preventDefault();
    setWaveZoom(level * Math.exp(-event.deltaY / 500));
  }, { passive: false });
  return { isPinching: () => fingers.size > 1 };
}
