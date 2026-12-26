// Pads de performance do deck (como nos controladores de DJ):
//   CUES  = 8 hot cues (vazio: salva; cheio: pula; ✕ + pad: apaga). Um fio branco
//           marca o último cue por onde a música passou
//   LOOP  = loops de ¼ a 32 tempos (mesmo pad de novo: sai do loop)
//           INÍCIO e FIM: loop na mão, do tamanho que você quiser
//   TOM   = sobe/desce a música em semitons, combina com o outro deck e corrige o tom
//   DISCO = meio disco de vinil para arranhar, REVERSO e CORTA (disc-view.js)
//   PULO  = beat jump de 1, 4, 16 ou 32 tempos para trás/frente
//   Q     = quantize (gruda na grade de batidas)
//   SLIP  = (na aba LOOP) ao sair do loop, a música volta para onde estaria
//           se nunca tivesse parado: dá para fazer efeitos sem perder a frase

import { CUE_COLORS, HOT_CUE_COUNT, JUMP_SIZES, LOOP_SIZES, loopLabel } from './deck-tools.js';
import { beatJump, deleteHotCue, pressHotCue, pressLoop, pressLoopIn, pressLoopOut, shiftText, stepKey } from './pad-actions.js';
import { createDiscView } from './disc-view.js';
import { formatTime } from './format.js';

const MODES = [
  { id: 'cue', label: 'CUES' },
  { id: 'loop', label: 'LOOP' },
  { id: 'jump', label: 'PULO' },
  { id: 'key', label: 'TOM' },
  { id: 'disc', label: 'DISCO' },
];

// Quantos pads cada aba usa. No LOOP, os dois últimos são INÍCIO e FIM.
const PAD_COUNT = { cue: HOT_CUE_COUNT, loop: LOOP_SIZES.length + 2, jump: JUMP_SIZES.length, key: 5, disc: 0 };
const LOOP_IN = LOOP_SIZES.length;
const MAX_PADS = Math.max(...Object.values(PAD_COUNT));

// actions.matchKey(deck), actions.fixKey(deck): devolvem a frase da barra.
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
    if (mode === 'disc') {
      if (!deck.scratch) return;
      deck.scratch.returnInTime = !deck.scratch.returnInTime;
      showMessage(deck.scratch.returnInTime
        ? `Deck ${deck.label}: SLIP do disco ligado. Ao soltar, a música volta no ritmo, como se você não tivesse mexido.`
        : `Deck ${deck.label}: SLIP do disco desligado. Ao soltar, a música segue de onde você parou.`);
      return;
    }
    deck.slip = !deck.slip;
    showMessage(deck.slip
      ? `Deck ${deck.label}: SLIP ligado. Faça um loop e saia: a música volta para onde estaria, sem perder a frase.`
      : `Deck ${deck.label}: SLIP desligado.`);
  });
  tabs.append(quantizeButton, deleteButton, slipButton);

  const grid = document.createElement('div');
  grid.className = 'pad-grid';
  const pads = Array.from({ length: MAX_PADS }, (_, index) => {
    const pad = makeButton('pad', '');
    pad.addEventListener('click', () => press(index));
    grid.append(pad);
    return pad;
  });

  const disc = createDiscView(deck, showMessage, actions.locked);
  root.append(tabs, grid, disc.root);

  function press(index) {
    const lockReason = mode === 'key' && index === 4 ? '' : actions.locked();   // corrigir o tom não mexe no som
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
      if (index < LOOP_IN) text = pressLoop(deck, LOOP_SIZES[index]);
      else text = index === LOOP_IN ? pressLoopIn(deck) : pressLoopOut(deck);
    } else if (mode === 'key') {
      text = [() => stepKey(deck, -1), () => stepKey(deck, 0), () => stepKey(deck, 1), () => actions.matchKey(deck), () => actions.fixKey(deck)][index]();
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
    slipButton.hidden = mode !== 'loop' && mode !== 'disc';
    slipButton.classList.toggle('is-on', mode === 'disc' ? Boolean(deck.scratch?.returnInTime) : deck.slip);
    grid.hidden = mode === 'disc';
    disc.root.hidden = mode !== 'disc';
    disc.render();

    if (grid.dataset.mode !== mode) grid.dataset.mode = mode;
    pads.forEach((pad, index) => {
      pad.hidden = index >= PAD_COUNT[mode];
      if (pad.hidden) return;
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
    if (mode === 'loop' && index >= LOOP_IN) {
      if (index === LOOP_IN) return { text: 'INÍCIO', color: '#fdd835', on: deck.loopIn !== null, disabled: false };
      const byHand = Boolean(deck.loop) && !LOOP_SIZES.includes(deck.loop.beats);
      return { text: deck.loop ? 'SAIR' : 'FIM', color: '#43a047', on: byHand, disabled: false };
    }
    if (mode === 'key') {
      const shifted = deck.keyShift !== 0;
      const text = ['−1', shifted ? `${shiftText(deck.keyShift)} ✕` : 'ORIGINAL', '+1', 'COMBINAR', 'Corrigir o tom desta música'][index];
      return { text, color: '#fdd835', on: index === 1 && shifted, disabled: index < 4 && !deck.keylockNode };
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
