// Tela da pré-escuta: botões 🎧 CUE nos canais + linha "Fone" no mixer.

import { makeMultiTouch } from './touch-slider.js';

const MODE_TEXT = {
  normal: 'Fone: desligado',
  split: 'Fone: dividido',
  quad: 'Fone: 4 saídas',
};

const MODE_HELP = {
  normal: 'Som normal em estéreo nas duas saídas.',
  split: 'Lado esquerdo = o que a festa ouve. Lado direito = sua pré-escuta. Use um cabo divisor de DJ, ou teste com um fone comum.',
  quad: 'Saídas 1-2 = festa, saídas 3-4 = fone.',
};

export function createCueView(cueBus, decks, root, showMessage) {
  const cueButtons = new Map();
  for (const deck of decks) addDeck(deck);

  function addDeck(deck) {
    const title = root.querySelector(`#channel-${deck.label.toLowerCase()} .channel-title`);
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'btn btn-cue';
    button.textContent = 'CUE';
    button.dataset.icon = 'headphones';
    button.setAttribute('aria-label', `Pré-escuta do deck ${deck.label}`);
    button.setAttribute('aria-pressed', 'false');
    button.addEventListener('click', () => {
      const on = cueBus.toggleCue(deck);
      if (on && cueBus.mode === 'normal') {
        showMessage('CUE ligado, mas o fone está desligado: toque em "Fone" para dividir o som.');
      }
      render();
    });
    title.after(button);
    cueButtons.set(deck, button);
  }

  const modeButton = root.querySelector('#cue-mode');
  const settings = root.querySelector('.cue-settings');
  const mixSlider = root.querySelector('#cue-mix');
  const volumeSlider = root.querySelector('#cue-volume');
  for (const slider of [mixSlider, volumeSlider]) makeMultiTouch(slider);

  modeButton.addEventListener('click', () => {
    const mode = cueBus.nextMode();
    showMessage(MODE_HELP[mode]);
    render();
  });
  mixSlider.addEventListener('input', () => cueBus.setMix(mixSlider.value / 100));
  volumeSlider.addEventListener('input', () => cueBus.setVolume(volumeSlider.value / 100));

  function render() {
    modeButton.textContent = MODE_TEXT[cueBus.mode];
    modeButton.classList.toggle('is-on', cueBus.mode !== 'normal');
    settings.hidden = cueBus.mode === 'normal';
    for (const [deck, button] of cueButtons) {
      const on = cueBus.isCued(deck);
      button.classList.toggle('is-on', on);
      button.setAttribute('aria-pressed', String(on));
    }
  }

  render();
  return { render, addDeck };
}
