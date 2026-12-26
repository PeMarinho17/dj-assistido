// Ficha da música: corrigir nome e artista, favoritar, etiquetas, playlists,
// informações, analisar de novo e tirar da biblioteca. Cada mudança já fica salva.

import { ask } from './ask.js';
import { coverImage } from './cover-art.js';
import { formatDecimal, formatTime } from './format.js';
import { splitArtist } from './now-playing-view.js';
import { dayLabel } from './play-history.js';

// env: { library, meta, isInUse(id), rename(entry, { artist, title }), fixKey(entry), say(text) }
export function openSongSheet(entry, env) {
  const { library, meta } = env;
  const dialog = document.createElement('dialog');
  dialog.className = 'sheet song-sheet';
  dialog.setAttribute('aria-label', `Ficha de ${entry.name}`);
  dialog.addEventListener('click', (event) => { if (event.target === dialog) dialog.close(); });
  dialog.addEventListener('close', () => { saveName(); dialog.remove(); });

  const known = splitArtist(entry.name);
  const title = field('Música', known.title);
  const artist = field('Artista', known.artist, entry.tags?.artist);
  function saveName() {
    const next = { title: title.input.value.trim(), artist: artist.input.value.trim() };
    if (!next.title || (next.title === known.title && next.artist === known.artist)) return;
    Object.assign(known, next);
    env.rename(entry, next);
  }
  for (const { input } of [title, artist]) {
    input.addEventListener('change', saveName);
    input.addEventListener('keydown', (event) => { if (event.key === 'Enter') input.blur(); });
  }

  const header = box('sheet-header', coverImage(entry.cover, 'sheet-cover'), box('sheet-fields', title.root, artist.root));
  const favorite = button('Favorita', 'star', () => { meta.update(entry.id, { favorite: !meta.song(entry.id).favorite }); draw(); });
  favorite.classList.add('btn-star');
  const again = button('Analisar de novo', 'release', () => {
    library.reanalyze([entry.id]);
    env.say(`"${entry.name}" vai ser analisada de novo.`);
    dialog.close();
  });
  const key = button('Corrigir tom', '', () => { dialog.close(); env.fixKey(entry); });
  key.disabled = !entry.summary;
  const remove = twoTaps(button('Tirar da biblioteca', 'trash'), 'Tirar mesmo?', () => {
    dialog.close();
    library.remove(entry.id);
    env.say(`"${entry.name}" saiu da biblioteca.`);
  });
  const lists = document.createElement('div');
  const tags = document.createElement('div');
  lists.className = tags.className = 'sheet-chips';
  const facts = document.createElement('dl');
  facts.className = 'sheet-facts';
  facts.append(...factsOf(entry, meta.song(entry.id)).flatMap(([name, value]) => [text('dt', name), text('dd', value)]));

  dialog.append(
    header, favorite,
    text('h3', 'Playlists'), lists,
    text('h3', 'Etiquetas'), tags,
    facts,
    box('sheet-actions', key, again, remove, button('Pronto', '', () => dialog.close(), 'btn-add')),
  );

  function draw() {
    const isFavorite = Boolean(meta.song(entry.id).favorite);
    favorite.classList.toggle('is-on', isFavorite);
    favorite.dataset.icon = isFavorite ? 'star-full' : 'star';
    remove.disabled = env.isInUse(entry.id);
    lists.replaceChildren(
      ...meta.lists.filter((list) => list.songs).map((list) => chip(list.name, meta.isInList(list.id, entry.id), (on) => meta.setInList(list.id, [entry.id], on))),
      button('Nova', 'plus', async () => {
        const name = await ask({ title: 'Nova playlist', placeholder: 'Nome da playlist' });
        if (name) meta.createList(name, { ids: [entry.id] });
        draw();
      }, 'btn-chip'),
    );
    const mine = meta.tagsOf(entry.id);
    tags.replaceChildren(
      ...meta.allTags(library.entries.map((e) => e.id)).map((tag) => chip(tag, mine.includes(tag), (on) => meta.setTag(entry.id, tag, on))),
      button('Nova', 'plus', async () => {
        const name = await ask({ title: 'Nova etiqueta', placeholder: 'Ex.: abertura, pico, sertanejo' });
        if (name) meta.setTag(entry.id, name, true);
        draw();
      }, 'btn-chip'),
    );
  }
  const chip = (label, on, set) => {
    const element = button(label, on ? 'check' : '', () => { set(!on); draw(); }, 'btn-chip');
    element.classList.toggle('is-active', on);
    element.setAttribute('aria-pressed', String(on));
    return element;
  };

  draw();
  document.body.append(dialog);
  dialog.showModal();
  dialog.querySelector('.sheet-cover').tabIndex = -1;
  dialog.querySelector('.sheet-cover').focus();   // o teclado não sobe sozinho
}

export function factsOf(entry, info, now = Date.now()) {
  const s = entry.summary;
  return [
    ['Duração', s && formatTime(s.duration)],
    ['BPM', s?.bpm && formatDecimal(s.bpm)],
    ['Tom', s?.key && `${s.key.camelot} (${s.key.name})${s.key.confidenceLabel === 'baixa' ? ', com dúvida' : s.key.fixed ? ', você corrigiu' : ''}`],
    ['Energia', s && `${s.energy} de 10`],
    ['Álbum', entry.tags?.album],
    ['Gênero', entry.tags?.genre],
    ['Adicionada', info.addedAt && dayLabel(info.addedAt, now)],
    ['Tocou', info.plays ? `${info.plays} ${info.plays === 1 ? 'vez' : 'vezes'}, a última ${dayLabel(info.lastPlay, now)}` : 'ainda não'],
    ['Arquivo', entry.file?.name],
  ].filter(([, value]) => value);
}

// Botão perigoso: só age no segundo toque.
export function twoTaps(element, question, action) {
  const label = element.textContent;
  let timer = 0;
  const reset = () => { clearTimeout(timer); timer = 0; element.textContent = label; };
  element.addEventListener('click', () => {
    if (timer) { reset(); action(); return; }
    element.textContent = question;
    timer = setTimeout(reset, 4000);
  });
  return element;
}

function field(label, value, hint = '') {
  const root = document.createElement('label');
  const input = document.createElement('input');
  input.className = 'sheet-input';
  input.value = value;
  input.placeholder = hint || (label === 'Artista' ? 'sem artista' : '');
  input.maxLength = 120;
  root.append(text('span', label), input);
  return { root, input };
}

function button(label, icon, onClick, className = '') {
  const element = document.createElement('button');
  element.type = 'button';
  element.className = `btn ${className}`;
  element.textContent = label;
  if (icon) element.dataset.icon = icon;
  if (onClick) element.addEventListener('click', onClick);
  return element;
}
function box(className, ...children) {
  const div = document.createElement('div');
  div.className = className;
  div.append(...children);
  return div;
}
function text(tag, value) {
  const element = document.createElement(tag);
  element.textContent = value;
  return element;
}
