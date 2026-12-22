// Pitch fader + nudge de um deck.
//
// PITCH: muda a velocidade (e o BPM) com precisão. Faixa de ±8% (padrão dos
// CDJs), ±16% ou ±50%. O arraste é relativo (touch-slider), então dá para
// fazer ajustes bem pequenos com o dedo.
// NUDGE (◀◀ ▶▶): enquanto você segura, a música anda 4% mais devagar/rápido.
// Serve para "empurrar" a batida e alinhar na mão, como se encostasse no disco.

import { makeMultiTouch } from './touch-slider.js';

const RANGES = [8, 16, 50];      // ±% da faixa do pitch
const NUDGE_AMOUNT = 0.04;
const TRAVEL_PX = 320;           // arraste do mínimo ao máximo (mais que o trilho: ajuste fino)
const SLIDER_STEPS = 1000;       // slider vai de -1000 a +1000

export function createPitchView(deck, root, showMessage, actions) {
  let rangeIndex = 0;
  let dragging = false;

  const slider = root.querySelector('.pitch-fader');
  const rangeButton = root.querySelector('.pitch-range');
  slider.min = String(-SLIDER_STEPS);
  slider.max = String(SLIDER_STEPS);
  slider.step = '1';
  slider.value = '0';
  slider.dataset.travel = String(TRAVEL_PX);
  makeMultiTouch(slider);

  const range = () => RANGES[rangeIndex] / 100;

  slider.addEventListener('pointerdown', () => { dragging = true; });
  window.addEventListener('pointerup', () => { dragging = false; });
  window.addEventListener('pointercancel', () => { dragging = false; });
  slider.addEventListener('input', () => {
    if (blocked()) return;
    deck.setRate(1 + (Number(slider.value) / SLIDER_STEPS) * range());
  });

  const keylockButton = root.querySelector('.btn-keylock');
  keylockButton.addEventListener('click', () => {
    if (!deck.keylockNode) {
      showMessage('Keylock indisponível neste navegador (precisa de AudioWorklet).');
      return;
    }
    deck.setKeylock(!deck.keylock);
    showMessage(deck.keylock
      ? `Deck ${deck.label}: keylock ligado. A velocidade muda, o tom fica o original.`
      : `Deck ${deck.label}: keylock desligado. Acelerar volta a deixar o som mais agudo, como num toca-discos.`);
  });

  rangeButton.addEventListener('click', () => {
    rangeIndex = (rangeIndex + 1) % RANGES.length;
    showMessage(`Deck ${deck.label}: pitch de ±${RANGES[rangeIndex]}%.`);
  });

  for (const button of root.querySelectorAll('.btn-nudge')) {
    const direction = Number(button.dataset.nudge);
    const release = () => {
      if (deck.nudge !== 1) deck.setNudge(1);
      button.classList.remove('is-on');
    };
    button.addEventListener('pointerdown', (event) => {
      if (blocked() || !deck.isPlaying) return;
      button.setPointerCapture(event.pointerId);
      deck.setNudge(1 + direction * NUDGE_AMOUNT);
      button.classList.add('is-on');
    });
    button.addEventListener('pointerup', release);
    button.addEventListener('pointercancel', release);
    button.addEventListener('lostpointercapture', release);
    button.addEventListener('contextmenu', (event) => event.preventDefault());
  }

  function blocked() {
    const reason = actions.locked();
    if (reason) showMessage(reason);
    return Boolean(reason);
  }

  // A cada quadro: o slider segue a velocidade do deck (o SYNC e o Auto DJ
  // também mudam a velocidade), menos enquanto o dedo está nele.
  function render() {
    const ready = deck.isLoaded && !deck.isLoading;
    slider.disabled = !ready;
    for (const button of root.querySelectorAll('.btn-nudge')) button.disabled = !ready;
    keylockButton.classList.toggle('is-on', deck.keylock);
    keylockButton.disabled = !deck.keylockNode;
    const label = `±${RANGES[rangeIndex]}%`;
    if (rangeButton.textContent !== label) rangeButton.textContent = label;
    if (!dragging) {
      const value = Math.round(((deck.rate - 1) / range()) * SLIDER_STEPS);
      const clamped = String(Math.max(-SLIDER_STEPS, Math.min(SLIDER_STEPS, value)));
      if (slider.value !== clamped) slider.value = clamped;
    }
  }

  return { render };
}
