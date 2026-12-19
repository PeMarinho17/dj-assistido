// Ponto de entrada: monta o grafo de áudio e liga a interface.
//
// Grafo:  Deck A ─┐
//                 ├─ Crossfader (ganho A / ganho B) ─ Master ─ Saída
//         Deck B ─┘

import { createAudioEngine } from './audio-engine.js';
import { setupAudioUnlock } from './audio-unlock.js';
import { Crossfader } from './crossfader.js';
import { makeMultiTouch } from './touch-slider.js';
import { Deck } from './deck.js';
import { createDeckView } from './deck-view.js';
import { createChannelView } from './mixer-view.js';
import { AutoTransition, planTransition } from './auto-transition.js';
import { formatDecimal } from './format.js';
import { planEntry } from './phrase-timing.js';
import { syncDeck } from './sync-deck.js';
import { areInSync } from './tempo-sync.js';

const $ = (selector) => document.querySelector(selector);

const { ctx, master } = createAudioEngine();
const crossfader = new Crossfader(ctx, master);
const deckA = new Deck(ctx, crossfader.inputA, 'A');
const deckB = new Deck(ctx, crossfader.inputB, 'B');
const autoTransition = new AutoTransition(ctx, crossfader);

const messageEl = $('#message');
const showMessage = (text) => { messageEl.textContent = text; };

// Tamanho da frase usado na transição e nas linhas amarelas (16 ou 32 tempos).
let phraseBeats = 16;

// O SYNC de um deck sempre segue o OUTRO deck.
const actionsFor = (deck, other) => ({
  sync: () => syncDeck(deck, other),
  isSynced: () => areInSync(deck.currentBpm, other.currentBpm),
  phraseBeats: () => phraseBeats,
});

const views = [
  createDeckView(deckA, $('#deck-a'), showMessage, actionsFor(deckA, deckB)),
  createDeckView(deckB, $('#deck-b'), showMessage, actionsFor(deckB, deckA)),
];

// --- Desbloqueio do áudio (iOS) ---
const overlay = $('#start-overlay');
const audioStatus = $('#audio-status');
const unlockAudio = setupAudioUnlock(ctx, (state) => {
  const running = state === 'running';
  audioStatus.textContent = running ? 'Som: ativo' : 'Som: pausado — toque na tela';
  audioStatus.classList.toggle('is-running', running);
  // Se o sistema pausar o áudio (ex.: tela bloqueada), a tela de toque volta.
  overlay.classList.toggle('is-hidden', running);
});
$('#start-button').addEventListener('click', unlockAudio);

// --- Canais do mixer (EQ, filtro, volume) ---
const channels = [
  createChannelView(deckA, $('#channel-a')),
  createChannelView(deckB, $('#channel-b')),
];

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
  const timing = planEntry(plan.from, plan.to, phraseBeats, ctx.currentTime);
  const when = timing.onPhrase
    ? `Entra no começo da próxima frase (${phraseBeats} tempos), dura ${formatDecimal(timing.duration)} s.`
    : 'Sem beatgrid: entra agora, em 8 s.';
  showMessage(`Transição ${plan.from.label} → ${plan.to.label}. ${when} ${syncInfo}`);
  autoTransition.start(plan, timing);
});

// --- Atualiza a tela a cada quadro ---
let wasRunning = false;

function renderLoop() {
  for (const view of views) view.render();

  const running = autoTransition.isRunning;
  slider.disabled = running;
  // Durante a transição (e no quadro em que ela termina) o slider segue o crossfader.
  if (running || wasRunning) slider.value = Math.round(crossfader.position * 1000);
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

// Para estudar e depurar: no console do navegador, digite "dj" e veja os objetos.
// Ex.: dj.crossfader.inputA.gain.value mostra o ganho atual do lado A.
window.dj = { ctx, deckA, deckB, crossfader, autoTransition };
