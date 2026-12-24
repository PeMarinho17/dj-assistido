// Presets de efeito: 3 lugares seus, guardados no aparelho.
// Vazio: tocar salva o que está escolhido. Cheio: tocar aplica, segurar apaga.

import { DIVISIONS, EFFECTS } from './beat-fx.js';
import { loopLabel } from './deck-tools.js';

const KEY = 'dj-fx-presets';
export const PRESET_COUNT = 3;

export class FxPresets {
  constructor(storage = safeStorage()) {
    this.storage = storage;
    this.slots = Array(PRESET_COUNT).fill(null);
    try {
      const saved = JSON.parse(storage?.getItem(KEY) ?? '[]');
      this.slots = this.slots.map((_, i) => valid(saved?.[i]));
    } catch { /* nada salvo ainda */ }
  }

  save(index, unit) { this.#set(index, { effects: [...unit.effects], division: unit.division, amount: unit.amount }); }
  clear(index) { this.#set(index, null); }
  #set(index, value) {
    this.slots[index] = value;
    try { this.storage?.setItem(KEY, JSON.stringify(this.slots)); } catch { /* sem espaço */ }
  }
}

// "ECO+REVERB ½"
export function presetName(preset) {
  const names = EFFECTS.filter((e) => preset.effects.includes(e.id)).map((e) => e.label);
  return `${names.join('+')} ${loopLabel(preset.division)}`;
}

function valid(preset) {
  if (!preset || !Array.isArray(preset.effects)) return null;
  const effects = preset.effects.filter((id) => EFFECTS.some((e) => e.id === id));
  if (!effects.length || !DIVISIONS.includes(preset.division) || !(preset.amount >= 0 && preset.amount <= 1)) return null;
  return { effects, division: preset.division, amount: preset.amount };
}

function safeStorage() {
  try { return globalThis.localStorage ?? null; } catch { return null; }
}
