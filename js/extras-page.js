// Aba EXTRAS do mixer: sons de festa, truques de toca-discos, duplicar deck, quatro decks,
// curva do crossfader, assistente, treino e checagem da festa.

import { CURVES } from './crossfader.js';

// actions: { build, riser, impact, sirenOn, sirenOff, horn, brake, spinback, duplicate, fourDecks, fourOn, assist, train, check }
// (as que devolvem texto mostram esse texto na linha de mensagem)
export function createExtrasPage(root, crossfader, actions, showMessage) {
  const say = (text) => { if (text) showMessage(text); };

  const siren = button('Sirene', 'siren');
  siren.addEventListener('pointerdown', (e) => { siren.setPointerCapture(e.pointerId); siren.classList.add('is-on'); actions.sirenOn(); });
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) {
    siren.addEventListener(type, () => { siren.classList.remove('is-on'); actions.sirenOff(); });
  }
  siren.addEventListener('contextmenu', (e) => e.preventDefault());

  const curves = CURVES.map(({ id, label }) => {
    const b = button(label);
    b.classList.add('fx-choice');
    b.addEventListener('click', () => { crossfader.setCurve(id); mark(); });
    return { id, b };
  });
  function mark() { for (const { id, b } of curves) b.classList.toggle('is-on', crossfader.curve === id); }
  mark();

  // Liga e desliga os decks C e D (four-decks.js).
  const four = tap('4 decks', 'vinyl', () => { const text = actions.fourDecks(); four.classList.toggle('is-on', actions.fourOn()); return text; });

  root.append(
    group('Sons de festa', [tap('Virada', '', actions.build), tap('Subida', 'rise', actions.riser), tap('Impacto', 'impact', actions.impact), siren, tap('Buzina', 'horn', actions.horn)], 5),
    group('Toca-discos', [tap('Freio', 'brake', actions.brake), tap('Rebobinar', 'rewind', actions.spinback), tap('Duplicar', 'copy', actions.duplicate), four], 4),
    group('Curva do crossfader', curves.map((c) => c.b), 3),
    group('Aprender e preparar', [tap('Assistente', 'bulb', actions.assist), tap('Treino', 'ear', actions.train), tap('Checar a festa', 'check', actions.check)], 3),
  );

  function tap(label, icon, action) {
    const b = button(label, icon);
    b.addEventListener('click', () => say(action()));
    return b;
  }
}

function button(label, icon) {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 'btn extra-btn';
  b.textContent = label;
  if (icon) b.dataset.icon = icon;
  return b;
}

function group(title, children, columns) {
  const box = document.createElement('div');
  box.className = 'extra-group';
  const heading = document.createElement('p');
  heading.className = 'fx-label';
  heading.textContent = title;
  const row = document.createElement('div');
  row.className = 'extra-row';
  row.style.setProperty('--cols', String(columns));
  row.append(...children);
  box.append(heading, row);
  return box;
}
