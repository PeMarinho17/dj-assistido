// Pads de performance do deck (como nos controladores de DJ):
//   CUES  = 8 hot cues (vazio: salva; cheio: pula; ✕ + pad: apaga). Um fio branco
//           marca o último cue por onde a música passou
//   LOOP  = loops de ¼ a 32 tempos (mesmo pad de novo: sai do loop)
//   PULO  = beat jump de 1, 4, 16 ou 32 tempos para trás/frente
//   Q     = quantize (gruda na grade de batidas)
//   SLIP  = (na aba LOOP) ao sair do loop, a música volta para onde estaria
//           se nunca tivesse parado: dá para fazer efeitos sem perder a frase

import { CUE_COLORS, HOT_CUE_COUNT, JUMP_SIZES, LOOP_SIZES, loopLabel } from './deck-tools.js';
import { beatJump, deleteHotCue, pressHotCue, pressLoop } from './pad-actions.js';
import { formatTime } from './format.js';

const MODES = [
  { id: 'cue', label: 'CUES' },
  { id: 'loop', label: 'LOOP' },
  { id: 'jump', label: 'PULO' },
];

// actions.locked(): texto explicando por que os pads estão travados, ou ''.
export function createPadsView(deck, root, showMessage, actions) {
  let mode = 'cue';
  let deleting = false;
  let current = -1;   // último cue por onde a música passou

  const tabs = document.createElement('div');
  tabs.className = 'pad-tabs';
  const modeButtons = MODES.map(({ id, label }) => {
    const button = makeButton('pad-tab', label);
    button.addEventListener('click', () => {
      mode = id;
      deleting = false;
    });
    tabs.append(button);
    return { id, button };
  });
  const quantizeButton = makeButton('pad-tab pad-quantize', 'Q');
  quantizeButton.setAttribute('aria-label', 'Quantize');
  quantizeButton.addEventListener('click', () => {
    deck.quantize = !deck.quantize;
    showMessage(deck.quantize
      ? `Deck ${deck.label}: quantize ligado (cues e loops grudam na batida).`
      : `Deck ${deck.label}: quantize desligado (cues e loops exatamente onde você tocar).`);
  });
  const deleteButton = makeButton('pad-tab pad-delete', '✕');
  deleteButton.setAttribute('aria-label', 'Apagar hot cue');
  deleteButton.addEventListener('click', () => {
    deleting = !deleting;
    if (deleting) showMessage(`Deck ${deck.label}: toque no cue que quer apagar.`);
  });
  const slipButton = makeButton('pad-tab pad-slip', 'SLIP');
  slipButton.setAttribute('aria-label', 'Slip');
  slipButton.addEventListener('click', () => {
    deck.slip = !deck.slip;
    showMessage(deck.slip
      ? `Deck ${deck.label}: SLIP ligado. Faça um loop e saia: a música volta para onde estaria, sem perder a frase.`
      : `Deck ${deck.label}: SLIP desligado.`);
  });
  tabs.append(quantizeButton, deleteButton, slipButton);

  const grid = document.createElement('div');
  grid.className = 'pad-grid';
  const pads = Array.from({ length: HOT_CUE_COUNT }, (_, index) => {
    const pad = makeButton('pad', '');
    pad.addEventListener('click', () => press(index));
    grid.append(pad);
    return pad;
  });

  root.append(tabs, grid);

  function press(index) {
    const lockReason = actions.locked();
    if (lockReason) {
      showMessage(lockReason);
      return;
    }
    let text = '';
    if (mode === 'cue' && deleting) {
      text = deleteHotCue(deck, index);
      deleting = false;
    } else if (mode === 'cue') {
      text = pressHotCue(deck, index);
    } else if (mode === 'loop') {
      text = pressLoop(deck, LOOP_SIZES[index]);
    } else {
      text = beatJump(deck, JUMP_SIZES[index]);
    }
    if (text) showMessage(text);
  }

  // Chamado a cada quadro: só mexe no que mudou.
  function render() {
    current = currentCue();
    const ready = deck.isLoaded && !deck.isLoading;
    const locked = Boolean(actions.locked());
    root.classList.toggle('is-locked', locked);
    for (const { id, button } of modeButtons) button.classList.toggle('is-on', id === mode);
    quantizeButton.classList.toggle('is-on', deck.quantize);
    deleteButton.hidden = mode !== 'cue';
    deleteButton.classList.toggle('is-on', deleting);
    slipButton.hidden = mode !== 'loop';
    slipButton.classList.toggle('is-on', deck.slip);

    pads.forEach((pad, index) => {
      const look = padLook(index);
      setText(pad, look.text);
      pad.disabled = !ready || look.disabled;
      pad.classList.toggle('is-on', look.on);
      pad.classList.toggle('is-empty', Boolean(look.empty));
      pad.classList.toggle('is-current', mode === 'cue' && index === current);
      pad.classList.toggle('is-looping', mode === 'loop' && look.on);
      pad.classList.toggle('is-deleting', deleting && look.filled);
      if (pad.style.getPropertyValue('--pad-color') !== look.color) pad.style.setProperty('--pad-color', look.color);
    });
  }

  function currentCue() {
    let best = -1;
    deck.hotCues.forEach((cue, index) => {
      if (cue && cue.time <= deck.position + 0.02 && (best < 0 || cue.time > deck.hotCues[best].time)) best = index;
    });
    return best;
  }

  function padLook(index) {
    if (mode === 'cue') {
      const cue = deck.hotCues[index];
      if (!cue) return { text: `${index + 1}`, color: '', on: false, filled: false, empty: true, disabled: false };
      const name = cue.label || formatTime(cue.time);
      return { text: `${index + 1} · ${name}`, color: CUE_COLORS[index], on: true, filled: true, disabled: false };
    }
    if (mode === 'loop') {
      const beats = LOOP_SIZES[index];
      const on = deck.loop?.beats === beats;
      return { text: loopLabel(beats), color: on ? '#43a047' : '', on, filled: false, disabled: !deck.grid };
    }
    const beats = JUMP_SIZES[index];
    const text = beats < 0 ? `◀ ${-beats}` : `${beats} ▶`;
    return { text, color: '', on: false, filled: false, disabled: !deck.grid };
  }

  return { render };
}

function makeButton(className, text) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = `btn ${className}`;
  button.textContent = text;
  return button;
}

function setText(element, text) {
  if (element.textContent !== text) element.textContent = text;
}
