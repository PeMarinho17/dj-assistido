// Deixa arrastar vários sliders ao mesmo tempo, um dedo em cada.
// O slider nativo do Safari no iPad só acompanha um dedo por vez, então aqui
// cada dedo (pointerId) é seguido por conta própria.
// O arraste é relativo: encostou em qualquer ponto do trilho, o slider anda
// junto com o dedo a partir de onde estava (não pula, igual fader de verdade).
// Com data-vertical, o fader é em pé: arrastar para cima aumenta.
// O <input type="range"> continua existindo: value, disabled e o evento
// 'input' funcionam como antes, então o resto do código não muda.

const drags = new Map(); // pointerId -> { slider, vertical, start, startValue, unitsPerPx }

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
  const vertical = 'vertical' in slider.dataset;
  const box = slider.getBoundingClientRect();
  // data-travel: quantos px de arraste vão do mínimo ao máximo (botão giratório).
  const length = Math.max(1, Number(slider.dataset.travel) || (vertical ? box.height : box.width));
  drags.set(e.pointerId, {
    slider,
    vertical,
    start: vertical ? -e.clientY : e.clientX,
    startValue: Number(slider.value),
    unitsPerPx: (max - min) / length,
  });
}

function moveDrag(e) {
  const drag = drags.get(e.pointerId);
  if (!drag) return;
  const { slider } = drag;
  if (slider.disabled) return;
  const target = drag.startValue + ((drag.vertical ? -e.clientY : e.clientX) - drag.start) * drag.unitsPerPx;
  const clamped = Math.min(Number(slider.max), Math.max(Number(slider.min), Math.round(target)));
  if (clamped === Number(slider.value)) return;
  slider.value = String(clamped);
  slider.dispatchEvent(new Event('input', { bubbles: true }));
}

function endDrag(e) {
  drags.delete(e.pointerId);
}
