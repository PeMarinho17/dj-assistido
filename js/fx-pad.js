// Quadro de efeitos (XY): encoste e o efeito entra; solte e ele sai.
//   para os lados = tamanho em tempos (¼ a 4)     para cima = mais efeito
// Com o ON ligado, o efeito fica mesmo depois de soltar.

import { DIVISIONS } from './beat-fx.js';
import { loopLabel } from './deck-tools.js';

// Ponto do quadro (0 a 1 em cada eixo, y para baixo) → ajustes do efeito.
export function padToFx(x, y) {
  const index = Math.min(DIVISIONS.length - 1, Math.max(0, Math.floor(x * DIVISIONS.length)));
  return { division: DIVISIONS[index], amount: Math.min(1, Math.max(0, 1 - y)) };
}

// getUnit(): BeatFx do deck escolhido
export function createFxPad(getUnit) {
  const root = document.createElement('div');
  root.className = 'fx-pad';
  root.setAttribute('role', 'group');
  root.setAttribute('aria-label', 'Quadro de efeitos: encoste para ligar. Para os lados muda o tamanho em tempos, para cima aumenta o efeito');
  const columns = DIVISIONS.map((beats) => {
    const column = document.createElement('span');
    column.className = 'fx-pad-column';
    column.textContent = loopLabel(beats);
    root.append(column);
    return column;
  });
  const hint = document.createElement('span');
  hint.className = 'fx-pad-hint';
  hint.textContent = 'Encoste e segure';
  root.append(hint);
  const dot = document.createElement('span');
  dot.className = 'fx-pad-dot';
  root.append(dot);

  let pointer = null;
  let unit = null;   // o deck em que o dedo começou, mesmo se trocarem a escolha no meio

  function move(event) {
    const rect = root.getBoundingClientRect();
    const { division, amount } = padToFx((event.clientX - rect.left) / rect.width, (event.clientY - rect.top) / rect.height);
    if (division !== unit.division) unit.setDivision(division);
    unit.setAmount(amount);
  }
  function release(event) {
    if (event.pointerId !== pointer) return;
    pointer = null;
    unit.hold(false);
    unit = null;
  }
  root.addEventListener('touchstart', (e) => e.preventDefault(), { passive: false });
  root.addEventListener('pointerdown', (event) => {
    if (pointer !== null || (event.pointerType === 'mouse' && event.button !== 0)) return;
    pointer = event.pointerId;
    unit = getUnit();
    root.setPointerCapture(pointer);
    move(event);
    unit.hold(true);
  });
  root.addEventListener('pointermove', (event) => { if (event.pointerId === pointer) move(event); });
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) root.addEventListener(type, release);
  root.addEventListener('contextmenu', (e) => e.preventDefault());

  let shown = '';
  function render() {
    const now = getUnit();
    const key = `${now.division}|${now.amount.toFixed(2)}|${now.isActive}`;
    if (key === shown) return;
    shown = key;
    const index = DIVISIONS.indexOf(now.division);
    columns.forEach((column, i) => column.classList.toggle('is-on', i === index));
    dot.style.left = `${((index + 0.5) / DIVISIONS.length) * 100}%`;
    dot.style.top = `${(1 - now.amount) * 100}%`;
    root.classList.toggle('is-active', now.isActive);
  }
  return { root, render };
}
