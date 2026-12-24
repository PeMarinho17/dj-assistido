// Selecionar várias músicas e fazer a mesma coisa com todas (barra de baixo).

import { ask } from './ask.js';
import { songKey } from './library-meta.js';
import { splitArtist } from './now-playing-view.js';
import { twoTaps } from './song-sheet.js';

// env: { library, meta, isInUse(id), rename(entry, nome), queueSongs(ids), openList(), visibleIds(), say, onChange }
export function createLibraryPick({ bar, toggle, env }) {
  const { library, meta } = env;
  const picked = new Set();
  let active = false;

  const count = document.createElement('strong');
  count.className = 'pick-count';
  const all = button('Todas', 'check', () => {
    const visible = env.visibleIds();
    const everything = visible.every((id) => picked.has(id));
    for (const id of visible) if (everything) picked.delete(id); else picked.add(id);
  });
  const fromList = button('Tirar da playlist', '', () => {
    meta.setInList(env.openList(), ids(), false);
    done(`${amount()} fora da playlist.`);
  });
  const remove = twoTaps(button('Tirar', 'trash'), 'Tirar mesmo?', () => {
    const free = ids().filter((id) => !env.isInUse(id));
    const kept = picked.size - free.length;
    library.removeMany(free);
    done(`${plural(free.length)} fora da biblioteca.${kept ? ' As que estão num deck ficaram.' : ''}`);
  });
  const needsPick = [
    button('Favoritar', 'star', () => {
      const on = !ids().every((id) => meta.song(id).favorite);
      for (const id of ids()) meta.update(id, { favorite: on });
      done(on ? `${amount()} nas favoritas.` : `${amount()} fora das favoritas.`);
    }),
    button('Playlist', 'music', async () => {
      const options = meta.lists.filter((l) => l.songs).map((l) => ({ label: l.name, value: l }));
      const answer = await ask({ title: `${amount()}: pôr em qual playlist?`, placeholder: 'Ou o nome de uma nova', options, confirm: 'Criar' });
      if (!answer) return;
      if (answer.id) meta.setInList(answer.id, ids(), true);
      else meta.createList(answer, { ids: ids() });
      done(`${amount()} em "${answer.name ?? answer}".`);
    }),
    button('Set', 'set', async () => {
      const options = meta.sets.map((s) => ({ label: s.name, value: s }));
      const answer = await ask({ title: `${amount()}: pôr em qual set?`, placeholder: 'Ou o nome de um novo', options, confirm: 'Criar' });
      if (!answer) return;
      if (answer.id) meta.updateSet(answer.id, { songs: [...new Set([...answer.songs, ...ids().map(songKey)])] });
      else meta.createSet(answer, ids());
      done(`${amount()} no set "${answer.name ?? answer}".`);
    }),
    button('Etiqueta', 'plus', async () => {
      const options = meta.allTags(library.entries.map((e) => e.id)).map((t) => ({ label: t, value: t }));
      const tag = await ask({ title: `${amount()}: qual etiqueta?`, placeholder: 'Ou uma nova', options, confirm: 'Pôr' });
      if (!tag) return;
      for (const id of ids()) meta.setTag(id, tag, true);
      done(`${amount()} com a etiqueta "${tag}".`);
    }),
    button('Artista', 'ear', async () => {
      const artist = await ask({ title: `${amount()}: qual é o artista?`, placeholder: 'Nome do artista' });
      if (!artist) return;
      for (const id of ids()) {
        const entry = library.find(id);
        if (entry) env.rename(entry, { title: splitArtist(entry.name).title, artist });
      }
      done(`Artista de ${plural(picked.size)}: ${artist}.`);
    }),
    button('Fila do Auto DJ', 'infinity', () => { env.queueSongs(ids()); done(); }),
    button('Analisar de novo', 'release', () => { library.reanalyze(ids()); done(`${amount()} na fila de análise.`); }),
    fromList,
    remove,
  ];
  const actions = document.createElement('div');
  actions.className = 'pick-actions';
  actions.append(all, ...needsPick);
  bar.append(count, actions);
  toggle.addEventListener('click', () => setActive(!active));

  const ids = () => [...picked];
  const plural = (n) => `${n} ${n === 1 ? 'música' : 'músicas'}`;
  const amount = () => plural(picked.size);

  function done(text) {
    if (text) env.say(text);
    setActive(false);
  }
  function setActive(on) {
    active = on;
    picked.clear();
    render();
    env.onChange();
  }
  function render() {
    for (const id of picked) if (!library.find(id)) picked.delete(id);
    bar.hidden = !active;
    toggle.textContent = active ? 'Cancelar' : 'Selecionar';
    toggle.classList.toggle('is-active', active);
    count.textContent = picked.size ? `${picked.size} ${picked.size === 1 ? 'escolhida' : 'escolhidas'}` : 'Toque nas músicas';
    for (const element of needsPick) element.disabled = !picked.size;
    fromList.hidden = !meta.list(env.openList())?.songs;
  }
  function button(label, icon, onClick) {
    const element = document.createElement('button');
    element.type = 'button';
    element.className = 'btn btn-chip';
    element.textContent = label;
    if (icon) element.dataset.icon = icon;
    if (onClick) element.addEventListener('click', async () => { await onClick(); render(); env.onChange(); });
    return element;
  }

  return {
    render,
    stop: () => active && setActive(false),
    toggle(id) { if (picked.has(id)) picked.delete(id); else picked.add(id); render(); env.onChange(); },
    has: (id) => picked.has(id),
    get isActive() { return active; },
  };
}
