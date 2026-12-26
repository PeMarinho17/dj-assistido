// Liga um Deck aos elementos da tela (botões, nome, tempo, BPM, waveforms).
// A lógica de áudio fica no Deck; aqui só tem interface.
// "actions" vem do main.js: sync precisa conhecer o OUTRO deck, e o deck-view não.

import { beatsUntilPhrase } from './beatgrid.js';
import { formatDecimal, formatSigned, formatTime } from './format.js';
import { pressCue, releaseCue } from './cue-button.js';
import { createWaveformView } from './waveform-view.js';
import { peekCover } from './cover-art.js';
import { splitArtist } from './now-playing-view.js';
import { SECTION_COLORS, SECTION_NAMES, nextSection, sectionAt } from './track-sections.js';

const ENDING_SECONDS = 30;      // faltando isto, o tempo restante fica vermelho
const HOLD_MS = 600;            // no ar, o Stop precisa ser segurado
const COUNTDOWN_BARS = 16;      // avisa a próxima parte a partir de 16 compassos

export function createDeckView(deck, root, showMessage, actions) {
  const title = root.querySelector('.deck-title');
  const artist = root.querySelector('.deck-artist');
  const timePlayed = root.querySelector('.deck-played');
  const timeLeft = root.querySelector('.deck-left');
  const color = getComputedStyle(root).getPropertyValue('--deck-color').trim();
  const waveform = createWaveformView(
    deck,
    document.querySelector(`#wave-${deck.label.toLowerCase()}`),   // na faixa de cima, junto com a do outro deck
    root.querySelector('.wave-overview'),
    color,
    actions.phraseBeats,
    actions.locked,
    actions.transitionMark,
  );
  const fileInput = root.querySelector('.file-input');
  const playButton = root.querySelector('.btn-play');
  const cueButton = root.querySelector('.btn-cdj');
  const stopButton = root.querySelector('.btn-stop');
  const bpmText = root.querySelector('.deck-bpm');
  const confidenceTag = root.querySelector('.deck-confidence');
  const rateText = root.querySelector('.deck-rate');
  const syncButton = root.querySelector('.btn-sync');
  const halfButton = root.querySelector('.btn-half');
  const doubleButton = root.querySelector('.btn-double');
  const resetRateButton = root.querySelector('.btn-reset-rate');
  const phraseHereButton = root.querySelector('.btn-phrase-here');
  const phraseText = root.querySelector('.deck-phrase');
  const keyText = root.querySelector('.deck-key');
  const sectionTag = root.querySelector('.deck-section');
  const coverImg = root.querySelector('.deck-cover');
  let shownCover = null;

  fileInput.addEventListener('change', async () => {
    const file = fileInput.files[0];
    if (!file) return;
    try {
      await deck.load(file);
      showMessage('');
    } catch {
      showMessage(`Não consegui abrir "${file.name}". Tente MP3, M4A/AAC ou WAV.`);
    }
    fileInput.value = ''; // permite escolher o mesmo arquivo de novo
  });

  playButton.addEventListener('click', () => {
    if (deck.cueHeld) deck.cueHeld = false;   // segurando o CUE: segue tocando
    else if (deck.isPlaying) deck.pause();
    else deck.play();
  });

  // Proteção: a música que o público está ouvindo não para (nem é trocada) por
  // um toque sem querer. Stop: segurar 0,6 s. Carregar: só com o deck fora do ar.
  let holdTimer = 0;
  stopButton.addEventListener('pointerdown', () => {
    if (!actions.onAir()) return;
    stopButton.classList.add('is-holding');
    holdTimer = setTimeout(() => { deck.stop(); endHold(); }, HOLD_MS);
  });
  const endHold = () => { clearTimeout(holdTimer); stopButton.classList.remove('is-holding'); };
  for (const type of ['pointerup', 'pointerleave', 'pointercancel']) stopButton.addEventListener(type, endHold);
  stopButton.addEventListener('contextmenu', (event) => event.preventDefault());
  stopButton.addEventListener('click', () => {
    if (!actions.onAir()) deck.stop();
    else showMessage(`O deck ${deck.label} está no ar: segure o Stop para parar.`);
  });
  // CUE: age no toque (não ao soltar), senão atrasa. No ar, também precisa segurar.
  let cueTimer = 0;
  const cue = () => {
    const text = pressCue(deck);
    if (text) showMessage(text);
  };
  cueButton.addEventListener('pointerdown', (event) => {
    if (cueButton.disabled) return;
    if (actions.locked()) { showMessage(actions.locked()); return; }
    try { cueButton.setPointerCapture(event.pointerId); } catch { /* o dedo já saiu */ }
    if (!actions.onAir()) { cue(); return; }
    cueButton.classList.add('is-holding');
    showMessage(`O deck ${deck.label} está no ar: segure o CUE para voltar ao ponto.`);
    cueTimer = setTimeout(() => { cueButton.classList.remove('is-holding'); cue(); }, HOLD_MS);
  });
  const endCue = () => {
    clearTimeout(cueTimer);
    cueButton.classList.remove('is-holding');
    releaseCue(deck);
  };
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) cueButton.addEventListener(type, endCue);
  cueButton.addEventListener('contextmenu', (event) => event.preventDefault());

  root.querySelector('.btn-load').addEventListener('click', (event) => {
    if (!actions.onAir()) return;
    event.preventDefault();
    showMessage(`O deck ${deck.label} está no ar: carregue no outro deck, ou pare este primeiro.`);
  });

  syncButton.addEventListener('click', () => showMessage(actions.sync()));
  halfButton.addEventListener('click', () => deck.multiplyBpm(0.5));
  doubleButton.addEventListener('click', () => deck.multiplyBpm(2));
  resetRateButton.addEventListener('click', () => deck.setRate(1));
  phraseHereButton.addEventListener('click', () => {
    deck.setPhraseStartHere();
    showMessage(`Deck ${deck.label}: começo de frase marcado na batida mais perto da agulha.`);
  });

  // Chamado a cada quadro pelo main.js: a tela sempre reflete o estado do deck,
  // mesmo quando quem mudou foi a transição automática.
  // Capa no cabeçalho + um brilho bem suave com as cores dela no fundo do deck.
  function renderCover() {
    const cover = deck.isLoaded && !deck.isLoading ? peekCover(deck.file) ?? null : null;
    if (cover === shownCover) return;
    shownCover = cover;
    coverImg.hidden = !cover;
    if (cover) coverImg.src = cover.thumb;
  }

  function render() {
    const busy = deck.isAnalyzing ? 'Analisando BPM…' : deck.isLoading ? 'Carregando…' : '';
    const song = splitArtist(busy ? '' : deck.name);
    setText(title, busy || song.title || 'Nenhuma música');
    setText(artist, song.artist);

    const left = deck.duration - deck.position;
    setText(timePlayed, formatTime(deck.position));
    setText(timeLeft, `−${formatTime(left)}`);
    timeLeft.classList.toggle('is-ending', deck.isPlaying && !deck.loop && left < ENDING_SECONDS);
    waveform.render();
    renderCover();
    renderTempo();
    setText(keyText, actions.keyText());
    renderSection();

    const ready = deck.isLoaded && !deck.isLoading;
    playButton.disabled = !ready;
    stopButton.disabled = cueButton.disabled = !ready;
    cueButton.classList.toggle('is-held', deck.cueHeld);
    setText(playButton, deck.isPlaying ? 'Pause' : 'Play');
    playButton.dataset.icon = deck.isPlaying ? 'pause' : 'play';
    playButton.classList.toggle('is-playing', deck.isPlaying);
    for (const button of [syncButton, halfButton, doubleButton]) button.disabled = !ready || !deck.bpm;
    resetRateButton.disabled = !ready || deck.rate === 1;
    phraseHereButton.disabled = !ready || !deck.grid;
  }

  function renderTempo() {
    if (!deck.tempo) {
      bpmText.textContent = deck.isLoaded ? 'BPM ?' : '— BPM';
      setText(confidenceTag, '');
      setText(rateText, '');
      setText(phraseText, '');
      return;
    }
    setText(bpmText, `${formatDecimal(deck.currentBpm)} BPM`);
    const label = deck.tempo.confidenceLabel;
    setText(confidenceTag, `confiança ${label}`);
    confidenceTag.className = `deck-confidence is-${label}`;
    setText(rateText, `velocidade ${formatSigned((deck.rate - 1) * 100, 1, '%')}`);
    syncButton.classList.toggle('is-active', actions.isSynced());

    if (deck.grid) {
      const beats = beatsUntilPhrase(deck.grid, deck.position, actions.phraseBeats());
      const unsure = deck.grid.phraseConfidence < 0.3 ? ' (?)' : '';
      setText(phraseText, `frase em ${beats}${unsure}`);
    }
  }

  // Em qual parte da música estamos (INTRO, DROP, BREAK, OUTRO).
  function renderSection() {
    const section = sectionAt(deck.sections, deck.position);
    setText(sectionTag, section ? SECTION_NAMES[section.kind] + countdown() : '');
    const color = section ? SECTION_COLORS[section.kind] : '';
    if (sectionTag.style.background !== color) sectionTag.style.background = color;
  }

  // " · DROP em 8": quantos compassos faltam para a próxima parte.
  function countdown() {
    const next = deck.grid && nextSection(deck.sections, deck.position);
    if (!next) return '';
    const bars = Math.ceil(next.seconds / (4 * deck.grid.period) - 0.01);
    return bars <= COUNTDOWN_BARS ? ` · ${SECTION_NAMES[next.kind]} em ${bars}` : '';
  }

  return { render };
}

// Só mexe no texto se mudou: evita trabalho à toa 60 vezes por segundo.
function setText(element, text) {
  if (element.textContent !== text) element.textContent = text;
}
