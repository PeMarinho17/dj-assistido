// Arrastar para mudar a ordem de uma lista, com o dedo ou o mouse, pela alça de
// cada linha. No teclado: setas para cima e para baixo na alça.
//
// A linha arrastada nunca sai do lugar no HTML (as outras é que passam por ela):
// no iPad, mexer no elemento que está debaixo do dedo faz o toque se perder.

const EDGE = 70;          // perto da borda a lista rola sozinha
const SCROLL_STEP = 12;

// onDrop(from, to): só quando a posição mudou de verdade.
export function setupDragOrder(list, handleSelector, onDrop) {
  let drag = null;

  list.addEventListener('pointerdown', (event) => {
    const row = event.target.closest(handleSelector)?.closest('li');
    if (!row || drag || event.button > 0) return;
    event.preventDefault();
    drag = { row, id: event.pointerId, from: indexOf(row), y: event.clientY, grip: event.clientY - row.getBoundingClientRect().top, frame: 0 };
    list.setPointerCapture(event.pointerId);
    row.classList.add('is-dragging');
    list.classList.add('is-sorting');
    drag.frame = requestAnimationFrame(follow);
  });
  list.addEventListener('pointermove', (event) => { if (drag?.id === event.pointerId) drag.y = event.clientY; });
  list.addEventListener('pointerup', finish);
  list.addEventListener('pointercancel', finish);

  list.addEventListener('keydown', (event) => {
    const step = { ArrowUp: -1, ArrowDown: 1 }[event.key];
    const row = event.target.closest(handleSelector)?.closest('li');
    if (!step || !row) return;
    event.preventDefault();
    const to = indexOf(row) + step;
    if (to < 0 || to >= list.children.length) return;
    onDrop(indexOf(row), to);
    list.children[to]?.querySelector(handleSelector)?.focus();
  });

  const indexOf = (row) => [...list.children].indexOf(row);
  const middle = (row) => { const r = row.getBoundingClientRect(); return r.top + r.height / 2; };

  function follow() {
    if (!drag) return;
    const { row, y, grip } = drag;
    const box = list.getBoundingClientRect();
    if (y < box.top + EDGE) list.scrollTop -= SCROLL_STEP;
    else if (y > box.bottom - EDGE) list.scrollTop += SCROLL_STEP;
    place(y);
    row.style.transform = '';
    row.style.transform = `translateY(${y - grip - row.getBoundingClientRect().top}px)`;
    drag.frame = requestAnimationFrame(follow);
  }

  function place(y) {
    const { row } = drag;
    while (row.previousElementSibling && y < middle(row.previousElementSibling)) row.after(row.previousElementSibling);
    while (row.nextElementSibling && y > middle(row.nextElementSibling)) row.before(row.nextElementSibling);
  }

  function finish(event) {
    if (drag?.id !== event.pointerId) return;
    if (event.type === 'pointerup') place(event.clientY);
    const { row, from, frame } = drag;
    cancelAnimationFrame(frame);
    drag = null;
    row.style.transform = '';
    row.classList.remove('is-dragging');
    list.classList.remove('is-sorting');
    const to = indexOf(row);
    if (to !== from) onDrop(from, to);
  }

  return { get isActive() { return Boolean(drag); } };
}
