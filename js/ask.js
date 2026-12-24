// Pergunta rápida por cima da tela: um campo de texto e, se houver, opções prontas.
// Devolve o texto (ou o value da opção tocada), ou null se cancelar.

export function ask({ title, value = '', placeholder = '', options = [], confirm = 'Salvar' }) {
  return new Promise((resolve) => {
    const dialog = document.createElement('dialog');
    dialog.className = 'sheet ask';
    dialog.setAttribute('aria-label', title);
    const form = document.createElement('form');
    form.method = 'dialog';
    const heading = document.createElement('h3');
    heading.textContent = title;
    form.append(heading);
    let answer = null;
    const finish = (result) => { answer = result; dialog.close(); };

    if (options.length) {
      const row = document.createElement('div');
      row.className = 'sheet-chips';
      row.append(...options.map((option) => button(option.label, 'btn-chip', () => finish(option.value))));
      form.append(row);
    }
    const input = document.createElement('input');
    input.className = 'sheet-input';
    input.value = value;
    input.placeholder = placeholder;
    input.maxLength = 80;
    input.setAttribute('aria-label', placeholder || title);
    const save = button(confirm, 'btn-add', null);
    save.type = 'submit';
    const actions = document.createElement('div');
    actions.className = 'sheet-actions';
    actions.append(button('Cancelar', '', () => finish(null)), save);
    form.append(input, actions);
    form.addEventListener('submit', (event) => {
      event.preventDefault();
      if (input.value.trim()) finish(input.value.trim());
      else input.focus();
    });

    dialog.append(form);
    dialog.addEventListener('click', (event) => { if (event.target === dialog) finish(null); });
    dialog.addEventListener('close', () => { dialog.remove(); resolve(answer); });
    document.body.append(dialog);
    dialog.showModal();
    // Com opções prontas, o teclado do iPad não precisa subir sozinho.
    if (options.length) heading.tabIndex = -1, heading.focus();
    else input.select();
  });
}

function button(text, className, onClick) {
  const element = document.createElement('button');
  element.type = 'button';
  element.className = `btn ${className}`;
  element.textContent = text;
  if (onClick) element.addEventListener('click', onClick);
  return element;
}
