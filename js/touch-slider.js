// Deixa arrastar vários sliders ao mesmo tempo, um dedo em cada.
// O slider nativo do Safari no iPad só acompanha um dedo por vez, então aqui
// cada dedo (pointerId) é seguido por conta própria.
// O arraste é relativo: encostou em qualquer ponto do trilho, o slider anda
// junto com o dedo a partir de onde estava (não pula, igual fader de verdade).
// Com data-travel, o dedo precisa andar essa distância (px) para ir do mínimo ao
// máximo, mesmo que o trilho seja menor: dá para ajustar fino em pouco espaço.
// O <input type="range"> continua existindo: value, disabled e o evento
// 'input' funcionam como antes, então o resto do código não muda.

const drags = new Map(); // pointerId -> { slider, startX, startValue, unitsPerPx }

export function makeMultiTouch(slider) {
  // Impede o Safari de tratar o toque do jeito dele (um dedo só).
  slider.addEventListener('touchstart', (e) => e.preventDefault(), { passive: false });
  slider.addEventListener('pointerdown', (e) => startDrag(slider, e));
  slider.addEventListener('pointermove', moveDrag);
  slider.addEventListener('pointerup', endDrag);
  slider.addEventListener('pointercancel', endDrag);
}

function startDrag(slider, e) {
  if (slider.disabled || (e.pointerType === 'mouse' && e.button !== 0)) return;
  e.preventDefault();
  slider.setPointerCapture(e.pointerId);
  const min = Number(slider.min);
  const max = Number(slider.max);
  const length = Math.max(1, Number(slider.dataset.travel) || slider.getBoundingClientRect().width);
  drags.set(e.pointerId, {
    slider,
    startX: e.clientX,
    startValue: Number(slider.value),
    unitsPerPx: (max - min) / length,
  });
}

function moveDrag(e) {
  const drag = drags.get(e.pointerId);
  if (!drag) return;
  const { slider } = drag;
  if (slider.disabled) return;
  const target = drag.startValue + (e.clientX - drag.startX) * drag.unitsPerPx;
  const clamped = Math.min(Number(slider.max), Math.max(Number(slider.min), Math.round(target)));
  if (clamped === Number(slider.value)) return;
  slider.value = String(clamped);
  slider.dispatchEvent(new Event('input', { bubbles: true }));
}

function endDrag(e) {
  drags.delete(e.pointerId);
}
