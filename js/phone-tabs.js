// iPhone: a tela é pequena demais para Deck A | Mixer | Deck B lado a lado.
// Uma barra embaixo escolhe qual painel aparece (o som não para ao trocar).
// No iPad e no PC a barra fica escondida pelo CSS e tudo aparece junto.

const STORAGE_KEY = 'dj-phone-panel';

// getDecks() → o deck que está na tela em cada lado (com quatro decks, pode ser C ou D).
export function setupPhoneTabs(nav, getDecks) {
  const tabs = [...nav.querySelectorAll('[data-panel]')];
  const sides = ['a', 'b'].map((side) => nav.querySelector(`[data-panel="deck-${side}"]`));
  let saved = 'mixer';
  try { saved = localStorage.getItem(STORAGE_KEY) || 'mixer'; } catch { /* modo privado */ }
  show(saved);

  nav.addEventListener('click', (event) => {
    const tab = event.target.closest('[data-panel]');
    if (tab) show(tab.dataset.panel);
  });

  function show(panel) {
    document.body.dataset.panel = panel;
    for (const tab of tabs) tab.classList.toggle('is-on', tab.dataset.panel === panel);
    try { localStorage.setItem(STORAGE_KEY, panel); } catch { /* sem problema */ }
  }

  // A cada quadro: bolinha "tocando" e o nome da música em cada aba de deck.
  function render() {
    for (const [side, deck] of getDecks().entries()) {
      const tab = sides[side];
      const letter = tab.querySelector('.phone-tab-letter');
      const name = tab.querySelector('.phone-tab-name');
      tab.classList.toggle('is-playing', deck.isPlaying);
      const text = deck.name || `Deck ${deck.label}`;
      if (name.textContent !== text) name.textContent = text;
      if (letter.textContent !== deck.label) { letter.textContent = deck.label; letter.dataset.deck = deck.label; }
    }
  }

  return { show, render };
}
