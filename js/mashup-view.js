// O mashup na tela do Auto DJ: o botão "Mashup" (abre os ajustes) e o MAPA do show,
// uma linha por deck, com quem canta e quem dá a batida, andando junto com o som.

import { LEVELS, SHOWS, spansOf, titleOf } from './mashup-shows.js';
import { splitArtist } from './now-playing-view.js';

const LETTERS = { guest: 'C', third: 'D' };

export function createMashupView(mashup, root, map) {
  const button = root.querySelector('.btn-mashup');
  const title = map.querySelector('.mashup-title');
  const about = map.querySelector('.mashup-about');
  const lanes = map.querySelector('.mashup-lanes');
  let shown = null;        // o show desenhado
  let blocks = [];
  let heads = [];
  button.addEventListener('click', () => openSettings(mashup));

  function render() {
    button.classList.toggle('is-on', mashup.isOn);
    button.classList.toggle('is-live', mashup.isLive);
    setText(button, mashup.isLive ? 'No ar' : 'Mashup');
    const show = mashup.isLive ? mashup.show : null;
    map.hidden = !show;
    root.classList.toggle('has-mashup', Boolean(show));
    if (!show) { shown = null; return; }
    if (shown !== show) draw(show);
    const { beats } = SHOWS[show.kind];
    const beat = mashup.beat;
    for (const head of heads) head.style.left = `${100 * Math.min(1, Math.max(0, beat / beats))}%`;
    for (const { element, from, to } of blocks) element.classList.toggle('is-now', beat >= from && beat < to);
    setText(about, beat < 0 ? `Começa em ${Math.ceil(-beat * show.run.beatClock)} s` : beat > beats - 8 ? 'Vai voltar…' : SHOWS[show.kind].about);
  }

  function draw(show) {
    shown = show;
    blocks = [];
    heads = [];
    title.textContent = titleOf(show.kind, show.parts);
    lanes.replaceChildren(...['host', 'guest', 'third'].filter((role) => show.cast[role]).map((role) => lane(show, role)));
  }

  function lane(show, role) {
    const letter = LETTERS[role] ?? show.cast.host.deck.label;
    const { beats } = SHOWS[show.kind];
    const row = make('div', 'mashup-lane');
    row.dataset.deck = letter;
    const track = make('div', 'mashup-track');
    const add = (from, to, className) => {
      const block = make('span', className);
      block.style.left = `${(100 * from) / beats}%`;
      block.style.width = `${(100 * (to - from)) / beats}%`;
      blocks.push({ element: block, from, to });
      track.append(block);
    };
    for (const [from, to] of spansOf(show.parts, role, 'voice')) add(from, to, 'mashup-voice');
    for (const [from, to] of spansOf(show.parts, role, 'beat')) add(from, to, 'mashup-beat');
    if (role === 'guest') add(beats - 8, beats - 1, 'mashup-voice is-chop');
    const head = make('span', 'mashup-head');
    heads.push(head);
    track.append(head);
    row.append(make('b', 'mashup-letter', letter), make('span', 'mashup-name', splitArtist(show.names[role]).title), track);
    return row;
  }

  return { render };
}

function openSettings(mashup) {
  const dialog = document.createElement('dialog');
  dialog.className = 'sheet mashup-sheet';
  dialog.setAttribute('aria-label', 'Mashup em 4 decks');
  dialog.innerHTML = `
    <h3 tabindex="-1">Mashup em 4 decks</h3>
    <p>No meio da música, o Auto DJ separa voz e batida e traz outras músicas nos decks C e D: uma voz responde a outra, e a voz de uma vai para a batida da outra. No fim, a música volta inteira.</p>
    <div class="mashup-levels" role="group" aria-label="Quanto de mashup"></div>
    <p class="mashup-note" role="status"></p>
    <p class="mashup-small">As convidadas são sempre músicas que ainda não tocaram hoje. Gasta mais bateria: se puder, deixe na tomada.</p>
    <div class="sheet-actions"><button class="btn mashup-close" type="button">Fechar</button><button class="btn btn-add mashup-now" type="button">Fazer um agora</button></div>`;
  const $ = (selector) => dialog.querySelector(selector);
  const levels = LEVELS.map(({ id, label, hint }) => {
    const option = make('button', 'btn mashup-level');
    option.type = 'button';
    option.append(make('b', '', label), make('small', '', hint));
    option.addEventListener('click', () => { mashup.setLevel(id); render(); });
    $('.mashup-levels').append(option);
    return { id, option };
  });
  const render = () => {
    for (const { id, option } of levels) {
      option.classList.toggle('is-active', mashup.level.id === id);
      option.setAttribute('aria-pressed', String(mashup.level.id === id));
    }
    const { autoDj } = mashup.env;
    $('.mashup-now').disabled = !autoDj.enabled || mashup.isLive;
    setText($('.mashup-note'), statusOf(mashup));
  };
  render();
  const timer = setInterval(render, 300);
  $('.mashup-close').addEventListener('click', () => dialog.close());
  $('.mashup-now').addEventListener('click', () => { mashup.now(); render(); });
  dialog.addEventListener('click', (e) => { if (e.target === dialog) dialog.close(); });
  dialog.addEventListener('close', () => { clearInterval(timer); dialog.remove(); });
  document.body.append(dialog);
  dialog.showModal();
}

export function statusOf(mashup) {
  if (!mashup.isOn) return '';
  if (!mashup.env.autoDj.enabled) return 'Começa com o Auto DJ ligado.';
  if (mashup.isLive) return `No ar: ${titleOf(mashup.show.kind, mashup.show.parts)}, com "${mashup.show.names.guest}".`;
  const { show, host } = mashup;
  if (show?.start != null) {
    const seconds = Math.max(0, Math.round((show.start - host.position) / host.rate));
    return `${SHOWS[show.kind].label} com "${show.cast.guest.name}" em ${seconds} s.`;
  }
  return mashup.note;
}

function make(tag, className, text = '') {
  const element = document.createElement(tag);
  if (className) element.className = className;
  if (text) element.textContent = text;
  return element;
}

function setText(element, text) {
  if (element.textContent !== text) element.textContent = text;
}
