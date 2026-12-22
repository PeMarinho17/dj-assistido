// As técnicas de transição do Auto DJ, cada uma como uma "receita".
//
// Receita = função state(b) que diz, no tempo b da transição (em batidas da
// música que sai), como tudo deve estar:
//   xf:     crossfader (0 = só a que sai, 1 = só a que entra)
//   from/to: EQ (dB) e filtro (−1 a 1) de cada canal
//   level: { from, to } volume de cada canal (0 a 1), quando a receita precisa
//          dos dois cheios ao mesmo tempo; sem ele, vale a curva do crossfader
//   echo / reverb: quanto da que sai vai para o eco / reverb (0 a 1)
// O executor (transition-performer.js) transforma isso em automação de áudio.
//
// Tipos:
//   MISTURAS (as duas tocam juntas, no mesmo BPM): blend, bassSwap, filter
//   CORTES (a nova entra de uma vez num começo de frase): echo, roll, brake, reverb, cut
//   Nos cortes, "anchor" é o tempo do corte; antes dele vem a preparação.
//
// Três regras valem para toda mistura:
//   1. UM GRAVE POR VEZ. Dois bumbos juntos somam até +6 dB e embolam. A troca é
//      seca, no "1" (plan.swapBeat).
//   2. UM VOCAL/LEAD POR VEZ. Quem está "de fundo" fica com os médios baixos.
//   3. SEM BURACO. A que sai fica inteira até a troca; só depois ela some.
// Quando a troca cai no drop da nova, o grave da que sai é tirado 2 tempos
// antes: esse vazio curtinho faz o drop bater mais forte.
//
// Referências das técnicas: Native Instruments, Digital DJ Tips, DJ TechTools,
// Mixgraph (links no README / ROADMAP).

import { KILL_DB } from './channel-strip.js';
import { MIX_LIMIT } from './compatibility.js';

const BACK_MID = -12;      // médios de quem está de fundo
const DROP_GAP_BEATS = 2;  // vazio de grave antes do drop

// As três misturas usam esta base: volume, grave e médios. swap = o "1" da troca.
function mixBase(b, p, base) {
  const L = p.lengthBeats;
  const swap = Math.min(p.swapBeat ?? L / 2, L - 1);   // sempre sobra 1 tempo para a que sai sumir
  const enter = Math.min(8, swap / 2);
  return {
    swap,
    xf: b < swap ? ramp(b, 0, enter, 0, 0.5) : ramp(b, swap, L, 0.5, 1),
    level: { from: ramp(b, swap, L, 1, 0), to: ramp(b, 0, enter, 0, 1) },
    fromLow: step(b, p.dropLanding ? swap - DROP_GAP_BEATS : swap, base.low, KILL_DB),
    toLow: step(b, swap, KILL_DB, 0),
    fromMid: ramp(b, swap / 2, swap, base.mid, BACK_MID),
    toMid: ramp(b, swap / 2, swap, BACK_MID, 0),
  };
}

export const STYLES = {
  blend: {
    label: 'Mistura longa',
    kind: 'mix',
    describe: (p) => `${p.swapBeat} tempos juntas: entram os agudos, depois os médios, e o grave troca ${swapPlace(p)}`,
    state(b, p, base) {
      const m = mixBase(b, p, base);
      return {
        xf: m.xf,
        level: m.level,
        from: { low: m.fromLow, mid: m.fromMid, high: ramp(b, m.swap / 2, p.lengthBeats, base.high, -12), filter: base.filter },
        to: { low: m.toLow, mid: b < m.swap / 2 ? ramp(b, 0, m.swap / 2, KILL_DB, BACK_MID) : m.toMid, high: ramp(b, 0, m.swap / 2, -18, 0), filter: 0 },
        echo: 0,
        reverb: 0,
      };
    },
  },

  bassSwap: {
    label: 'Troca de grave',
    kind: 'mix',
    describe: (p) => `${p.swapBeat} tempos juntas sem dois bumbos: o grave troca seco ${swapPlace(p)} e o filtro afina a que sai`,
    state(b, p, base) {
      const m = mixBase(b, p, base);
      return {
        xf: m.xf,
        level: m.level,
        from: { low: m.fromLow, mid: m.fromMid, high: base.high, filter: ramp(b, m.swap, p.lengthBeats, base.filter, 0.6) },
        to: { low: m.toLow, mid: m.toMid, high: ramp(b, 0, m.swap / 2, -6, 0), filter: 0 },
        echo: 0,
        reverb: 0,
      };
    },
  },

  filter: {
    label: 'Filtro cruzado',
    kind: 'mix',
    describe: (p) => `${p.swapBeat} tempos juntas: a que sai vai abafando enquanto a nova abre, e o grave troca ${swapPlace(p)}`,
    state(b, p, base) {
      const m = mixBase(b, p, base);
      return {
        xf: m.xf,
        level: m.level,
        from: { low: m.fromLow, mid: m.fromMid, high: base.high, filter: ramp(b, m.swap / 2, p.lengthBeats, base.filter, -0.85) },
        to: { low: m.toLow, mid: m.toMid, high: 0, filter: ramp(b, 0, m.swap, 0.6, 0) },
        echo: 0,
        reverb: 0,
      };
    },
  },

  echo: {
    label: 'Eco (echo out)',
    kind: 'cut',
    anchor: 8,
    tail: 8,
    describe: () => 'eco na que sai por 8 tempos, corte no 1 e a nova entra enquanto o eco some',
    state(b, p, base) {
      const cut = p.anchor;
      return {
        xf: step(b, cut, 0, 1),
        from: {
          ...base,
          low: ramp(b, cut - 4, cut, base.low, KILL_DB),   // sem grave no eco (não "bomba")
          filter: ramp(b, 0, cut, base.filter, 0.25),
        },
        to: neutral(),
        echo: b < cut ? ramp(b, 2, cut, 0, 0.9) : 0,
        reverb: 0,
      };
    },
  },

  roll: {
    label: 'Loop roll',
    kind: 'cut',
    anchor: 8,
    tail: 2,
    describe: () => 'a que sai repete pedaços cada vez menores (1 → ½ → ¼ → ⅛ de tempo), sobe o filtro e explode no drop da nova',
    // Pedaços do roll: [começo, fim, tamanho do loop] em batidas.
    rolls: [[4, 6, 1], [6, 7, 0.5], [7, 7.5, 0.25], [7.5, 8, 0.125]],
    state(b, p, base) {
      const cut = p.anchor;
      return {
        xf: step(b, cut, 0, 1),
        from: { ...base, low: ramp(b, 4, cut, base.low, -12), filter: ramp(b, 0, cut, base.filter, 0.45) },
        to: neutral(),
        echo: b < cut ? ramp(b, 7, cut, 0, 0.5) : 0,
        reverb: 0,
      };
    },
  },

  brake: {
    label: 'Freio de vinil',
    kind: 'cut',
    anchor: 4,
    tail: 4,
    describe: () => 'a que sai desacelera até parar (como apertar o stop do toca-discos) e a nova entra seca no 1',
    brake: [3, 4],
    state(b, p, base) {
      const cut = p.anchor;
      return {
        xf: step(b, cut, 0, 1),
        from: { ...base, filter: ramp(b, 0, 3, base.filter, 0.2) },
        to: neutral(),
        echo: b < cut ? ramp(b, 3, cut, 0, 0.6) : 0,
        reverb: 0,
      };
    },
  },

  reverb: {
    label: 'Lavagem de reverb',
    kind: 'cut',
    anchor: 8,
    tail: 8,
    describe: () => 'o reverb "lava" a que sai por 8 tempos, ela some no ambiente e a nova entra pela intro',
    state(b, p, base) {
      const cut = p.anchor;
      return {
        xf: ramp(b, cut, cut + 2, 0, 1),
        from: {
          ...base,
          low: ramp(b, cut - 4, cut, base.low, KILL_DB),
          filter: ramp(b, cut - 4, cut, base.filter, -0.5),
        },
        to: neutral(),
        reverb: b < cut ? ramp(b, 0, cut, 0, 1) : 0,
        echo: 0,
      };
    },
  },

  cut: {
    label: 'Corte no 1',
    kind: 'cut',
    anchor: 8,
    tail: 1,
    describe: () => 'subida de filtro por 8 tempos, tira o grave e corta seco no 1, direto no drop da nova',
    state(b, p, base) {
      const cut = p.anchor;
      return {
        xf: step(b, cut, 0, 1),
        from: { ...base, low: ramp(b, cut - 2, cut, base.low, KILL_DB), filter: ramp(b, 0, cut, base.filter, 0.55) },
        to: neutral(),
        echo: 0,
        reverb: 0,
      };
    },
  },

  // Sem beatgrid não dá para nada no tempo: só um fade de 4 s.
  fade: {
    label: 'Fade simples',
    kind: 'mix',
    describe: () => 'sem grade de batidas: fade simples de 4 s',
    state(b, p, base) {
      return { xf: ramp(b, 0, p.lengthBeats, 0, 1), from: base, to: neutral(), echo: 0, reverb: 0 };
    },
  },
};

export const STYLE_IDS = ['blend', 'bassSwap', 'filter', 'echo', 'roll', 'brake', 'reverb', 'cut'];

// Dá nota (0 a 1) para cada técnica neste contexto e explica o porquê.
// ctx: { gap (|velocidade − 1|), hasGrids, keyLabel, energyDelta, hasDrop,
//        outroBeats, introBeats, denseExit (sai com o bumbo cheio?) }
// history: estilos usados por último (o mais recente primeiro) — para variar.
// weightOf(id): gosto aprendido com os 👍/👎 (ver taste.js).
export function rankStyles(ctx, history = [], weightOf = () => 1) {
  const canSync = ctx.hasGrids && ctx.gap <= MIX_LIMIT;
  const harmonic = ['mesmo tom', 'tom relativo', 'tom vizinho', 'tom diagonal'].includes(ctx.keyLabel);
  const clash = ctx.keyLabel === 'tom choca';
  const dE = ctx.energyDelta ?? 0;
  const roomy = (ctx.outroBeats ?? 0) >= 32 && (ctx.introBeats ?? 0) >= 32;
  const pct = `${Math.round(ctx.gap * 100)}%`;

  const options = {
    blend: canSync
      ? [(harmonic ? 1 : clash ? 0.2 : 0.75) * (Math.abs(dE) <= 1 ? 1 : 0.75) * (roomy ? 1 : 0.7) * (ctx.denseExit ? 0.8 : 1),
        harmonic ? 'mesmo tempo e tons que combinam: dá para misturar bem devagar, uma banda de cada vez'
          : 'mesmo tempo: mistura longa, entrando uma banda de cada vez']
      : [0, 'BPMs muito diferentes para misturar'],
    bassSwap: canSync
      ? [clash ? 0.4 : 0.85, 'mesmo tempo: troca o grave na frase para o bumbo nunca embolar']
      : [0, 'BPMs muito diferentes para misturar'],
    filter: canSync
      ? [clash ? 0.75 : 0.6, clash ? 'os tons chocam: o filtro esconde a harmonia durante a troca'
        : 'mesmo tempo: filtro cruzado deixa a troca suave']
      : [0, 'BPMs muito diferentes para misturar'],
    echo: !canSync ? [0.95, `o BPM muda ${pct}: o eco segura o clima enquanto a nova entra no tempo dela`]
      : clash ? [0.9, 'os tons chocam: eco e corte, assim as duas quase não se cruzam']
      : dE <= -1 ? [0.7, 'a energia desce: o eco deixa a música ir embora devagar'] : [0.4, 'eco para variar'],
    roll: ctx.hasDrop
      ? (dE >= 1 ? [0.9, 'a energia sobe: o loop roll cria tensão e explode no drop da nova']
        : !canSync ? [0.8, `o BPM muda ${pct}: o roll prepara e a nova entra no drop`] : [0.5, 'loop roll para dar tensão antes do drop'])
      : [0.2, 'a nova não tem drop claro'],
    brake: !canSync ? [0.75, `troca de clima (BPM muda ${pct}): freio de vinil e a nova entra seca`]
      : [0.25, 'freio de vinil para variar'],
    reverb: dE <= -2 ? [0.85, 'a energia desce bastante: o reverb lava a música e abre espaço para a intro da nova']
      : !canSync ? [0.6, `o BPM muda ${pct}: o reverb esconde a troca de tempo`] : [0.3, 'reverb para variar'],
    cut: ctx.hasDrop
      ? (!canSync ? [0.85, `o BPM muda ${pct}: corte seco no 1, direto no drop`]
        : clash ? [0.85, 'os tons chocam: corte seco no 1, direto no drop'] : dE >= 2 ? [0.75, 'a energia sobe muito: corte seco direto no drop'] : [0.35, 'corte seco para variar'])
      : [0.3, 'corte seco'],
  };

  return STYLE_IDS
    .map((id) => {
      let [score, reason] = options[id];
      // Variedade: um bom DJ não faz sempre a mesma coisa.
      if (history[0] === id) score *= 0.55;
      else if (history[1] === id) score *= 0.8;
      score *= weightOf(id);
      return { id, score, reason, possible: STYLES[id].kind === 'cut' || canSync };
    })
    .sort((a, b) => b.score - a.score);
}

// --- ajudantes das receitas ---

export function ramp(b, b0, b1, v0, v1) {
  if (b <= b0) return v0;
  if (b >= b1) return v1;
  return v0 + ((v1 - v0) * (b - b0)) / (b1 - b0);
}

const swapPlace = (p) => (p.dropLanding ? 'no drop da nova' : 'no 1 da frase');

// Troca rápida em volta de um instante (~15 ms): no tempo, sem estalo.
export function step(b, at, before, after) {
  return ramp(b, at - STEP_WIDTH / 2, at + STEP_WIDTH / 2, before, after);
}
const STEP_WIDTH = 0.06; // em batidas

function neutral() {
  return { low: 0, mid: 0, high: 0, filter: 0 };
}
