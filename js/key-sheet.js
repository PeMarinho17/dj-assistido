// Janela para corrigir o tom de uma música: os 24 tons, um botão que toca o
// acorde para comparar de ouvido, e a volta para o tom que o app achou.

import { MAJOR_KEYS, MINOR_KEYS, keyNameOf } from './key-names.js';

// env: { fixed: você já corrigiu?, play(camelot), save(camelot ou null) }
export function openKeySheet(entry, env) {
  let chosen = entry.summary?.key?.camelot ?? null;
  const dialog = document.createElement('dialog');
  dialog.className = 'sheet key-sheet';
  dialog.setAttribute('aria-label', `Tom de ${entry.name}`);
  dialog.addEventListener('click', (event) => { if (event.target === dialog) dialog.close(); });
  dialog.addEventListener('close', () => dialog.remove());

  const title = make('h3', '', 'Qual é o tom?');
  title.tabIndex = -1;
  const buttons = [];
  const grid = (keys) => {
    const box = make('div', 'key-grid');
    for (const camelot of keys) {
      const button = makeButton('', () => { chosen = camelot; draw(); });
      button.append(make('b', '', camelot), make('span', '', keyNameOf(camelot)));
      buttons.push({ camelot, button });
      box.append(button);
    }
    return box;
  };
  const listen = makeButton('Ouvir o acorde', () => env.play(chosen));
  const save = makeButton('Salvar', () => { env.save(chosen); dialog.close(); }, 'btn-add');
  const actions = make('div', 'sheet-actions');
  if (env.fixed) actions.append(makeButton('Voltar ao que o app achou', () => { env.save(null); dialog.close(); }));
  actions.append(listen, save);

  dialog.append(
    title,
    make('p', 'key-song', entry.name),
    make('p', 'key-hint', 'Com a música tocando, toque em Ouvir. Soou afinado junto? É esse. O acorde sai na caixa, então faça antes da festa.'),
    make('h4', '', 'Menor'), grid(MINOR_KEYS),
    make('h4', '', 'Maior'), grid(MAJOR_KEYS),
    actions,
  );

  function draw() {
    for (const { camelot, button } of buttons) {
      button.classList.toggle('is-on', camelot === chosen);
      button.setAttribute('aria-pressed', String(camelot === chosen));
    }
    listen.disabled = save.disabled = !chosen;
  }
  draw();
  document.body.append(dialog);
  dialog.showModal();
  title.focus();
}

function make(tag, className, text = '') {
  const element = document.createElement(tag);
  element.className = className;
  element.textContent = text;
  return element;
}

function makeButton(text, onClick, className = '') {
  const button = make('button', `btn ${className}`, text);
  button.type = 'button';
  button.addEventListener('click', onClick);
  return button;
}
