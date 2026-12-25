// Janela do ASSISTENTE. Abre só quando você pede, não para o som, e se atualiza
// sozinha enquanto está aberta (menos com o dedo encostado: o botão não foge).

import { describe, diagnose, whenToMix } from './assistant.js';
import { QUESTIONS } from './assistant-help.js';
import { matchWords } from './auto-dj-words.js';
import { coverImage } from './cover-art.js';
import { formatDecimal } from './format.js';
import { splitArtist } from './now-playing-view.js';

const REFRESH_MS = 1000;

// env: { state (ver assistant-state.js), act(action) → texto, canLoad(rótulo), load(entry, rótulo), openLesson(id) }
export function openAssistant(env) {
  const dialog = make('dialog', 'sheet assistant');
  dialog.setAttribute('aria-label', 'Assistente');
  const [now, todo, ideas, said] = [make('div', 'assistant-now'), make('ol', 'assistant-todo'), make('div'), make('p', 'assistant-said')];
  said.setAttribute('role', 'status');
  let touching = false;
  let shownIdeas = '';

  function draw() {
    const state = env.state.read();
    now.replaceChildren(...describe(state).map((text) => make('p', '', text)));
    const items = diagnose(state);
    const mix = state.mix && !state.auto && !state.transition && !state.decks[state.onAir === 'A' ? 'B' : 'A'].playing ? whenToMix(state.mix) : '';
    if (mix) items.push({ text: mix, action: { id: 'transition', label: 'Transição automática' } });
    if (!items.length) items.push({ text: 'Tudo certo por aqui. Prepare a próxima com calma.', fine: true });
    todo.replaceChildren(...items.map(todoRow));
    drawIdeas(state);
  }

  function todoRow({ text, action, urgent, fine }) {
    const li = make('li', `assistant-item${urgent ? ' is-urgent' : ''}`);
    li.dataset.icon = urgent ? 'warning' : fine ? 'check' : 'bulb';
    li.append(make('span', 'assistant-text', text));
    if (action) li.append(button(action.label, 'btn assistant-act', () => run(() => env.act(action))));
    return li;
  }

  async function run(action) {
    said.textContent = (await action()) || '';
    if (dialog.open) draw();
  }

  // As sugestões só se redesenham quando mudam: têm capa e botões.
  function drawIdeas(state) {
    const options = state.auto ? [] : env.state.ideas();
    const label = ['A', 'B'].find((l) => l !== state.onAir && env.canLoad(l));
    const signature = [label, ...options.map((o) => `${o.entry.id}${o.entry.name}`)].join('|');
    if (signature === shownIdeas) return;
    shownIdeas = signature;
    ideas.replaceChildren();
    if (!options.length) return;
    const list = make('ol', 'fix-list');
    list.append(...options.map(({ entry, match }) => {
      const li = make('li', 'assistant-song');
      const text = make('span', 'fix-text');
      const bpm = entry.summary.bpm && `${formatDecimal(entry.summary.bpm, 0)} BPM`;
      text.append(make('b', '', splitArtist(entry.name).title), make('small', '', [bpm, match ? matchWords(match) : `energia ${entry.summary.energy} de 10`].filter(Boolean).join(', ')));
      li.append(coverImage(entry.cover, 'track-cover'), text);
      if (label) li.append(button(`Pôr no ${label}`, 'btn assistant-act', () => run(() => env.load(entry, label))));
      return li;
    }));
    ideas.append(make('h3', '', ideasTitle(state, options)), list);
  }

  const help = make('div', 'assistant-help');
  help.append(...QUESTIONS.map(({ ask, answer, lesson }) => {
    const item = make('details');
    item.append(make('summary', '', ask), make('p', '', answer));
    if (lesson) item.append(button('Treinar isso', 'btn assistant-act', () => { dialog.close(); env.openLesson(lesson); }));
    return item;
  }));

  const close = button('Fechar', 'btn', () => dialog.close());
  const footer = make('div', 'sheet-actions');
  footer.append(close);
  const title = make('h3', 'assistant-title', 'Assistente');
  title.tabIndex = -1;
  dialog.append(title, now, todo, said, ideas, make('h3', '', 'Perguntas de quem está começando'), help, footer);

  dialog.addEventListener('pointerdown', () => { touching = true; });
  for (const type of ['pointerup', 'pointercancel']) dialog.addEventListener(type, () => { setTimeout(() => { touching = false; }, 400); });
  dialog.addEventListener('click', (event) => { if (event.target === dialog) dialog.close(); });
  const timer = setInterval(() => { if (!touching) draw(); }, REFRESH_MS);
  dialog.addEventListener('close', () => { clearInterval(timer); dialog.remove(); });
  draw();
  document.body.append(dialog);
  dialog.showModal();
  title.focus({ preventScroll: true });
}

// Só diz que combina se combina mesmo.
function ideasTitle(state, options) {
  if (!state.onAir) return 'Boas para começar';
  const fits = options[0].match && options[0].match.label !== 'arriscada' && options[0].match.canMix;
  return fits ? 'Combinam com a que está tocando' : 'Nenhuma combina bem: estas são as mais próximas';
}

function button(text, className, onClick) {
  const element = make('button', className, text);
  element.type = 'button';
  element.addEventListener('click', onClick);
  return element;
}
function make(tag, className = '', text = '') {
  const element = document.createElement(tag);
  if (className) element.className = className;
  if (text) element.textContent = text;
  return element;
}
