// Monta e liga os controles de um canal do mixer (EQ, filtro, volume).
// Os controles são gerados a partir da lista CONTROLS para não repetir HTML.
// Tocar no nome de um controle volta ele ao neutro.
// O dedo anda mais que o trilho (TRAVEL_PX), para dar ajuste fino mesmo com
// pouco espaço: pode arrastar para fora do controle sem soltar.

import { eqDbFromSlider, sliderFromEqDb } from './channel-strip.js';
import { makeMultiTouch } from './touch-slider.js';

const TRAVEL_PX = 180;   // arraste do mínimo ao máximo

const CONTROLS = [
  { key: 'high', label: 'Agudo' },
  { key: 'mid', label: 'Médio' },
  { key: 'low', label: 'Grave' },
  { key: 'filter', label: 'Filtro' },
  { key: 'volume', label: 'Volume' },
];

export function createChannelView(deck, root) {
  const sliders = {};

  for (const { key, label } of CONTROLS) {
    const row = document.createElement('div');
    row.className = 'knob';
    const reset = document.createElement('button');
    reset.type = 'button';
    reset.className = 'knob-label';
    reset.textContent = label;
    const slider = document.createElement('input');
    slider.type = 'range';
    slider.className = 'fader fader-sm';
    slider.setAttribute('aria-label', `${label} ${deck.label}`);
    slider.min = key === 'volume' ? '0' : '-100';
    slider.max = '100';
    slider.step = '1';
    slider.value = String(neutralValue(key));

    slider.dataset.travel = String(TRAVEL_PX);
    makeMultiTouch(slider);
    slider.addEventListener('input', () => applyControl(deck, key, Number(slider.value)));
    reset.addEventListener('click', () => {
      if (slider.disabled) return;
      slider.value = String(neutralValue(key));
      applyControl(deck, key, neutralValue(key));
    });

    row.append(reset, slider);
    root.append(row);
    sliders[key] = slider;
  }

  // Trava EQ/filtro enquanto a transição automática controla o canal.
  function setAutomated(automated) {
    for (const key of ['high', 'mid', 'low', 'filter']) sliders[key].disabled = automated;
    root.classList.toggle('is-automated', automated);
  }

  // Põe os sliders na posição do estado "oficial" do canal (após a transição).
  function syncFromState() {
    const { state } = deck.strip;
    for (const band of ['high', 'mid', 'low']) sliders[band].value = String(Math.round(sliderFromEqDb(state[band]) * 100));
    sliders.filter.value = String(Math.round(state.filter * 100));
    sliders.volume.value = String(Math.round(deck.volume * 100));
  }

  return { setAutomated, syncFromState };
}

function neutralValue(key) {
  return key === 'volume' ? 100 : 0;
}

function applyControl(deck, key, value) {
  if (key === 'volume') deck.setVolume(value / 100);
  else if (key === 'filter') deck.strip.setFilter(value / 100);
  else deck.strip.setEq(key, eqDbFromSlider(value / 100));
}
