// iPhone: a tela é pequena demais para Deck A | Mixer | Deck B lado a lado.
// Uma barra embaixo escolhe qual painel aparece (o som não para ao trocar).
// No iPad e no PC a barra fica escondida pelo CSS e tudo aparece junto.

const STORAGE_KEY = 'dj-phone-panel';

export function setupPhoneTabs(nav, decks) {
  const tabs = [...nav.querySelectorAll('[data-panel]')];
  const names = new Map(decks.map((deck) => [deck, nav.querySelector(`[data-panel="deck-${deck.label.toLowerCase()}"] .phone-tab-name`)]));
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
    for (const deck of decks) {
      const tab = names.get(deck).closest('.phone-tab');
      tab.classList.toggle('is-playing', deck.isPlaying);
      const text = deck.name || `Deck ${deck.label}`;
      if (names.get(deck).textContent !== text) names.get(deck).textContent = text;
    }
  }

  return { show, render };
}
