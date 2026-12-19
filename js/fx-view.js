// Página EFEITOS do mixer: beat FX de cada deck + auto-ganho.
// Escolha o deck (A/B), o efeito, o tamanho em tempos e a quantidade; ON liga.

import { DIVISIONS, EFFECTS } from './beat-fx.js';
import { loopLabel } from './deck-tools.js';
import { formatSigned } from './format.js';
import { makeMultiTouch } from './touch-slider.js';

// units: Map deck → BeatFx. settings: { autoGain } (objeto compartilhado com o main).
export function createFxView(root, decks, units, settings, showMessage) {
  let selected = decks[0];

  const deckButtons = decks.map((deck) => {
    const button = makeButton(`fx-deck fx-deck-${deck.label.toLowerCase()}`, `Deck ${deck.label}`);
    button.addEventListener('click', () => { selected = deck; });
    return { deck, button };
  });
  const onButton = makeButton('fx-on', 'ON');
  onButton.addEventListener('click', () => {
    const unit = units.get(selected);
    const on = unit.toggle();
    if (on) showMessage(`Deck ${selected.label}: ${effectLabel(unit.effect)} de ${loopLabel(unit.division)} tempo(s) ligado.`);
  });
  const topRow = row('fx-top', [...deckButtons.map((d) => d.button), onButton]);

  const effectButtons = EFFECTS.map(({ id, label }) => {
    const button = makeButton('fx-choice', label);
    button.addEventListener('click', () => units.get(selected).setEffect(id));
    return { id, button };
  });
  const divisionButtons = DIVISIONS.map((beats) => {
    const button = makeButton('fx-choice fx-division', loopLabel(beats));
    button.addEventListener('click', () => units.get(selected).setDivision(beats));
    return { beats, button };
  });

  const amountLabel = document.createElement('span');
  amountLabel.className = 'fx-label';
  amountLabel.textContent = 'Quantidade';
  const amount = document.createElement('input');
  amount.type = 'range';
  amount.className = 'fader fader-sm';
  amount.min = '0';
  amount.max = '100';
  amount.setAttribute('aria-label', 'Quantidade do efeito');
  makeMultiTouch(amount);
  amount.addEventListener('input', () => units.get(selected).setAmount(amount.value / 100));
  const amountRow = row('fx-amount', [amountLabel, amount]);

  const gainButton = makeButton('fx-autogain', '');
  gainButton.addEventListener('click', () => {
    settings.autoGain = !settings.autoGain;
    showMessage(settings.autoGain
      ? 'Auto-ganho ligado: as músicas ficam no mesmo volume.'
      : 'Auto-ganho desligado: cada música toca no volume original do arquivo.');
  });
  const gainInfo = document.createElement('span');
  gainInfo.className = 'fx-gain-info';

  root.append(
    topRow,
    row('fx-effects', effectButtons.map((e) => e.button)),
    row('fx-divisions', divisionButtons.map((d) => d.button)),
    amountRow,
    row('fx-gain', [gainButton, gainInfo]),
  );

  // A cada quadro: marca o que está escolhido e atualiza os tempos dos efeitos.
  function render() {
    for (const unit of units.values()) unit.update();
    const unit = units.get(selected);
    for (const { deck, button } of deckButtons) {
      button.classList.toggle('is-on', deck === selected);
      button.classList.toggle('has-fx', units.get(deck).on);
    }
    onButton.classList.toggle('is-on', unit.on);
    setText(onButton, unit.on ? `ON · ${selected.label}` : `OFF · ${selected.label}`);
    for (const { id, button } of effectButtons) button.classList.toggle('is-on', id === unit.effect);
    for (const { beats, button } of divisionButtons) button.classList.toggle('is-on', beats === unit.division);
    const value = String(Math.round(unit.amount * 100));
    if (amount.value !== value && document.activeElement !== amount) amount.value = value;
    setText(gainButton, settings.autoGain ? 'Auto-ganho: ligado' : 'Auto-ganho: desligado');
    gainButton.classList.toggle('is-on', settings.autoGain);
    setText(gainInfo, decks.map((deck) => `${deck.label} ${formatSigned(deck.trimDb, 1, ' dB')}`).join(' · '));
  }

  return { render };
}

function effectLabel(id) {
  return EFFECTS.find((effect) => effect.id === id)?.label ?? id;
}

function makeButton(className, text) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = `btn ${className}`;
  button.textContent = text;
  return button;
}

function row(className, children) {
  const div = document.createElement('div');
  div.className = className;
  div.append(...children);
  return div;
}

function setText(element, text) {
  if (element.textContent !== text) element.textContent = text;
}
