// Tela da biblioteca: painel por cima do app (os decks seguem tocando).
// Lista as músicas com BPM, tom (Camelot), energia e o quanto combinam com a
// que está tocando. Botões A / B carregam a música no deck.
//
// "actions" vem do main.js:
//   reference()           → { deck, name, bpm, camelot, energy } da música de referência, ou null
//   canLoad(label)        → false se o deck está tocando (não corta a música da festa)
//   load(entry, label)    → carrega no deck
//   deckOf(id)            → 'A' / 'B' se a música está num deck, senão null
//   setOrder()            → ids na ordem do set planejado (ver set-brain.js)
//   queue                 → { isActive, ids, isTaken(id), toggle(id) }: fila do Auto DJ (no lugar dos botões A / B)
//   savedInfo()           → texto sobre o que está guardado no aparelho
//   deckSignature()       → muda quando trocam as músicas dos decks (para redesenhar)

import { compatibility } from './compatibility.js';
import { coverImage } from './cover-art.js';
import { formatDecimal, formatTime } from './format.js';

const SORTS = {
  match: { label: 'Combina', compare: (a, b) => (b.match?.score ?? -1) - (a.match?.score ?? -1) },
  set: { label: 'Set pronto', compare: (a, b) => a.place - b.place },
  bpm: { label: 'BPM', compare: (a, b) => (a.entry.summary?.bpm ?? 999) - (b.entry.summary?.bpm ?? 999) },
  key: { label: 'Tom', compare: (a, b) => keyOrder(a.entry) - keyOrder(b.entry) },
  energy: { label: 'Energia', compare: (a, b) => (b.entry.summary?.energy ?? 0) - (a.entry.summary?.energy ?? 0) },
  name: { label: 'Nome', compare: (a, b) => a.entry.name.localeCompare(b.entry.name, 'pt-BR') },
};

export function createLibraryView(library, root, actions) {
  const status = root.querySelector('.library-status');
  const reference = root.querySelector('.library-reference');
  const list = root.querySelector('.library-list');
  const empty = root.querySelector('.library-empty');
  const search = root.querySelector('.library-search');
  const sortBar = root.querySelector('.library-sort');
  const addInput = root.querySelector('.library-add-input');

  let sort = 'match';
  let dirty = true;
  let lastState = '';

  for (const [key, { label }] of Object.entries(SORTS)) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'btn btn-chip';
    button.dataset.sort = key;
    button.textContent = label;
    sortBar.append(button);
  }
  sortBar.addEventListener('click', (e) => {
    const button = e.target.closest('[data-sort]');
    if (!button) return;
    sort = button.dataset.sort;
    dirty = true;
  });
  search.addEventListener('input', () => { dirty = true; });

  addInput.addEventListener('change', () => {
    library.addFiles([...addInput.files]);
    addInput.value = '';
  });

  // Limpar: pede um segundo toque (apaga também do aparelho).
  const clearButton = root.querySelector('.library-clear');
  let clearArmed = 0;
  clearButton.addEventListener('click', () => {
    if (Date.now() - clearArmed < 4000) {
      library.clear();
      clearArmed = 0;
      clearButton.textContent = 'Limpar';
      return;
    }
    clearArmed = Date.now();
    clearButton.textContent = 'Apagar tudo?';
    setTimeout(() => { clearButton.textContent = 'Limpar'; }, 4000);
  });

  list.addEventListener('click', (e) => {
    const removeButton = e.target.closest('.track-remove');
    if (removeButton) {
      library.remove(removeButton.closest('[data-id]').dataset.id);
      return;
    }
    const queueButton = e.target.closest('.btn-queue');
    if (queueButton) {
      actions.queue.toggle(queueButton.closest('[data-id]').dataset.id);
      return;
    }
    const button = e.target.closest('[data-load]');
    if (!button || button.disabled) return;
    const entry = library.find(button.closest('[data-id]').dataset.id);
    if (entry) actions.load(entry, button.dataset.load);
  });

  root.querySelector('.library-close').addEventListener('click', close);

  function open() { root.hidden = false; dirty = true; update(); }
  function close() { root.hidden = true; }
  function markDirty() { dirty = true; }

  // Chamado a cada quadro: só redesenha se algo mudou.
  function update() {
    if (root.hidden) return;
    const ref = actions.reference();
    const state = [
      ref ? `${ref.deck}|${ref.name}|${ref.bpm.toFixed(2)}|${ref.camelot}` : '-',
      actions.canLoad('A'), actions.canLoad('B'),
      actions.deckSignature(), actions.queue.isActive, actions.queue.ids,
    ].join('|');
    if (!dirty && state === lastState) return;
    dirty = false;
    lastState = state;
    render(ref);
  }

  function render(ref) {
    const pending = library.pendingCount;
    const current = library.current;
    const ready = library.entries.filter((e) => e.status === 'ready').length;
    status.textContent = pending
      ? `Analisando ${ready + 1} de ${library.entries.length}${current ? `: ${current.name}` : ''}…`
      : `${library.entries.length} música${library.entries.length === 1 ? '' : 's'}${actions.savedInfo()}`;

    reference.textContent = sort === 'set'
      ? 'Set pronto: uma ordem para a noite toda (aquece, sobe até o pico e fecha), com tom e BPM combinando de uma para a outra.'
      : ref
      ? `Comparando com o Deck ${ref.deck}: ${ref.name} — ${formatDecimal(ref.bpm)} BPM · ${ref.camelot || 'tom ?'}`
      : 'Toque uma música num deck para ver quais combinam com ela.';

    const activeSort = sort === 'match' && !ref ? 'name' : sort;
    for (const button of sortBar.children) {
      button.classList.toggle('is-active', button.dataset.sort === sort);
    }

    const query = normalize(search.value);
    const order = sort === 'set' ? actions.setOrder() : [];
    const placeOf = (id) => { const i = order.indexOf(id); return i < 0 ? 9999 : i; };
    const rows = library.entries
      .filter((entry) => !query || normalize(entry.name).includes(query))
      .map((entry) => {
        const inDeck = actions.deckOf(entry.id);
        // A música que já está num deck não é comparada com ela mesma.
        const match = ref && entry.summary && !inDeck ? compatibility(ref, entry.summary) : null;
        return { entry, match, inDeck, place: placeOf(entry.id) };
      })
      .sort(SORTS[activeSort].compare);

    empty.hidden = library.entries.length > 0;
    list.replaceChildren(...rows.map((row) => renderRow(row, ref)));
  }

  function renderRow({ entry, match, inDeck, place }, ref) {
    const li = document.createElement('li');
    li.className = 'track-row';
    li.dataset.id = entry.id;
    const s = entry.summary;

    li.append(
      sort === 'set' && place < 9999
        ? cell('track-match', `${place + 1}º`, 'is-boa')
        : inDeck
        ? cell('track-match', `no ${inDeck}`, 'is-loaded')
        : cell('track-match', match ? match.label : '', match ? `is-${match.label}` : ''),
      nameCell(entry, match),
      cell('track-bpm', s?.bpm ? formatDecimal(s.bpm) : statusText(entry)),
      keyCell(s),
      energyCell(s),
      ...(actions.queue.isActive ? [queueButton(entry)] : [loadButton('A', ref), loadButton('B', ref)]),
      removeButton(entry, inDeck),
    );
    return li;
  }

  function removeButton(entry, inDeck) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'btn btn-small btn-icon track-remove';
    button.dataset.icon = 'close';
    button.disabled = Boolean(inDeck);
    button.setAttribute('aria-label', `Tirar "${entry.name}" da biblioteca`);
    return button;
  }

  function queueButton(entry) {
    const place = actions.queue.ids.indexOf(entry.id);
    const playing = actions.queue.isTaken(entry.id);
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'btn btn-small btn-queue';
    button.classList.toggle('is-active', place >= 0);
    button.disabled = playing || entry.status !== 'ready';
    button.textContent = playing ? 'Tocando' : place >= 0 ? `${place + 1}º na fila` : 'Pôr na fila';
    button.setAttribute('aria-label', place >= 0 ? `Tirar "${entry.name}" da fila` : `Pôr "${entry.name}" na fila`);
    return button;
  }

  function loadButton(label, ref) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'btn btn-small btn-load-deck';
    button.dataset.load = label;
    const allowed = actions.canLoad(label);
    button.disabled = !allowed;
    button.textContent = allowed ? label : '';
    if (allowed) delete button.dataset.icon; else button.dataset.icon = 'play';
    button.setAttribute('aria-label', allowed ? `Carregar no deck ${label}` : `Deck ${label} tocando`);
    // Destaca o deck "livre" quando o outro está tocando: é ali que entra a próxima.
    button.classList.toggle('is-next', Boolean(ref) && ref.deck !== label && allowed);
    return button;
  }

  return { open, close, update, markDirty, get isOpen() { return !root.hidden; } };
}

function nameCell(entry, match) {
  const info = document.createElement('div');
  info.className = 'track-info';
  const div = document.createElement('div');
  div.className = 'track-name';
  info.append(coverImage(entry.cover, 'track-cover'), div);
  const title = document.createElement('span');
  title.className = 'track-title';
  title.textContent = entry.name;
  const details = document.createElement('span');
  details.className = 'track-details';
  const s = entry.summary;
  if (match) {
    details.textContent = match.reasons.join(' · ');   // por que combina (ou não)
  } else if (s) {
    const parts = [formatTime(s.duration)];
    if (s.dropTime != null) parts.push(`drop ${formatTime(s.dropTime)}`);
    if (s.mixOutTime != null) parts.push(`saída ${formatTime(s.mixOutTime)}`);
    details.textContent = parts.join(' · ');
  } else {
    details.textContent = statusText(entry);
  }
  div.append(title, details);
  return info;
}

function keyCell(summary) {
  const span = cell('track-key', '—');
  const key = summary?.key;
  if (!key) return span;
  const unsure = key.confidenceLabel === 'baixa';
  span.textContent = unsure ? `${key.camelot}?` : key.camelot;
  span.title = `${key.name} — confiança ${key.confidenceLabel}`;
  const number = parseInt(key.camelot, 10);
  // Cor da roda de Camelot: cada número tem a sua (vizinhos têm cores parecidas).
  span.style.setProperty('--key-hue', String(((number - 1) * 30 + 120) % 360));
  span.classList.add('has-key', key.camelot.endsWith('B') ? 'is-major' : 'is-minor');
  span.classList.toggle('is-unsure', unsure);
  return span;
}

function energyCell(summary) {
  const div = cell('track-energy', '');
  if (!summary) return div;
  const bar = document.createElement('span');
  bar.className = 'energy-bar';
  bar.style.width = `${summary.energy * 10}%`;
  div.append(bar);
  div.title = `Energia ${summary.energy} de 10`;
  return div;
}

function cell(className, text, extra = '') {
  const span = document.createElement('span');
  span.className = `${className} ${extra}`.trim();
  span.textContent = text;
  return span;
}

function statusText(entry) {
  if (entry.status === 'analyzing') return 'analisando…';
  if (entry.status === 'waiting') return 'na fila';
  if (entry.status === 'error') return 'não abriu';
  return '';
}

function keyOrder(entry) {
  const camelot = entry.summary?.key?.camelot;
  if (!camelot) return 99;
  return parseInt(camelot, 10) * 2 + (camelot.endsWith('B') ? 1 : 0);
}

function normalize(text) {
  return text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
}
