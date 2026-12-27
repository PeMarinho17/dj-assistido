// Ponto de entrada: monta o grafo de áudio e liga a interface.
//
// Grafo:  Deck A ─┐
//                 ├─ Crossfader ─ Master ─ grave mono ─ limitador ─ CueBus ─ Saída
//         Deck B ─┘                                                  (fone: ver cue-bus.js)

import { createAudioEngine } from './audio-engine.js';
import { setupAudioUnlock } from './audio-unlock.js';
import { Crossfader, curveGains } from './crossfader.js';
import { makeMultiTouch } from './touch-slider.js';
import { Deck, analyzer as deckAnalyzer } from './deck.js';
import { analyzer as libraryAnalyzer } from './track-analyzer.js';
import { createStageLight, createStartRecords } from './stage-light.js';
import { createDeckView } from './deck-view.js';
import { createPadsView } from './pads-view.js';
import { createPitchView } from './pitch-view.js';
import { autoCues } from './deck-tools.js';
import { fillEmptyCues, rememberCues } from './cue-memory.js';
import { keyNameOf, withFixedKey } from './key-names.js';
import { openKeySheet } from './key-sheet.js';
import { SongMemory } from './song-memory.js';
import { voiceShift } from './voice-key.js';
import { shiftText } from './pad-actions.js';
import { createChannelView } from './mixer-view.js';
import { AutoTransition, planTransition } from './auto-transition.js';
import { formatDecimal } from './format.js';
import { planEntry } from './phrase-timing.js';
import { syncDeck } from './sync-deck.js';
import { alignEntry, alignPlan, alignText } from './beat-align.js';
import { areInSync } from './tempo-sync.js';
import { Library } from './library.js';
import { LibraryMeta } from './library-meta.js';
import { createLibraryView } from './library-view.js';
import { createSetView } from './set-view.js';
import { centsOff, compatibility, shiftCamelot } from './compatibility.js';
import { hasWakeLock } from './wake-lock.js';
import { AutoDj } from './auto-dj.js';
import { createAutoDjView } from './auto-dj-view.js';
import { SendFx } from './send-fx.js';
import { createMixPreviewCard } from './mix-preview-card.js';
import { createProMixSession } from './pro-mix-session.js';
import { TransitionPerformer } from './transition-performer.js';
import { TransitionVoices } from './transition-voices.js';
import { CueBus } from './cue-bus.js';
import { createCueView } from './cue-view.js';
import { BeatFx } from './beat-fx.js';
import { BuildUp } from './build-up.js';
import { transitionMark } from './transition-marks.js';
import { createFxView } from './fx-view.js';
import { LevelMeter, createLimiter, createMeterBar, limiterReduction } from './meters.js';
import { autoTrimDb } from './loudness.js';
import { loopRange } from './deck-tools.js';
import { beatIndexAt, beatTime, nextPhraseStart } from './beatgrid.js';
import { createModes } from './modes.js';
import { setupTips } from './tips.js';
import { NightMemory } from './night-memory.js';
import { SetRecorder } from './set-recorder.js';
import { PlayHistory } from './play-history.js';
import { createExtrasView } from './extras-view.js';
import { startClock } from './clock.js';
import { createDemo, dropDemos } from './demo-run.js';
import { watchErrors } from './error-log.js';
import { openFeedback } from './feedback.js';
import { openLegal } from './legal-view.js';
import { createHome } from './home-view.js';
import { createNowPlayingView } from './now-playing-view.js';
import { setupPhoneTabs } from './phone-tabs.js';
import { planStyled } from './transition-planner.js';
import { planSet } from './set-brain.js';
import { Taste } from './taste.js';
import { GridMemory } from './grid-memory.js';
import { usedMegabytes } from './song-store.js';
import { createPhaseMeter } from './phase-meter.js';
import { BassSwap } from './bass-swap.js';
import { createBassMono } from './bass-mono.js';
import { Sfx } from './sfx.js';
import { Sampler } from './sampler.js';
import { SamplerBank } from './sampler-bank.js';
import { createSamplerPage } from './sampler-page.js';
import { brake, spinback } from './deck-tricks.js';
import { createExtrasPage } from './extras-page.js';
import { Trainer } from './trainer.js';
import { setupPracticeViews } from './practice-view.js';
import { createAssistantState } from './assistant-state.js';
import { openAssistant } from './assistant-view.js';
import { createFourDecks } from './four-decks.js';
import { VoiceMaker } from './voice-maker.js';
import { createStemView } from './stem-view.js';
import { MashupDj } from './mashup-dj.js';
import { createMashupView } from './mashup-view.js';

const $ = (selector) => document.querySelector(selector);

watchErrors();
const { ctx, master } = createAudioEngine();
const crossfader = new Crossfader(ctx, master);
const deckA = new Deck(ctx, crossfader.inputA, 'A');
const deckB = new Deck(ctx, crossfader.inputB, 'B');
const autoTransition = new AutoTransition(ctx, crossfader);

const messageEl = $('#message');
const autoDjMessageEl = $('.autodj-message');
// A mesma mensagem aparece no mixer (Pro) e na tela do Auto DJ (Fácil).
// Some sozinha, para não ficar cobrindo as dicas.
const MESSAGE_MS = 7000;
let messageTimer = 0;
const showMessage = (text) => {
  clearTimeout(messageTimer);
  messageTimer = setTimeout(() => showMessage(''), MESSAGE_MS);
  messageEl.textContent = text;
  autoDjMessageEl.textContent = text;
};

// Tamanho da frase usado na transição e nas linhas amarelas (16 ou 32 tempos).
let phraseBeats = 16;

// --- Biblioteca ---
// Qual item da biblioteca está em cada deck (para mostrar o tom e comparar).
const deckEntryIds = { A: null, B: null, C: null, D: null };
const gridMemory = new GridMemory();
const cueMemory = new SongMemory('dj-cues');   // hot cues que você salvou
const keyMemory = new SongMemory('dj-keys');   // tons que você corrigiu
const taste = new Taste();
const library = new Library(ctx, () => libraryView?.markDirty(), (entry) => {
  const fixed = gridMemory.get(entry.id);   // BPM que você corrigiu numa outra vez
  if (fixed) entry.summary = { ...entry.summary, bpm: fixed.bpm, bpmConfidence: 'alta' };
  const { key, keyIn, keyOut } = entry.summary;
  entry.foundKeys = { key, keyIn, keyOut };   // o que o app achou, para poder voltar
  entry.summary = withFixedKey(entry.summary, entry.foundKeys, keyMemory.get(entry.id));
}, new LibraryMeta());
const entryOf = (deck) => library.find(deckEntryIds[deck.label]);

// Tom que o deck está tocando AGORA: acelerar/frear muda o tom (sem keylock).
// side: 'keyOut' = o tom do FINAL da música (medleys mudam de tom no caminho).
function deckCamelot(deck, side) {
  const summary = entryOf(deck)?.summary;
  const key = summary?.[side] ?? summary?.key;
  if (!key || key.confidenceLabel === 'baixa') return null;
  return shiftCamelot(key.camelot, deck.pitchSemitones);   // velocidade (sem keylock) + tom na mão
}

const BETWEEN_KEYS_CENTS = 35;
// Texto do tom no deck: "8A", "8A?" (dúvida) ou "8A → 3A" (mudou com a velocidade).
function deckKeyText(deck) {
  const key = entryOf(deck)?.summary?.key;
  if (!key) return '';
  if (key.confidenceLabel === 'baixa') return `tom ${key.camelot}?${deck.keyShift ? ` ${shiftText(deck.keyShift)}` : ''}`;
  const now = deckCamelot(deck);
  // Velocidade no meio do caminho entre dois tons: soa desafinado com qualquer uma.
  const between = centsOff(deck.pitchSemitones) >= BETWEEN_KEYS_CENTS ? ' (entre tons)' : '';
  return (now === key.camelot ? `tom ${key.camelot}` : `tom ${key.camelot} → ${now}`) + between;
}

// COMBINAR: o menor ajuste (até 2 semitons) que faz este deck combinar com o outro.
function matchKey(deck) {
  const other = masterOf(deck);
  if (!other.isLoaded) return `Combinar: carregue uma música no deck ${other.label} primeiro.`;
  const [mine, theirs] = [entryOf(deck)?.summary, entryOf(other)?.summary];
  const keys = [[deck, mine?.keyIn ?? mine?.key], [other, theirs?.keyOut ?? theirs?.key]];
  const unsure = keys.find(([, key]) => !key || key.confidenceLabel === 'baixa');
  if (unsure) return `Combinar: não tenho certeza do tom do deck ${unsure[0].label}. Se você souber, corrija nele, na aba TOM.`;
  const shift = voiceShift(
    { key: keys[0][1], semitones: deck.pitchSemitones - deck.keyShift },
    { key: keys[1][1], semitones: other.pitchSemitones },
  );
  if (shift === null) return 'Combinar: os tons estão longe demais. Mudar tanto estragaria o som.';
  deck.setKeyShift(shift);
  return Math.abs(shift) < 0.05 ? `Deck ${deck.label}: já combina com o ${other.label} no tom original.` : `Deck ${deck.label}: tom ${shiftText(shift)} para combinar com o ${other.label}.`;
}

// Corrigir o tom que o app achou: vale na biblioteca, nas sugestões e no Auto DJ.
function fixKey(entry, say) {
  if (!entry?.summary) return 'O tom aparece quando a análise da música terminar.';
  openKeySheet(entry, {
    fixed: Boolean(keyMemory.get(entry.id)),
    play: (camelot) => sfx.chord([camelot]),
    save(camelot) {
      const kept = keyMemory.set(entry.id, camelot);
      entry.summary = withFixedKey(entry.summary, entry.foundKeys, camelot);
      libraryView.markDirty();
      autoDj.forgetRanking();
      const done = camelot ? `"${entry.name}" agora é ${camelot} (${keyNameOf(camelot)}).` : `"${entry.name}" voltou para o tom que o app achou.`;
      say(kept ? done : `${done} Mas o aparelho não deixou guardar: some ao fechar.`);
    },
  });
  return '';
}

// O SYNC de um deck sempre segue o OUTRO deck. Com quatro, segue o mais alto
// dos que tocam (se nenhum toca, o que está na tela do outro lado).
function masterOf(deck) {
  if (!four.isOn) return deck === deckA ? deckB : deckA;
  return loudest(allDecks.filter((d) => d !== deck)) ?? four.frontOf(four.sideOf(deck) === 'A' ? 'B' : 'A');
}

const actionsFor = (deck) => ({
  sync: () => syncDeck(deck, masterOf(deck)),
  isSynced: () => areInSync(deck.currentBpm, masterOf(deck).currentBpm),
  phraseBeats: () => phraseBeats,
  keyText: () => deckKeyText(deck),
  locked: () => padsLockReason(),
  onAir: () => isOnAir(deck),
  transitionMark: () => transitionMark(deck, { performer, autoTransition, autoDj, now: ctx.currentTime }),
});

// O público está ouvindo este deck? (tocando, com volume e com o crossfader para ele)
function isOnAir(deck) {
  return deck.isPlaying && deck.volume > 0.05 && sideGain(deck) > 0.1;
}
// Quanto o crossfader deixa passar do lado deste deck (0 a 1).
function sideGain(deck) {
  const { a, b } = curveGains(crossfader.curve, crossfader.position);
  return four.sideOf(deck) === 'A' ? a : b;
}
// O deck tocando que a pista mais ouve.
function loudest(decks) {
  const level = (deck) => deck.volume * sideGain(deck);
  return decks.filter((d) => d.isPlaying).reduce((best, d) => (!best || level(d) > level(best) ? d : best), null);
}

// --- Quatro decks (opcional): C e D só nascem quando você liga (four-decks.js) ---
const allDecks = [deckA, deckB];
const four = createFourDecks({
  main: { A: deckA, B: deckB },
  make: (label, side) => new Deck(ctx, side === 'A' ? crossfader.inputA : crossfader.inputB, label),
  attach: (deck) => attachExtraDeck(deck),
  onVolume: () => syncMixer(),
});
const frontPair = () => [four.frontOf('A'), four.frontOf('B')];

const deckRoot = (deck) => $(`#deck-${deck.label.toLowerCase()}`);
const views = [deckA, deckB].map((deck) => createDeckView(deck, deckRoot(deck), showMessage, actionsFor(deck)));

// Arquivo carregado pelo botão do próprio deck também entra na biblioteca
// (assim o app descobre o tom e a energia dele).
for (const deck of [deckA, deckB]) watchFileInput(deck);
function addSongs(files) {
  const added = library.addFiles(files);
  dropDemos(library, Object.values(deckEntryIds));
  return added;
}
function watchFileInput(deck) {
  const input = deckRoot(deck).querySelector('.file-input');
  input.addEventListener('change', () => {
    const file = input.files[0];
    if (file) deckEntryIds[deck.label] = addSongs([file])[0].id;
  });
}

const decksByLabel = four.decks;

// Música de referência = a que o público está ouvindo: o deck tocando
// (se os dois tocam, o que o crossfader favorece).
function referenceDeck() {
  return four.isOn && four.extras.some((d) => d.isPlaying) ? loudest(allDecks) : mainReference();
}
// O mesmo, só entre A e B (Auto DJ e transições usam só esses dois).
function mainReference() {
  const playing = [deckA, deckB].filter((d) => d.isPlaying);
  if (playing.length === 2) return crossfader.position <= 0.5 ? deckA : deckB;
  return playing[0] || null;
}

// Resumo da música de referência, usado para achar as que combinam.
function referenceInfo(deck = referenceDeck()) {
  if (!deck || !deck.currentBpm) return null;
  return {
    deck: deck.label,
    name: deck.name,
    // A velocidade está voltando ao normal? Vale o BPM em que ela vai chegar.
    bpm: deck.bpm * (deck.glideTarget ?? deck.rate),
    camelot: deckCamelot(deck, 'keyOut'),
    energy: entryOf(deck)?.summary?.energy,
  };
}

// Carrega um item da biblioteca num deck (usado pela biblioteca e pelo Auto DJ).
async function loadIntoDeck(entry, label) {
  deckEntryIds[label] = entry.id;
  await decksByLabel[label].load(entry.file);
}

// Ordem de um set com estas músicas, a partir da que está tocando (se ela for uma delas).
function setOrder(entries) {
  const deck = referenceDeck();
  const first = deck && entryOf(deck);
  return planSet(entries, { first: first?.summary && entries.includes(first) ? first : null }).map((e) => e.id);
}

// Já tocou hoje? O primeiro toque avisa; o segundo, logo em seguida, põe mesmo assim.
const INSIST_MS = 6000;
const refused = { id: null, at: 0 };
const insisted = (id) => refused.id === id && Date.now() - refused.at < INSIST_MS;
function whyNot(id) {
  const at = nightMemory.heardAt(library.find(id));
  if (at == null) return 'Outra cópia desta música já está na fila ou tocando.';
  Object.assign(refused, { id, at: Date.now() });
  return `Já tocou às ${new Date(at).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}. Toque de novo para repetir mesmo assim.`;
}

const libraryView = createLibraryView(library, $('#library'), {
  addSongs,
  reference: referenceInfo,
  deckOf: (id) => Object.keys(deckEntryIds).find((label) => deckEntryIds[label] === id) ?? null,
  deckSignature: () => Object.values(deckEntryIds).join('|'),
  labels: () => frontPair().map((deck) => deck.label),
  setOrder,
  heardToday: (entry) => nightMemory.has(entry),
  // Na ordem que combina. Repetidas e ainda sem análise ficam de fora.
  // keepOrder: é um set seu, a ordem é a sua.
  queueSongs(ids, keepOrder) {
    const ready = ids.map((id) => library.find(id)).filter((e) => e?.status === 'ready');
    return autoDj.setQueue(keepOrder ? ready.map((e) => e.id) : setOrder(ready));
  },
  savedInfo: () => {
    if (!library.entries.length || library.savedIds.size < library.entries.length) return '';
    return ` · guardadas no aparelho${storageUsed ? ` (${storageUsed} MB)` : ''}`;
  },
  // Biblioteca aberta por cima do Auto DJ ou do Montar set: em vez de A / B, o botão põe lá.
  queue: {
    get isActive() { return setView.isOpen || (autoDjView.isOpen && !home.isOpen); },
    get where() { return setView.isOpen ? 'no set' : 'na fila'; },
    get ids() { return setView.isOpen ? setView.songIds() : autoDj.queuedIds; },
    isTaken: (id) => !setView.isOpen && autoDj.isTaken(id),
    toggle: (id) => {
      if (setView.isOpen) setView.toggleSong(id);
      else if (autoDj.queuedIds.includes(id)) autoDj.unqueue(id);
      else if (!autoDj.enqueue(id, { again: insisted(id) })) libraryView.say(whyNot(id));
    },
  },
  openSet: (id) => { libraryView.close(); setView.open(id); },
  fixKey,
  canLoad: (label) => !decksByLabel[label].isPlaying && !decksByLabel[label].isLoading,
  async load(entry, label) {
    const deck = decksByLabel[label];
    if (deck.isPlaying) return;
    libraryView.close();
    if (home.isOpen) { home.close(); modes.setMode('pro'); }   // veio do Início: mostra o deck
    try {
      await loadIntoDeck(entry, label);
      showMessage(`"${entry.name}" no deck ${label}.`);
    } catch {
      showMessage(`Não consegui abrir "${entry.name}". Tente MP3, M4A/AAC ou WAV.`);
    }
  },
});

// --- Montar set ---
const setView = createSetView($('#sets'), {
  library,
  say: (text) => libraryView.say(text),
  addSongs: () => { libraryView.show('all'); openLibrary(); },
  // Na ordem do set. Se já tem música tocando, o set entra depois dela.
  playAuto(ids) {
    leaveSet('easy');
    const { heard } = autoDj.setQueue(ids);
    if (heard) showMessage(`${heard} ${heard === 1 ? 'música do set já tocou hoje e ficou' : 'músicas do set já tocaram hoje e ficaram'} de fora.`);
    if (!autoDj.enabled) autoDj.start();
  },
  // As duas primeiras nos decks livres e o set aberto na biblioteca, na ordem.
  async openPro(set) {
    leaveSet('pro');
    libraryView.show(set.id);
    const loaded = Object.values(deckEntryIds);
    const songs = setView.songIds().map((id) => library.find(id)).filter((e) => e?.status === 'ready' && !loaded.includes(e.id));
    for (const label of ['A', 'B']) {
      const deck = decksByLabel[label];
      if (deck.isPlaying || deck.isLoading || !songs.length || autoDj.enabled) continue;
      await loadIntoDeck(songs.shift(), label).catch(() => {});
    }
    showMessage(`Set "${set.name}": a ordem está na Biblioteca.`);
  },
});
function leaveSet(mode) {
  setView.close();
  home.close();
  modes.setMode(mode);
}
for (const button of document.querySelectorAll('.open-sets')) {
  button.addEventListener('click', () => { libraryView.close(); setView.open(); });
}

const libraryButton = $('#open-library');
let storageUsed = null;
function openLibrary() {
  libraryView.open();
  usedMegabytes().then((mb) => { storageUsed = mb; libraryView.markDirty(); });
}
libraryButton.addEventListener('click', openLibrary);
library.restore().then((count) => {
  dropDemos(library);
  if (count) showMessage(`Suas ${count} músicas da última vez estão na biblioteca.`);
});

// --- Auto DJ ---
// Eco e reverb de cada deck: vão direto para o master (o "rabo" continua
// mesmo com o crossfader cortando o som seco). Ver send-fx.js.
const sendFx = new Map([deckA, deckB].map((deck) => {
  const fx = new SendFx(ctx, master);
  deck.output.connect(fx.input);
  return [deck, fx];
}));
// A voz separada: botões Voz/Base (stem-view.js) e transições (transition-voices.js).
const voiceMaker = new VoiceMaker(ctx, {
  onDownload: () => showMessage('Baixando a IA que separa a voz (7 MB, só na primeira vez)…'),
});
const transitionVoices = new TransitionVoices(voiceMaker);
const performer = new TransitionPerformer(ctx, crossfader, (deck) => sendFx.get(deck), transitionVoices);
const nightMemory = new NightMemory();   // o que a pista já ouviu hoje
const autoDj = new AutoDj({
  ctx,
  decks: [deckA, deckB],
  crossfader,
  performer,
  library,
  loadIntoDeck,
  entryIdOf: (label) => deckEntryIds[label],
  reference: () => referenceInfo(mainReference()),
  onMessage: showMessage,
  taste,
  memory: nightMemory,
  voices: transitionVoices,
});
library.onPrint = (entry) => nightMemory.learn(entry);

// --- Mashup (Auto DJ Pro) ---
// As convidadas tocam em dois decks só dele (C e D), direto no master: o crossfader
// continua sendo só do A e do B. Ver mashup-dj.js.
const guestFx = new Map();
const guestDecks = ['C', 'D'].map((label) => {
  const deck = new Deck(ctx, master, label);
  const fx = new SendFx(ctx, master);
  deck.output.connect(fx.input);
  guestFx.set(deck, fx);
  return deck;
});
const mashup = new MashupDj({
  ctx, autoDj, decks: guestDecks, fxOf: (deck) => guestFx.get(deck), maker: voiceMaker, voices: transitionVoices,
  entryOf, gridOf: (id) => gridMemory.get(id),
});
autoDj.env.mashup = mashup;
const mashupView = createMashupView(mashup, $('#autodj'), $('.mashup-map'));
const autoDjView = createAutoDjView(autoDj, $('#autodj'), {
  keyText: deckKeyText,
  entryOf,
  entryIdOf: (label) => deckEntryIds[label],
  panic: () => panic(),
  setMode: (mode) => modes.setMode(mode),
  openLibrary: () => openLibrary(),
  hearMix: () => showMessage(hearMix()),
  demo: () => demo.start(),
});
const autoDjButton = $('#open-autodj');
autoDjButton.addEventListener('click', () => autoDjView.open());
for (const input of document.querySelectorAll('.autodj-add-input')) {
  input.addEventListener('change', () => {
    addSongs([...input.files]);
    input.value = '';
  });
}

// --- Modo Fácil / Modo Pro (etapa 10) ---
const modes = createModes({ autoDjRoot: $('#autodj'), autoDjView });
if (modes.mode) modes.setMode(modes.mode);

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

const playHistory = new PlayHistory();   // o que tocou, com hora e técnica

// --- Tela Início e desbloqueio do áudio (iOS) ---
const demo = createDemo({ library, autoDj, enter: () => { home.close(); modes.setMode('easy'); }, say: showMessage });
const home = createHome($('#start-overlay'), {
  demo: () => demo.start(),
  feedback: () => openFeedback(() => ({
    version: $('.app-version').textContent.match(/nº [\d.]+\d/)[0], mode: modes.mode, songs: library.entries.length,
  }), showMessage),
  legal: () => openLegal(showMessage),
  library,
  history: playHistory,
  mode: () => modes.mode,
  playing: referenceDeck,
  enter: (mode) => modes.setMode(mode),
  openLibrary,
  openSets: () => setView.open(),
  openHistory: () => extrasView.openHistory(),
  openVisual: () => nowPlaying.open(),
  openCheck: () => practice.openCheck(),
  openAssistant: () => showAssistant(),
});
for (const button of document.querySelectorAll('.open-home')) button.addEventListener('click', home.open);

const audioStatus = $('#audio-status');
let audioRunning = false;
setupAudioUnlock(ctx, (state) => {
  audioRunning = state === 'running';
  audioStatus.textContent = audioRunning ? 'Som: ativo' : 'Som: pausado — toque na tela';
  audioStatus.classList.toggle('is-running', audioRunning);
  home.setAudio(audioRunning);
});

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
const padViews = [deckA, deckB].flatMap(createPadViews);
function createPadViews(deck) {
  const root = deckRoot(deck);
  return [
    createPadsView(deck, root.querySelector('.pads'), showMessage, { locked: padsLockReason, matchKey, fixKey: (d) => fixKey(entryOf(d), showMessage) }),
    createPitchView(deck, root.querySelector('.pitch-row'), showMessage, { locked: padsLockReason }),
  ];
}

// Hot cues automáticos (1 a 4) quando a biblioteca termina de analisar a música.
// Só preenche pads vazios: os cues que você salvou ficam.
function fillAutoCues(deck) {
  const summary = entryOf(deck)?.summary;
  if (!summary || !deck.waveform || deck.isLoading || deck.autoCuesFor === deck.waveform) return;
  deck.autoCuesFor = deck.waveform; // uma vez por música carregada
  fillEmptyCues(deck, autoCues(deck.grid, summary), cueMemory.get(deckEntryIds[deck.label]));
}

// --- Keylock (etapa 11) ---
// Carrega o worklet do keylock. Navegador sem AudioWorklet: segue sem keylock.
let keylockReady = false;
function addKeylock(deck) {
  if (keylockReady) deck.attachKeylock(new AudioWorkletNode(ctx, 'keylock', { outputChannelCount: [2] }));
}
// O mesmo para o disco (scratch) e para os efeitos CRUSH e FREEZE.
let scratchReady = false;
let fxReady = false;
function addScratch(deck) {
  if (scratchReady) deck.attachScratch(new AudioWorkletNode(ctx, 'scratch', { numberOfInputs: 0, outputChannelCount: [2] }));
}
if (ctx.audioWorklet) {
  ctx.audioWorklet.addModule('js/keylock-worklet.js').then(() => {
    keylockReady = true;
    [...allDecks, ...guestDecks].forEach(addKeylock);
  }).catch((error) => console.warn('Keylock indisponível', error));
  ctx.audioWorklet.addModule('js/scratch-worklet.js').then(() => {
    scratchReady = true;
    allDecks.forEach(addScratch);
  }).catch((error) => console.warn('Disco indisponível', error));
  ctx.audioWorklet.addModule('js/fx-worklet.js').then(() => {
    fxReady = true;
    for (const unit of fxUnits.values()) unit.attachWorklets();
  }).catch((error) => console.warn('CRUSH e FREEZE indisponíveis', error));
}

// --- Limitador e medidores (etapa 9) ---
// master → limitador → (CueBus) → saída. O limitador segura os picos em −1 dB.
const limiter = createLimiter(ctx);
const bassMono = createBassMono(ctx);   // subgrave no centro (ver bass-mono.js)
master.disconnect();
master.connect(bassMono.input);
bassMono.output.connect(limiter);
const masterSplit = ctx.createChannelSplitter(2); // ligado depois do CueBus (ver abaixo)
const masterMeters = [new LevelMeter(ctx, masterSplit, 0), new LevelMeter(ctx, masterSplit, 1)];
const meterBars = [
  createMeterBar(masterMeters[0], $('#meter-left')),
  createMeterBar(masterMeters[1], $('#meter-right')),
  ...[deckA, deckB].map(createDeckMeter),
];
function createDeckMeter(deck) {
  return createMeterBar(new LevelMeter(ctx, deck.preFader), $(`#channel-${deck.label.toLowerCase()} .channel-meter`));
}
const limitLight = $('#limit-light');

// --- Beat FX (um por deck) e auto-ganho ---
const settings = { autoGain: true };
const fxUnits = new Map();
function addFx(deck) {
  const unit = new BeatFx(ctx, () => beatInfo(deck));
  if (fxReady) unit.attachWorklets();
  deck.insertEffect(unit);
  fxUnits.set(deck, unit);
}
[deckA, deckB].forEach(addFx);

// Duração de 1 tempo (com a velocidade) e quando vem a próxima batida.
function beatInfo(deck) {
  if (!deck.bpm) return null;
  const beatSeconds = 60 / deck.currentBpm;
  if (!deck.grid || !deck.isPlaying) return { beatSeconds, nextBeatTime: null };
  const position = deck.position;
  const next = beatTime(deck.grid, Math.ceil(beatIndexAt(deck.grid, position)));
  return { beatSeconds, nextBeatTime: ctx.currentTime + deck.soundLag + (next - position) / (deck.rate * deck.nudge) };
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
  mixCard.close();
  if (autoDj.enabled) autoDj.stop();
  if (performer.isRunning) performer.cancel();
  if (autoTransition.isRunning) autoTransition.cancel();
  buildUp.cancel();
  for (const unit of fxUnits.values()) unit.off();
  sampler.stopAll();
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

// --- Encaixe, troca de grave, sons e treino ---
const phaseMeter = createPhaseMeter($('.phase-meter'), frontPair);
const bassSwap = new BassSwap(ctx);
bassSwap.onDone = () => { for (const channel of channels) channel.syncFromState(); };
$('#bass-swap').addEventListener('click', () => {
  showMessage(padsLockReason() || bassSwap.swap(...frontPair(), referenceDeck()));
});

const sfx = new Sfx(ctx, master);
// --- Sampler ---
// Em que tempo está a música no ar (0 = começo de frase): os loops seguem isto.
const sampler = new Sampler(ctx, master, () => {
  const deck = referenceDeck();
  if (!deck?.grid) return null;
  return { beat: beatIndexAt(deck.grid, deck.position) - deck.grid.phraseOffset, beatSeconds: deck.grid.period / (deck.rate * deck.nudge) };
});
const samplerPage = createSamplerPage($('.sampler-page'), new SamplerBank(ctx, sampler), { decks: [deckA, deckB], showMessage });

// Virada: repete cada vez mais curto até o próximo começo de frase (build-up.js).
const buildUp = new BuildUp({ ctx, riser: (end) => sfx.riser(end), locked: padsLockReason, onMixer: syncMixer });

const RISER_MIN_SECONDS = 3;
// Quando a subida termina: no próximo começo de frase da música no ar.
function riserEnd() {
  const deck = referenceDeck();
  const now = ctx.currentTime;
  if (!deck?.grid) return now + 4;
  const phrase = nextPhraseStart(deck.grid, deck.position + RISER_MIN_SECONDS * deck.rate, 16);
  return now + (phrase - deck.position) / deck.rate;
}
function cloneDeck(from, to) {
  to.cloneFrom(from);
  to.autoCuesFor = to.waveform;
  deckEntryIds[to.label] = deckEntryIds[from.label];
}
const trick = (action, name) => () => {
  if (padsLockReason()) return padsLockReason();
  const deck = referenceDeck();
  return deck && action(deck) ? `${name} no deck ${deck.label}: solte a outra música!` : `${name}: precisa de uma música tocando.`;
};
const trainer = new Trainer({ deckA, deckB, crossfader, cloneDeck, chord: (codes) => sfx.chord(codes), onMixer: syncMixer, extraPlaying: () => four.extras.some((d) => d.isPlaying), onChange: () => practice.render() });
// Alguém mexeu no mixer por código: os controles vão para o lugar certo.
function syncMixer() {
  for (const channel of channels) channel.syncFromState();
  slider.value = Math.round(crossfader.position * 1000);
}
const practice = setupPracticeViews({ trainer, showMessage, checkInfo: () => ({
  entries: library.entries,
  audioRunning: ctx.state === 'running',
  savedCount: library.savedIds.size,
  online: navigator.onLine,
  limiterOn: true,
  wakeLock: hasWakeLock(),
}) });
createExtrasPage($('.extras-page'), crossfader, {
  riser: () => {
    const end = riserEnd();
    sfx.riser(end);
    return `Subida de ${formatDecimal(end - ctx.currentTime)} s: a pancada cai no começo da frase.`;
  },
  build: () => buildUp.toggle(referenceDeck()),
  impact: () => sfx.impact(),
  sirenOn: () => sfx.startSiren(),
  sirenOff: () => sfx.stopSiren(),
  horn: () => sfx.horn(),
  brake: trick(brake, 'Freio'),
  spinback: trick(spinback, 'Rebobinar'),
  duplicate: () => {
    if (padsLockReason()) return padsLockReason();
    const from = referenceDeck() ?? [deckA, deckB].find((d) => d.isLoaded);
    const to = from === deckA ? deckB : deckA;
    if (!from?.isLoaded || from.isLoading) return 'Duplicar: carregue uma música primeiro.';
    if (to.isPlaying) return `Duplicar: o deck ${to.label} está tocando. Pare ele antes.`;
    cloneDeck(from, to);
    return `A mesma música está no deck ${to.label}, no mesmo ponto: use para repetir o drop ou fazer cortes.`;
  },
  train: () => padsLockReason() || practice.openLessons(),
  fourDecks: toggleFourDecks,
  fourOn: () => four.isOn,
  assist: () => showAssistant(),
  check: () => practice.openCheck(),
}, showMessage);

// --- Assistente: olha o que toca e sugere (assistant*.js) ---
const assistantState = createAssistantState({
  decks: [deckA, deckB],
  library,
  entryOf,
  keyOf: deckCamelot,
  faderOf: sideGain,
  reference: () => referenceInfo(mainReference()),
  referenceDeck: mainReference,
  extrasPlaying: () => four.extras.filter((d) => d.isPlaying).map((d) => d.label).join(' e '),
  audioOn: () => ctx.state === 'running',
  autoOn: () => autoDj.enabled,
  inTransition: () => autoTransition.isRunning || performer.isRunning,
  limitDb: () => limiterReduction(limiter),
  memory: nightMemory,
  taste,
});
// O que cada botão do assistente faz (os mesmos controles da tela).
const assistantActions = {
  library: () => { document.querySelector('.assistant')?.close(); openLibrary(); },
  play: (deck) => { crossfader.setPosition(deck === deckA ? 0 : 1); deck.setVolume(1); deck.play(); syncMixer(); },
  open: (deck) => { crossfader.setPosition(deck === deckA ? 0 : 1); deck.setVolume(1); syncMixer(); return `Deck ${deck.label} aberto.`; },
  sync: (deck) => syncDeck(deck, deck === deckA ? deckB : deckA),
  swap: () => bassSwap.swap(deckA, deckB, mainReference()),
  base: (deck) => stemView.toggle(deck, 'base'),
  eq: (deck) => { deck.strip.setEq('low', 0); syncMixer(); return `Grave do deck ${deck.label} de volta.`; },
  filter: (deck) => { deck.strip.setFilter(0); syncMixer(); return `Filtro do deck ${deck.label} fechado.`; },
  loop: (deck) => { deck.setLoop(loopRange(deck.grid, deck.position, 8)); return `Deck ${deck.label} em loop: escolha a próxima com calma.`; },
  unloop: (deck) => { deck.setLoop(null); return `Deck ${deck.label} saiu do loop.`; },
  transition: () => { autoButton.click(); return $('#message').textContent; },
};
function showAssistant() {
  openAssistant({
    state: assistantState,
    act: ({ id, deck }) => {
      if (id !== 'library' && id !== 'open' && padsLockReason()) return padsLockReason();
      if (id === 'loop' && !decksByLabel[deck].grid) return 'Esta música não tem BPM: não dá para fazer loop.';
      return assistantActions[id](decksByLabel[deck]);
    },
    canLoad: (label) => !autoDj.enabled && !decksByLabel[label].isPlaying && !decksByLabel[label].isLoading,
    load: async (entry, label) => {
      try { await loadIntoDeck(entry, label); return `"${entry.name}" no deck ${label}.`; } catch { return `Não consegui abrir "${entry.name}".`; }
    },
    openLesson: (id) => {
      if (padsLockReason()) { showMessage(padsLockReason()); return; }
      if (home.isOpen) home.close();
      modes.setMode('pro');
      const problem = trainer.start(id);
      if (problem) showMessage(problem);
    },
  });
}

// --- Pré-escuta no fone (CUE) ---
const cueBus = new CueBus(ctx, limiter, [deckA, deckB]);
// Só agora: o CueBus desliga tudo que sai do limitador quando nasce.
limiter.connect(masterSplit);

// --- Gravar o set e histórico (etapa 11) ---
const recorder = new SetRecorder(ctx, limiter); // grava o que a festa ouve
const extrasView = createExtrasView({ recorder, history: playHistory, historyRoot: $('#history'), showMessage });

// Registra no histórico quando a música que o público ouve muda.
function observeHistory() {
  const deck = referenceDeck();
  if (!deck || !deck.isPlaying || !deck.waveform || trainer.active) return;   // treino não é set
  // Entrou por uma transição (do Auto DJ ou do botão)? Quem fez diz qual técnica usou.
  const entry = [performer.lastEntry, autoTransition.lastEntry].find((e) => e?.track === deck.waveform);
  const via = entry?.label ?? (autoDj.enabled ? 'Auto DJ' : 'manual');
  playHistory.observe(deck.waveform, {
    name: deck.name,
    bpm: deck.currentBpm,
    key: deckCamelot(deck) || '',
    energy: entryOf(deck)?.summary?.energy,
    via,
  });
}
// Tocou na mão por 10 s para a pista? Também conta como tocada para o Auto DJ.
const HEARD_SECONDS = 10;
const heard = { track: null, since: 0, done: false };
function rememberHeard() {
  const deck = trainer.active ? null : referenceDeck();
  const track = deck && isOnAir(deck) ? deck.waveform : null;
  if (track !== heard.track) Object.assign(heard, { track, since: ctx.currentTime, done: false });
  if (!track || heard.done || ctx.currentTime - heard.since < HEARD_SECONDS) return;
  heard.done = true;
  const entry = entryOf(deck);
  if (!entry) return;
  library.meta.played(entry.id);
  if (!nightMemory.has(entry)) nightMemory.mark(entry);   // as do Auto DJ ele já marcou
}
const cueView = createCueView(cueBus, [deckA, deckB], $('.mixer'), showMessage);

// --- Só voz / só base (stem-view.js) ---
const stemView = createStemView(voiceMaker, { showMessage, lockReason: padsLockReason });
[deckA, deckB].forEach(stemView.addDeck);

// Liga o C ou o D a tudo que o A e o B já têm (tela, pads, mixer, efeitos, fone).
function attachExtraDeck(deck) {
  allDecks.push(deck);
  addKeylock(deck);
  addFx(deck);
  views.push(createDeckView(deck, deckRoot(deck), showMessage, actionsFor(deck)));
  watchFileInput(deck);
  channels.push(createChannelView(deck, $(`#channel-${deck.label.toLowerCase()}`)));
  padViews.push(...createPadViews(deck));
  meterBars.push(createDeckMeter(deck));
  fxView.addDeck(deck);
  cueBus.addDeck(deck);
  cueView.addDeck(deck);
  stemView.addDeck(deck);
}
function toggleFourDecks() {
  if (padsLockReason()) return 'O Auto DJ e as transições usam só dois decks: espere terminar ou desligue antes.';
  if (trainer.active) return 'Saia do treino antes.';
  const text = four.toggle();
  if (!four.isOn) for (const deck of four.extras) { deckEntryIds[deck.label] = null; fxUnits.get(deck).off(); if (cueBus.isCued(deck)) cueBus.toggleCue(deck); }
  cueView.render();
  fxView.showDecks(four.isOn ? 4 : 2);
  syncMixer();
  return text;
}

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
  if (autoTransition.isRunning || performer.isRunning) {
    (performer.isRunning ? performer : autoTransition).cancel();
    showMessage('Transição cancelada: os dois decks seguem tocando, o crossfader é seu.');
    return;
  }
  four.showMain();   // a transição é sempre entre o A e o B
  const plan = planTransition(deckA, deckB, crossfader.position);
  if (plan.error) {
    showMessage(plan.error);
    return;
  }
  // A outra ainda não toca e as duas têm batida: usa as técnicas do Auto DJ.
  if (!plan.to.isPlaying && plan.from.grid && plan.to.grid) {
    startStyledTransition(plan);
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

// O botão "Transição automática" pensa como o Auto DJ: escolhe a técnica pelo
// BPM, tom e energia das duas, e entra na próxima frase.
const manualHistory = [];
function startStyledTransition(decks) {
  startPlan(makePlan(decks), decks);
}
function startPlan(plan, { from, to, target }) {
  performer.start(plan, from, to, target);
  manualHistory.unshift(plan.style);
  showMessage(`${plan.label}: ${plan.describe}. Por quê: ${plan.reason}.`);
}
function makePlan({ from, to }, extra = {}) {
  const summaries = { from: entryOf(from)?.summary, to: entryOf(to)?.summary };
  const match = summaries.to ? compatibility(referenceInfo(from), summaries.to) : null;
  return alignPlan(planStyled(from, to, summaries.from, summaries.to, ctx.currentTime, {
    immediate: true,
    history: manualHistory,
    keyLabel: match?.keyLabel ?? 'tom ?',
    styleWeight: (id) => taste.styleWeight(id),
    hasVoice: transitionVoices.ready,
    voiceHeard: transitionVoices.heard,
    ...extra,
  }), from, to);
}

// --- Ouvir a troca antes (mix-preview-card.js) ---
const mixCard = createMixPreviewCard({
  ctx, cueBus, voices: transitionVoices,
  musicOn: () => allDecks.some((deck) => deck.isPlaying),
  isMixing: () => autoTransition.isRunning || (performer.isRunning && !performer.isWaiting),
});
const autoMixSession = {
  current() {
    const { preview, current: from, nextDeck: to } = autoDj;
    if (!autoDj.enabled) return { error: 'O Auto DJ está desligado.' };
    if (!preview || autoDj.busy || !to?.isLoaded) return { wait: 'Preparando a próxima música…' };
    if (!transitionVoices.isReady(preview, from, to)) return { wait: 'Separando a voz deste trecho…' };
    return { plan: autoDj.pinPlan(), from, to, target: to === deckB ? 1 : 0 };
  },
  other: () => autoDj.tryOtherStyle(),
  isLate: () => performer.isRunning,
};
function hearMix() {
  if (trainer.active) return 'Saia do treino antes.';
  if (performer.isRunning || autoTransition.isRunning) return 'A troca já está marcada: agora é ouvir ao vivo.';
  if (autoDj.enabled) return mixCard.open(autoMixSession);
  const decks = planTransition(deckA, deckB, crossfader.position);
  if (decks.error) return decks.error;
  if (decks.to.isPlaying) return 'As duas já estão tocando. Ouvir antes serve para a música que ainda não entrou.';
  if (!decks.from.grid || !decks.to.grid) return 'Para ouvir antes, as duas músicas precisam ter o BPM encontrado.';
  return mixCard.open(createProMixSession(decks, { ctx, make: makePlan, start: startPlan }));
}
$('#hear-mix').addEventListener('click', () => showMessage(hearMix()));

// Uma toca e a outra está carregada: já vai separando a voz das duas, com calma,
// para a transição automática poder usar. (O Auto DJ cuida disso sozinho.)
function prepareVoices() {
  if (autoDj.enabled || trainer.active || performer.isRunning || autoTransition.isRunning) return;
  const [from, to] = deckA.isPlaying ? [deckA, deckB] : [deckB, deckA];
  if (from.isPlaying && !to.isPlaying && from.grid && to.grid && !to.isLoading) transitionVoices.prepareBoth(from, to);
}

// --- Tela Visual: só a capa e o nome, sem controles ---
// Mostra o deck que o público está ouvindo (o mesmo do histórico).
let lastVisualDeck = null;
function visualNow() {
  const loaded = allDecks.filter((d) => d.isLoaded && !d.isLoading);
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
const phoneTabs = setupPhoneTabs($('.phone-tabs'), frontPair);

// --- Atualiza a tela a cada quadro ---
let wasRunning = false;
const smallScreen = matchMedia('(max-width: 700px)');

// Você corrigiu o nome na biblioteca? O deck mostra o novo.
function syncName(deck) {
  const entry = entryOf(deck);
  if (entry && !deck.isLoading && deck.file?.name === entry.file.name) deck.name = entry.name;
}

// Correções de grade: guarda as que você acabou de fazer e reaplica as antigas.
function rememberGrid(deck) {
  const id = deckEntryIds[deck.label];
  if (!id || !deck.grid) return;
  if (deck.gridTouched) {
    deck.gridTouched = false;
    gridMemory.save(id, deck.grid);
    const entry = library.find(id);
    if (entry?.summary) entry.summary = { ...entry.summary, bpm: deck.bpm };
  } else if (deck.gridCheckedFor !== deck.waveform) {
    const saved = gridMemory.get(id);
    if (saved) deck.applyGrid(saved);
  }
  deck.gridCheckedFor = deck.waveform;
}

const stageLight = createStageLight($('.stage-light'), frontPair, (deck) => (deck.isPlaying ? deck.volume * sideGain(deck) : 0));
const startRecords = createStartRecords($('#start-overlay'), library);

// --- O que não pode parar se a tela parar ---
const CLOCK_MS = 100;
startClock(CLOCK_MS, () => {
  for (const deck of allDecks) {
    syncName(deck);
    rememberGrid(deck);
    if (!rememberCues(deck, deckEntryIds[deck.label], cueMemory)) showMessage('O aparelho não deixou guardar este cue: ele some ao fechar o app.');
  }
  mashup.tick();   // antes: se você pediu para pular, o show sai da frente
  autoDj.tick();
  prepareVoices();
  observeHistory();
  rememberHeard();
});

function renderLoop() {
  for (const view of views) view.render();
  if (trainer.active) four.showMain();
  // O Auto DJ já tem música tocando? O C e o D saem devagar.
  if (autoDj.enabled && mainReference() && four.release()) showMessage('O Auto DJ usa só o A e o B: os outros decks estão saindo.');
  four.render();
  for (const deck of allDecks) {
    fillAutoCues(deck);
    // Auto DJ/transição contam com a música andando reto: sai do loop.
    if (deck.loop && !four.extras.includes(deck) && padsLockReason()) deck.setLoop(null);
  }
  for (const view of padViews) view.render();
  stemView.render();
  fxView.render();
  phaseMeter.render();
  samplerPage.render();
  if (trainer.active && autoDj.enabled) trainer.leave();
  trainer.tick();
  practice.update();
  extrasView.render();
  for (const render of meterBars) render();
  // O Chrome às vezes informa uma redução "velha" com silêncio: só acende se
  // o som estiver de fato alto (perto do teto) E o limitador agindo.
  const loud = Math.max(...masterMeters.map((meter) => meter.shownDb)) > -3;
  limitLight.classList.toggle('is-on', loud && limiterReduction(limiter) > 0.5);
  for (const deck of allDecks) {
    const trim = settings.autoGain ? autoTrimDb(deck.loudnessDb) : 0;
    if (Math.abs(trim - deck.trimDb) > 0.01) deck.setTrimDb(trim);
  }
  autoDjView.update();
  mashupView.render();
  mixCard.update();
  nowPlaying.render();
  stageLight.render();
  home.render();
  startRecords.render();
  phoneTabs.render();
  autoDjButton.classList.toggle('is-on', autoDj.enabled);
  libraryView.update();
  setView.update();
  const pending = library.pendingCount;
  const libraryLabel = !pending ? 'Biblioteca' : smallScreen.matches ? `Bibl. (${pending})` : `Biblioteca (analisando ${pending})`;
  if (libraryButton.textContent !== libraryLabel) libraryButton.textContent = libraryLabel;

  const running = autoTransition.isRunning || performer.isRunning;
  // Com o Auto DJ ligado, ele é quem mexe no crossfader.
  slider.disabled = running || autoDj.enabled;
  // Durante a transição (e no quadro em que ela termina) o slider segue o crossfader.
  if (running || wasRunning || autoDj.enabled) slider.value = Math.round(crossfader.position * 1000);
  // Durante a transição, EQ e filtro ficam travados (a automação está no controle).
  for (const channel of channels.slice(0, 2)) channel.setAutomated(running);   // só A e B
  // Quando ela termina (ou é cancelada), os sliders vão para o estado final.
  if (wasRunning && !running) for (const channel of channels) channel.syncFromState();
  wasRunning = running;

  const active = performer.isRunning ? performer : autoTransition;
  const waiting = active.isWaiting;
  autoButton.classList.toggle('is-running', running && !waiting);
  autoButton.classList.toggle('is-waiting', waiting);
  if (waiting) {
    autoButton.textContent = `Cancelar (entra em ${formatDecimal(active.secondsToStart)} s)`;
  } else if (running) {
    autoButton.textContent = `Cancelar transição (${Math.ceil(active.secondsLeft)} s)`;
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
window.dj = { analyzers: { deck: deckAnalyzer, library: libraryAnalyzer }, ctx, deckA, deckB, crossfader, autoTransition, library, autoDj, performer, cueBus, fxUnits, limiter, settings, recorder, playHistory, nightMemory, mixCard, trainer, sfx, sampler, taste, bassSwap, buildUp, four, voiceMaker, transitionVoices, mashup };
