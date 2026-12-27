// Tela do Auto DJ: simples, para quem nunca discotecou.
// Mostra o que está tocando, o PLANO (quando entra a próxima, por que ela e como
// vai soar), a energia da noite, a fila (queue-view.js) e três botões grandes.
//
// "helpers" vem do main.js: keyText(deck), entryOf(deck)

import { coverImage, peekCover } from './cover-art.js';
import { howItEnters, voiceWords, matchWarning, whyThisSong } from './auto-dj-words.js';
import { formatDecimal, formatSigned, formatTime } from './format.js';
import { LENGTHS } from './auto-dj-plan.js';
import { INTENTS } from './set-brain.js';
import { splitArtist } from './now-playing-view.js';
import { createRunoutNotice } from './runout-notice.js';
import { createQueueView } from './queue-view.js';
import { createSongStrip } from './song-strip.js';
import { createTransitionPicture } from './transition-picture.js';
import { FEELS, STYLE_IDS, STYLES } from './transition-styles.js';

const QUEUE_SHOWN = 6;
const VOICES = [
  { id: 'on', label: 'Ligada', hint: 'uma voz por vez, e transições que misturam a voz de uma com a batida da outra' },
  { id: 'off', label: 'Desligada', hint: 'gasta menos bateria: usa só volume, grave, filtro e efeitos' },
];

export function createAutoDjView(autoDj, root, helpers) {
  const $ = (selector) => root.querySelector(selector);
  const stateTag = $('.autodj-state');
  const title = $('.autodj-title');
  const meta = $('.autodj-meta');
  let nowCover = $('.autodj-cover');
  let nowCoverShown = null;
  const artist = $('.autodj-artist');
  const songBox = $('.autodj-song');
  const strip = createSongStrip($('.song-strip'));
  const mark = $('.autodj-mark');
  let markCover = $('.autodj-mark-cover');
  let markCoverShown = null;
  const position = $('.autodj-pos');
  const left = $('.autodj-left');
  const whyText = $('.autodj-why');
  const planText = $('.autodj-plan');
  const reason = $('.autodj-reason');
  const warning = $('.autodj-warning');
  const picture = createTransitionPicture($('.mix-picture'));
  const energy = $('.autodj-energy');
  const queueView = createQueueView(autoDj, $('.autodj-options'));
  const queueNote = $('.autodj-queue-note');
  const runout = createRunoutNotice(autoDj, $('.autodj-runout'));
  const empty = $('.autodj-empty');
  const toggleButton = $('.btn-autodj-toggle');
  const skipButton = $('.btn-autodj-skip');
  const holdButton = $('.btn-autodj-hold');
  const styleBar = $('.autodj-techniques');
  const rateBox = $('.autodj-rate');
  const rateText = $('.autodj-rate-text');
  const tip = $('.autodj-tip');
  const addMore = $('.autodj-add-more');
  const sideLabel = $('.autodj-side .autodj-label');
  let shownEnergy = '';

  // Técnica: Automático (o Auto DJ escolhe pelo contexto) ou uma fixa.
  for (const id of ['auto', ...STYLE_IDS]) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'btn btn-chip';
    button.dataset.style = id;
    button.textContent = id === 'auto' ? 'Automático' : STYLES[id].label;
    if (id === 'auto') button.dataset.icon = 'sparkle';
    styleBar.append(button);
  }
  styleBar.addEventListener('click', (e) => {
    const button = e.target.closest('[data-style]');
    if (button) autoDj.setStyle(button.dataset.style);
  });

  const intentBar = chipRow($('.autodj-intents'), INTENTS, (id) => autoDj.setIntent(id));
  const feelBar = chipRow($('.autodj-feels'), FEELS, (id) => autoDj.setFeel(id));
  const lengthBar = chipRow($('.autodj-lengths'), LENGTHS, (id) => autoDj.setLength(id));

  const voicesBar = chipRow($('.autodj-voices'), VOICES, (id) => autoDj.setVoices(id === 'on'));

  // Nota da última transição: o Auto DJ aprende com ela (ver taste.js).
  rateBox.addEventListener('click', (e) => {
    const button = e.target.closest('[data-rate]');
    if (button) autoDj.rateLast(button.dataset.rate === 'up');
  });

  toggleButton.addEventListener('click', () => (autoDj.enabled ? autoDj.stop() : autoDj.start()));
  skipButton.addEventListener('click', () => autoDj.skip());
  holdButton.addEventListener('click', () => autoDj.toggleHold());
  $('.autodj-close').addEventListener('click', () => { root.hidden = true; });
  $('.autodj-demo').addEventListener('click', () => helpers.demo());
  $('.autodj-hear').addEventListener('click', () => helpers.hearMix());
  $('.autodj-sos').addEventListener('click', () => helpers.panic());
  $('.autodj-to-pro').addEventListener('click', () => helpers.setMode('pro'));
  $('.autodj-library').addEventListener('click', () => helpers.openLibrary());

  function open() { root.hidden = false; }
  function close() { root.hidden = true; }

  function update() {
    if (root.hidden) return;
    const t = autoDj.env.performer;
    const mixing = autoDj.isMixing;

    root.classList.toggle('is-running', autoDj.enabled);
    setText(stateTag, autoDj.enabled ? (autoDj.held ? 'Segurando' : 'Ligado') : 'Desligado');
    stateTag.className = `autodj-state ${autoDj.enabled ? 'is-on' : ''} ${autoDj.held ? 'is-held' : ''}`;
    setText(toggleButton, autoDj.enabled ? 'Parar' : 'Iniciar Auto DJ');
    toggleButton.dataset.icon = autoDj.enabled ? 'stop' : 'play';
    toggleButton.classList.toggle('is-on', autoDj.enabled);
    skipButton.disabled = !autoDj.enabled || mixing;
    holdButton.disabled = !autoDj.enabled || mixing;
    setText(holdButton, autoDj.held ? 'Soltar' : 'Segurar');
    holdButton.dataset.icon = autoDj.held ? 'release' : 'hold';
    holdButton.classList.toggle('is-held', autoDj.held);
    empty.hidden = autoDj.readyCount() >= 2 || autoDj.enabled;
    addMore.parentElement.hidden = !empty.hidden;
    root.classList.toggle('is-empty', !empty.hidden);
    // Depois da primeira transição a pessoa já entendeu: a dica sai da frente.
    tip.hidden = !empty.hidden ? !autoDj.env.library.pendingCount : autoDj.enabled && Boolean(autoDj.lastDone) && !autoDj.held;
    setText(tip, nextStepTip(t, mixing));

    for (const button of styleBar.children) {
      button.classList.toggle('is-active', button.dataset.style === autoDj.styleChoice);
    }
    intentBar.mark(autoDj.intent);
    feelBar.mark(autoDj.feel);
    lengthBar.mark(autoDj.length);
    voicesBar.mark(autoDj.env.voices.enabled ? 'on' : 'off');
    renderRate(mixing);
    renderNow();
    const plan = planDescription(t, mixing);
    setText(planText, plan.title);
    setText(reason, plan.reason ?? '');
    setText(warning, plan.warning ?? '');
    warning.hidden = !plan.warning;
    setText(whyText, plan.why ?? '');
    whyText.hidden = !plan.why;
    $('.autodj-hear').hidden = !autoDj.enabled || !autoDj.preview;
    renderPicture(plan.plan, mixing);
    renderEnergy();
    renderQueue(mixing);
  }

  function renderRate(mixing) {
    const done = autoDj.lastDone;
    rateBox.hidden = !autoDj.enabled || !done || mixing;
    if (rateBox.hidden) return;
    rateBox.classList.toggle('is-rated', done.rated);
    setText(rateText, done.rated ? 'Anotado! O Auto DJ vai levar isso em conta.'
      : `Curtiu a passagem para "${done.name}"? (${done.label})`);
  }

  // Dica do próximo passo (pensada para quem nunca discotecou).
  function nextStepTip(t, mixing) {
    const pending = autoDj.env.library.pendingCount;
    if (!autoDj.enabled && autoDj.readyCount() < 2) {
      if (pending) return `Analisando ${pending} música(s): BPM, tom e energia. Leva alguns segundos cada.`;
      return '';
    }
    if (!autoDj.enabled) return 'Toque em "Iniciar Auto DJ": ele escolhe a ordem e faz as transições sozinho.';
    if (autoDj.held) return 'Segurando esta música. Quando quiser a próxima, toque em "Soltar".';
    if (mixing) return 'Transição acontecendo agora: escute como uma música entra na outra. Não precisa fazer nada.';
    if (t.isWaiting) return 'A próxima já está agendada. Ela entra quando a música chegar na capinha amarela.';
    return 'Curtiu? "Segurar" deixa tocar até o fim. Quer trocar já? "Pular".';
  }

  function renderNow() {
    const deck = autoDj.current && autoDj.current.isLoaded ? autoDj.current : null;
    const cover = deck ? peekCover(deck.file) ?? null : null;
    if (cover !== nowCoverShown) {
      nowCoverShown = cover;
      nowCover.replaceWith(coverImage(cover, 'autodj-cover'));
      nowCover = $('.autodj-cover');
    }
    songBox.hidden = !deck;
    if (!deck) {
      setText(title, autoDj.readyCount() >= 2 ? 'Tudo pronto' : 'Escolha as músicas');
      setText(artist, '');
      setText(meta, '');
      return;
    }
    const { artist: who, title: what } = splitArtist(deck.name);
    setText(title, what);
    setText(artist, who);
    const summary = helpers.entryOf(deck)?.summary;
    const parts = [];
    if (deck.currentBpm) parts.push(`${formatDecimal(deck.currentBpm)} BPM`);
    const key = helpers.keyText(deck);
    if (key) parts.push(key);
    if (summary) parts.push(`energia ${summary.energy} de 10`);
    setText(meta, parts.join(', '));
    strip.render(deck);
    setText(position, formatTime(deck.position));
    setText(left, `−${formatTime(deck.duration - deck.position)}`);
    // Risco amarelo com a capa da próxima: onde a mistura começa.
    const plan = autoDj.transition?.plan || autoDj.preview;
    mark.hidden = !plan;
    if (!plan) return;
    mark.style.left = `${(100 * plan.musicStart) / deck.duration}%`;
    const nextFile = autoDj.nextDeck?.isLoaded ? autoDj.nextDeck.file : null;
    const next = nextFile ? peekCover(nextFile) ?? null : null;
    if (next !== markCoverShown) {
      markCoverShown = next;
      markCover.replaceWith(coverImage(next, 'autodj-mark-cover'));
      markCover = $('.autodj-mark-cover');
    }
  }

  // { title: o que vai acontecer, em uma linha; why: a explicação completa }
  function planDescription(t, mixing) {
    if (!autoDj.enabled) return { title: '' };
    if (autoDj.endedPending) return { title: autoDj.upcoming().length ? 'A música acabou: entrando a próxima…' : 'Acabaram as músicas novas' };
    if (!autoDj.transition && !autoDj.upcoming().length) return { title: 'Esta é a última música nova' };
    const ours = autoDj.transition;
    if (mixing) return { title: `Misturando com ${ours?.name ?? 'a próxima'}: faltam ${Math.ceil(t.secondsLeft)} s`, ...(ours && { ...details(ours.plan), warning: '' }) };
    if (ours && t.isWaiting) return { title: `${ours.name} entra em ${formatTime(t.secondsToStart)}`, ...details(ours.plan) };
    if (autoDj.held) {
      return { title: 'Segurando esta música', reason: 'A próxima só entra quando você soltar. Se esta acabar, a próxima entra direto no drop.' };
    }
    const preview = autoDj.preview;
    if (!preview || autoDj.busy) return { title: 'Preparando a próxima música…' };
    const seconds = preview.startTime - autoDj.env.ctx.currentTime;
    return { title: `${preview.name} entra em ${formatTime(seconds)}`, ...details(preview) };
  }

  // O plano em palavras simples (reason, warning) e a versão técnica (why).
  function details(plan) {
    const match = plan.report?.match;
    const decks = [autoDj.current, autoDj.nextDeck].filter(Boolean);
    const unsure = decks.some((d) => d.tempo?.confidenceLabel === 'baixa' || (d.grid && d.grid.phraseConfidence < 0.3));
    return {
      plan,
      reason: `${whyThisSong(match, Boolean(autoDj.chosenId))} ${howItEnters(plan)} ${voiceWords(plan)}`.trim(),
      warning: matchWarning(match, unsure, plan.tune),
      why: describe(plan),
    };
  }

  function renderPicture(plan, mixing) {
    const color = (deck) => (deck?.label === 'B' ? '#ff6a4d' : '#46b4ff');
    const progress = plan && mixing ? (autoDj.env.ctx.currentTime - plan.startTime) / plan.duration : null;
    picture.render(plan ?? null, { from: color(autoDj.current), to: color(autoDj.nextDeck) }, progress);
  }

  // A noite em barrinhas: as que tocaram, a de agora e as que vêm.
  function renderEnergy() {
    const past = autoDj.enabled ? autoDj.energies : [];
    const next = autoDj.upcoming(QUEUE_SHOWN).map((o) => o.entry.summary.energy);
    const key = `${past}#${next}`;
    if (key === shownEnergy) return;
    shownEnergy = key;
    energy.replaceChildren(...[...past, ...next].map((value, i) => {
      const bar = document.createElement('span');
      bar.className = i < past.length - 1 ? 'is-past' : i === past.length - 1 ? 'is-now' : 'is-next';
      bar.style.height = `${value * 10}%`;
      return bar;
    }));
    energy.setAttribute('aria-label', `Energia de 1 a 10. ${past.length ? `Agora: ${past.at(-1)}. ` : ''}A seguir: ${next.join(', ')}`);
  }

  function renderQueue(mixing) {
    const list = autoDj.upcoming(QUEUE_SHOWN);
    setText(sideLabel, autoDj.enabled ? 'A seguir' : 'O set vai começar assim');
    runout.render(list.length, !empty.hidden);
    setText(queueNote, !list.length || !empty.hidden || list.length < QUEUE_SHOWN ? ''
        : 'Toque numa música para ela ser a próxima. A ordem se ajusta sozinha.');
    queueView.render(mixing);
  }

  return { open, close, update, get isOpen() { return !root.hidden; } };
}

// Ex.: "Eco (echo out): eco na que sai… Por quê: o BPM muda 22%…"
function describe(plan) {
  const speed = Math.abs(plan.toRate - 1) > 0.0005
    ? ` Velocidade ${formatSigned((plan.toRate - 1) * 100, 1, '%')}.`
    : '';
  const others = plan.alternatives.length ? ` (outras boas: ${plan.alternatives.join(', ')})` : '';
  return `${plan.label}: ${plan.describe}.${speed} Por quê: ${plan.reason}${others}.`;
}

// Fileira de opções em que só uma fica marcada.
function chipRow(root, items, onPick) {
  for (const { id, label, hint } of items) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'btn btn-chip';
    button.dataset.id = id;
    button.textContent = label;
    button.title = hint;
    button.addEventListener('click', () => onPick(id));
    root.append(button);
  }
  const mark = (active) => {
    for (const button of root.children) button.classList.toggle('is-active', button.dataset.id === active);
  };
  return { mark };
}

function setText(element, text) {
  if (element.textContent !== text) element.textContent = text;
}
