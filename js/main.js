// Ponto de entrada: monta o grafo de áudio e liga a interface.
//
// Grafo:  Deck A ─┐
//                 ├─ Crossfader (ganho A / ganho B) ─ Master ─ Saída
//         Deck B ─┘

import { createAudioEngine } from './audio-engine.js';
import { setupAudioUnlock } from './audio-unlock.js';
import { Crossfader } from './crossfader.js';
import { Deck } from './deck.js';
import { createDeckView } from './deck-view.js';
import { AutoTransition, planTransition, TRANSITION_SECONDS } from './auto-transition.js';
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

// O SYNC de um deck sempre segue o OUTRO deck.
const actionsFor = (deck, other) => ({
  sync: () => syncDeck(deck, other),
  isSynced: () => areInSync(deck.currentBpm, other.currentBpm),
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

// --- Volume por canal ---
for (const [deck, id] of [[deckA, '#volume-a'], [deckB, '#volume-b']]) {
  const fader = $(id);
  fader.addEventListener('input', () => deck.setVolume(fader.value / 100));
}

// --- Crossfader manual ---
const slider = $('#crossfader');
slider.addEventListener('input', () => {
  crossfader.setPosition(slider.value / 1000);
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
  // Antes de entrar, a música nova é sincronizada com a que está tocando.
  const syncInfo = syncDeck(plan.to, plan.from);
  showMessage(`Transição ${plan.from.label} → ${plan.to.label}. ${syncInfo}`);
  autoTransition.start(plan);
});

// --- Atualiza a tela a cada quadro ---
let wasRunning = false;

function renderLoop() {
  for (const view of views) view.render();

  const running = autoTransition.isRunning;
  slider.disabled = running;
  // Durante a transição (e no quadro em que ela termina) o slider segue o crossfader.
  if (running || wasRunning) slider.value = Math.round(crossfader.position * 1000);
  wasRunning = running;

  autoButton.classList.toggle('is-running', running);
  autoButton.textContent = running
    ? `Cancelar transição (${Math.ceil(autoTransition.secondsLeft)} s)`
    : `Transição automática (${TRANSITION_SECONDS} s)`;

  requestAnimationFrame(renderLoop);
}
requestAnimationFrame(renderLoop);

// Para estudar e depurar: no console do navegador, digite "dj" e veja os objetos.
// Ex.: dj.crossfader.inputA.gain.value mostra o ganho atual do lado A.
window.dj = { ctx, deckA, deckB, crossfader, autoTransition };
