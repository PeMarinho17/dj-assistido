// "Esta passagem não ficou boa": sugere o que pôr no lugar da música, ou uma
// para pôr no meio das duas. Tocar numa sugestão já muda o set.

import { matchWords } from './auto-dj-words.js';
import { coverImage } from './cover-art.js';
import { formatDecimal } from './format.js';
import { splitArtist } from './now-playing-view.js';
import { fitsBetween } from './set-plan.js';

// before → entry é a passagem; after vem depois. pool: a biblioteca; used: as do set.
// onSwap(novoId) / onInsert(novoId)
export function openSetFix({ before, entry, after, match, pool, used, onSwap, onInsert }) {
  const title = (e) => splitArtist(e.name).title;
  const dialog = document.createElement('dialog');
  dialog.className = 'sheet set-fix';
  dialog.setAttribute('aria-label', 'Melhorar a passagem');
  const ways = [
    { label: `Trocar "${title(entry)}"`, options: () => fitsBetween(pool, before, after, used), pick: onSwap },
    { label: 'Pôr uma no meio', options: () => fitsBetween(pool, before, entry, used), pick: onInsert },
  ];
  const tabs = make('div', 'sheet-chips');
  const list = make('ol', 'fix-list');
  tabs.append(...ways.map((way) => {
    const button = make('button', 'btn btn-chip', way.label);
    button.type = 'button';
    button.addEventListener('click', () => show(way));
    return button;
  }));

  function show(way) {
    ways.forEach((other, i) => tabs.children[i].classList.toggle('is-active', other === way));
    const options = way.options();
    list.replaceChildren(...options.map((option) => row(option, () => { dialog.close(); way.pick(option.entry.id); })));
    if (!options.length) list.append(make('li', 'fix-empty', 'Todas as músicas da biblioteca já estão neste set.'));
  }

  const close = make('button', 'btn', 'Deixar como está');
  close.type = 'button';
  close.addEventListener('click', () => dialog.close());
  const footer = make('div', 'sheet-actions');
  footer.append(close);
  dialog.append(
    make('h3', '', `De "${title(before)}" para "${title(entry)}"`),
    make('p', 'fix-now', `Agora: ${match ? `${match.label}, ${matchWords(match)}` : 'sem BPM para comparar'}.`),
    tabs, list, footer,
  );
  dialog.addEventListener('click', (event) => { if (event.target === dialog) dialog.close(); });
  dialog.addEventListener('close', () => dialog.remove());
  show(ways[0]);
  document.body.append(dialog);
  dialog.showModal();

  function row({ entry: option, match: fit, label }, pick) {
    const li = make('li');
    const button = make('button', 'fix-option');
    button.type = 'button';
    const text = make('span', 'fix-text');
    text.append(
      make('b', '', title(option)),
      make('small', '', [option.summary.bpm && `${formatDecimal(option.summary.bpm)} BPM`, matchWords(fit)].filter(Boolean).join(', ')),
    );
    button.append(coverImage(option.cover, 'track-cover'), text, make('span', `track-match is-${label}`, label));
    button.addEventListener('click', pick);
    li.append(button);
    return li;
  }
}

function make(tag, className = '', text = '') {
  const element = document.createElement(tag);
  if (className) element.className = className;
  if (text) element.textContent = text;
  return element;
}
