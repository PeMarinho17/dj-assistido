// Janela "Ouvir a troca antes": desenho da troca, tocar/parar, outro jeito e
// (no Modo Pro) fazer assim. Quem calcula o som é o mix-preview.js.
//
// session = de onde vem o plano (Auto DJ ou botão do mixer):
//   current() → { plan, from, to, target } | { wait: 'texto' } | { error: 'texto' }
//   other()   → true se trocou o plano
//   accept()  → só no Pro: agenda este plano; devolve um texto se não deu
//   isLate()  → a troca já está agendada ou acontecendo (não dá mais para mudar)

import { formatTime } from './format.js';
import { renderMix } from './mix-preview.js';
import { splitArtist } from './now-playing-view.js';
import { createTransitionPicture } from './transition-picture.js';

const COLORS = { A: '#46b4ff', B: '#ff6a4d' };

// env: { ctx, cueBus, voices, musicOn(), isMixing() }
export function createMixPreviewCard(env) {
  let card = null;

  function open(session) {
    card?.close();
    const first = session.current();
    if (first.error) return first.error;
    card = createCard(session, env, () => { card = null; });
    return '';
  }
  return { open, close: () => card?.close(), update: () => card?.update(), get isOpen() { return card !== null; } };
}

function createCard(session, env, onClose) {
  const { ctx, cueBus } = env;
  const dialog = document.createElement('dialog');
  dialog.className = 'sheet mix-card';
  dialog.setAttribute('aria-label', 'Ouvir a troca antes');
  dialog.innerHTML = `
    <h3 tabindex="-1">Ouvir a troca antes</h3>
    <p class="mix-card-songs"></p>
    <p class="mix-card-plan" role="status"></p>
    <figure class="mix-picture"><div class="mix-picture-stage"><canvas role="img" aria-label="Volume de cada música durante a troca"></canvas><span class="mix-picture-head" hidden></span></div><figcaption>Toque no desenho para ouvir daquele ponto</figcaption></figure>
    <p class="mix-card-how"></p>
    <p class="mix-card-hint"></p>
    <div class="sheet-actions">
      <button class="btn mix-card-close" type="button">Fechar</button>
      <button class="btn mix-card-other" type="button">Outro jeito</button>
      <button class="btn mix-card-listen" type="button"></button>
      <button class="btn btn-add mix-card-accept" type="button">Fazer assim</button>
    </div>`;
  const $ = (name) => dialog.querySelector(`.mix-card-${name}`);
  const picture = createTransitionPicture(dialog.querySelector('.mix-picture'));
  const stage = dialog.querySelector('.mix-picture-stage');
  let shown = null;       // { plan, from, to, target } na tela
  let sound = null;       // { buffer, before } já calculado
  let job = 0;            // muda a cada plano novo: cálculo antigo não vale
  let working = false;
  let wantsToPlay = cueBus.mode !== 'normal' || !env.musicOn();   // no fone já sai tocando
  let note = '';

  const listen = (at = 0) => {
    if (!sound) { wantsToPlay = true; return; }
    cueBus.playPreview(sound.buffer, at);
  };

  async function render(mix) {
    const mine = ++job;
    cueBus.stopPreview();
    sound = null;
    shown = mix;
    working = true;
    try {
      const result = await renderMix(mix, ctx.sampleRate, env.voices);
      if (mine !== job) return;
      sound = result;
      if (wantsToPlay) listen();
      wantsToPlay = false;
    } catch (error) {
      console.warn('Prévia da troca', error);
      if (mine === job) note = 'Não deu para preparar a prévia desta troca.';
    } finally {
      if (mine === job) working = false;
    }
  }

  function update() {
    if (env.isMixing()) { close(); return; }   // começou de verdade: agora é ouvir ao vivo
    const late = session.isLate();
    const mix = late ? shown : session.current();
    if (!mix) { close(); return; }
    if (mix.plan && mix.plan.mixId !== shown?.plan.mixId) {
      if (shown && mix.moved) { wantsToPlay = false; note = 'Passou do ponto. Esta é a mesma ideia, mais para a frente.'; }
      render(mix);
    }
    const plan = shown?.plan;
    const playing = cueBus.previewTime !== null;
    set($('songs'), shown ? `${splitArtist(shown.from.name).title} → ${splitArtist(shown.to.name).title}` : '');
    set($('plan'), mix.wait ?? mix.error ?? `${plan.label}. ${late || !session.accept ? 'Entra' : 'Entraria'} em ${formatTime(Math.max(0, (mix.plan ?? plan).startTime - ctx.currentTime))}`);
    set($('how'), note || (plan ? `${plan.describe[0].toUpperCase()}${plan.describe.slice(1)}.` : ''));
    set($('hint'), cueBus.mode !== 'normal' ? 'Só você ouve, no fone.'
      : env.musicOn() ? 'O fone está desligado: a prévia sai na caixa e a música abaixa enquanto você ouve. Numa festa, ligue o Fone dividido antes (no mixer).' : '');
    const progress = playing && sound ? (cueBus.previewTime - sound.before) / plan.duration : null;
    picture.render(plan ?? null, { from: COLORS[shown?.from.label], to: COLORS[shown?.to.label] }, progress);
    const button = $('listen');
    set(button, playing ? 'Parar' : working ? 'Preparando…' : 'Ouvir');
    button.dataset.icon = playing ? 'stop' : 'headphones';
    button.disabled = !sound;
    $('other').disabled = late || !mix.plan;
    $('accept').hidden = !session.accept;
    $('accept').disabled = late || !mix.plan;
    set($('close'), session.accept ? 'Fechar' : 'Deixar assim');
  }

  function close() {
    if (dialog.open) dialog.close();
  }

  $('close').addEventListener('click', close);
  $('listen').addEventListener('click', () => { if (cueBus.previewTime !== null) cueBus.stopPreview(); else listen(); });
  $('other').addEventListener('click', () => {
    note = '';
    wantsToPlay = wantsToPlay || cueBus.previewTime !== null || cueBus.mode !== 'normal';
    if (!session.other()) note = 'Para estas duas músicas, só este jeito encaixa.';
    update();
  });
  $('accept').addEventListener('click', () => { note = session.accept() ?? ''; if (!note) close(); });
  stage.addEventListener('click', (event) => {
    if (!sound) return;
    const box = stage.getBoundingClientRect();
    listen(sound.before + ((event.clientX - box.left) / box.width) * shown.plan.duration);
  });
  dialog.addEventListener('click', (event) => { if (event.target === dialog) close(); });
  dialog.addEventListener('close', () => {
    job += 1;
    cueBus.stopPreview();
    dialog.remove();
    onClose();
  });
  document.body.append(dialog);
  dialog.showModal();
  dialog.querySelector('h3').focus();
  update();
  return { close, update };
}

function set(element, text) {
  if (element.textContent !== text) element.textContent = text;
}
