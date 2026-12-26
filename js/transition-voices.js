// A voz separada nas transições: prepara só o trecho da troca, com antecedência,
// e diz ao planejador se já dá para contar com ela.
//
// Sem a voz pronta a transição não espera nem falha: usa grave, filtro e volume,
// como sempre. Fica ligado por padrão (Auto DJ → Ajustes finos).

import { isDemo } from './demo-songs.js';

const KEY = 'dj-transition-voices';
const WINDOW_SECONDS = 0.25;   // de quanto em quanto se confere se tem voz
const HEARD = 0.16;            // voz a mais de 16 dB abaixo da música não segura nada
const SKIP = 8;                // para medir volume, uma amostra em cada 8 basta
const MARGIN_SECONDS = 0.5;   // o encaixe do bumbo ainda pode andar um pouco

export class TransitionVoices {
  constructor(maker, storage = safeStorage()) {
    this.maker = maker;
    this.storage = storage;
    this.enabled = storage?.getItem(KEY) !== 'off';
    this.measured = new WeakMap();   // música → { level, windows: Map }
  }

  setEnabled(on) {
    this.enabled = on;
    try { this.storage?.setItem(KEY, on ? 'on' : 'off'); } catch { /* sem espaço: vale só agora */ }
    if (!on) this.maker.forgetCalm();
  }

  // Ainda há tempo: dá para contar com a voz (ela é preparada até lá)?
  // (As músicas de exemplo não têm voz: nem baixa a IA por causa delas.)
  hope = (deck) => this.enabled && !isDemo(deck.file?.name) && !this.maker.broken && !this.maker.jobOf(deck.buffer)?.error;

  // Está na hora: a voz deste trecho está pronta mesmo?
  ready = (deck, [from, to]) => this.enabled && this.maker.covers(deck.buffer, from, to);

  // Voz já separada: em quanto do trecho (0 a 1) ela aparece mesmo? null = ainda não sei.
  // Vale mais que o palpite do voice-detect.js, que só olha a música inteira.
  heard = (deck, from, to) => {
    if (!this.maker.covers(deck.buffer, from, to)) return null;
    const { track } = this.maker.jobOf(deck.buffer);
    this.#measure(deck);
    const { level, windows } = this.measured.get(deck.buffer);
    const first = Math.max(0, Math.round(from / WINDOW_SECONDS));
    const last = Math.max(first + 1, Math.round(to / WINDOW_SECONDS));
    let sung = 0;
    for (let i = first; i < last; i++) {
      if (!windows.has(i)) windows.set(i, loudness(track, i * WINDOW_SECONDS, (i + 1) * WINDOW_SECONDS) > level * HEARD);
      sung += windows.get(i);
    }
    return sung / (last - first);
  };

  // Volume médio da música (para o picote soar tão presente quanto ela).
  loudnessOf(deck) {
    this.#measure(deck);
    return this.measured.get(deck.buffer).level;
  }

  #measure(deck) {
    if (!this.measured.has(deck.buffer)) this.measured.set(deck.buffer, { level: loudness(deck.buffer, 0, deck.duration), windows: new Map() });
  }

  prepare(plan, from, to) {
    if (!this.enabled || !plan.stems) return;
    for (const [deck, part] of partsOf(plan, from, to)) this.maker.prepare(deck.buffer, ...part);
  }

  isReady(plan, from, to) {
    return !plan.stems || partsOf(plan, from, to).every(([deck, part]) => this.ready(deck, part));
  }

  // Entrega a voz aos dois decks, para tocar junto com a música.
  attach(plan, from, to) {
    for (const [deck, [start]] of partsOf(plan, from, to)) {
      const cover = this.maker.coverAt(deck.buffer, Math.max(0, start));
      if (!deck.voiceCover?.done) deck.attachVoice(this.maker.jobOf(deck.buffer).track, cover);
    }
  }

  // No Modo Pro a transição entra quando você quiser: separa as duas inteiras.
  prepareBoth(from, to) {
    if (!this.enabled || isDemo(from.file?.name) || isDemo(to.file?.name)) return;
    this.maker.prepare(to.buffer, 0, to.duration);
    this.maker.prepare(from.buffer, from.position, from.duration);
  }
}

function loudness(buffer, from, to) {
  const data = buffer.getChannelData(0);
  const end = Math.min(data.length, Math.floor(to * buffer.sampleRate));
  let [sum, count] = [0, 0];
  for (let i = Math.floor(from * buffer.sampleRate); i < end; i += SKIP) { sum += data[i] ** 2; count += 1; }
  return Math.sqrt(sum / Math.max(1, count));
}

function partsOf({ voiceParts }, from, to) {
  return [[from, voiceParts.from], [to, voiceParts.to]].filter(([, part]) => part);
}

// Que trecho de cada música (segundos) precisa da voz separada nesta opção.
// No corte, a nova entra inteira: só a que sai precisa.
export function voiceParts(option, kind, fromPeriod, toPeriod) {
  const start = option.outPoint - option.anchor * fromPeriod;
  const beats = kind === 'cut' ? option.anchor : option.lengthBeats;
  const around = (a, b) => [Math.max(0, a - MARGIN_SECONDS), b + MARGIN_SECONDS];
  return {
    from: around(start, start + beats * fromPeriod),
    to: kind === 'cut' ? null : around(option.toOffset, option.toOffset + beats * option.fold * toPeriod),
  };
}

function safeStorage() {
  try { return globalThis.localStorage ?? null; } catch { return null; }
}
