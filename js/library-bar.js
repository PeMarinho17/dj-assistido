// Parte de cima da biblioteca: as listas (Todas, Favoritas, playlists, sets…) e o
// painel de filtros. Guarda o que está escolhido; quem lista é a library-view.js.

import { ask } from './ask.js';
import { FILTER_GROUPS, countFilters, noFilters } from './library-filter.js';
import { twoTaps } from './song-sheet.js';

// Listas que o app faz sozinho. show: só aparecem quando têm alguma coisa.
const FIXED = [
  { id: 'all', name: 'Todas' },
  { id: 'favorites', name: 'Favoritas', icon: 'star' },
  { id: 'duplicates', name: 'Repetidas', icon: 'copy', onlyIfAny: true },
  { id: 'failed', name: 'Sem análise', icon: 'warning', onlyIfAny: true },
];

// getQuery(): o texto da busca. onChange(): escolheram outra coisa.
export function createLibraryBar({ root, meta, library, getQuery, setQuery, onChange }) {
  const lists = root.querySelector('.library-lists');
  const panel = root.querySelector('.library-filters');
  const toggle = root.querySelector('.library-filter-toggle');
  let selected = 'all';
  let filters = noFilters();
  let drawn = '';

  const pick = (id) => { selected = id; onChange(); };
  toggle.addEventListener('click', () => { panel.hidden = !panel.hidden; onChange(); });

  // counts: { all, favorites, duplicates, failed, [id da playlist] }
  function render(counts) {
    if (selected !== 'all' && !meta.list(selected) && !meta.set(selected) && !FIXED.some((f) => f.id === selected && (!f.onlyIfAny || counts[f.id]))) selected = 'all';
    const picked = countFilters(filters);
    toggle.textContent = picked ? `Filtros (${picked})` : 'Filtros';
    toggle.classList.toggle('is-active', picked > 0);
    toggle.setAttribute('aria-expanded', String(!panel.hidden));
    const tags = meta.allTags(library.entries.map((e) => e.id));
    const state = JSON.stringify([selected, counts, meta.lists.map((l) => l.name), meta.sets.map((s) => s.name), filters, tags, Boolean(getQuery())]);
    if (state === drawn) return;   // não refaz os botões debaixo do dedo
    drawn = state;
    drawLists(counts);
    drawPanel(tags);
  }

  function drawLists(counts) {
    const scroll = lists.scrollLeft;
    const fixed = FIXED.filter((f) => !f.onlyIfAny || counts[f.id]);
    lists.replaceChildren(
      ...[...fixed, ...meta.lists.map((l) => ({ ...l, icon: l.rule ? 'sparkle' : 'music' })),
        ...meta.sets.filter((s) => s.songs.length).map((s) => ({ ...s, icon: 'set' }))].map(({ id, name, icon }) => {
        const button = chip(`${name} ${counts[id] ?? 0}`, selected === id, () => pick(id));
        if (icon) button.dataset.icon = icon;
        return button;
      }),
      Object.assign(chip('Nova playlist', false, async () => {
        const name = await ask({ title: 'Nova playlist', placeholder: 'Nome da playlist' });
        if (name) pick(meta.createList(name).id);
      }), { className: 'btn btn-chip library-new-list' }),
    );
    lists.lastElementChild.dataset.icon = 'plus';
    lists.scrollLeft = scroll;
  }

  function drawPanel(tags) {
    const groups = [...FILTER_GROUPS, ...(tags.length ? [{ id: 'tags', label: 'Etiquetas', options: tags.map((t) => ({ id: t, label: t })) }] : [])];
    const footer = document.createElement('div');
    footer.className = 'filter-footer';
    const clear = chip('Limpar filtros', false, () => { filters = noFilters(); onChange(); });
    const save = chip('Salvar como playlist inteligente', false, async () => {
      const name = await ask({ title: 'Playlist inteligente', placeholder: 'Nome (ela se atualiza sozinha)' });
      if (!name) return;
      const list = meta.createList(name, { rule: { filters, query: getQuery() } });
      filters = noFilters();
      setQuery('');
      panel.hidden = true;
      pick(list.id);
    });
    save.dataset.icon = 'sparkle';
    clear.disabled = !countFilters(filters);
    save.disabled = !countFilters(filters) && !getQuery();
    footer.append(clear, save);
    panel.replaceChildren(...groups.map((group) => {
      const row = document.createElement('div');
      row.className = 'filter-group';
      const label = document.createElement('span');
      label.className = 'filter-label';
      label.textContent = group.label;
      row.append(label, ...group.options.map((option) => {
        const on = filters[group.id].includes(option.id);
        return chip(option.label, on, () => {
          filters = { ...filters, [group.id]: on ? filters[group.id].filter((id) => id !== option.id) : [...filters[group.id], option.id] };
          onChange();
        });
      }));
      return row;
    }), footer);
  }

  // Botões da playlist aberta: mudar o nome e apagar (as músicas ficam).
  function listActions() {
    const list = meta.list(selected);
    if (!list) return [];
    return [
      chip('Mudar nome', false, async () => {
        const name = await ask({ title: 'Nome da playlist', value: list.name });
        if (name) meta.renameList(list.id, name);
      }),
      twoTaps(chip('Apagar playlist', false), 'Apagar mesmo?', () => { meta.removeList(list.id); pick('all'); }),
    ];
  }

  return {
    render, listActions, pick,
    get selected() { return selected; },
    get filters() { return filters; },
    get isPanelOpen() { return !panel.hidden; },
  };
}

function chip(label, on, onClick) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'btn btn-chip';
  button.classList.toggle('is-active', on);
  button.setAttribute('aria-pressed', String(on));
  button.textContent = label;
  if (onClick) button.addEventListener('click', onClick);
  return button;
}
