// A lista "A seguir" do Auto DJ. Tocar numa música põe ela como a próxima;
// o ✕ tira da fila uma que você escolheu; "Trocar" pede outra ideia para a próxima.

import { matchWords } from './auto-dj-words.js';
import { coverImage } from './cover-art.js';
import { formatDecimal } from './format.js';

export function createQueueView(autoDj, root) {
  let shown = '';

  root.addEventListener('click', (e) => {
    const id = e.target.closest('[data-id]')?.dataset.id;
    if (!id) return;
    if (e.target.closest('.queue-remove')) autoDj.unqueue(id);
    else if (e.target.closest('.queue-swap')) autoDj.swapNext();
    else autoDj.choose(id);
  });

  function render(mixing) {
    const list = autoDj.upcoming();
    const key = list.map((o) => [o.entry.id, o.chosen, o.match?.label, o.entry.cover ? 1 : 0].join(':')).join('|') + `#${mixing}${autoDj.enabled}`;
    if (key === shown) return;
    shown = key;
    root.replaceChildren(...list.map((item, index) => row(item, index, mixing)));
  }

  function row({ entry, chosen, match }, index, mixing) {
    const li = document.createElement('li');
    li.className = 'autodj-option';
    li.dataset.id = entry.id;
    const isNext = index === 0 && autoDj.enabled;
    li.classList.toggle('is-chosen', isNext);
    const s = entry.summary;
    const bpm = `${s.bpm ? formatDecimal(s.bpm) : '?'} BPM, energia ${s.energy}`;
    li.append(
      text('autodj-option-place', index + 1),
      coverImage(entry.cover, 'autodj-option-cover'),
      text('autodj-option-name', entry.name),
      text('autodj-option-info', bpm),
      text('autodj-option-why', isNext && mixing ? 'entrando agora' : matchWords(match)),
    );
    const side = document.createElement('span');
    side.className = 'autodj-option-side';
    if (match?.label === 'arriscada') side.append(text('track-match is-arriscada', 'arriscada'));
    if (!(isNext && mixing)) {
      if (chosen) side.append(button('btn-icon queue-remove', `Tirar "${entry.name}" da fila`, 'close'));
      else if (isNext && list().length > 1) side.append(button('queue-swap', 'Sugerir outra música para agora', 'swap', 'Trocar'));
    }
    li.append(side);
    return li;
  }
  const list = () => autoDj.upcoming();

  return { render };
}

function text(className, value) {
  const span = document.createElement('span');
  span.className = className;
  span.textContent = value;
  return span;
}

function button(className, label, icon, value = '') {
  const element = document.createElement('button');
  element.type = 'button';
  element.className = `btn ${className}`;
  element.dataset.icon = icon;
  element.setAttribute('aria-label', label);
  element.textContent = value;
  return element;
}
