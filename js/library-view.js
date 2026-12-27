// Tela da biblioteca: painel por cima do app (os decks seguem tocando).
// Junta tudo: listas e filtros (library-bar.js), linhas (library-rows.js),
// seleção (library-pick.js) e a ficha da música (song-sheet.js).
//
// "actions" vem do main.js:
//   reference()           → { deck, name, bpm, camelot, energy } da música de referência, ou null
//   canLoad(label)        → false se o deck está tocando (não corta a música da festa)
//   load(entry, label)    → carrega no deck
//   labels()              → os dois decks que estão na tela (com quatro decks, pode ser C ou D)
//   deckOf(id)            → 'A' a 'D' se a música está num deck, senão null
//   setOrder(entries)     → ids na ordem do set planejado (ver set-brain.js)
//   queue                 → { isActive, where, ids, isTaken(id), toggle(id) }: a fila do Auto DJ ou o set que você
//                           está montando (no lugar dos botões A / B)
//   openSet(id)           → abre a tela Montar set
//   queueSongs(ids)       → põe todas na fila do Auto DJ; devolve quantas entraram
//   heardToday(entry)     → já tocou hoje?
//   savedInfo()           → texto sobre o que está guardado no aparelho
//   deckSignature()       → muda quando trocam as músicas dos decks (para redesenhar)

import { compatibility } from './compatibility.js';
import { formatDecimal } from './format.js';
import { createLibraryBar } from './library-bar.js';
import { artistOf, countFilters, findDuplicates, matchesSearch, noFilters, passes } from './library-filter.js';
import { songKey } from './library-meta.js';
import { createLibraryPick } from './library-pick.js';
import { renderRow } from './library-rows.js';
import { splitArtist } from './now-playing-view.js';
import { copyName } from './set-view.js';
import { openSongSheet } from './song-sheet.js';

const titleOf = ({ entry }) => splitArtist(entry.name).title;
const byName = (a, b) => titleOf(a).localeCompare(titleOf(b), 'pt-BR');
const SORTS = {
  match: { label: 'Combina', compare: (a, b) => (b.match?.score ?? -1) - (a.match?.score ?? -1) },
  set: { label: 'Set pronto', compare: (a, b) => a.place - b.place },
  bpm: { label: 'BPM', compare: (a, b) => (a.entry.summary?.bpm ?? 999) - (b.entry.summary?.bpm ?? 999) },
  key: { label: 'Tom', compare: (a, b) => keyOrder(a.entry) - keyOrder(b.entry) },
  energy: { label: 'Energia', compare: (a, b) => (b.entry.summary?.energy ?? 0) - (a.entry.summary?.energy ?? 0) },
  name: { label: 'Nome', compare: byName },
  // Sem artista vai para o fim.
  artist: { label: 'Artista', compare: (a, b) => (artistOf(a.entry) || '\uffff').localeCompare(artistOf(b.entry) || '\uffff', 'pt-BR') || byName(a, b) },
  recent: { label: 'Novas', compare: (a, b) => (b.info.meta.addedAt ?? 0) - (a.info.meta.addedAt ?? 0) },
  plays: { label: 'Tocadas', compare: (a, b) => (b.info.meta.plays ?? 0) - (a.info.meta.plays ?? 0) },
};
const TOAST_MS = 3500;

export function createLibraryView(library, root, actions) {
  const { meta } = library;
  const $ = (selector) => root.querySelector(selector);
  const status = $('.library-status');
  const reference = $('.library-reference');
  const listActions = $('.library-list-actions');
  const list = $('.library-list');
  const empty = $('.library-empty');
  const nothing = $('.library-nothing');
  const search = $('.library-search');
  const sortBar = $('.library-sort');
  const addInput = $('.library-add-input');
  const toast = $('.library-toast');

  let sort = 'match';
  let dirty = true;
  let lastState = '';
  let lastActions = '';
  let shown = [];                                   // ids na tela, na ordem
  let duplicates = { key: '', groups: new Map() };  // só refaz quando a lista muda
  let planned = { key: '', places: new Map() };     // idem, para o Set pronto
  let toastTimer = 0;
  const markDirty = () => { dirty = true; };

  const env = {
    library, meta,
    isInUse: (id) => Boolean(actions.deckOf(id)),
    rename: (entry, name) => library.rename(entry.id, name),
    queueSongs,
    fixKey: (entry) => actions.fixKey(entry, say),
    openList: () => bar.selected,
    visibleIds: () => shown,
    say,
    onChange: markDirty,
  };
  const bar = createLibraryBar({
    root, meta, library, onChange: markDirty,
    getQuery: () => search.value.trim(),
    setQuery: (text) => { search.value = text; },
  });
  const pick = createLibraryPick({ bar: $('.library-pick-bar'), toggle: $('.library-pick'), env });

  for (const [key, { label }] of Object.entries(SORTS)) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'btn btn-chip';
    button.dataset.sort = key;
    button.textContent = label;
    button.addEventListener('click', () => { sort = key; dirty = true; });
    sortBar.append(button);
  }
  search.addEventListener('input', markDirty);
  addInput.addEventListener('change', () => {
    actions.addSongs([...addInput.files]);
    addInput.value = '';
  });

  list.addEventListener('click', (e) => {
    const entry = library.find(e.target.closest('[data-id]')?.dataset.id);
    if (!entry) return;
    if (pick.isActive) { pick.toggle(entry.id); return; }
    const button = e.target.closest('button');
    if (!button || button.disabled) return;
    if (button.matches('.btn-star')) meta.update(entry.id, { favorite: !meta.song(entry.id).favorite });
    else if (button.matches('.btn-queue')) actions.queue.toggle(entry.id);
    else if (button.dataset.load) actions.load(entry, button.dataset.load);
    else openSongSheet(entry, env);
  });
  $('.library-close').addEventListener('click', close);

  function open() { root.hidden = false; dirty = true; update(); }
  function close() { root.hidden = true; pick.stop(); }

  function say(text) {
    toast.textContent = text;
    toast.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { toast.hidden = true; }, TOAST_MS);
  }

  function queueSongs(ids) {
    const { count, heard } = actions.queueSongs(ids, Boolean(meta.set(bar.selected)));
    const out = heard ? ` ${heard} já ${heard === 1 ? 'tocou hoje e ficou' : 'tocaram hoje e ficaram'} de fora.` : '';
    say(count ? `${count} ${count === 1 ? 'música' : 'músicas'} na fila do Auto DJ${meta.set(bar.selected) ? ', na ordem do set' : ', na ordem que combina'}.${out}` : heard ? 'Todas estas já tocaram hoje: nenhuma entrou na fila.' : 'Nenhuma pôde entrar na fila (espere a análise).');
  }

  // Chamado a cada quadro: só redesenha se algo mudou.
  function update() {
    if (root.hidden) return;
    const ref = actions.reference();
    const state = [
      ref ? `${ref.deck}|${ref.name}|${ref.bpm.toFixed(2)}|${ref.camelot}` : '-',
      ...actions.labels().map((label) => `${label}${actions.canLoad(label)}`), meta.version,
      actions.deckSignature(), actions.queue.isActive, actions.queue.ids,
    ].join('|');
    if (!dirty && state === lastState) return;
    dirty = false;
    lastState = state;
    render(ref);
  }

  function render(ref) {
    const pending = library.pendingCount;
    const ready = library.entries.filter((e) => e.status === 'ready').length;
    status.textContent = pending
      ? `Analisando ${ready + 1} de ${library.entries.length}${library.current ? `: ${library.current.name}` : ''}…`
      : `${library.entries.length} música${library.entries.length === 1 ? '' : 's'}${actions.savedInfo()}`;

    const now = Date.now();
    const all = library.entries.map((entry) => ({ entry, info: { meta: meta.song(entry.id), heardToday: actions.heardToday(entry), now } }));
    const groups = findRepeated(ready);
    const belongs = (id) => {
      const set = meta.set(id);
      if (set) return ({ entry }) => set.songs.includes(songKey(entry.id));
      const saved = meta.list(id);
      if (saved?.rule) return (row) => inRule(row, saved.rule);
      if (saved) return ({ entry }) => meta.isInList(id, entry.id);
      if (id === 'favorites') return ({ info }) => info.meta.favorite;
      if (id === 'duplicates') return ({ entry }) => groups.has(entry.id);
      if (id === 'failed') return ({ entry }) => entry.status === 'error';
      return () => true;
    };
    bar.render(Object.fromEntries(['all', 'favorites', 'duplicates', 'failed', ...meta.lists.map((l) => l.id), ...meta.sets.map((s) => s.id)]
      .map((id) => [id, all.filter(belongs(id)).length])));

    const { selected } = bar;
    const rows = all.filter(belongs(selected)).filter((row) => inRule(row, { filters: bar.filters, query: search.value }));
    const openSet = meta.set(selected);   // um set aberto fica sempre na ordem dele
    const order = openSet ? new Map(rows.map(({ entry }) => [entry.id, openSet.songs.indexOf(songKey(entry.id))]))
      : sort === 'set' ? plannedOrder(rows, ref, ready) : new Map();
    for (const row of rows) {
      const { entry } = row;
      row.inDeck = actions.deckOf(entry.id);
      // A música que já está num deck não é comparada com ela mesma.
      row.match = ref && entry.summary && !row.inDeck ? compatibility(ref, entry.summary) : null;
      row.place = order.get(entry.id) ?? 9999;
      row.picked = pick.has(entry.id);
    }
    const showCopies = selected === 'duplicates';
    rows.sort(showCopies
      ? (a, b) => groups.get(a.entry.id) - groups.get(b.entry.id) || byName(a, b)
      : openSet ? SORTS.set.compare : SORTS[sort === 'match' && !ref ? 'name' : sort].compare);
    shown = rows.map((row) => row.entry.id);

    reference.textContent = openSet ? `Seu set "${openSet.name}", na ordem que você montou.` : hint(ref, showCopies);
    reference.classList.toggle('is-tip', !ref && !showCopies && !openSet && sort !== 'set');   // no iPhone, a dica some
    for (const button of sortBar.children) button.classList.toggle('is-active', button.dataset.sort === sort && !showCopies && !openSet);
    renderListActions(selected, rows);
    pick.render();
    empty.hidden = library.entries.length > 0;
    nothing.hidden = !library.entries.length || rows.length > 0;
    if (!nothing.hidden) nothing.textContent = emptyText(selected);
    const view = { ref, sort: showCopies ? '' : openSet ? 'set' : sort, picking: pick.isActive, showFile: showCopies, queue: actions.queue, canLoad: actions.canLoad, labels: actions.labels() };
    list.replaceChildren(...rows.map((row) => renderRow(row, view)));
  }

  function inRule({ entry, info }, { filters = noFilters(), query = '' }) {
    return passes(entry, info, filters) && matchesSearch(entry, info.meta, query);
  }

  // Planejar um set com centenas de músicas demora: só refaz se elas mudarem.
  function plannedOrder(rows, ref, ready) {
    const key = [ref?.name, ready, ...rows.map((row) => row.entry.id)].join('|');
    if (planned.key !== key) planned = { key, places: new Map(actions.setOrder(rows.map((row) => row.entry)).map((id, i) => [id, i])) };
    return planned.places;
  }

  function findRepeated(ready) {
    const key = [library.entries.length, ready, library.prints, meta.version].join('|');
    if (duplicates.key !== key) duplicates = { key, groups: findDuplicates(library.entries) };
    return duplicates.groups;
  }

  // Numa lista ou com filtro: mandar tudo para o Auto DJ, e mexer na playlist.
  function renderListActions(selected, rows) {
    const narrowed = !['all', 'duplicates', 'failed'].includes(selected) || countFilters(bar.filters) || search.value.trim();
    const canQueue = Boolean(narrowed) && rows.length > 0;
    const state = [selected, canQueue, (meta.set(selected) ?? meta.list(selected))?.name].join('|');
    if (state === lastActions) return;
    lastActions = state;
    const queue = document.createElement('button');
    queue.type = 'button';
    queue.className = 'btn btn-chip library-queue-all';
    queue.dataset.icon = 'infinity';
    queue.textContent = 'Pôr estas na fila do Auto DJ';
    queue.addEventListener('click', () => queueSongs(shown));
    const { sets } = meta;
    const build = document.createElement('button');
    build.type = 'button';
    build.className = 'btn btn-chip';
    build.textContent = meta.set(selected) ? 'Mudar este set' : 'Montar set com estas';
    build.addEventListener('click', () => {
      if (meta.set(selected)) { actions.openSet(selected); return; }
      const { name = 'Set novo' } = meta.list(selected) ?? {};
      actions.openSet(meta.createSet(sets.some((s) => s.name === name) ? copyName(name, sets.map((s) => s.name)) : name, actions.setOrder(shown.map((id) => library.find(id)))).id);
    });
    listActions.replaceChildren(...(canQueue ? [queue, build] : []), ...bar.listActions());
  }

  function hint(ref, showCopies) {
    if (showCopies) return 'Parecem a mesma música: mesmo nome ou mesmo som. Confira antes de tirar uma.';
    if (sort === 'set') return 'Set pronto: uma ordem que aquece, sobe até o pico e fecha, com tom e BPM combinando de uma para a outra.';
    if (ref) return `Comparando com o Deck ${ref.deck}: ${ref.name}, ${formatDecimal(ref.bpm)} BPM, ${ref.camelot || 'tom ?'}`;
    return 'Toque uma música num deck para ver quais combinam com ela.';
  }

  function emptyText(selected) {
    if (search.value.trim() || countFilters(bar.filters)) return 'Nenhuma música assim. Tente tirar algum filtro ou mudar a busca.';
    if (selected === 'favorites') return 'Toque na estrela de uma música para ela aparecer aqui.';
    if (meta.list(selected)?.rule) return 'Nenhuma música combina com esta playlist agora. Ela se atualiza sozinha.';
    return 'Playlist vazia. Vá em Todas, toque em Selecionar, escolha as músicas e toque em Playlist.';
  }

  return { open, close, update, markDirty, say, show: (id) => bar.pick(id), get isOpen() { return !root.hidden; } };
}

function keyOrder(entry) {
  const camelot = entry.summary?.key?.camelot;
  if (!camelot) return 99;
  return parseInt(camelot, 10) * 2 + (camelot.endsWith('B') ? 1 : 0);
}
