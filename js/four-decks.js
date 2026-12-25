// QUATRO DECKS (opcional, liga na aba Extras). O C divide o lado do A no
// crossfader e o D divide o lado do B, como num mixer de verdade.
//
// A tela continua com dois painéis: em cada lado aparece UM deck, e o botão no
// topo do painel troca para o outro (o som não muda). As quatro ondas ficam em
// cima, e o volume dos dois que estão "atrás" fica sempre à mão no mixer.
//
// C e D só nascem quando você liga pela primeira vez, e ao desligar soltam as
// músicas: cada uma aberta ocupa uns 100 MB de memória.
// Auto DJ, transição automática e treino continuam usando só o A e o B.

import { makeMultiTouch } from './touch-slider.js';

const FADE_SECONDS = 2;
const SIDES = [{ id: 'A', main: 'A', extra: 'C' }, { id: 'B', main: 'B', extra: 'D' }];

// env: { main: { A, B }, make(label, side) → Deck, attach(deck), onVolume() }
// Precisa ser criado ANTES das telas dos decks: guarda uma cópia limpa do HTML.
export function createFourDecks(env) {
  const templates = SIDES.map(({ main }) => ({
    panel: document.querySelector(`#deck-${main.toLowerCase()}`).cloneNode(true),
    channel: document.querySelector(`#channel-${main.toLowerCase()}`).cloneNode(true),
  }));
  const decks = { ...env.main };
  const front = { A: 'A', B: 'B' };
  const behind = [];       // os volumes de quem está atrás
  let isOn = false;
  let fading = null;       // Auto DJ entrou: C e D saem devagar

  function build() {
    SIDES.forEach(({ id, main, extra }, index) => {
      const [low, mainLow] = [extra.toLowerCase(), main.toLowerCase()];
      const { panel, channel } = templates[index];
      panel.id = `deck-${low}`;
      panel.querySelector('.deck-letter').textContent = extra;
      channel.id = `channel-${low}`;
      channel.querySelector('.channel-title').textContent = extra;
      document.querySelector(`#deck-${mainLow}`).after(panel);
      document.querySelector(`#channel-${mainLow}`).after(channel);
      const wave = document.createElement('canvas');
      wave.id = `wave-${low}`;
      wave.className = 'wave-zoom';
      wave.setAttribute('aria-label', `Waveform do deck ${extra}`);
      document.querySelector('.waves .notice').before(wave);
      decks[extra] = env.make(extra, id);
      env.attach(decks[extra]);
      addFlip(id, main, extra);
      addFlip(id, extra, main);
      addBehind(id);
    });
  }

  function addFlip(side, label, target) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'btn deck-flip';
    button.dataset.deck = target;
    button.textContent = target;
    button.setAttribute('aria-label', `Mostrar o deck ${target}`);
    button.addEventListener('click', () => show(side, target));
    document.querySelector(`#deck-${label.toLowerCase()} .deck-letter`).after(button);
  }

  function addBehind(side) {
    const box = document.createElement('div');
    box.className = 'behind-deck';
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'btn deck-flip';
    button.addEventListener('click', () => show(side, backOf(side)));
    const slider = document.createElement('input');
    Object.assign(slider, { type: 'range', className: 'fader fader-sm', min: '0', max: '100', step: '1' });
    slider.dataset.travel = '180';
    makeMultiTouch(slider);
    slider.addEventListener('input', () => { decks[backOf(side)].setVolume(slider.value / 100); env.onVolume(); });
    box.append(button, slider);
    document.querySelector('.channels').append(box);
    behind.push({ side, button, slider });
  }

  const backOf = (side) => {
    const { main, extra } = SIDES.find((s) => s.id === side);
    return front[side] === main ? extra : main;
  };

  function show(side, label) {
    front[side] = label;
    draw();
  }

  function draw() {
    document.body.classList.toggle('four-decks', isOn);
    for (const { id, main, extra } of SIDES) {
      for (const label of [main, extra]) {
        const hidden = label !== front[id];
        for (const part of ['deck', 'channel', 'wave']) {
          document.querySelector(`#${part}-${label.toLowerCase()}`)?.classList.toggle('is-behind', hidden);
        }
      }
    }
    for (const { side, button, slider } of behind) {
      const label = backOf(side);
      button.dataset.deck = label;
      button.textContent = label;
      button.setAttribute('aria-label', `Mostrar o deck ${label}`);
      slider.setAttribute('aria-label', `Volume ${label} (atrás)`);
      slider.style.setProperty('--deck-color', `var(--deck-${label.toLowerCase()})`);
    }
  }

  const extras = () => (decks.C ? [decks.C, decks.D] : []);

  // Devolve o texto que explica o que aconteceu.
  function toggle() {
    if (!isOn) {
      if (!decks.C) build();
      isOn = true;
      draw();
      return 'Quatro decks: o C fica do lado do A no crossfader, e o D do lado do B. Toque na letra C ou D no topo do deck para trocar.';
    }
    const busy = extras().find((deck) => deck.isPlaying);
    if (busy) return `O deck ${busy.label} está tocando: pare ele antes de voltar para dois decks.`;
    for (const deck of extras()) deck.unload();
    isOn = false;
    showMain();
    return 'De volta a dois decks. As músicas do C e do D saíram da memória.';
  }

  function showMain() {
    if (front.A === 'A' && front.B === 'B' && document.body.classList.contains('four-decks') === isOn) return;
    Object.assign(front, { A: 'A', B: 'B' });
    draw();
  }

  // O Auto DJ assumiu: o som do C e do D sai em 2 s, e eles param.
  function release() {
    const playing = extras().filter((deck) => deck.isPlaying);
    if (!playing.length) { fading = null; return false; }
    const started = !fading;
    fading ??= { since: performance.now(), volumes: new Map(playing.map((deck) => [deck, deck.volume])) };
    const left = 1 - (performance.now() - fading.since) / 1000 / FADE_SECONDS;
    for (const deck of playing) {
      const volume = fading.volumes.get(deck) ?? 0;
      if (left > 0) deck.setVolume(volume * left);
      else { deck.stop(); deck.setVolume(volume); }
    }
    return started;
  }

  function render() {
    if (!isOn) return;
    for (const { side, button, slider } of behind) {
      const deck = decks[backOf(side)];
      button.classList.toggle('is-playing', deck.isPlaying);
      const value = String(Math.round(deck.volume * 100));
      if (slider.value !== value) slider.value = value;
    }
    for (const button of document.querySelectorAll('.deck-header .deck-flip')) {
      button.classList.toggle('is-playing', decks[button.dataset.deck].isPlaying);
    }
  }

  return {
    decks,
    toggle,
    show,
    showMain,
    release,
    render,
    get isOn() { return isOn; },
    get extras() { return extras(); },
    frontOf: (side) => decks[front[side]],
    sideOf: (deck) => SIDES.find((s) => decks[s.main] === deck || decks[s.extra] === deck).id,
  };
}
