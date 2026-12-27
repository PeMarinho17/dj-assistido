// O acabamento do mashup, medido na voz já separada:
//   - o volume de cada voz e de cada batida, para nenhuma sumir nem gritar;
//   - o "respiro": a troca de voz cai no silêncio entre duas palavras, não no meio.

import { measureLoudness } from './loudness.js';

const VOICE_UNDER_DB = 0.5;      // a voz quase no volume da batida, como numa música pronta
const MAX_UP_DB = 5;             // mais que isto e aparece o chiado da separação
const MAX_DOWN_DB = -8;
const EMPTY_DB = 9;              // bem abaixo do normal dela: ali está vazia
const VOICE_FLOOR_DB = -18;
const LEVEL_SECONDS = 0.04;      // tamanho da janela que procura o respiro
const STEP_SECONDS = 0.01;

// Volume de um pedaço (segundos): { voice, beat } em LUFS e { power } da batida em dB, que
// conta o grave (o LUFS quase ignora). batida = música − voz.
export function loudnessOf(buffer, track, from, to) {
  const { sampleRate } = buffer;
  const [a, b] = [Math.max(0, Math.floor(from * sampleRate)), Math.min(buffer.length, Math.floor(to * sampleRate))];
  const cut = (source) => Array.from({ length: Math.min(2, source.numberOfChannels) }, (_, c) => source.getChannelData(c).subarray(a, b));
  const voice = cut(track);
  const beat = cut(buffer).map((side, c) => { const other = voice[Math.min(c, voice.length - 1)]; return side.map((v, i) => v - other[i]); });
  const measure = (sides) => measureLoudness({ sampleRate, length: b - a, numberOfChannels: sides.length, getChannelData: (c) => sides[c] });
  let sum = 1e-9;
  for (let i = 0; i < beat[0].length; i += 4) sum += beat[0][i] ** 2;
  return { voice: measure(voice), beat: measure(beat), power: 10 * Math.log10(sum / Math.max(1, beat[0].length / 4)) };
}

// loud: { host, guest, third } (de loudnessOf); trim: ganho (dB) da música da casa.
// Devolve { papel: { voice, beat, own } } em ganho linear. own = a voz sobre a PRÓPRIA batida.
export function balance(loud, trim = 0) {
  const target = loud.host.beat ?? -14;
  const result = {};
  for (const [role, { voice, beat, power }] of Object.entries(loud)) {
    const isHost = role === 'host';   // o ganho da casa já está no deck dela
    const gain = (now, goal) => (now === null ? 1 : 10 ** (clamp(goal - now, MAX_DOWN_DB, MAX_UP_DB) / 20));
    const extra = isHost ? 0 : trim;
    // Batida de funk pesado numa música leve: metade do acerto vem do grave, para não dar um salto.
    const bass = power === undefined ? 0 : (power - (loud.host.power ?? power) - ((beat ?? target) - target)) / 2;
    result[role] = {
      beat: isHost ? 1 : gain(beat, target + extra - bass),
      voice: gain(voice, target - VOICE_UNDER_DB + extra),
    };
    result[role].own = isHost ? 1 : result[role].beat;
  }
  return result;
}

// Ouve as faixas separadas: cada voz e cada batida soa mesmo neste pedaço?
// cast: { papel: { source (música), track (voz), start, beat } }. Devolve hears() para recast().
export function listener(cast, beats) {
  const power = ({ source, track, start, beat }, what, from, to) => {
    const rate = source.sampleRate;
    const [music, voice] = [source.getChannelData(0), track.getChannelData(0)];
    let [sum, count] = [1e-12, 1];
    for (let i = Math.max(0, Math.floor((start + from * beat) * rate)), end = Math.min(music.length, (start + to * beat) * rate); i < end; i += 8) {
      sum += (what === 'voice' ? voice[i] : music[i] - voice[i]) ** 2;
      count += 1;
    }
    return 10 * Math.log10(sum / count);
  };
  // O normal de cada faixa: o volume do 2º melhor quarto dela.
  const usual = {};
  for (const role of Object.keys(cast)) for (const what of ['voice', 'beat']) {
    const quarters = Array.from({ length: beats / 8 }, (_, i) => power(cast[role], what, i * 8, i * 8 + 8)).sort((a, b) => b - a);
    usual[role + what] = quarters[1];
  }
  return (role, what, from, to) => {
    const now = power(cast[role], what, from, to);
    if (what === 'voice' && now < power(cast[role], 'beat', 0, beats) + VOICE_FLOOR_DB) return false;   // é só o resto da separação
    return now > usual[role + what] - EMPTY_DB;
  };
}

// O ponto mais quieto da voz entre from e to (segundos); empate: o mais perto de "ideal".
export function breath(track, from, to, ideal) {
  const { sampleRate } = track;
  const data = track.getChannelData(0);
  const half = LEVEL_SECONDS / 2;
  let best = { at: ideal, power: Infinity };
  for (let at = from; at <= to; at += STEP_SECONDS) {
    let sum = 1e-7 * (1 + Math.abs(at - ideal));
    const end = Math.min(data.length, Math.floor((at + half) * sampleRate));
    for (let i = Math.max(0, Math.floor((at - half) * sampleRate)); i < end; i += 4) sum += data[i] ** 2;
    if (sum < best.power) best = { at, power: sum };
  }
  return best.at;
}

const clamp = (x, min, max) => Math.min(max, Math.max(min, x));
