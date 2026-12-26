// Mostra os termos (termos.html) dentro do app. Abrir como página pararia a música.
export async function openLegal(say) {
  let content;
  try {
    const page = await (await fetch('termos.html')).text();
    content = new DOMParser().parseFromString(page, 'text/html').querySelector('main');
  } catch { /* sem internet e sem cópia */ }
  if (!content) { say('Não deu para abrir os termos agora. Tente com internet.'); return; }
  const dialog = document.createElement('dialog');
  dialog.className = 'sheet legal-sheet';
  dialog.setAttribute('aria-label', 'Termos e privacidade');
  content.querySelector('.back')?.remove();
  for (const link of content.querySelectorAll('a')) link.target = '_blank';
  const close = document.createElement('button');
  close.type = 'button';
  close.className = 'btn btn-add';
  close.textContent = 'Fechar';
  close.addEventListener('click', () => dialog.close());
  const actions = document.createElement('div');
  actions.className = 'sheet-actions';
  actions.append(close);
  dialog.append(...content.children, actions);
  dialog.addEventListener('click', (event) => { if (event.target === dialog) dialog.close(); });
  dialog.addEventListener('close', () => dialog.remove());
  document.body.append(dialog);
  dialog.showModal();
  dialog.scrollTop = 0;
}
