// Modo Fácil × Modo Pro.
//
// Fácil: a tela do Auto DJ vira a tela principal (botões grandes, dicas).
// Pro:   a tela completa (dois decks, mixer, efeitos).
// Trocar de modo só troca a TELA: o áudio, os decks e o Auto DJ continuam
// exatamente como estavam. A escolha fica salva no aparelho (localStorage).

const MODE_KEY = 'dj-mode';
const TIPS_KEY = 'dj-tips';

export function createModes({ autoDjRoot, autoDjView }) {
  let mode = read(MODE_KEY);            // null = ainda não escolheu
  let tips = read(TIPS_KEY) !== 'off';  // dicas começam ligadas

  function setMode(next) {
    mode = next;
    save(MODE_KEY, next);
    document.body.dataset.mode = next;
    autoDjRoot.classList.toggle('is-easy', next === 'easy');
    if (next === 'easy') autoDjView.open();
    else autoDjView.close();
  }

  function setTips(on) {
    tips = on;
    save(TIPS_KEY, on ? 'on' : 'off');
  }

  return {
    get mode() { return mode; },
    get tips() { return tips; },
    setMode,
    setTips,
  };
}

// localStorage pode falhar (aba privada, Safari antigo): o app segue sem salvar.
function read(key) {
  try { return localStorage.getItem(key); } catch { return null; }
}

function save(key, value) {
  try { localStorage.setItem(key, value); } catch { /* sem salvar */ }
}
