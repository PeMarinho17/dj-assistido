// Tela "Visual": só para olhar enquanto toca (estilo "tocando agora" do Spotify).
// Capa grande que pulsa na batida, fundo com as cores da capa, nome, artista,
// progresso e a próxima música. Nenhum controle: tocar na tela volta.
//
// getNow() vem do main.js e devolve { deck, next } (decks, ou null).

import { coverImage, peekCover } from './cover-art.js';
import { formatDecimal, formatTime } from './format.js';

// "MC Fulano, DJ X - Nome da Música" → { artist: "MC Fulano, DJ X", title: "Nome da Música" }
export function splitArtist(name) {
  const text = (name || '').trim();
  const match = text.match(/^(.+?)\s+[-–—]\s+(.+)$/);
  return match ? { artist: match[1].trim(), title: match[2].trim() } : { artist: '', title: text };
}

export function createNowPlayingView({ root, getNow, keyText }) {
  const $ = (selector) => root.querySelector(selector);
  const bg = $('.visual-bg');
  const body = $('.visual-body');
  const title = $('.visual-title');
  const artist = $('.visual-artist');
  const bar = $('.visual-progress-bar');
  const position = $('.visual-pos');
  const remaining = $('.visual-left');
  const tags = $('.visual-tags');
  const live = $('.visual-live');
  const nextBox = $('.visual-next');
  const nextName = $('.visual-next-name');
  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  let cover = $('.visual-cover');
  let nextCover = $('.visual-next-cover');
  let shown = { file: undefined, cover: undefined, nextFile: undefined, nextCover: undefined };

  root.addEventListener('click', close);

  function open() {
    shown = { file: undefined, cover: undefined, nextFile: undefined, nextCover: undefined };
    root.hidden = false;
    // Reinicia a animação da dica "toque para voltar".
    root.classList.remove('is-open');
    void root.offsetWidth;
    root.classList.add('is-open');
    render();
  }

  function close() {
    root.hidden = true;
  }

  function render() {
    if (root.hidden) return;
    const { deck, next } = getNow();
    renderTrack(deck);
    renderNext(next);
    if (!deck) return;

    const duration = deck.duration || 1;
    bar.style.transform = `scaleX(${Math.min(1, deck.position / duration)})`;
    setText(position, formatTime(deck.position));
    setText(remaining, `-${formatTime(Math.max(0, duration - deck.position))}`);
    const parts = [];
    if (deck.currentBpm) parts.push(`${formatDecimal(deck.currentBpm)} BPM`);
    const key = keyText(deck);
    if (key) parts.push(key);
    setText(tags, parts.join(' · '));
    live.classList.toggle('is-on', deck.isPlaying);

    // Capa pulsa um pouquinho em cada batida (só transform: leve para o iPad).
    let scale = 1;
    if (deck.isPlaying && deck.grid && !calm.matches) {
      const beat = (deck.position - deck.grid.firstBeat) / deck.grid.period;
      const phase = beat - Math.floor(beat);
      scale = 1 + 0.028 * (1 - phase) ** 4;
    }
    cover.style.transform = `scale(${scale.toFixed(4)})`;
  }

  function renderTrack(deck) {
    const file = deck?.file ?? null;
    const found = file ? peekCover(file) ?? null : null;
    if (file === shown.file && found === shown.cover) return;
    const changedTrack = file !== shown.file;
    shown.file = file;
    shown.cover = found;

    const { artist: who, title: what } = splitArtist(deck?.name);
    setText(title, deck ? what : 'Nada tocando');
    setText(artist, deck ? who : 'Toque na tela para voltar e escolher uma música');
    const fresh = coverImage(found, 'visual-cover');
    cover.replaceWith(fresh);
    cover = fresh;
    bg.style.backgroundImage = found?.glow ? `url("${found.glow}")` : '';
    root.style.setProperty('--visual-color', deck?.label === 'B' ? 'var(--deck-b)' : 'var(--deck-a)');
    root.classList.toggle('has-cover', Boolean(found));
    root.classList.toggle('has-deck', Boolean(deck));
    if (!deck) {
      bar.style.transform = 'scaleX(0)';
      setText(position, '');
      setText(remaining, '');
      setText(tags, '');
    }
    // Música nova: a tela entra com um "fade" suave.
    if (changedTrack) {
      body.classList.remove('is-entering');
      void body.offsetWidth;
      body.classList.add('is-entering');
    }
  }

  function renderNext(next) {
    nextBox.hidden = !next;
    const file = next?.file ?? null;
    const found = file ? peekCover(file) ?? null : null;
    if (file === shown.nextFile && found === shown.nextCover) return;
    shown.nextFile = file;
    shown.nextCover = found;
    if (!next) return;
    const { artist: who, title: what } = splitArtist(next.name);
    setText(nextName, who ? `${what} — ${who}` : what);
    const fresh = coverImage(found, 'visual-next-cover');
    nextCover.replaceWith(fresh);
    nextCover = fresh;
  }

  return { open, close, render, get isOpen() { return !root.hidden; } };
}

function setText(element, text) {
  if (element.textContent !== text) element.textContent = text;
}
