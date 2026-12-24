// Tela "Montar set": escolher as músicas da festa antes, na ordem que você quer.
// O app mostra o tempo total, o desenho da energia e onde uma passagem é arriscada.
//
// Um set guarda só os nomes das músicas, na ordem (library-meta.js). Se uma sair
// da biblioteca, ela continua no set, marcada, e volta se você adicionar de novo.
//
// env: { library, say, addSongs(), playAuto(ids, nome), openPro(set) }

import { ask } from './ask.js';
import { matchWords } from './auto-dj-words.js';
import { coverImage } from './cover-art.js';
import { setupDragOrder } from './drag-order.js';
import { formatDecimal, formatLong, formatTime, trackNameFromFile } from './format.js';
import { songKey } from './library-meta.js';
import { splitArtist } from './now-playing-view.js';
import { planSet } from './set-brain.js';
import { openSetFix } from './set-fix.js';
import { phasesOf, planTimeline, playSeconds, setToText } from './set-plan.js';
import { saveFile } from './set-recorder.js';
import { twoTaps } from './song-sheet.js';

const LENGTHS = [{ label: '30 min', value: 30 }, { label: '1 hora', value: 60 }, { label: '2 horas', value: 120 }, { label: '3 horas', value: 180 }];
const UNDO_LIMIT = 30;

export function createSetView(root, env) {
  const { library } = env;
  const { meta } = library;
  const $ = (selector) => root.querySelector(selector);
  const [status, chips, chart, phases, tools, list, empty] = ['.library-status', '.set-list', '.set-chart', '.set-phases', '.set-tools', '.set-songs', '.set-empty'].map($);
  let openId = meta.sets.at(-1)?.id ?? null;
  let undo = [];
  let drawn = '';

  const current = () => meta.set(openId) ?? null;
  const drag = setupDragOrder(list, '.set-grip', (from, to) => {
    const songs = [...current().songs];
    songs.splice(to, 0, ...songs.splice(from, 1));
    change(songs);
  });

  function open(id = openId) { select(id); root.hidden = false; drawn = ''; update(); }
  function close() { root.hidden = true; }
  $('.library-close').addEventListener('click', close);

  function select(id) {
    if (id !== openId) undo = [];
    openId = meta.set(id) ? id : meta.sets.at(-1)?.id ?? null;
  }

  // Toda mudança na lista passa por aqui: dá para desfazer.
  function change(songs) {
    undo = [...undo, current().songs].slice(-UNDO_LIMIT);
    meta.updateSet(openId, { songs });
  }

  // As músicas do set que estão na biblioteca, na ordem.
  function entriesOf(set) {
    const byKey = new Map(library.entries.map((entry) => [songKey(entry.id), entry]));
    return set.songs.map((key) => byKey.get(key) ?? null);
  }
  const isReady = (entry) => entry?.status === 'ready' && entry.summary?.bpm;
  const readyIds = () => entriesOf(current()).filter(isReady).map((e) => e.id);

  // --- Criar ---
  async function createEmpty() {
    const name = await ask({ title: 'Novo set', placeholder: 'Ex.: Aniversário da Ana', confirm: 'Criar' });
    if (name) select(meta.createSet(name).id);
  }
  async function createSuggested() {
    const answer = await ask({ title: 'De quanto tempo?', placeholder: 'Ou escreva os minutos', options: LENGTHS, confirm: 'Montar' });
    const minutes = Number(String(answer ?? '').replace(',', '.'));
    if (!(minutes > 0)) return;
    const order = planSet(library.entries.filter(isReady), { seconds: minutes * 60, secondsOf: playSeconds });
    if (!order.length) { env.say('Adicione músicas na biblioteca e espere a análise.'); return; }
    select(meta.createSet(`Set de ${formatLong(minutes * 60)}`, order.map((e) => e.id)).id);
    const { seconds } = planTimeline(order);
    if (seconds < minutes * 60 * 0.9) env.say(`Suas músicas dão um set de ${formatLong(seconds)}.`);
  }

  // --- Mexer no set inteiro ---
  function arrange() {
    const all = entriesOf(current());
    const keys = planSet(all.filter(isReady)).map((e) => songKey(e.id));
    change([...keys, ...current().songs.filter((key) => !keys.includes(key))]);
    env.say('Ordem arrumada: aquece, sobe até o pico e fecha. Não gostou? Toque em Desfazer.');
  }
  function duplicate() {
    const set = current();
    select(meta.createSet(copyName(set.name, meta.sets.map((s) => s.name)), [], set.songs).id);
    env.say(`Cópia criada: "${current().name}".`);
  }
  async function exportText() {
    const text = setToText(current().name, planTimeline(entriesOf(current()).filter(isReady)));
    if (navigator.share && navigator.maxTouchPoints) {
      try { await navigator.share({ text }); return; } catch (error) { if (error?.name === 'AbortError') return; }
    }
    const outcome = await saveFile(`${current().name.replace(/[\\/:*?"<>|]/g, ' ')}.txt`, text);
    env.say(outcome.ok ? 'Lista salva em Transferências.' : 'Não consegui salvar a lista aqui.');
  }

  // --- Desenhar ---
  function update() {
    if (root.hidden || drag.isActive) return;
    const set = current();
    const entries = set ? entriesOf(set) : [];
    const state = [meta.version, openId, undo.length, library.entries.length, entries.map((e) => `${e?.id}${e?.status}${e?.name}${e?.cover ? 1 : 0}`)].join('|');
    if (state === drawn) return;
    drawn = state;

    chips.replaceChildren(
      ...meta.sets.map((s) => button(s.name, s.id === openId ? 'btn-chip is-active' : 'btn-chip', '', () => { select(s.id); drawn = ''; })),
      button('Novo set', 'btn-chip library-new-list', 'plus', createEmpty),
      button('Montar para mim', 'btn-chip library-new-list', 'sparkle', createSuggested),
    );
    const ready = entries.filter(isReady);
    const { items, seconds } = planTimeline(ready);
    status.textContent = ready.length ? `${ready.length} ${ready.length === 1 ? 'música' : 'músicas'}, cerca de ${formatLong(seconds)}` : '';
    drawChart(items);
    drawTools(set, ready);
    const byEntry = new Map(items.map((item) => [item.entry, item]));
    const scroll = list.scrollTop;
    list.replaceChildren(...(set?.songs ?? []).map((key, i) => row(key, i, entries[i], byEntry.get(entries[i]))));
    list.scrollTop = scroll;
    list.hidden = !set?.songs.length;
    empty.hidden = Boolean(set?.songs.length);
    empty.textContent = set
      ? 'Set vazio. Toque em "Adicionar" e escolha na sua biblioteca.'
      : 'Escolha as músicas da festa com calma, antes de ela começar. Crie um set vazio ou toque em "Montar para mim" e ajuste do seu jeito.';
  }

  // Um retângulo por música: a largura é o tempo dela, a altura é a energia.
  function drawChart(items) {
    const show = items.length > 1;
    chart.hidden = phases.hidden = !show;
    if (!show) return;
    const widths = items.map(({ entry }, i) => playSeconds(entry, i === items.length - 1));
    chart.replaceChildren(...items.map(({ entry, match }, i) => {
      const bar = button('', 'set-bar', '', () => list.querySelector(`[data-id="${CSS.escape(entry.id)}"]`)?.scrollIntoView({ block: 'center' }));
      bar.className = 'set-bar';
      bar.style.flexGrow = widths[i];
      bar.style.setProperty('--energy', entry.summary.energy / 10);
      bar.classList.toggle('is-risky', match?.label === 'arriscada');
      bar.setAttribute('aria-label', `${i + 1}: ${entry.name}, energia ${entry.summary.energy}`);
      return bar;
    }));
    let at = 0;
    phases.replaceChildren(...phasesOf(items.map((item) => item.entry.summary.energy)).map(({ label, count }) => {
      const span = make('span', '', label);
      span.style.flexGrow = widths.slice(at, at += count).reduce((a, b) => a + b, 0);
      return span;
    }));
  }

  function drawTools(set, ready) {
    tools.hidden = !set;
    if (!set) return;
    const add = button('Adicionar', 'btn-chip set-add', 'plus', env.addSongs);
    const back = button('Desfazer', 'btn-chip', 'rewind', () => {
      const songs = undo.at(-1);
      undo = undo.slice(0, -1);
      meta.updateSet(openId, { songs });
    });
    back.disabled = !undo.length;
    const many = [
      button('Tocar no Auto DJ', 'btn-chip set-play', 'infinity', () => env.playAuto(readyIds(), set.name)),
      button('Abrir no Pro', 'btn-chip', 'sliders', () => env.openPro(set)),
      button('Arrumar ordem', 'btn-chip', 'sparkle', arrange),
      button('Compartilhar', 'btn-chip', 'download', exportText),
    ];
    many.forEach((b, i) => { b.disabled = ready.length < (i === 0 || i === 2 ? 2 : 1); });
    tools.replaceChildren(
      add, ...many.slice(0, 3), back, button('Copiar', 'btn-chip', 'copy', duplicate), many[3],
      button('Mudar nome', 'btn-chip', '', async () => {
        const name = await ask({ title: 'Nome do set', value: set.name });
        if (name) meta.updateSet(set.id, { name });
      }),
      twoTaps(button('Apagar', 'btn-chip', 'trash'), 'Apagar mesmo?', () => { meta.removeSet(set.id); select(null); }),
    );
  }

  function row(key, i, entry, item) {
    const li = make('li', 'set-row');
    if (entry) li.dataset.id = entry.id;
    const name = entry?.name ?? trackNameFromFile(key.slice(0, key.lastIndexOf('|')));
    const { artist, title } = splitArtist(name);
    if (item?.match) li.append(passageButton(i, item));
    const grip = button('', 'btn-icon set-grip', 'grip');
    grip.setAttribute('aria-label', `Mudar "${title}" de lugar: arraste ou use as setas`);
    const s = entry?.summary;
    const facts = item
      ? [artist, `aos ${formatTime(item.start)}`, `${formatDecimal(s.bpm)} BPM`]
      : [entry ? { error: 'não abriu', ready: 'sem batida clara: fica de fora' }[entry.status] ?? 'analisando…' : 'não está mais na biblioteca'];
    const text = make('span', 'track-name');
    text.append(make('span', 'track-title', title), make('span', 'track-details', facts.filter(Boolean).join(' · ')));
    const energy = make('span', 'set-energy', s ? `${s.energy}` : '');
    if (s) { energy.style.setProperty('--energy', s.energy / 10); energy.title = `Energia ${s.energy} de 10`; }
    const remove = button('', 'btn-icon set-remove', 'close', () => change(current().songs.filter((_, at) => at !== i)));
    remove.setAttribute('aria-label', `Tirar "${title}" do set`);
    const line = make('div', 'set-line');
    line.append(grip, make('span', 'set-place', String(i + 1)), coverImage(entry?.cover, 'track-cover'), text,
      make('span', 'set-key', s?.key?.camelot ?? ''), energy, remove);
    line.classList.toggle('is-out', !item);
    li.append(line);
    return li;
  }

  // A emenda entre a de cima e esta. Tocar mostra o que daria para trocar.
  function passageButton(i, item) {
    const { match, style } = item;
    const element = button('', 'set-passage', '', () => fix(i));
    element.className = `set-passage is-${match.label}`;
    element.append(make('b', '', match.label), make('span', '', [matchWords(match), style?.label].filter(Boolean).join(' · ')));
    element.title = style ? `${style.label}: ${style.reason}` : '';
    return element;
  }

  function fix(i) {
    const entries = entriesOf(current());
    const before = entries.slice(0, i).findLast(isReady);
    const after = entries.slice(i + 1).find(isReady);
    const entry = entries[i];
    const songs = [...current().songs];
    openSetFix({
      before, entry, after,
      match: planTimeline([before, entry]).items[1].match,
      pool: library.entries, used: entries.filter(Boolean),
      onSwap: (id) => change(songs.map((key, at) => (at === i ? songKey(id) : key))),
      onInsert: (id) => change([...songs.slice(0, i), songKey(id), ...songs.slice(i)]),
    });
  }

  // Para a biblioteca: põe ou tira uma música do set aberto.
  function toggleSong(id) {
    const key = songKey(id);
    const { songs } = current();
    change(songs.includes(key) ? songs.filter((other) => other !== key) : [...songs, key]);
  }

  return {
    open, close, update, toggleSong,
    songIds: () => (current() ? entriesOf(current()).map((e) => e?.id ?? null) : []),
    get isOpen() { return !root.hidden; },
  };
}

// "Festa" → "Festa 2" → "Festa 3"
export function copyName(name, taken) {
  const base = name.replace(/ \d+$/, '');
  let number = 2;
  while (taken.includes(`${base} ${number}`)) number += 1;
  return `${base} ${number}`;
}

function button(label, className, icon, onClick) {
  const element = document.createElement('button');
  element.type = 'button';
  element.className = `btn ${className}`;
  if (label) element.textContent = label;
  if (icon) element.dataset.icon = icon;
  if (onClick) element.addEventListener('click', onClick);
  return element;
}
function make(tag, className = '', text = '') {
  const element = document.createElement(tag);
  if (className) element.className = className;
  if (text) element.textContent = text;
  return element;
}
