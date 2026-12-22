// O pouco de código que as peças do visual novo precisam (css/ui.css).

import { makeMultiTouch } from './touch-slider.js';

// Veste um <input type="range"> com o desenho novo. O resto do app não percebe:
// continua lendo e escrevendo input.value e ouvindo "input".
//   center: o preenchimento sai do meio (EQ, filtro, velocidade)
//   look: 'bar' (deitado), 'fader' (em pé) ou 'knob' (giratório, arrasta em pé)
const KNOB_TRAVEL = 160;   // px do mínimo ao máximo: o botão é pequeno, o gesto não

export function dressSlider(input, { center = false, look = 'bar' } = {}) {
  const box = document.createElement('span');
  box.className = `ui-slider${center ? ' is-center' : ''}${look === 'bar' ? '' : ` is-${look}`}`;
  box.innerHTML = '<i class="track"></i><i class="fill"></i><i class="thumb"></i><i class="cap"></i>';
  input.replaceWith(box);
  box.append(input);
  box.style.setProperty('--from', center ? 0.5 : 0);
  if (look === 'knob') input.dataset.travel = KNOB_TRAVEL;
  if (look !== 'bar') {
    input.dataset.vertical = '';                       // o touch-slider.js segue o dedo em pé
    input.setAttribute('aria-orientation', 'vertical');
  }

  const paint = () => {
    const min = Number(input.min || 0);
    const max = Number(input.max || 100);
    box.style.setProperty('--value', (native.get.call(input) - min) / (max - min));
  };
  // O app também muda o valor sozinho (Auto DJ, botões): redesenha nessa hora.
  const native = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value');
  Object.defineProperty(input, 'value', {
    configurable: true,
    get() { return native.get.call(input); },
    set(value) {
      if (String(value) === native.get.call(input)) return;
      native.set.call(input, value);
      paint();
    },
  });
  input.addEventListener('input', paint);
  makeMultiTouch(input);
  paint();
  return box;
}

// Abas: leva a peça clara até a escolhida. onChange(valor do data-value).
export function dressTabs(root, onChange = () => {}) {
  const buttons = [...root.querySelectorAll('button')];
  root.style.setProperty('--count', buttons.length);
  const choose = (button) => {
    root.style.setProperty('--index', buttons.indexOf(button));
    for (const b of buttons) b.setAttribute('aria-pressed', String(b === button));
  };
  for (const button of buttons) {
    button.addEventListener('click', () => { choose(button); onChange(button.dataset.value); });
  }
  choose(buttons.find((b) => b.getAttribute('aria-pressed') === 'true') ?? buttons[0]);
}
