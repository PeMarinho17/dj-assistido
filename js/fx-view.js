// Página EFEITOS do mixer: beat FX de cada deck + auto-ganho.
// Escolha o deck (A/B) e o efeito. No quadro (fx-pad.js), encostar liga e o dedo
// dá o tamanho e a quantidade; ON deixa ligado. Embaixo, seus presets.

import { EFFECTS } from './beat-fx.js';
import { loopLabel } from './deck-tools.js';
import { formatSigned } from './format.js';
import { createFxPad } from './fx-pad.js';
import { FxPresets, presetName } from './fx-presets.js';

const HOLD_MS = 600;   // segurar um preset apaga

// units: Map deck → BeatFx. settings: { autoGain } (objeto compartilhado com o main).
export function createFxView(root, decks, units, settings, showMessage) {
  let selected = decks[0];
  let joining = false;   // JUNTAR: tocar num efeito soma, em vez de trocar
  const presets = new FxPresets();

  const deckButtons = [];
  function deckButton(deck) {
    const button = makeButton(`fx-deck fx-deck-${deck.label.toLowerCase()}`, `Deck ${deck.label}`);
    button.addEventListener('click', () => { selected = deck; });
    deckButtons.push({ deck, button });
    return button;
  }
  const onButton = makeButton('fx-on', 'ON');
  onButton.addEventListener('click', () => {
    const unit = units.get(selected);
    const on = unit.toggle();
    if (on) showMessage(`Deck ${selected.label}: ${effectLabels(unit)} de ${loopLabel(unit.division)} tempo(s) ligado.`);
  });
  const topRow = row('fx-top', [...decks.map(deckButton), onButton]);

  const effectButtons = EFFECTS.map(({ id, label }) => {
    const button = makeButton('fx-choice', label);
    button.addEventListener('click', () => units.get(selected).setEffect(id, joining));
    return { id, button };
  });
  const joinButton = makeButton('fx-join', 'Juntar');
  joinButton.dataset.icon = 'plus';
  joinButton.addEventListener('click', () => {
    joining = !joining;
    const unit = units.get(selected);
    // Desligou: volta a um efeito só.
    if (!joining && unit.effects.size > 1) unit.setEffect([...unit.effects][0]);
    showMessage(joining ? 'Juntar ligado: toque em mais de um efeito.' : 'Juntar desligado: um efeito por vez.');
  });

  const pad = createFxPad(() => units.get(selected));

  const presetButtons = presets.slots.map((_, index) => {
    const button = makeButton('fx-preset', '');
    let timer = 0;
    let erased = false;
    button.addEventListener('pointerdown', () => {
      erased = false;
      if (!presets.slots[index]) return;
      timer = setTimeout(() => {
        erased = true;
        presets.clear(index);
        showMessage(`Preset ${index + 1} apagado.`);
      }, HOLD_MS);
    });
    for (const type of ['pointerup', 'pointerleave', 'pointercancel']) button.addEventListener(type, () => clearTimeout(timer));
    button.addEventListener('contextmenu', (e) => e.preventDefault());
    button.addEventListener('click', () => {
      if (erased) { erased = false; return; }
      const unit = units.get(selected);
      const preset = presets.slots[index];
      if (preset) {
        unit.applyPreset(preset);
        joining = preset.effects.length > 1;
        showMessage(`Deck ${selected.label}: ${presetName(preset)}. Segure o preset para apagar.`);
      } else {
        presets.save(index, unit);
        showMessage(`Preset ${index + 1} salvo: ${presetName(presets.slots[index])}.`);
      }
    });
    return button;
  });

  const gainButton = makeButton('fx-autogain', '');
  gainButton.addEventListener('click', () => {
    settings.autoGain = !settings.autoGain;
    showMessage(settings.autoGain
      ? `Auto-ganho ligado: as músicas ficam no mesmo volume (${decks.map((deck) => `${deck.label} ${formatSigned(deck.trimDb, 1, ' dB')}`).join(', ')}).`
      : 'Auto-ganho desligado: cada música toca no volume original do arquivo.');
  });
  root.append(
    topRow,
    row('fx-effects', [...effectButtons.map((e) => e.button), joinButton]),
    pad.root,
    row('fx-presets', [...presetButtons, gainButton]),
  );

  // A cada quadro: marca o que está escolhido e atualiza os tempos dos efeitos.
  function render() {
    for (const unit of units.values()) unit.update();
    const unit = units.get(selected);
    for (const { deck, button } of deckButtons) {
      button.classList.toggle('is-on', deck === selected);
      button.classList.toggle('has-fx', units.get(deck).isActive);
    }
    onButton.classList.toggle('is-on', unit.on);
    setText(onButton, unit.on ? `ON · ${selected.label}` : `OFF · ${selected.label}`);
    for (const { id, button } of effectButtons) {
      button.classList.toggle('is-on', unit.effects.has(id));
      button.disabled = !unit.has(id);
    }
    joinButton.classList.toggle('is-on', joining);
    pad.render();
    presetButtons.forEach((button, index) => {
      const preset = presets.slots[index];
      setText(button, preset ? presetName(preset) : 'Salvar aqui');
      button.classList.toggle('is-empty', !preset);
      const label = preset ? `Preset ${index + 1}: ${presetName(preset)}. Segure para apagar` : `Preset ${index + 1} vazio: tocar salva o efeito atual`;
      if (button.getAttribute('aria-label') !== label) button.setAttribute('aria-label', label);
    });
    setText(gainButton, 'Auto-ganho');
    gainButton.classList.toggle('is-on', settings.autoGain);
  }

  // Quatro decks: o C e o D entram antes do ON. Ao desligar, some e volta para o A.
  function addDeck(deck) { onButton.before(deckButton(deck)); }
  function showDecks(count) {
    deckButtons.forEach(({ deck, button }, i) => {
      button.hidden = i >= count;
      setText(button, count > 2 ? deck.label : `Deck ${deck.label}`);
    });
    if (deckButtons.findIndex((d) => d.deck === selected) >= count) selected = decks[0];
  }

  return { render, addDeck, showDecks };
}

function effectLabels(unit) {
  return EFFECTS.filter((effect) => unit.effects.has(effect.id)).map((effect) => effect.label).join(' + ');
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
