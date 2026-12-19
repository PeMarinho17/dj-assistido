// Ponto de entrada: monta o grafo de áudio e liga a interface.
//
// Grafo:  Deck A ─┐
//                 ├─ Crossfader (ganho A / ganho B) ─ Master ─ CueBus ─ Saída
//         Deck B ─┘                                         (fone: ver cue-bus.js)

import { createAudioEngine } from './audio-engine.js';
import { setupAudioUnlock } from './audio-unlock.js';
import { Crossfader } from './crossfader.js';
import { makeMultiTouch } from './touch-slider.js';
import { Deck } from './deck.js';
import { createDeckView } from './deck-view.js';
import { createPadsView } from './pads-view.js';
import { createPitchView } from './pitch-view.js';
import { autoCues } from './deck-tools.js';
import { createChannelView } from './mixer-view.js';
import { AutoTransition, planTransition } from './auto-transition.js';
import { formatDecimal } from './format.js';
import { planEntry } from './phrase-timing.js';
import { syncDeck } from './sync-deck.js';
import { alignEntry, alignText } from './beat-align.js';
import { areInSync, semitones } from './tempo-sync.js';
import { Library } from './library.js';
import { createLibraryView } from './library-view.js';
import { shiftCamelot } from './compatibility.js';
import { AutoDj } from './auto-dj.js';
import { createAutoDjView } from './auto-dj-view.js';
import { SendFx } from './send-fx.js';
import { TransitionPerformer } from './transition-performer.js';
import { CueBus } from './cue-bus.js';
import { createCueView } from './cue-view.js';
import { BeatFx } from './beat-fx.js';
import { createFxView } from './fx-view.js';
import { LevelMeter, createLimiter, createMeterBar, limiterReduction } from './meters.js';
import { autoTrimDb } from './loudness.js';
import { loopRange } from './deck-tools.js';
import { beatIndexAt, beatTime } from './beatgrid.js';
import { createModes } from './modes.js';
import { setupTips } from './tips.js';
import { SetRecorder } from './set-recorder.js';
import { PlayHistory } from './play-history.js';
import { createExtrasView } from './extras-view.js';
import { STYLES } from './transition-styles.js';
import { createNowPlayingView } from './now-playing-view.js';
import { setupPhoneTabs } from './phone-tabs.js';

const $ = (selector) => document.querySelector(selector);

const { ctx, master } = createAudioEngine();
const crossfader = new Crossfader(ctx, master);
const deckA = new Deck(ctx, crossfader.inputA, 'A');
const deckB = new Deck(ctx, crossfader.inputB, 'B');
const autoTransition = new AutoTransition(ctx, crossfader);

const messageEl = $('#message');
const autoDjMessageEl = $('.autodj-message');
// A mesma mensagem aparece no mixer (Pro) e na tela do Auto DJ (Fácil).
const showMessage = (text) => {
  messageEl.textContent = text;
  autoDjMessageEl.textContent = text;
};

// Tamanho da frase usado na transição e nas linhas amarelas (16 ou 32 tempos).
let phraseBeats = 16;

// --- Biblioteca ---
// Qual item da biblioteca está em cada deck (para mostrar o tom e comparar).
const deckEntryIds = { A: null, B: null };
const library = new Library(ctx, () => libraryView?.markDirty());
const entryOf = (deck) => library.find(deckEntryIds[deck.label]);

// Tom que o deck está tocando AGORA: acelerar/frear muda o tom (sem keylock).
function deckCamelot(deck) {
  const key = entryOf(deck)?.summary?.key;
  if (!key || key.confidenceLabel === 'baixa') return null;
  if (deck.keylock) return key.camelot; // keylock: o tom não muda com a velocidade
  return shiftCamelot(key.camelot, semitones(deck.rate));
}

// Texto do tom no deck: "8A", "8A?" (dúvida) ou "8A → 3A" (mudou com a velocidade).
function deckKeyText(deck) {
  const key = entryOf(deck)?.summary?.key;
  if (!key) return '';
  if (key.confidenceLabel === 'baixa') return `tom ${key.camelot}?`;
  const now = deckCamelot(deck);
  return now === key.camelot ? `tom ${key.camelot}` : `tom ${key.camelot} → ${now}`;
}

// O SYNC de um deck sempre segue o OUTRO deck.
const actionsFor = (deck, other) => ({
  sync: () => syncDeck(deck, other),
  isSynced: () => areInSync(deck.currentBpm, other.currentBpm),
  phraseBeats: () => phraseBeats,
  keyText: () => deckKeyText(deck),
  locked: () => padsLockReason(),
});

const views = [
  createDeckView(deckA, $('#deck-a'), showMessage, actionsFor(deckA, deckB)),
  createDeckView(deckB, $('#deck-b'), showMessage, actionsFor(deckB, deckA)),
];

// Arquivo carregado pelo botão do próprio deck também entra na biblioteca
// (assim o app descobre o tom e a energia dele).
for (const deck of [deckA, deckB]) {
  const input = $(`#deck-${deck.label.toLowerCase()} .file-input`);
  input.addEventListener('change', () => {
    const file = input.files[0];
    if (file) deckEntryIds[deck.label] = library.addFiles([file])[0].id;
  });
}

const decksByLabel = { A: deckA, B: deckB };

// Música de referência = a que o público está ouvindo: o deck tocando
// (se os dois tocam, o que o crossfader favorece).
function referenceDeck() {
  const playing = [deckA, deckB].filter((d) => d.isPlaying);
  if (playing.length === 2) return crossfader.position <= 0.5 ? deckA : deckB;
  return playing[0] || null;
}

// Resumo da música de referência, usado para achar as que combinam.
function referenceInfo() {
  const deck = referenceDeck();
  if (!deck || !deck.currentBpm) return null;
  return {
    deck: deck.label,
    name: deck.name,
    bpm: deck.currentBpm,
    camelot: deckCamelot(deck),
    energy: entryOf(deck)?.summary?.energy,
  };
}

// Carrega um item da biblioteca num deck (usado pela biblioteca e pelo Auto DJ).
async function loadIntoDeck(entry, label) {
  deckEntryIds[label] = entry.id;
  await decksByLabel[label].load(entry.file);
}

const libraryView = createLibraryView(library, $('#library'), {
  reference: referenceInfo,
  deckOf: (id) => (deckEntryIds.A === id ? 'A' : deckEntryIds.B === id ? 'B' : null),
  deckSignature: () => `${deckEntryIds.A}|${deckEntryIds.B}`,
  canLoad: (label) => !decksByLabel[label].isPlaying && !decksByLabel[label].isLoading,
  async load(entry, label) {
    const deck = decksByLabel[label];
    if (deck.isPlaying) return;
    libraryView.close();
    try {
      await loadIntoDeck(entry, label);
      showMessage(`"${entry.name}" no deck ${label}.`);
    } catch {
      showMessage(`Não consegui abrir "${entry.name}". Tente MP3, M4A/AAC ou WAV.`);
    }
  },
});
const libraryButton = $('#open-library');
libraryButton.addEventListener('click', () => libraryView.open());

// --- Auto DJ ---
// Eco e reverb de cada deck: vão direto para o master (o "rabo" continua
// mesmo com o crossfader cortando o som seco). Ver send-fx.js.
const sendFx = new Map([deckA, deckB].map((deck) => {
  const fx = new SendFx(ctx, master);
  deck.output.connect(fx.input);
  return [deck, fx];
}));
const performer = new TransitionPerformer(ctx, crossfader, (deck) => sendFx.get(deck));
const autoDj = new AutoDj({
  ctx,
  decks: [deckA, deckB],
  crossfader,
  performer,
  library,
  loadIntoDeck,
  entryIdOf: (label) => deckEntryIds[label],
  reference: referenceInfo,
  onMessage: showMessage,
});
const autoDjView = createAutoDjView(autoDj, $('#autodj'), {
  keyText: deckKeyText,
  entryOf,
  entryIdOf: (label) => deckEntryIds[label],
  panic: () => panic(),
  setMode: (mode) => modes.setMode(mode),
});
const autoDjButton = $('#open-autodj');
autoDjButton.addEventListener('click', () => autoDjView.open());
for (const input of document.querySelectorAll('.autodj-add-input')) {
  input.addEventListener('change', () => {
    library.addFiles([...input.files]);
    input.value = '';
  });
}

// --- Modo Fácil / Modo Pro (etapa 10) ---
const modes = createModes({ autoDjRoot: $('#autodj'), autoDjView });
if (modes.mode) modes.setMode(modes.mode);
$('#to-easy').addEventListener('click', () => modes.setMode('easy'));

// Dicas (💡): tocar num controle mostra o que ele faz.
const tipLine = $('#tip');
const tipsButton = $('#tips-toggle');
setupTips($('.app'), tipLine, () => modes.tips);
tipsButton.addEventListener('click', () => {
  modes.setTips(!modes.tips);
  tipLine.textContent = modes.tips ? 'Dicas ligadas: toque em qualquer controle para saber o que ele faz.' : '';
  renderTipsButton();
});
function renderTipsButton() {
  tipsButton.classList.toggle('is-on', modes.tips);
  tipLine.hidden = !modes.tips || !tipLine.textContent;
}
if (modes.tips) tipLine.textContent = 'Dicas ligadas: toque em qualquer controle para saber o que ele faz.';
renderTipsButton();

// --- Desbloqueio do áudio (iOS) ---
const overlay = $('#start-overlay');
const audioStatus = $('#audio-status');
let audioRunning = false;
// A tela inicial some quando o som está liberado E o modo já foi escolhido.
function renderOverlay() {
  overlay.classList.toggle('is-hidden', audioRunning && Boolean(modes.mode));
  for (const button of overlay.querySelectorAll('[data-mode]')) {
    button.classList.toggle('is-current', button.dataset.mode === modes.mode);
  }
}
const unlockAudio = setupAudioUnlock(ctx, (state) => {
  audioRunning = state === 'running';
  audioStatus.textContent = audioRunning ? 'Som: ativo' : 'Som: pausado — toque na tela';
  audioStatus.classList.toggle('is-running', audioRunning);
  // Se o sistema pausar o áudio (ex.: tela bloqueada), a tela de toque volta.
  renderOverlay();
});
for (const button of overlay.querySelectorAll('[data-mode]')) {
  button.addEventListener('click', () => {
    unlockAudio();
    modes.setMode(button.dataset.mode);
    renderOverlay();
  });
}

// --- Canais do mixer (EQ, filtro, volume) ---
const channels = [
  createChannelView(deckA, $('#channel-a')),
  createChannelView(deckB, $('#channel-b')),
];

// --- Pads (hot cues, loops, beat jump) ---
// Travados enquanto o Auto DJ ou uma transição controla os decks: um pulo no
// meio estragaria as contas da transição.
function padsLockReason() {
  if (autoDj.enabled) return 'Com o Auto DJ ligado, ele controla os decks: desligue o Auto DJ para usar os pads.';
  if (autoTransition.isRunning || performer.isRunning) return 'Espere a transição terminar para usar os pads.';
  return '';
}
const padViews = [deckA, deckB].flatMap((deck) => {
  const root = $(`#deck-${deck.label.toLowerCase()}`);
  return [
    createPadsView(deck, root.querySelector('.pads'), showMessage, { locked: padsLockReason }),
    createPitchView(deck, root.querySelector('.pitch-row'), showMessage, { locked: padsLockReason }),
  ];
});

// Hot cues automáticos (1 a 4) quando a biblioteca termina de analisar a música.
// Só preenche pads vazios: os cues que você salvou ficam.
function fillAutoCues(deck) {
  const summary = entryOf(deck)?.summary;
  if (!summary || !deck.waveform || deck.autoCuesFor === deck.waveform) return;
  deck.autoCuesFor = deck.waveform; // uma vez por música carregada
  autoCues(deck.grid, summary).forEach((cue, index) => {
    if (cue && !deck.hotCues[index]) deck.hotCues[index] = cue;
  });
}

// --- Keylock (etapa 11) ---
// Carrega o worklet do keylock. Navegador sem AudioWorklet: segue sem keylock.
if (ctx.audioWorklet) {
  ctx.audioWorklet.addModule('js/keylock-worklet.js').then(() => {
    for (const deck of [deckA, deckB]) {
      deck.attachKeylock(new AudioWorkletNode(ctx, 'keylock', { outputChannelCount: [2] }));
    }
  }).catch((error) => console.warn('Keylock indisponível', error));
}

// --- Limitador e medidores (etapa 9) ---
// master → limitador → (CueBus) → saída. O limitador segura os picos em −1 dB.
const limiter = createLimiter(ctx);
master.disconnect();
master.connect(limiter);
const masterSplit = ctx.createChannelSplitter(2); // ligado depois do CueBus (ver abaixo)
const masterMeters = [new LevelMeter(ctx, masterSplit, 0), new LevelMeter(ctx, masterSplit, 1)];
const meterBars = [
  createMeterBar(masterMeters[0], $('#meter-left')),
  createMeterBar(masterMeters[1], $('#meter-right')),
  ...[deckA, deckB].map((deck) => createMeterBar(
    new LevelMeter(ctx, deck.preFader),
    $(`#channel-${deck.label.toLowerCase()} .channel-meter`),
  )),
];
const limitLight = $('#limit-light');

// --- Beat FX (um por deck) e auto-ganho ---
const settings = { autoGain: true };
const fxUnits = new Map([deckA, deckB].map((deck) => {
  const unit = new BeatFx(ctx, () => beatInfo(deck));
  deck.insertEffect(unit);
  return [deck, unit];
}));

// Duração de 1 tempo (com a velocidade) e quando vem a próxima batida.
function beatInfo(deck) {
  if (!deck.bpm) return null;
  const beatSeconds = 60 / deck.currentBpm;
  if (!deck.grid || !deck.isPlaying) return { beatSeconds, nextBeatTime: null };
  const position = deck.position;
  const next = beatTime(deck.grid, Math.ceil(beatIndexAt(deck.grid, position)));
  return { beatSeconds, nextBeatTime: ctx.currentTime + (next - position) / (deck.rate * deck.nudge) };
}
const fxView = createFxView($('.fx-page'), [deckA, deckB], fxUnits, settings, showMessage);

// Abas do mixer: MIXER (canais) ou EFEITOS.
const mixerTabs = document.querySelectorAll('.mixer-tab');
for (const tab of mixerTabs) {
  tab.addEventListener('click', () => {
    for (const other of mixerTabs) other.classList.toggle('is-on', other === tab);
    for (const page of document.querySelectorAll('.mixer-page')) page.hidden = page.dataset.page !== tab.dataset.page;
  });
}

// --- SOS: botão de pânico ---
// Deu ruim (a próxima música não carregou, a transição saiu errada…)?
// Para tudo que é automático, desliga os efeitos e põe a música que o público
// está ouvindo num loop de 8 tempos. A festa não para e você ganha tempo.
$('#panic').addEventListener('click', () => panic());
function panic() {
  if (autoDj.enabled) autoDj.stop();
  if (performer.isRunning) performer.cancel();
  if (autoTransition.isRunning) autoTransition.cancel();
  for (const unit of fxUnits.values()) unit.off();
  const deck = referenceDeck();
  if (!deck) {
    showMessage('SOS: nenhuma música tocando.');
    return;
  }
  if (!deck.grid) {
    showMessage(`SOS: Auto DJ e efeitos desligados. O deck ${deck.label} não tem BPM, então não dá para fazer loop.`);
    return;
  }
  deck.setLoop(loopRange(deck.grid, deck.position, 8));
  if (modes.mode === 'easy') {
    showMessage('SOS: a música ficou num loop de 8 tempos e o Auto DJ parou. Quando quiser, toque em "Iniciar Auto DJ": o loop sai e ele continua.');
  } else {
    showMessage(`SOS: deck ${deck.label} em loop de 8 tempos. Resolva com calma; para sair, aba LOOP do deck ${deck.label}, toque no 8.`);
  }
}

// --- Pré-escuta no fone (CUE) ---
const cueBus = new CueBus(ctx, limiter, [deckA, deckB]);
// Só agora: o CueBus desliga tudo que sai do limitador quando nasce.
limiter.connect(masterSplit);

// --- Gravar o set e histórico (etapa 11) ---
const recorder = new SetRecorder(ctx, limiter); // grava o que a festa ouve
const playHistory = new PlayHistory();
const extrasView = createExtrasView({ recorder, history: playHistory, historyRoot: $('#history'), showMessage });

// Registra no histórico quando a música que o público ouve muda.
function observeHistory() {
  const deck = referenceDeck();
  if (!deck || !deck.isPlaying || !deck.waveform) return;
  // Com o Auto DJ, a música nova vira a "do público" no meio da transição,
  // e a técnica usada já é a última da lista dele.
  const lastStyle = autoDj.history[0];
  const via = !autoDj.enabled ? 'manual' : (STYLES[lastStyle]?.label ?? 'Auto DJ');
  playHistory.observe(deck.waveform, {
    name: deck.name,
    bpm: deck.currentBpm,
    key: deckCamelot(deck) || '',
    via,
  });
}
createCueView(cueBus, [deckA, deckB], $('.mixer'), showMessage);

// --- Crossfader manual ---
const slider = $('#crossfader');
makeMultiTouch(slider);
slider.addEventListener('input', () => {
  crossfader.setPosition(slider.value / 1000);
});

// --- Tamanho da frase ---
const phraseButton = $('#phrase-length');
phraseButton.addEventListener('click', () => {
  phraseBeats = phraseBeats === 16 ? 32 : 16;
  phraseButton.textContent = `Frase de ${phraseBeats} tempos`;
});

// --- Transição automática ---
const autoButton = $('#auto-transition');
autoButton.addEventListener('click', () => {
  // Durante a transição, o mesmo botão vira "Cancelar".
  if (autoTransition.isRunning) {
    autoTransition.cancel();
    showMessage('Transição cancelada: os dois decks seguem tocando, o crossfader é seu.');
    return;
  }
  const plan = planTransition(deckA, deckB, crossfader.position);
  if (plan.error) {
    showMessage(plan.error);
    return;
  }
  // 1) Sincroniza o BPM da música nova com a que está tocando.
  const syncInfo = syncDeck(plan.to, plan.from);
  // 2) Calcula quando entrar (próxima frase) e de onde (começo de frase dela).
  let timing = planEntry(plan.from, plan.to, phraseBeats, ctx.currentTime);
  // Mesmo tempo? "Ouve" as duas e acerta a entrada (bumbo com bumbo).
  if (areInSync(plan.from.currentBpm, plan.to.currentBpm)) {
    timing = alignEntry(plan.from, plan.to, timing, ctx.currentTime);
  }
  const when = timing.onPhrase
    ? `Entra no começo da próxima frase (${phraseBeats} tempos), dura ${formatDecimal(timing.duration)} s.`
    : 'Sem beatgrid: entra agora, em 8 s.';
  showMessage(`Transição ${plan.from.label} → ${plan.to.label}. ${when} ${syncInfo} ${alignText(timing.align)}`.trim());
  autoTransition.start(plan, timing);
});

// --- Tela Visual: só a capa e o nome, sem controles ---
// Mostra o deck que o público está ouvindo (o mesmo do histórico).
let lastVisualDeck = null;
function visualNow() {
  const loaded = [deckA, deckB].filter((d) => d.isLoaded && !d.isLoading);
  const deck = referenceDeck() || (loaded.includes(lastVisualDeck) ? lastVisualDeck : loaded[0]) || null;
  lastVisualDeck = deck;
  const other = deck === deckA ? deckB : deckA;
  // "A seguir": a próxima do Auto DJ, ou o outro deck se ainda não começou.
  const candidate = autoDj.enabled ? autoDj.nextDeck : other;
  const next = deck && candidate && candidate !== deck && candidate.isLoaded && !candidate.isLoading
    && !candidate.isPlaying && candidate.position < 5 ? candidate : null;
  return { deck, next };
}
const nowPlaying = createNowPlayingView({ root: $('#visual'), getNow: visualNow, keyText: deckKeyText });
for (const button of document.querySelectorAll('.open-visual')) button.addEventListener('click', nowPlaying.open);

// iPhone: abas Deck A · Mixer · Deck B (no iPad/PC ficam escondidas).
const phoneTabs = setupPhoneTabs($('.phone-tabs'), [deckA, deckB]);

// --- Atualiza a tela a cada quadro ---
let wasRunning = false;

function renderLoop() {
  autoDj.tick();
  for (const view of views) view.render();
  for (const deck of [deckA, deckB]) {
    fillAutoCues(deck);
    // Auto DJ/transição contam com a música andando reto: sai do loop.
    if (deck.loop && padsLockReason()) deck.setLoop(null);
  }
  for (const view of padViews) view.render();
  fxView.render();
  observeHistory();
  extrasView.render();
  for (const render of meterBars) render();
  // O Chrome às vezes informa uma redução "velha" com silêncio: só acende se
  // o som estiver de fato alto (perto do teto) E o limitador agindo.
  const loud = Math.max(...masterMeters.map((meter) => meter.shownDb)) > -3;
  limitLight.classList.toggle('is-on', loud && limiterReduction(limiter) > 0.5);
  for (const deck of [deckA, deckB]) {
    const trim = settings.autoGain ? autoTrimDb(deck.loudnessDb) : 0;
    if (Math.abs(trim - deck.trimDb) > 0.01) deck.setTrimDb(trim);
  }
  autoDjView.update();
  nowPlaying.render();
  phoneTabs.render();
  const autoLabel = autoDj.enabled ? 'Auto DJ ligado' : 'Auto DJ';
  if (autoDjButton.textContent !== autoLabel) autoDjButton.textContent = autoLabel;
  autoDjButton.classList.toggle('is-on', autoDj.enabled);
  libraryView.update();
  const pending = library.pendingCount;
  const libraryLabel = pending ? `Biblioteca (analisando ${pending})` : 'Biblioteca';
  if (libraryButton.textContent !== libraryLabel) libraryButton.textContent = libraryLabel;

  const running = autoTransition.isRunning || performer.isRunning;
  // Com o Auto DJ ligado, ele é quem mexe no crossfader.
  slider.disabled = running || autoDj.enabled;
  // Durante a transição (e no quadro em que ela termina) o slider segue o crossfader.
  if (running || wasRunning || autoDj.enabled) slider.value = Math.round(crossfader.position * 1000);
  // Durante a transição, EQ e filtro ficam travados (a automação está no controle).
  for (const channel of channels) channel.setAutomated(running);
  // Quando ela termina (ou é cancelada), os sliders vão para o estado final.
  if (wasRunning && !running) for (const channel of channels) channel.syncFromState();
  wasRunning = running;

  const waiting = autoTransition.isWaiting;
  autoButton.classList.toggle('is-running', running && !waiting);
  autoButton.classList.toggle('is-waiting', waiting);
  if (waiting) {
    autoButton.textContent = `Entra na frase em ${formatDecimal(autoTransition.secondsToStart)} s — cancelar`;
  } else if (running) {
    autoButton.textContent = `Cancelar transição (${Math.ceil(autoTransition.secondsLeft)} s)`;
  } else {
    autoButton.textContent = 'Transição automática';
  }

  requestAnimationFrame(renderLoop);
}
requestAnimationFrame(renderLoop);

// --- PWA (etapa 11) ---
// Registra o service worker para abrir sem internet. Dentro do link do
// claude.ai isso é bloqueado (tudo bem: o app funciona igual, só não offline).
if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('sw.js').catch(() => { /* bloqueado aqui */ });
}

// Para estudar e depurar: no console do navegador, digite "dj" e veja os objetos.
// Ex.: dj.crossfader.inputA.gain.value mostra o ganho atual do lado A.
window.dj = { ctx, deckA, deckB, crossfader, autoTransition, library, autoDj, performer, cueBus, fxUnits, limiter, settings, recorder, playHistory };
