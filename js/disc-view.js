// Aba DISCO dos pads: meio disco de vinil para arranhar com o dedo.
//   disco    girar para a direita anda para a frente, para a esquerda volta
//   REVERSO  toca ao contrário enquanto você segura
//   CORTA    fecha o som enquanto você segura (o corte do crossfader com um dedo)
// O disco dá uma volta a cada 1,8 s de música (33 rotações por minuto), e o dedo
// anda junto com ele: o que você vê girar é o que você ouve.

import { peekCover } from './cover-art.js';

const TURN_SECONDS = 1.8;
const CENTER_BELOW = 0.25;     // o centro fica abaixo da borda (parte da altura)
const MIN_RADIUS_PX = 45;      // perto do centro, um toque mínimo daria meia volta

// Ângulo (radianos, horário = positivo) entre dois pontos do dedo, visto do centro.
export function turnBetween(center, from, to) {
  const rx = from.x - center.x;
  const ry = from.y - center.y;
  const radius = Math.max(MIN_RADIUS_PX, Math.hypot(rx, ry));
  const length = Math.hypot(rx, ry) || 1;
  // Só conta o movimento no sentido do giro.
  return ((to.y - from.y) * rx - (to.x - from.x) * ry) / length / radius;
}

export function createDiscView(deck, showMessage, locked) {
  const root = document.createElement('div');
  root.className = 'disc-area';
  const reverse = holdButton('REVERSO', 'Tocar ao contrário enquanto segura');
  const cut = holdButton('CORTA', 'Fechar o som enquanto segura');
  const surface = document.createElement('div');
  surface.className = 'disc-surface';
  surface.setAttribute('role', 'group');
  surface.setAttribute('aria-label', `Disco do deck ${deck.label}: arraste para arranhar`);
  const disc = document.createElement('div');
  disc.className = 'disc';
  const label = document.createElement('div');
  label.className = 'disc-label';
  disc.append(label);
  surface.append(disc);
  root.append(reverse, surface, cut);

  let pointer = null;
  let last = null;
  let shownCover;

  function grab() {
    if (locked()) { showMessage(locked()); return false; }
    if (!deck.scratch) { showMessage('O disco não funciona neste navegador (precisa de AudioWorklet).'); return false; }
    if (!deck.isLoaded) { showMessage(`Carregue uma música no deck ${deck.label} primeiro.`); return false; }
    return deck.scratch.grab();
  }

  surface.addEventListener('pointerdown', (event) => {
    if (pointer !== null || !grab()) return;
    pointer = event.pointerId;
    capture(surface, event);
    last = { x: event.clientX, y: event.clientY, time: event.timeStamp };
    surface.classList.add('is-held');
  });
  surface.addEventListener('pointermove', (event) => {
    if (event.pointerId !== pointer) return;
    const box = surface.getBoundingClientRect();
    const center = { x: box.left + box.width / 2, y: box.bottom + box.height * CENTER_BELOW };
    const now = { x: event.clientX, y: event.clientY, time: event.timeStamp };
    deck.scratch.move((turnBetween(center, last, now) / (2 * Math.PI)) * TURN_SECONDS, (now.time - last.time) / 1000);
    last = now;
  });
  const letGo = (event) => {
    if (event.pointerId !== pointer) return;
    pointer = null;
    surface.classList.remove('is-held');
    deck.scratch?.release();
  };

  let reversing = false;
  reverse.addEventListener('pointerdown', (event) => {
    if (!deck.isPlaying && !locked()) { showMessage('REVERSO: precisa da música tocando.'); return; }
    if (!grab()) return;
    capture(reverse, event);
    reversing = true;
    reverse.classList.add('is-on');
    deck.scratch.spin(-1);
  });
  const endReverse = () => {
    if (!reversing) return;
    reversing = false;
    reverse.classList.remove('is-on');
    deck.scratch.release();
  };

  cut.addEventListener('pointerdown', (event) => {
    if (locked()) { showMessage(locked()); return; }
    capture(cut, event);
    cut.classList.add('is-on');
    deck.setCut(true);
  });
  const endCut = () => { if (cut.classList.contains('is-on')) { cut.classList.remove('is-on'); deck.setCut(false); } };

  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) {
    surface.addEventListener(type, letGo);
    reverse.addEventListener(type, endReverse);
    cut.addEventListener(type, endCut);
  }
  for (const element of [surface, reverse, cut]) {
    element.addEventListener('contextmenu', (event) => event.preventDefault());
    element.addEventListener('touchstart', (event) => event.preventDefault(), { passive: false });   // sem lupa nem rolagem
  }

  // O Auto DJ assumiu com a mão no disco? Solta tudo.
  function letGoIfLocked() {
    if (!locked()) return;
    if (pointer !== null) letGo({ pointerId: pointer });
    endReverse();
    endCut();
  }

  function render() {
    letGoIfLocked();
    if (root.hidden) return;
    disc.style.transform = `rotate(${(((deck.position % TURN_SECONDS) / TURN_SECONDS) * 360).toFixed(2)}deg)`;
    const cover = deck.isLoaded ? peekCover(deck.file)?.thumb ?? null : null;
    if (cover === shownCover) return;
    shownCover = cover;
    label.style.backgroundImage = cover ? `url("${cover}")` : '';
  }

  return { root, render };
}

function holdButton(text, label) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'btn pad disc-hold';
  button.textContent = text;
  button.setAttribute('aria-label', label);
  return button;
}

function capture(element, event) {
  try { element.setPointerCapture(event.pointerId); } catch { /* o dedo já saiu */ }
}
