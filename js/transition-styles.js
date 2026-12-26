// As técnicas de transição do Auto DJ, cada uma como uma "receita".
//
// Receita = função state(b) que diz, no tempo b da transição (em batidas da
// música que sai), como tudo deve estar:
//   xf:     crossfader (0 = só a que sai, 1 = só a que entra)
//   from/to: EQ (dB) e filtro (−1 a 1) de cada canal
//   level: { from, to } volume de cada canal (0 a 1), quando a receita precisa
//          dos dois cheios ao mesmo tempo; sem ele, vale a curva do crossfader
//   from.chop: 1 enquanto a voz da que sai está picotada (ver voice-chop.js)
//   echo / reverb: quanto da que sai vai para o eco / reverb (0 a 1)
//   from/to .beat e .voice: volume da batida (tudo menos a voz) e da voz, quando
//          a voz do trecho já foi separada (p.stems, ver transition-voices.js).
//          Sem ela, valem 1: a técnica funciona igual, só com grave, filtro e volume.
// O executor (transition-performer.js) transforma isso em automação de áudio.
//
// Tipos:
//   MISTURAS (as duas tocam juntas, no mesmo BPM): blend, bassSwap, filter e as
//          duas que só existem com a voz separada: acapella e tease
//   CORTES (a nova entra de uma vez num começo de frase): echo, roll, brake, reverb, cut e
//          chop (só com a voz separada)
//   Nos cortes, "anchor" é o tempo do corte; antes dele vem a preparação.
//
// Como soar natural (e não "de computador"):
//   1. UM GRAVE POR VEZ. Dois bumbos juntos somam e embolam. A troca é no "1"
//      (plan.swapBeat), rápida mas sem clique (um quarto de tempo).
//   2. QUEM MANDA É O FADER. A nova entra subindo o volume, com os médios só um
//      pouco baixos. Zerar médios e agudos deixa o som oco, de telefone.
//   3. A QUE SAI FICA INTEIRA até a troca; depois desce no fader em 8 tempos.
//   4. EFEITO É TEMPERO: só nos últimos tempos antes do corte, e raro.
//   5. UMA VOZ POR VEZ. A voz da que sai canta até a troca e vai embora no eco; só
//      aí a da nova aparece. Nos cortes, a batida some antes e a voz fica sozinha.
//   6. TENSÃO ANTES DO DROP: o filtro da que sai sobe nos últimos 8 tempos.
//
// Referências das técnicas: Native Instruments, Digital DJ Tips, DJ TechTools,
// Mixgraph (links no README / ROADMAP).

import { KILL_DB } from './channel-strip.js';
import { MIX_LIMIT } from './compatibility.js';
import { shiftWords } from './voice-key.js';

const DROP_GAP_BEATS = 1;     // vazio de grave antes do drop
const SOFT_STEP = 0.25;       // troca de grave: um quarto de tempo
const CLASH_TAIL_BEATS = 2;   // tons que chocam: a que sai some logo depois da troca
const TENSION_BEATS = 8;      // filtro subindo antes do drop…
const TENSION_FILTER = 0.3;   // …até ~100 Hz: afina o som sem esvaziar
const THROW = 0.5;            // quanto da última palavra vai para o eco
const VOICE_ALONE = 1.35;     // voz sem a batida dela parece baixa: um pouco mais alta
export const VOICE_TAIL_BEATS = 16;   // acapella: tempos da voz antiga sobre a batida nova

// As três misturas usam esta base: volume, grave e médios. swap = o "1" da troca.
// p.busy = as duas têm voz/synth cheios (ou os tons chocam): a nova espera mais atrás.
function mixBase(b, p, base) {
  const L = p.lengthBeats;
  const swap = Math.min(p.swapBeat ?? L / 2, L - 1);   // sempre sobra 1 tempo para a que sai sumir
  const enter = Math.min(16, swap / 2);
  const gone = p.clash ? Math.min(L, swap + CLASH_TAIL_BEATS) : L;
  const back = p.busy || p.clash ? -14 : p.stems ? -4 : -7;   // com uma voz só, a nova pode vir mais cheia
  const tension = p.dropLanding ? ramp(b, swap - TENSION_BEATS, swap, base.filter, Math.max(base.filter, TENSION_FILTER)) : base.filter;
  return {
    swap,
    gone,
    xf: b < swap ? ramp(b, 0, enter, 0, 0.5) : ramp(b, swap, L, 0.5, 1),
    level: { from: fadeOut(b, swap, gone), to: fadeIn(b, 0, enter) },
    fromLow: ease(b, p.dropLanding ? swap - DROP_GAP_BEATS : swap - SOFT_STEP, base.low, KILL_DB),
    toLow: ease(b, swap - SOFT_STEP / 2, KILL_DB, 0),
    fromFilter: (end) => (b < swap ? tension : ramp(b, swap, L, tension, Math.max(tension, end))),
    ...handVoice(b, p, swap),
    fromMid: b < swap ? ramp(b, swap - 4, swap, base.mid, Math.min(base.mid, -3)) : ramp(b, swap, swap + 4, Math.min(base.mid, -3), -9),
    toMid: b < swap - 1 ? ramp(b, 0, swap - 1, back, back / 2) : ramp(b, swap - 1, swap, back / 2, 0),
  };
}

// Quem canta: a que sai até a troca (e a última palavra vai para o eco), a nova
// depois. Se a que sai não canta nesse trecho, a nova pode cantar desde o começo.
function handVoice(b, p, swap) {
  if (!p.stems) return { fromVoice: 1, toVoice: 1, echo: 0 };
  if (!p.fromSings) return { fromVoice: ramp(b, 0, 1, 1, 0), toVoice: 1, echo: 0 };
  return {
    fromVoice: ramp(b, swap, swap + 0.5, 1, 0),
    toVoice: ramp(b, swap - SOFT_STEP, swap, 0, 1),
    echo: b < swap + 0.5 ? ramp(b, swap - 1, swap, 0, THROW) : 0,
  };
}

// Nos cortes: a batida some "beats" tempos antes e a voz segura sozinha até o 1.
// Só se tiver alguém cantando ali (senão seria um buraco).
function soloVoice(b, p, beats, fade = SOFT_STEP) {
  if (!p.stems || !p.fromSings) return { beat: 1, voice: 1 };
  const from = p.anchor - beats;
  return { beat: ramp(b, from, from + fade, 1, 0), voice: ramp(b, from, from + fade, 1, VOICE_ALONE) };
}
const hasSolo = (p) => Boolean(p.stems && p.fromSings);

export const STYLES = {
  blend: {
    label: 'Mistura longa',
    kind: 'mix',
    describe: (p) => `${p.swapBeat} tempos juntas: a nova sobe devagar no fader e o grave troca ${swapPlace(p)}${voicePlace(p)}`,
    state(b, p, base) {
      const m = mixBase(b, p, base);
      return {
        xf: m.xf,
        level: m.level,
        from: { low: m.fromLow, mid: m.fromMid, high: ramp(b, m.swap, p.lengthBeats, base.high, -8), filter: m.fromFilter(0), voice: m.fromVoice },
        to: { low: m.toLow, mid: m.toMid, high: ramp(b, 0, m.swap / 2, -8, 0), filter: 0, voice: m.toVoice },
        echo: m.echo,
        reverb: 0,
      };
    },
  },

  bassSwap: {
    label: 'Troca de grave',
    kind: 'mix',
    describe: (p) => `${p.swapBeat} tempos juntas sem dois bumbos: o grave troca ${swapPlace(p)} e a que sai desce no fader${voicePlace(p)}`,
    state(b, p, base) {
      const m = mixBase(b, p, base);
      return {
        xf: m.xf,
        level: m.level,
        from: { low: m.fromLow, mid: m.fromMid, high: base.high, filter: m.fromFilter(0.4), voice: m.fromVoice },
        to: { low: m.toLow, mid: m.toMid, high: ramp(b, 0, m.swap / 2, -4, 0), filter: 0, voice: m.toVoice },
        echo: m.echo,
        reverb: 0,
      };
    },
  },

  filter: {
    label: 'Filtro cruzado',
    kind: 'mix',
    describe: (p) => `${p.swapBeat} tempos juntas: a nova abre pelo filtro e o grave troca ${swapPlace(p)}${voicePlace(p)}`,
    state(b, p, base) {
      const m = mixBase(b, p, base);
      return {
        xf: m.xf,
        level: m.level,
        from: { low: m.fromLow, mid: m.fromMid, high: base.high, filter: m.fromFilter(0.55), voice: m.fromVoice },
        to: { low: m.toLow, mid: m.toMid, high: 0, filter: ramp(b, 0, m.swap - 1, 0.45, 0), voice: m.toVoice },
        echo: m.echo,
        reverb: 0,
      };
    },
  },

  // Mashup: a batida da nova assume e a VOZ da que sai continua cantando em cima.
  acapella: {
    label: 'Voz por cima',
    kind: 'mix',
    needsVoice: true,
    describe: (p) => `a batida troca ${swapPlace(p)} e a voz da que sai canta mais ${VOICE_TAIL_BEATS} tempos em cima da nova, até sair no eco${tunePlace(p)}`,
    // Enquanto só a voz soa neste lado, ela pode ser afinada (ver voice-key.js).
    tunes: { side: 'from', beats: (p) => [p.swapBeat, p.lengthBeats] },
    state(b, p, base) {
      const m = mixBase(b, { ...p, fromSings: true }, base);
      const L = p.lengthBeats;
      const out = p.dropLanding ? m.swap - DROP_GAP_BEATS : m.swap - SOFT_STEP;   // antes do drop, a voz fica sozinha
      return {
        xf: m.xf,
        level: { from: fadeOut(b, L - 1, L), to: m.level.to },
        from: { low: m.fromLow, mid: base.mid, high: base.high, filter: m.fromFilter(TENSION_FILTER), beat: ease(b, out, 1, 0), voice: ease(b, out, 1, VOICE_ALONE) },
        to: { low: m.toLow, mid: m.toMid, high: ramp(b, 0, m.swap / 2, -4, 0), filter: 0, voice: ramp(b, L - 1, L, 0, 1) },
        echo: b < L ? ramp(b, L - 2, L - 0.5, 0, 0.75) : 0,
        reverb: 0,
      };
    },
  },

  // A voz da nova chega antes da batida dela, por cima da batida da que sai.
  tease: {
    label: 'Voz na frente',
    kind: 'mix',
    needsVoice: true,
    describe: (p) => `a voz da nova canta ${p.swapBeat} tempos em cima da batida da que sai, e a batida dela entra ${swapPlace(p)}${tunePlace(p)}`,
    tunes: { side: 'to', beats: (p) => [0, p.swapBeat - SOFT_STEP / 2] },
    state(b, p, base) {
      const m = mixBase(b, p, base);
      return {
        xf: m.xf,
        level: { from: m.level.from, to: fadeIn(b, 0, 1) },
        from: { low: m.fromLow, mid: m.fromMid, high: base.high, filter: m.fromFilter(0.4), voice: ramp(b, 0, 1, 1, 0) },
        to: { low: m.toLow, mid: 0, high: 0, filter: b < m.swap ? 0.2 : ramp(b, m.swap, m.swap + SOFT_STEP, 0.2, 0), beat: ease(b, m.swap - SOFT_STEP / 2, 0, 1), voice: ramp(b, m.swap, m.swap + 1, VOICE_ALONE, 1) },
        echo: b < 1 ? ramp(b, 0, 0.5, 0, THROW) : 0,
        reverb: 0,
      };
    },
  },

  echo: {
    label: 'Eco (echo out)',
    kind: 'cut',
    anchor: 4,
    tail: 8,
    describe: (p) => (hasSolo(p) ? 'a batida some, a voz fica sozinha indo para o eco e a nova entra no 1'
      : 'a que sai toca inteira, os 2 últimos tempos vão para o eco e a nova entra no 1'),
    state(b, p, base) {
      const cut = p.anchor;
      return {
        xf: step(b, cut, 0, 1),
        from: { ...base, low: ease(b, cut - 0.5, base.low, -14), filter: ramp(b, cut - 2, cut, base.filter, Math.max(base.filter, 0.25)), ...soloVoice(b, p, 2, 1) },
        to: neutral(),
        echo: b < cut ? ramp(b, cut - 2, cut - 0.5, 0, hasSolo(p) ? 0.9 : 0.75) : 0,
        reverb: b < cut ? ramp(b, cut - 2, cut, 0, 0.15) : 0,
      };
    },
  },

  roll: {
    label: 'Loop roll',
    kind: 'cut',
    anchor: 4,
    tail: 4,
    describe: (p) => (hasSolo(p) ? 'a voz repete em pedaços cada vez menores, sem a batida, e a nova entra no 1'
      : 'os 2 últimos tempos da que sai repetem em pedaços menores e a nova entra no 1'),
    // Pedaços do roll: [começo, fim, tamanho do loop] em batidas.
    rolls: [[2, 3, 1], [3, 3.5, 0.5], [3.5, 4, 0.25]],
    state(b, p, base) {
      const cut = p.anchor;
      return {
        xf: step(b, cut, 0, 1),
        from: { ...base, low: ramp(b, 3, cut, base.low, -10), filter: ramp(b, 2, cut, base.filter, Math.max(base.filter, 0.35)), ...soloVoice(b, p, 1.5, 1) },
        to: neutral(),
        echo: b < cut ? ramp(b, 3, cut, 0, 0.35) : 0,
        reverb: 0,
      };
    },
  },

  brake: {
    label: 'Freio de vinil',
    kind: 'cut',
    anchor: 4,
    tail: 4,
    describe: (p) => `${hasSolo(p) ? 'a voz vai embora no eco e a batida' : 'a que sai'} desacelera até parar (como apertar o stop do toca-discos), e a nova entra seca no 1`,
    brake: [3, 4],
    state(b, p, base) {
      const cut = p.anchor;
      return {
        xf: step(b, cut, 0, 1),
        from: { ...base, filter: ramp(b, 3, cut, base.filter, Math.min(base.filter, -0.3)), voice: hasSolo(p) ? ramp(b, 3, 3.25, 1, 0) : 1 },
        to: neutral(),
        echo: hasSolo(p) && b < 3.25 ? ramp(b, 2, 3, 0, 0.7) : 0,
        reverb: b < cut ? ramp(b, 3, cut, 0, 0.3) : 0,
      };
    },
  },

  reverb: {
    label: 'Lavagem de reverb',
    kind: 'cut',
    anchor: 8,
    tail: 8,
    describe: (p) => (hasSolo(p) ? 'a batida vai sumindo, a voz se desmancha no reverb e a nova entra por baixo no 1'
      : 'os 4 últimos tempos da que sai abrem no reverb, e a nova entra por baixo no 1'),
    state(b, p, base) {
      const cut = p.anchor;
      return {
        xf: step(b, cut, 0, 1),
        from: { ...base, low: ramp(b, cut - 1, cut, base.low, -14), filter: ramp(b, cut - 4, cut, base.filter, Math.max(base.filter, 0.3)), ...soloVoice(b, p, 4, 3) },
        to: neutral(),
        reverb: b < cut ? ramp(b, cut - 4, cut, 0, hasSolo(p) ? 0.85 : 0.7) : 0,
        echo: 0,
      };
    },
  },

  cut: {
    label: 'Corte no 1',
    kind: 'cut',
    anchor: 4,
    tail: 4,
    describe: (p) => (hasSolo(p) ? 'a batida para, a voz canta 2 tempos sozinha e a nova entra no 1'
      : 'a que sai toca inteira até o fim da frase, respira meio tempo sem grave e a nova entra no 1'),
    state(b, p, base) {
      const cut = p.anchor;
      return {
        xf: step(b, cut, 0, 1),
        from: { ...base, low: ease(b, cut - 0.5, base.low, KILL_DB), ...soloVoice(b, p, 2) },
        to: neutral(),
        echo: 0,
        reverb: b < cut ? ramp(b, cut - 1, cut, 0, 0.35) : 0,   // a sala segura o fim: não parece defeito
      };
    },
  },

  // Uma sílaba da voz repetida no ritmo do funk, cada vez mais rápido, até a nova cair.
  chop: {
    label: 'Picote de voz',
    kind: 'cut',
    anchor: 8,
    tail: 4,
    needsVoice: true,
    describe: (p) => `uma sílaba da voz da que sai repete no ritmo por 8 tempos, a batida some no final e a nova entra ${swapPlace(p)}`,
    // [começo, tamanho, volume] em batidas. Primeiro o balanço do tamborzão, depois
    // dobra a velocidade duas vezes; ¼ de tempo de silêncio antes do 1.
    chops: [
      [0, 0.6, 0.8], [0.75, 0.6, 0.7], [1.5, 0.45, 0.8], [2, 0.6, 0.8], [2.75, 0.6, 0.7], [3.5, 0.45, 0.8],
      ...[4, 4.5, 5, 5.5].map((b) => [b, 0.42, 0.85]),
      ...[6, 6.25, 6.5, 6.75, 7, 7.25, 7.5].map((b) => [b, 0.22, 1]),
    ],
    state(b, p, base) {
      const cut = p.anchor;
      return {
        xf: step(b, cut, 0, 1),
        from: {
          ...base,
          low: ease(b, cut - 2, base.low, KILL_DB),
          filter: ramp(b, cut - 4, cut, base.filter, Math.max(base.filter, 0.4)),
          beat: ease(b, cut - 2, 1, 0),
          voice: ramp(b, 0, STEP_WIDTH, 1, 0),
          chop: b < cut ? 1 : 0,
        },
        to: neutral(),
        echo: b < cut ? ramp(b, cut - 1.5, cut - 0.25, 0, 0.45) : 0,
        reverb: b < cut ? ramp(b, cut - 2, cut, 0, 0.2) : 0,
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

// Jeito das trocas, do Modo Fácil: só inclina a escolha, não proíbe nada.
export const FEELS = [
  { id: 'soft', label: 'Suaves', hint: 'mais misturas longas, quase nenhum truque',
    weights: { blend: 1.3, acapella: 0.9, tease: 0.9, cut: 0.5, chop: 0.4, roll: 0.4, brake: 0.3 } },
  { id: 'normal', label: 'Equilibradas', hint: 'mistura quando dá, efeito de vez em quando', weights: {} },
  { id: 'bold', label: 'Marcantes', hint: 'mais cortes, ecos e viradas',
    weights: { blend: 0.6, bassSwap: 0.8, filter: 0.9, acapella: 1.3, tease: 1.3, echo: 1.6, reverb: 1.6, brake: 1.8, cut: 2, chop: 1.8, roll: 2.2 } },
];
export const feelWeight = (feel, style) => FEELS.find((f) => f.id === feel)?.weights[style] ?? 1;

export const STYLE_IDS = ['blend', 'bassSwap', 'filter', 'acapella', 'tease', 'echo', 'roll', 'brake', 'reverb', 'cut', 'chop'];

// Dá nota (0 a 1) para cada técnica neste contexto e explica o porquê.
// ctx: { gap (|velocidade − 1|), hasGrids, keyLabel, energyDelta, hasDrop,
//        outroBeats, introBeats, stems (dá para contar com a voz separada?),
//        canTune (tons que chocam, mas afinando a voz combina?) }
// history: estilos usados por último (o mais recente primeiro) — para variar.
// weightOf(id): gosto aprendido com os 👍/👎 (ver taste.js).
export function rankStyles(ctx, history = [], weightOf = () => 1) {
  const canSync = ctx.hasGrids && ctx.gap <= MIX_LIMIT;
  const harmonic = ['mesmo tom', 'tom relativo', 'tom vizinho', 'tom diagonal'].includes(ctx.keyLabel);
  const clash = ctx.keyLabel === 'tom choca';
  const sour = clash && !ctx.canTune;   // nem afinando a voz combina
  const dE = ctx.energyDelta ?? 0;
  const roomy = (ctx.outroBeats ?? 0) >= 32 && (ctx.introBeats ?? 0) >= 32;
  const pct = `${Math.round(ctx.gap * 100)}%`;

  // Dá para misturar? Então MISTURA. Efeito (roll, freio, corte) é exceção:
  // DJ que faz truque toda hora soa artificial.
  const options = {
    blend: canSync
      ? [(harmonic ? 1 : clash ? 0.3 : 0.85) * (Math.abs(dE) <= 1 ? 1 : 0.85) * (roomy ? 1 : 0.8),
        harmonic ? 'mesmo tempo e tons que combinam: dá para misturar bem devagar'
          : 'mesmo tempo: mistura longa, subindo no fader']
      : [0, 'BPMs muito diferentes para misturar'],
    bassSwap: canSync
      ? [clash ? 0.85 : 0.9, clash ? 'os tons chocam: a nova fica atrás e a que sai some logo depois da troca'
        : 'mesmo tempo: troca o grave na frase para o bumbo nunca embolar']
      : [0, 'BPMs muito diferentes para misturar'],
    filter: canSync
      ? [clash ? 0.9 : 0.7, clash ? 'os tons chocam: a nova entra só com os agudos e abre na troca'
        : 'mesmo tempo: a nova abre pelo filtro']
      : [0, 'BPMs muito diferentes para misturar'],
    // Se alguém canta mesmo na hora certa, quem vê é o planejador (optionsFor).
    acapella: canSync && ctx.stems
      ? [sour ? 0.2 : harmonic ? 1 : clash ? 0.95 : 0.85, sour ? 'os tons chocam: a voz ia desafinar'
        : clash ? 'os tons chocam, mas a voz da que sai é afinada para o tom da nova' : 'a que sai está cantando: a voz dela segura a pista em cima da batida nova']
      : [0, 'precisa do mesmo BPM e da voz separada'],
    tease: canSync && ctx.stems
      ? [sour ? 0.2 : harmonic ? 0.98 : clash ? 0.92 : 0.85, sour ? 'os tons chocam: a voz ia desafinar'
        : clash ? 'os tons chocam, mas a voz da nova é afinada para o tom da que sai' : 'a nova começa cantando: a voz dela apresenta a música antes da batida']
      : [0, 'precisa do mesmo BPM e da voz separada'],
    echo: !canSync ? [0.95, `o BPM muda ${pct}: o eco segura o clima enquanto a nova entra no tempo dela`]
      : dE <= -2 ? [0.6, 'a energia desce: o eco deixa a música ir embora devagar'] : [0.3, 'eco para variar'],
    roll: ctx.hasDrop
      ? (dE >= 1 ? [0.55, 'a energia sobe: o loop roll cria tensão para o drop da nova'] : [0.3, 'loop roll para variar'])
      : [0.1, 'a nova não tem drop claro'],
    brake: !canSync ? [0.45, `troca de clima (BPM muda ${pct}): freio de vinil e a nova entra seca`]
      : [0.15, 'freio de vinil para variar'],
    reverb: dE <= -2 ? [0.85, 'a energia desce bastante: o reverb lava a música e abre espaço para a nova']
      : !canSync ? [0.75, `o BPM muda ${pct}: o reverb esconde a troca de tempo`] : [0.2, 'reverb para variar'],
    cut: !canSync ? [ctx.hasDrop ? 0.9 : 0.7, `o BPM muda ${pct}: corte limpo no fim da frase`]
      : ctx.hasDrop && dE >= 2 ? [0.6, 'a energia sobe muito: corte limpo direto no drop'] : [0.3, 'corte limpo para variar'],
    chop: !ctx.stems ? [0, 'precisa da voz separada']
      : !ctx.hasDrop ? [0.3, 'picote de voz para variar']
        : !canSync ? [0.9, `o BPM muda ${pct}: a voz picotada segura a pista até a nova cair`]
          : dE >= 1 ? [0.75, 'a energia sobe: a voz picotada cria tensão para o drop da nova'] : [0.55, 'picote de voz para variar'],
  };

  return STYLE_IDS
    .map((id) => {
      let [score, reason] = options[id];
      // Variedade: um bom DJ não faz sempre a mesma coisa.
      if (history[0] === id) score *= 0.55;
      else if (history[1] === id) score *= 0.8;
      score *= weightOf(id);
      return { id, score, reason, possible: (STYLES[id].kind === 'cut' || canSync) && (!STYLES[id].needsVoice || Boolean(ctx.stems)) };
    })
    .sort((a, b) => b.score - a.score);
}

// --- ajudantes das receitas ---

export function ramp(b, b0, b1, v0, v1) {
  if (b <= b0) return v0;
  if (b >= b1) return v1;
  return v0 + ((v1 - v0) * (b - b0)) / (b1 - b0);
}

const swapPlace = (p) => (p.dropLanding ? 'no drop da nova' : p.buildBeats ? beforeDrop(p) : 'no 1 da frase');
const voicePlace = (p) => (p.stems && p.fromSings ? ', e a voz passa de uma para a outra junto, com eco' : '');
const tunePlace = (p) => { const words = shiftWords(p.tune); return words && `; ${words}`; };
const beforeDrop = (p) => `${p.buildBeats} tempos antes do drop da nova (ele cai sozinho)`;

// Fader: curva de potência constante (sobe rápido e assenta; desce sem degrau).
const fadeIn = (b, b0, b1) => Math.sin((Math.PI / 2) * ramp(b, b0, b1, 0, 1));
const fadeOut = (b, b0, b1) => (b >= b1 ? 0 : Math.cos((Math.PI / 2) * ramp(b, b0, b1, 0, 1)));

// Troca macia: leva um quarto de tempo a partir de "at".
const ease = (b, at, before, after) => ramp(b, at, at + SOFT_STEP, before, after);

// Troca rápida em volta de um instante (~15 ms): no tempo, sem estalo.
export function step(b, at, before, after) {
  return ramp(b, at - STEP_WIDTH / 2, at + STEP_WIDTH / 2, before, after);
}
const STEP_WIDTH = 0.06; // em batidas

function neutral() {
  return { low: 0, mid: 0, high: 0, filter: 0 };
}
