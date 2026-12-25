// Telas do treino (lista de lições e a barra por cima dos decks) e da checagem da festa.

import { gigCheck } from './gig-check.js';
import { LESSONS } from './lessons.js';

export function setupPracticeViews({ trainer, showMessage, checkInfo }) {
  const bar = document.querySelector('#trainer');
  const $ = (name) => bar.querySelector(`.trainer-${name}`);
  $('check').addEventListener('click', () => trainer.press());
  $('new').addEventListener('click', () => trainer.again());
  $('list').addEventListener('click', openLessons);
  $('exit').addEventListener('click', () => { trainer.stop(); showMessage('Treino encerrado. O mixer voltou como estava.'); });

  // Só quando algo muda de verdade (começou, terminou, saiu).
  function render() {
    const { active, lesson, result, passed } = trainer;
    bar.hidden = !active;
    document.body.classList.toggle('is-training', active);
    document.body.classList.toggle('is-ear', Boolean(active && lesson.ear && !result));   // terminou: pode ver
    if (!active) return;
    $('text').textContent = result ? (passed ? `${lesson.title}: feito!` : `${lesson.title}: quase.`) : lesson.text;
    $('text').classList.toggle('is-passed', passed);
    $('checks').hidden = !result;
    $('checks').replaceChildren(...(result ?? []).map(({ ok, text }) => {
      const li = make('li', ok ? 'is-ok' : 'is-missing', text);
      li.dataset.icon = ok ? 'check' : 'warning';
      return li;
    }));
    $('check').hidden = Boolean(result) || !lesson.button;
    $('check').textContent = lesson.button ?? '';
    drawChoices();
    update();
  }

  // As opções mudam a cada pergunta: só refaz os botões se forem outras.
  let shown = '';
  function drawChoices() {
    const options = trainer.choices;
    if (options.join() === shown) return;
    shown = options.join();
    $('choices').replaceChildren(...options.map((option) => {
      const button = make('button', 'btn', option);
      button.type = 'button';
      button.addEventListener('click', () => { trainer.choose(option); drawChoices(); update(); });
      return button;
    }));
  }

  // A cada quadro: a contagem ("próxima frase em 5").
  function update() {
    if (!trainer.active) return;
    const hint = trainer.result ? '' : trainer.hint;
    if ($('hint').textContent !== hint) $('hint').textContent = hint;
  }

  function openLessons() {
    const dialog = make('dialog', 'sheet lessons');
    dialog.setAttribute('aria-label', 'Treino');
    const list = make('ol', 'lessons-list');
    list.append(...LESSONS.map((lesson, i) => {
      const li = make('li');
      const button = make('button', 'lesson');
      button.type = 'button';
      const text = make('span', 'lesson-text');
      text.append(make('b', '', lesson.title), make('small', '', lesson.about));
      const times = trainer.done[lesson.id];
      button.append(make('span', 'lesson-number', String(i + 1)), text, make('span', times ? 'lesson-done' : '', times ? `feito ${times}×` : ''));
      button.addEventListener('click', () => {
        dialog.close();
        const problem = trainer.start(lesson.id);
        if (problem) showMessage(problem);
      });
      li.append(button);
      return li;
    }));
    const close = make('button', 'btn', 'Fechar');
    close.type = 'button';
    close.addEventListener('click', () => dialog.close());
    const footer = make('div', 'sheet-actions');
    footer.append(close);
    const done = LESSONS.filter((lesson) => trainer.done[lesson.id]).length;
    const title = make('h3', 'lessons-title', 'Treino');
    title.tabIndex = -1;
    dialog.append(title, make('p', 'lessons-about', `Cada lição mede o que você fez e diz o que faltou. Feitas: ${done} de ${LESSONS.length}.`), list, footer);
    dialog.addEventListener('click', (event) => { if (event.target === dialog) dialog.close(); });
    dialog.addEventListener('close', () => dialog.remove());
    document.body.append(dialog);
    dialog.showModal();
    title.focus({ preventScroll: true });
  }

  const panel = document.querySelector('#checkup');
  panel.querySelector('.library-close').addEventListener('click', () => { panel.hidden = true; });
  function openCheck() {
    const items = gigCheck(checkInfo());
    const problems = items.filter((item) => item.ok === false).length;
    panel.querySelector('.library-status').textContent = problems
      ? `${problems} ponto(s) para resolver` : 'Tudo certo com o app';
    panel.querySelector('.checkup-list').replaceChildren(...items.map(({ ok, text: line }) => {
      const li = document.createElement('li');
      li.className = `checkup-item ${ok === true ? 'is-ok' : ok === false ? 'is-problem' : 'is-manual'}`;
      const mark = document.createElement('span');
      mark.className = 'checkup-mark';
      mark.dataset.icon = ok === true ? 'check' : ok === false ? 'warning' : 'hold';
      const span = document.createElement('span');
      span.textContent = line;
      li.append(mark, span);
      return li;
    }));
    panel.hidden = false;
  }

  return { render, update, openCheck, openLessons };
}

function make(tag, className = '', text = '') {
  const element = document.createElement(tag);
  if (className) element.className = className;
  if (text) element.textContent = text;
  return element;
}
