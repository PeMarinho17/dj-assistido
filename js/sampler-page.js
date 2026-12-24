// Aba SAMPLER do mixer: bancos, os 8 botões, "No tempo", Editar, Parar e volume.
// No computador, as teclas 1 a 8 tocam os botões quando a aba está aberta.

import { ask } from './ask.js';
import { PADS } from './sampler.js';
import { openSamplerSheet } from './sampler-sheet.js';
import { makeMultiTouch } from './touch-slider.js';

// env: { decks, showMessage }
export function createSamplerPage(root, bank, env) {
  const { sampler } = bank;
  let editing = false;

  const banks = bank.settings.banks.map((_, i) => button('', 'fx-choice', () => {
    if (i === bank.bank) return rename();
    bank.openBank(i).then(draw);
    draw();
  }));
  const pads = Array.from({ length: PADS }, (_, slot) => padButton(slot));
  const onBeat = button('No tempo', 'sampler-tool', () => {
    bank.setOnBeat(!sampler.onBeat);
    env.showMessage(sampler.onBeat ? 'No tempo ligado: cada som espera a próxima batida.' : 'No tempo desligado: o som sai na hora do toque. Os loops sempre entram no compasso.');
    draw();
  });
  const edit = button('Editar', 'sampler-tool', () => { editing = !editing; draw(); });
  const stop = button('Parar', 'sampler-tool', () => sampler.stopAll(), 'stop');
  const volume = document.createElement('input');
  Object.assign(volume, { type: 'range', min: '0', max: '100', value: String(Math.round(bank.settings.volume * 100)), className: 'fader fader-sm' });
  volume.setAttribute('aria-label', 'Volume do sampler');
  volume.addEventListener('input', () => bank.setVolume(volume.value / 100));
  makeMultiTouch(volume);

  root.append(
    row('sampler-banks', banks),
    row('sampler-pads', pads.map((pad) => pad.root)),
    row('sampler-tools', [onBeat, edit, stop]),
    row('sampler-volume', [label('Volume'), volume]),
  );

  async function rename() {
    const name = await ask({ title: 'Nome do banco', value: bank.settings.banks[bank.bank] });
    if (name) bank.renameBank(name.slice(0, 14));
    draw();
  }

  function openSheet(index) {
    editing = false;
    draw();
    openSamplerSheet(index, bank, { ...env, onChange: draw });
  }

  function press(slot) {
    const index = bank.indexOf(slot);
    const info = bank.infoOf(index);
    if (editing || !info || info.missing) openSheet(index);
    else sampler.press(index);
  }
  const release = (slot) => sampler.release(bank.indexOf(slot));

  function padButton(slot) {
    const element = button('', 'sampler-pad', null);
    const name = document.createElement('span');
    name.className = 'sampler-name';
    const kind = document.createElement('span');
    kind.className = 'sampler-kind';
    element.append(name, kind);
    let index = null;    // o botão pode mudar de banco com o dedo em cima
    const end = () => { if (index !== null) sampler.release(index); index = null; };
    element.addEventListener('pointerdown', (event) => {
      if (event.pointerType === 'mouse' && event.button !== 0) return;
      const info = bank.infoOf(bank.indexOf(slot));
      if (editing || !info || info.missing) return;      // abre a janela no "click", ao soltar
      element.setPointerCapture(event.pointerId);
      index = bank.indexOf(slot);
      sampler.press(index);
      played = true;
    });
    for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) element.addEventListener(type, end);
    let played = false;
    element.addEventListener('click', () => {
      if (!played) { press(slot); release(slot); }      // teclado, ou botão vazio
      played = false;
    });
    element.addEventListener('contextmenu', (event) => event.preventDefault());
    return { root: element, name, kind };
  }

  // Teclas 1 a 8.
  const slotOf = (event) => {
    if (!root.checkVisibility() || document.querySelector('dialog[open]') || event.target.matches?.('input[type=text], textarea')) return -1;
    if (event.metaKey || event.ctrlKey || event.altKey) return -1;
    return /^[1-8]$/.test(event.key) ? Number(event.key) - 1 : -1;
  };
  window.addEventListener('keydown', (event) => { const slot = slotOf(event); if (slot >= 0 && !event.repeat) press(slot); });
  window.addEventListener('keyup', (event) => { if (/^[1-8]$/.test(event.key)) release(Number(event.key) - 1); });

  function draw() {
    banks.forEach((element, i) => {
      element.textContent = bank.settings.banks[i];
      element.classList.toggle('is-on', i === bank.bank);
    });
    pads.forEach(({ root: element, name, kind }, slot) => {
      const info = bank.infoOf(bank.indexOf(slot));
      name.textContent = info?.name ?? '+';
      kind.textContent = !info ? '' : info.missing ? 'arquivo sumiu' : KINDS[info.mode];
      element.dataset.mode = info?.mode ?? 'empty';
      element.setAttribute('aria-label', info ? `Botão ${slot + 1}: ${info.name}` : `Botão ${slot + 1} vazio: escolher um som`);
    });
    root.classList.toggle('is-editing', editing);
    edit.classList.toggle('is-on', editing);
    onBeat.classList.toggle('is-on', sampler.onBeat);
    onBeat.setAttribute('aria-pressed', String(sampler.onBeat));
  }

  // A cada quadro: acende o que está tocando e pisca o que espera a batida.
  function render() {
    sampler.follow();
    if (!root.checkVisibility()) return;
    pads.forEach(({ root: element }, slot) => {
      const state = sampler.stateOf(bank.indexOf(slot));
      if (element.dataset.state !== state) element.dataset.state = state;
    });
  }

  draw();
  return { render, draw };
}

export const KINDS = { once: '', hold: 'segure', loop: 'loop' };

function button(text, className, onClick, icon) {
  const element = document.createElement('button');
  element.type = 'button';
  element.className = `btn ${className}`;
  element.textContent = text;
  if (icon) element.dataset.icon = icon;
  if (onClick) element.addEventListener('click', onClick);
  return element;
}
function label(text) {
  const element = document.createElement('span');
  element.className = 'fx-label';
  element.textContent = text;
  return element;
}
function row(className, children) {
  const element = document.createElement('div');
  element.className = className;
  element.append(...children);
  return element;
}
