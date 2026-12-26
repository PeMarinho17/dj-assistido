// Tela INÍCIO: de onde se vai para tudo. Abre com o app e pelo botão "Início".
// Abrir não mexe no som: se tem música tocando, ela aparece aqui e um toque volta.
//
//   mostrar = o app acabou de abrir, ou você tocou em Início
//   pausado = o aparelho cortou o som no meio da festa (ligação, tela bloqueada):
//             a tela vira um aviso só, e tocar em QUALQUER lugar traz o som de volta

import { coverImage, peekCover } from './cover-art.js';
import { formatLong, formatTime } from './format.js';
import { splitArtist } from './now-playing-view.js';
import { dayLabel, splitSets } from './play-history.js';

const REFRESH_MS = 400;   // contas e textos: não precisa ser a cada quadro

// env: { library, history, mode(), playing() → deck ou null,
//        demo(), feedback(), legal(), enter(mode), openSets(), openLibrary(), openHistory(), openVisual(), openCheck(), openAssistant() }
export function createHome(root, env) {
  const $ = (selector) => root.querySelector(selector);
  const now = $('.home-now');
  const demo = $('.home-demo');
  const sub = $('.overlay-sub');
  const info = Object.fromEntries([...root.querySelectorAll('[data-info]')].map((el) => [el.dataset.info, el]));
  let isOpen = true;
  let audioRunning = false;
  let cover = $('.home-now-cover');
  let shownFile;
  let shownCover;
  let refreshedAt = -Infinity;

  root.addEventListener('click', (event) => {
    const button = event.target.closest('button');
    if (!isOpen || !button) return;   // pausado: o toque só libera o som (audio-unlock.js)
    if (button.dataset.mode) { close(); env.enter(button.dataset.mode); }
    else if (button.dataset.go) env[button.dataset.go]();
    else if (button === now) close();
    else if (button === demo) env.demo();
    else if (button.matches('.home-feedback')) env.feedback();
    else if (button.matches('.home-legal')) env.legal();
  });

  function open() { isOpen = true; root.scrollTop = 0; show(); }
  function close() { isOpen = false; show(); }
  function setAudio(running) { audioRunning = running; show(); }

  function show() {
    root.classList.toggle('is-hidden', !isOpen && audioRunning);
    root.classList.toggle('is-paused', !isOpen && !audioRunning);
    refreshedAt = -Infinity;
    render();
  }

  function render() {
    if (root.classList.contains('is-hidden') || performance.now() - refreshedAt < REFRESH_MS) return;
    refreshedAt = performance.now();
    const deck = env.playing();
    now.hidden = !deck;
    setText(sub, isOpen ? 'Como você quer tocar hoje?' : 'O som pausou. Toque em qualquer lugar para voltar.');
    const isNew = !env.library.entries.length && !env.history.entries.length && !env.library.meta.sets.length;
    demo.hidden = !isOpen || !isNew;
    root.classList.toggle('is-new', isNew);
    sub.hidden = isOpen && Boolean(deck);
    if (deck) renderNow(deck);
    for (const button of root.querySelectorAll('[data-mode]')) button.classList.toggle('is-current', button.dataset.mode === env.mode());
    setText(info.library, librarySummary(env.library.entries));
    setText(info.sets, setsSummary(env.library.meta.sets));
    setText(info.history, lastSetSummary(env.history.entries));
  }

  function renderNow(deck) {
    setText($('.home-now-title'), splitArtist(deck.name).title);
    setText($('.home-now-left'), `Tocando agora, faltam ${formatTime(Math.max(0, deck.duration - deck.position))}`);
    const found = peekCover(deck.file) ?? null;
    if (deck.file === shownFile && found === shownCover) return;
    shownFile = deck.file;
    shownCover = found;
    const fresh = coverImage(found, 'home-now-cover');
    cover.replaceWith(fresh);
    cover = fresh;
  }

  return { open, close, setAudio, render, get isOpen() { return isOpen; } };
}

export function librarySummary(entries) {
  if (!entries.length) return 'Vazia: adicione suas músicas';
  const pending = entries.filter((e) => e.status === 'waiting' || e.status === 'analyzing').length;
  const count = `${entries.length} ${entries.length === 1 ? 'música' : 'músicas'}`;
  if (pending) return `${count}, analisando ${pending}`;
  return `${count}, ${formatLong(entries.reduce((sum, e) => sum + (e.summary?.duration ?? 0), 0))} de som`;
}

export function setsSummary(sets) {
  if (!sets.length) return 'Escolha a ordem antes da festa';
  return sets.length === 1 ? `1 set: ${sets[0].name}` : `${sets.length} sets, o último: ${sets.at(-1).name}`;
}

export function lastSetSummary(entries, at = Date.now()) {
  const last = splitSets(entries).at(-1);
  if (!last) return 'Nenhum set ainda';
  return `Último: ${dayLabel(last.start, at)}, ${last.entries.length} ${last.entries.length === 1 ? 'música' : 'músicas'}`;
}

function setText(element, text) {
  if (element.textContent !== text) element.textContent = text;
}
