// Cada linha da biblioteca: capa, nome, o que já se sabe dela, BPM, tom, energia
// e os botões. No iPad/PC é uma tabela; no iPhone, a mesma linha em dois andares.

import { coverImage } from './cover-art.js';
import { formatDecimal, formatTime } from './format.js';
import { artistOf } from './library-filter.js';
import { splitArtist } from './now-playing-view.js';
import { dayLabel } from './play-history.js';

// row: { entry, info, match, inDeck, place, picked }
// view: { ref, sort, picking, showFile, queue, canLoad(label), labels (decks na tela) }
export function renderRow(row, view) {
  const { entry, info, match, inDeck, place } = row;
  const li = document.createElement('li');
  li.className = 'track-row';
  li.dataset.id = entry.id;
  li.classList.toggle('is-picked', row.picked);
  const s = entry.summary;
  li.append(
    view.sort === 'set' && place < 9999 ? cell('track-match', `${place + 1}º`, 'is-boa')
      : inDeck ? cell('track-match', `no ${inDeck}`, 'is-loaded')
      : cell('track-match', match ? match.label : '', match ? `is-${match.label}` : ''),
    nameCell(entry, match, view.showFile),
    extraCell(entry, info),
    cell('track-bpm', s?.bpm ? formatDecimal(s.bpm) : statusText(entry)),
    keyCell(s),
    energyCell(s),
  );
  if (view.picking) li.append(pickMark(row));
  else {
    li.append(
      ...(view.queue.isActive ? [queueButton(entry, view.queue)] : view.labels.map((label) => loadButton(label, view))),
      starButton(entry, info.meta.favorite),
      iconButton('track-more', 'more', `Abrir a ficha de "${entry.name}"`),
    );
  }
  return li;
}

function nameCell(entry, match, showFile) {
  const info = document.createElement('button');
  info.type = 'button';
  info.className = 'track-info';
  const div = document.createElement('span');
  div.className = 'track-name';
  info.append(coverImage(entry.cover, 'track-cover'), div);
  const artist = artistOf(entry);
  const parts = [artist];
  const s = entry.summary;
  if (showFile) {
    parts.push(entry.file.name, `${formatDecimal(entry.file.size / 1e6)} MB`);
  } else if (match) {
    parts.push(...match.reasons);   // por que combina (ou não)
  } else if (s) {
    parts.push(formatTime(s.duration));
    if (s.dropTime != null) parts.push(`drop ${formatTime(s.dropTime)}`);
    if (s.mixOutTime != null) parts.push(`saída ${formatTime(s.mixOutTime)}`);
  } else {
    parts.push(statusText(entry));
  }
  div.append(cell('track-title', splitArtist(entry.name).title), cell('track-details', parts.filter(Boolean).join(' · ')));
  return info;
}

// Só no iPad/PC: etiquetas (ou gênero) e quantas vezes tocou.
function extraCell(entry, { meta, heardToday, now }) {
  const div = document.createElement('div');
  div.className = 'track-extra';
  const about = (meta.tags?.length ? meta.tags : [entry.tags?.genre]).filter(Boolean).join(', ');
  if (about) div.append(cell('track-about', about));
  if (heardToday) div.append(cell('track-plays is-heard', 'já tocou hoje'));
  else if (meta.plays) div.append(cell('track-plays', `tocou ${meta.plays}×, ${dayLabel(meta.lastPlay, now)}`));
  return div;
}

function keyCell(summary) {
  const span = cell('track-key', '—');
  const key = summary?.key;
  if (!key) return span;
  const unsure = key.confidenceLabel === 'baixa';
  span.textContent = unsure ? `${key.camelot}?` : key.camelot;
  span.title = `${key.name}, confiança ${key.confidenceLabel}`;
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

function pickMark({ picked }) {
  const mark = cell('track-pick', '');
  if (picked) mark.dataset.icon = 'check';
  return mark;
}

function starButton(entry, on) {
  const button = iconButton('btn-star', on ? 'star-full' : 'star', on ? `Tirar "${entry.name}" das favoritas` : `Favoritar "${entry.name}"`);
  button.classList.toggle('is-on', Boolean(on));
  button.setAttribute('aria-pressed', String(Boolean(on)));
  return button;
}

function queueButton(entry, queue) {
  const place = queue.ids.indexOf(entry.id);
  const playing = queue.isTaken(entry.id);
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'btn btn-small btn-queue';
  button.classList.toggle('is-active', place >= 0);
  button.disabled = playing || entry.status !== 'ready';
  button.textContent = playing ? 'Tocando' : place >= 0 ? `${place + 1}º ${queue.where}` : `Pôr ${queue.where}`;
  button.setAttribute('aria-label', place >= 0 ? `Tirar "${entry.name}" (${queue.where})` : `Pôr "${entry.name}" ${queue.where}`);
  return button;
}

function loadButton(label, { ref, canLoad }) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'btn btn-small btn-load-deck';
  button.dataset.load = label;
  const allowed = canLoad(label);
  button.disabled = !allowed;
  button.textContent = allowed ? label : '';
  if (!allowed) button.dataset.icon = 'play';
  button.setAttribute('aria-label', allowed ? `Carregar no deck ${label}` : `Deck ${label} tocando`);
  // Destaca o deck "livre" quando o outro está tocando: é ali que entra a próxima.
  button.classList.toggle('is-next', Boolean(ref) && ref.deck !== label && allowed);
  return button;
}

function iconButton(className, icon, label) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = `btn btn-small btn-icon ${className}`;
  button.dataset.icon = icon;
  button.setAttribute('aria-label', label);
  return button;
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
