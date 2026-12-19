// Liga um Deck aos elementos da tela (botões, nome, tempo, waveforms).
// A lógica de áudio fica no Deck; aqui só tem interface.

import { formatTime } from './format.js';
import { createWaveformView } from './waveform-view.js';

export function createDeckView(deck, root, showMessage) {
  const title = root.querySelector('.deck-title');
  const time = root.querySelector('.deck-time');
  const color = getComputedStyle(root).getPropertyValue('--deck-color').trim();
  const waveform = createWaveformView(
    deck,
    root.querySelector('.wave-zoom'),
    root.querySelector('.wave-overview'),
    color,
  );
  const fileInput = root.querySelector('.file-input');
  const playButton = root.querySelector('.btn-play');
  const stopButton = root.querySelector('.btn-stop');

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
    if (deck.isPlaying) deck.pause();
    else deck.play();
  });

  stopButton.addEventListener('click', () => deck.stop());

  // Chamado a cada quadro pelo main.js: a tela sempre reflete o estado do deck,
  // mesmo quando quem mudou foi a transição automática.
  function render() {
    if (deck.isLoading) title.textContent = 'Carregando…';
    else title.textContent = deck.name || 'Nenhuma música';

    time.textContent = `${formatTime(deck.position)} / ${formatTime(deck.duration)}`;
    waveform.render();

    const ready = deck.isLoaded && !deck.isLoading;
    playButton.disabled = !ready;
    stopButton.disabled = !ready;
    playButton.textContent = deck.isPlaying ? '❚❚ Pause' : '▶ Play';
    playButton.classList.toggle('is-playing', deck.isPlaying);
  }

  return { render };
}
