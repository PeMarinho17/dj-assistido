// Tela do Auto DJ: simples, para quem nunca discotecou.
// Mostra o que está tocando, o PLANO (quando e como entra a próxima, e as
// dúvidas), as opções de próxima música e três botões grandes.
//
// "helpers" vem do main.js: keyText(deck), entryOf(deck)

import { coverImage, peekCover } from './cover-art.js';
import { formatDecimal, formatSigned, formatTime } from './format.js';
import { LENGTHS } from './auto-dj-plan.js';
import { INTENTS } from './set-brain.js';
import { STYLE_IDS, STYLES } from './transition-styles.js';

const OPTIONS_SHOWN = 4;

export function createAutoDjView(autoDj, root, helpers) {
  const $ = (selector) => root.querySelector(selector);
  const stateTag = $('.autodj-state');
  const title = $('.autodj-title');
  const meta = $('.autodj-meta');
  let nowCover = $('.autodj-cover');
  let nowCoverShown = null;
  const bar = $('.autodj-progress-bar');
  const mark = $('.autodj-mark');
  const time = $('.autodj-time');
  const planText = $('.autodj-plan');
  const options = $('.autodj-options');
  const empty = $('.autodj-empty');
  const toggleButton = $('.btn-autodj-toggle');
  const skipButton = $('.btn-autodj-skip');
  const holdButton = $('.btn-autodj-hold');
  const styleBar = $('.autodj-techniques');
  const rateBox = $('.autodj-rate');
  const rateText = $('.autodj-rate-text');
  const tip = $('.autodj-tip');
  const addMore = $('.autodj-add-more');
  let lastOptions = '';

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
  const lengthBar = chipRow($('.autodj-lengths'), LENGTHS, (id) => autoDj.setLength(id));

  // Nota da última transição: o Auto DJ aprende com ela (ver taste.js).
  rateBox.addEventListener('click', (e) => {
    const button = e.target.closest('[data-rate]');
    if (button) autoDj.rateLast(button.dataset.rate === 'up');
  });

  toggleButton.addEventListener('click', () => (autoDj.enabled ? autoDj.stop() : autoDj.start()));
  skipButton.addEventListener('click', () => autoDj.skip());
  holdButton.addEventListener('click', () => autoDj.toggleHold());
  $('.autodj-close').addEventListener('click', () => { root.hidden = true; });
  $('.autodj-sos').addEventListener('click', () => helpers.panic());
  $('.autodj-to-pro').addEventListener('click', () => helpers.setMode('pro'));
  options.addEventListener('click', (e) => {
    const row = e.target.closest('[data-id]');
    if (row) { autoDj.choose(row.dataset.id); lastOptions = ''; }
  });

  function open() { root.hidden = false; lastOptions = ''; }
  function close() { root.hidden = true; }

  function update() {
    if (root.hidden) return;
    const t = autoDj.env.performer;
    const mixing = t.isRunning && !t.isWaiting;

    setText(stateTag, autoDj.enabled ? (autoDj.held ? 'Segurando' : 'Ligado') : 'Desligado');
    stateTag.className = `autodj-state ${autoDj.enabled ? 'is-on' : ''} ${autoDj.held ? 'is-held' : ''}`;
    setText(toggleButton, autoDj.enabled ? 'Parar Auto DJ' : 'Iniciar Auto DJ');
    toggleButton.dataset.icon = autoDj.enabled ? 'stop' : 'play';
    toggleButton.classList.toggle('is-on', autoDj.enabled);
    skipButton.disabled = !autoDj.enabled || mixing;
    holdButton.disabled = !autoDj.enabled || mixing;
    setText(holdButton, autoDj.held ? 'Soltar' : 'Segurar');
    holdButton.dataset.icon = autoDj.held ? 'release' : 'hold';
    holdButton.classList.toggle('is-held', autoDj.held);
    empty.hidden = autoDj.readyCount() >= 2 || autoDj.enabled;
    addMore.hidden = !empty.hidden;
    setText(tip, nextStepTip(t, mixing));

    for (const button of styleBar.children) {
      button.classList.toggle('is-active', button.dataset.style === autoDj.styleChoice);
    }
    intentBar.mark(autoDj.intent);
    lengthBar.mark(autoDj.length);
    renderRate(mixing);
    renderNow();
    setText(planText, planDescription(t, mixing));
    renderOptions();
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
      return '1º passo: toque em "Adicionar músicas" e escolha várias de uma vez.';
    }
    if (!autoDj.enabled) return 'Tudo pronto! Toque em "Iniciar Auto DJ": ele escolhe a ordem e faz as transições sozinho.';
    if (autoDj.held) return 'Segurando esta música. Quando quiser a próxima, toque em "Soltar".';
    if (mixing) return 'Transição acontecendo agora: escute como uma música entra na outra. Não precisa fazer nada.';
    if (t.isWaiting) return 'A próxima já está agendada. Escute o risco amarelo chegando na barra.';
    return 'Curtiu? "Segurar" deixa tocar até o fim. Quer trocar já? "Pular". Ou toque numa música da lista para ela ser a próxima.';
  }

  function renderNow() {
    const deck = autoDj.current && autoDj.current.isLoaded ? autoDj.current : null;
    const cover = deck ? peekCover(deck.file) ?? null : null;
    if (cover !== nowCoverShown) {
      nowCoverShown = cover;
      nowCover.replaceWith(coverImage(cover, 'autodj-cover'));
      nowCover = $('.autodj-cover');
    }
    if (!deck) {
      setText(title, '—');
      setText(meta, '');
      setText(time, '');
      bar.style.width = '0%';
      mark.hidden = true;
      return;
    }
    setText(title, deck.name);
    const summary = helpers.entryOf(deck)?.summary;
    const parts = [];
    if (deck.currentBpm) parts.push(`${formatDecimal(deck.currentBpm)} BPM`);
    const key = helpers.keyText(deck);
    if (key) parts.push(key);
    if (summary) parts.push(`energia ${summary.energy}`);
    setText(meta, parts.join(' · '));
    bar.style.width = `${(100 * deck.position) / deck.duration}%`;
    setText(time, `${formatTime(deck.position)} / ${formatTime(deck.duration)}`);
    // Risco amarelo: onde a mistura começa.
    const plan = autoDj.transition?.plan || autoDj.preview;
    mark.hidden = !plan;
    if (plan) mark.style.left = `${(100 * plan.musicStart) / deck.duration}%`;
  }

  function planDescription(t, mixing) {
    if (!autoDj.enabled) {
      return 'Desligado. Toque em Iniciar: o app escolhe a ordem, sincroniza e mistura sozinho, '
        + 'casando o drop da próxima com o fim da mistura. Você pode pular, segurar ou escolher a próxima quando quiser.';
    }
    if (autoDj.endedPending) return 'A música acabou: entrando a próxima…';
    const ours = autoDj.transition;
    if (mixing) return `${ours?.plan.label ?? 'Transição'} com "${ours?.name ?? 'a próxima'}": faltam ${Math.ceil(t.secondsLeft)} s.`;
    if (ours && t.isWaiting) return `Em ${formatTime(t.secondsToStart)} entra "${ours.name}" — ${describe(ours.plan)}${doubts()}`;
    if (autoDj.held) {
      return `Segurando "${autoDj.current?.name ?? ''}". A próxima só entra quando você soltar `
        + '(se a música acabar, a próxima entra direto no drop).';
    }
    const preview = autoDj.preview;
    if (!preview || autoDj.busy) return 'Preparando a próxima música…';
    const seconds = preview.startTime - autoDj.env.ctx.currentTime;
    return `Em ${formatTime(seconds)} entra "${preview.name}" — ${describe(preview)}${doubts()}`;
  }

  // A proposta pede que a IA diga quando NÃO tem certeza.
  function doubts() {
    const decks = [autoDj.current, autoDj.nextDeck].filter(Boolean);
    const unsure = decks.some((d) => d.tempo?.confidenceLabel === 'baixa' || (d.grid && d.grid.phraseConfidence < 0.3));
    return unsure ? ' Atenção: BPM ou frase com pouca certeza: confira de ouvido.' : '';
  }

  function renderOptions() {
    const list = autoDj.enabled ? autoDj.candidates().slice(0, OPTIONS_SHOWN) : [];
    const next = autoDj.nextDeck;
    const loadedId = next && next.isLoaded ? helpers.entryIdOf(next.label) : null;
    const chosenId = autoDj.pinnedId || loadedId;
    const signature = list.map((o) => `${o.entry.id}:${o.match?.label}:${o.entry.cover ? 1 : 0}`).join('|') + `#${chosenId}`;
    if (signature === lastOptions) return;
    lastOptions = signature;

    options.replaceChildren(...list.map(({ entry, match }) => {
      const li = document.createElement('li');
      li.className = 'autodj-option';
      li.dataset.id = entry.id;
      li.classList.toggle('is-chosen', entry.id === chosenId);
      const name = document.createElement('span');
      name.className = 'autodj-option-name';
      name.textContent = entry.name;
      const info = document.createElement('span');
      info.className = 'autodj-option-info';
      const s = entry.summary;
      const chosen = entry.id === chosenId;
      info.textContent = `${s.bpm ? formatDecimal(s.bpm) : '?'} BPM · ${s.key?.camelot ?? '?'} · energia ${s.energy}`;
      const why = document.createElement('span');
      why.className = 'autodj-option-why';
      why.textContent = match ? match.reasons.join(' · ') : '';
      const tag = document.createElement('span');
      tag.className = chosen ? 'track-match is-next' : `track-match ${match ? `is-${match.label}` : ''}`;
      tag.textContent = chosen ? 'a seguir' : (match?.label ?? '');
      li.append(coverImage(entry.cover, 'autodj-option-cover'), name, info, why, tag);
      return li;
    }));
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
