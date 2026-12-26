// "Mandar opinião": monta uma mensagem com o que a pessoa escreveu e os dados que
// ajudam a consertar (versão, aparelho, erros), e abre o compartilhar do aparelho.
// Quem escolhe para onde vai é ela; nome de música nunca entra.

import { recentErrors } from './error-log.js';

const MOODS = ['Curti muito', 'Legal', 'Não entendi', 'Deu problema'];

// facts: { version, mode, songs, standalone, screen, agent }
export function reportText({ mood, text, facts, errors }) {
  return [
    `DJ Assistido ${facts.version}: ${mood || 'opinião'}`,
    text.trim(),
    '',
    `Aparelho: ${deviceName(facts.agent, facts.touch)}, tela ${facts.screen}${facts.standalone ? ', instalado' : ', no navegador'}`,
    `Modo ${facts.mode === 'easy' ? 'Fácil' : 'Pro'}, ${facts.songs} ${facts.songs === 1 ? 'música' : 'músicas'}`,
    ...(errors.length ? ['Erros guardados:', ...errors.map((line) => `- ${line}`)] : []),
  ].filter((line, i) => line || i === 2).join('\n');
}

// O iPad se apresenta como Mac; o toque entrega.
export function deviceName(agent, touch) {
  const version = agent.match(/(?:Version\/|CriOS\/|Chrome\/|Firefox\/)([\d]+)/)?.[1];
  const system = /iPhone/.test(agent) ? 'iPhone' : /iPad/.test(agent) || (/Macintosh/.test(agent) && touch) ? 'iPad'
    : /Android/.test(agent) ? 'Android' : /Windows/.test(agent) ? 'Windows' : /Macintosh/.test(agent) ? 'Mac' : 'outro';
  const browser = /CriOS|Chrome/.test(agent) ? 'Chrome' : /Firefox|FxiOS/.test(agent) ? 'Firefox' : /Safari/.test(agent) ? 'Safari' : 'navegador';
  return `${system}, ${browser}${version ? ` ${version}` : ''}`;
}

// getFacts() → { version, mode, songs }; say(texto) mostra na barra de mensagens
export function openFeedback(getFacts, say) {
  const facts = {
    ...getFacts(), agent: navigator.userAgent, touch: navigator.maxTouchPoints > 1, screen: `${innerWidth}×${innerHeight}`,
    standalone: navigator.standalone === true || matchMedia('(display-mode: standalone), (display-mode: fullscreen)').matches,
  };
  let mood = '';
  const dialog = document.createElement('dialog');
  dialog.className = 'sheet feedback';
  dialog.setAttribute('aria-label', 'Mandar opinião');
  dialog.innerHTML = `
    <h3 tabindex="-1">O que você achou?</h3>
    <div class="sheet-chips"></div>
    <textarea class="sheet-input feedback-text" rows="4" maxlength="1500" placeholder="O que você estava fazendo? O que esperava? Quanto pagaria por um app assim?" aria-label="Sua opinião"></textarea>
    <details><summary>O que vai junto</summary><pre class="feedback-extra"></pre></details>
    <p class="feedback-note">Você escolhe para quem mandar. Mande para quem te passou o link do app.</p>
    <div class="sheet-actions"><button class="btn feedback-close" type="button">Fechar</button><button class="btn btn-add feedback-send" type="button">Mandar</button></div>`;
  const $ = (selector) => dialog.querySelector(selector);
  const input = $('.feedback-text');
  const build = (text) => reportText({ mood, text, facts, errors: recentErrors() });
  const chips = MOODS.map((label) => {
    const chip = document.createElement('button');
    chip.type = 'button';
    chip.className = 'btn btn-chip';
    chip.textContent = label;
    chip.setAttribute('aria-pressed', 'false');
    chip.addEventListener('click', () => {
      mood = label;
      for (const other of chips) { other.classList.toggle('is-active', other === chip); other.setAttribute('aria-pressed', String(other === chip)); }
    });
    return chip;
  });
  $('.sheet-chips').append(...chips);
  $('.feedback-extra').textContent = build('').split('\n').slice(1).join('\n').trim();
  $('.feedback-close').addEventListener('click', () => dialog.close());
  $('.feedback-send').addEventListener('click', async () => {
    const text = build(input.value);
    try {
      if (navigator.share) await navigator.share({ text });
      else { await navigator.clipboard.writeText(text); say('Mensagem copiada: cole no WhatsApp de quem te passou o app.'); }
      dialog.close();
    } catch (error) {
      if (error.name === 'AbortError') return;   // fechou o compartilhar: continua escrevendo
      input.value = text;                        // sem permissão para copiar: deixa selecionado
      input.select();
      $('.feedback-note').textContent = 'Não deu para abrir o compartilhar. Copie o texto acima e mande.';
    }
  });
  dialog.addEventListener('click', (event) => { if (event.target === dialog) dialog.close(); });
  dialog.addEventListener('close', () => dialog.remove());
  document.body.append(dialog);
  dialog.showModal();
  $('h3').focus();
}
