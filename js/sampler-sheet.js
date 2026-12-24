// Janela de um botão do sampler: de onde vem o som, nome, jeito de tocar,
// volume e quantos tempos tem o loop. Cada mudança já fica salva.

import { SOUNDS } from './sampler-sounds.js';

const MODES = [
  { id: 'once', label: 'Toca inteiro' },
  { id: 'hold', label: 'Enquanto seguro' },
  { id: 'loop', label: 'Loop' },
];
const BEATS = [1, 2, 4, 8, 16, 32];

// env: { decks, showMessage, onChange }
export function openSamplerSheet(index, bank, env) {
  const dialog = document.createElement('dialog');
  dialog.className = 'sheet sampler-sheet';
  dialog.setAttribute('aria-label', 'Botão do sampler');
  dialog.addEventListener('click', (event) => { if (event.target === dialog) dialog.close(); });
  dialog.addEventListener('close', () => { dialog.remove(); env.onChange(); });
  const body = document.createElement('div');
  dialog.append(body);

  // Trocar o som: enquanto abre o arquivo, os botões esperam.
  async function change(action) {
    dialog.classList.add('is-busy');
    const message = await action();
    if (message) env.showMessage(message);
    dialog.classList.remove('is-busy');
    env.onChange();
    if (dialog.open) draw();
  }

  function draw() {
    const info = bank.infoOf(index);
    const parts = [];
    if (info) {
      const name = document.createElement('input');
      Object.assign(name, { type: 'text', className: 'sheet-input', value: info.name, maxLength: 40 });
      name.setAttribute('aria-label', 'Nome do botão');
      name.addEventListener('change', () => { if (name.value.trim()) bank.update(index, { name: name.value.trim() }); env.onChange(); });
      name.addEventListener('keydown', (event) => { if (event.key === 'Enter') name.blur(); });
      parts.push(name, heading('Como toca'), chips(MODES.map((mode) => chip(mode.label, info.mode === mode.id, () => bank.update(index, { mode: mode.id })))));
      if (info.mode === 'loop') {
        parts.push(
          heading('Tamanho do loop, em tempos'),
          chips([...BEATS.map((beats) => chip(String(beats), info.beats === beats, () => bank.update(index, { beats }))),
            chip('Livre', !info.beats, () => bank.update(index, { beats: null }))]),
          note(info.beats ? 'A velocidade do loop muda para caber na música que está tocando.' : 'Livre: toca na velocidade original, sem seguir a música.'),
        );
      }
      const volume = document.createElement('input');
      Object.assign(volume, { type: 'range', min: '0', max: '100', value: String(Math.round(info.volume * 100)), className: 'fader fader-sm' });
      volume.setAttribute('aria-label', 'Volume do botão');
      volume.addEventListener('input', () => bank.update(index, { volume: volume.value / 100 }));
      parts.push(heading('Volume deste som'), volume);
    }

    const file = document.createElement('label');
    file.className = 'btn';
    file.dataset.icon = 'folder';
    file.textContent = 'Arquivo';
    const input = document.createElement('input');
    Object.assign(input, { type: 'file', accept: 'audio/*,.mp3,.m4a,.aac,.wav,.aif,.aiff,.flac', hidden: true });
    input.addEventListener('change', () => { if (input.files[0]) change(() => bank.putFile(index, input.files[0])); });
    file.append(input);
    parts.push(
      heading(info ? 'Trocar o som' : 'Escolha um som'),
      chips([file, ...env.decks.map((deck) => {
        const grab = button(`Do deck ${deck.label}`, 'copy', () => change(() => bank.grab(index, deck)));
        grab.disabled = !deck.isLoaded || !deck.grid;
        return grab;
      })]),
      note('Do deck: copia o loop ligado ou, sem loop, 8 tempos a partir de agora.'),
      heading('Sons do app'),
      chips(SOUNDS.map((sound) => chip(sound.name, info?.sound === sound.id, () => change(() => bank.putSound(index, sound.id))))),
    );

    const actions = document.createElement('div');
    actions.className = 'sheet-actions';
    if (info) actions.append(button('Esvaziar botão', 'trash', () => { bank.clear(index); dialog.close(); }));
    const done = button('Pronto', '', () => dialog.close());
    done.classList.add('btn-add');
    actions.append(done);
    body.replaceChildren(...parts, actions);
  }

  function chip(text, isOn, onClick) {
    const element = button(text, '', () => { onClick(); env.onChange(); draw(); });
    element.classList.add('btn-chip');
    element.classList.toggle('is-active', isOn);
    element.setAttribute('aria-pressed', String(isOn));
    return element;
  }

  draw();
  document.body.append(dialog);
  dialog.showModal();
  body.tabIndex = -1;
  body.focus({ preventScroll: true });   // o teclado do iPad não sobe sozinho
  dialog.scrollTop = 0;
}

function button(text, icon, onClick) {
  const element = document.createElement('button');
  element.type = 'button';
  element.className = 'btn';
  element.textContent = text;
  if (icon) element.dataset.icon = icon;
  element.addEventListener('click', onClick);
  return element;
}
function chips(children) {
  const element = document.createElement('div');
  element.className = 'sheet-chips';
  element.append(...children);
  return element;
}
const heading = (text) => Object.assign(document.createElement('h3'), { textContent: text });
const note = (text) => Object.assign(document.createElement('p'), { textContent: text, className: 'sampler-note' });
