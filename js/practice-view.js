// Telas do treino de batida (barra por cima dos decks) e da checagem da festa.

import { gigCheck } from './gig-check.js';

export function setupPracticeViews({ trainer, showMessage, checkInfo }) {
  const bar = document.querySelector('#trainer');
  const text = bar.querySelector('.trainer-text');
  bar.querySelector('.trainer-check').addEventListener('click', () => trainer.check());
  bar.querySelector('.trainer-new').addEventListener('click', () => trainer.shuffle());
  bar.querySelector('.trainer-exit').addEventListener('click', () => {
    trainer.stop();
    showMessage(trainer.best ? `Treino encerrado. Melhor nota: ${trainer.best}.` : 'Treino encerrado.');
  });

  // Durante o treino, o CSS (body.is-training) esconde BPM, SYNC e medidores.
  function render() {
    bar.hidden = !trainer.active;
    document.body.classList.toggle('is-training', trainer.active);
    if (trainer.active) text.textContent = trainer.message;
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

  return { render, openCheck, startTraining: () => trainer.start() };
}
