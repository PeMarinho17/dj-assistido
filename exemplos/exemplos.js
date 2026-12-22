// Página de exemplos do visual novo: liga as peças e anima a amostra.
// Nada aqui toca som nem usa o motor do app.

import { dressSlider, dressTabs } from '../js/ui.js';

const $ = (selector, root = document) => root.querySelector(selector);
const all = (selector, root = document) => [...root.querySelectorAll(selector)];

// ---------- Dados inventados ----------
const DECKS = {
  a: { title: 'Noite de verão', artist: 'Exemplo Um', bpm: 124, key: '8A', part: 'Drop', length: 222, position: 61, playing: true, art: 'noite', loud: 0.82 },
  b: { title: 'Baile na laje', artist: 'Exemplo Dois', bpm: 126, key: '9A', part: 'Intro', length: 198, position: 0, playing: false, art: 'laje', loud: 0.78 },
};
const SONGS = [
  ['Noite de verão', 'Exemplo Um', 124, '8A', 'noite', 'Tocando no A', 'a'],
  ['Baile na laje', 'Exemplo Dois', 126, '9A', 'laje', 'No deck B', 'b'],
  ['Última estrada', 'Exemplo Três', 122, '7A', 'estrada'],
  ['Grave no peito', 'Exemplo Quatro', 130, '4B', 'grave'],
];
const COLORS = [
  ['--bg-0', 'Fundo'], ['--bg-1', 'Painel'], ['--bg-2', 'Botão'], ['--bg-3', 'Ativo'], ['--ink', 'Letra'],
  ['--a', 'Deck A'], ['--b', 'Deck B'], ['--go', 'Certo'], ['--warn', 'Atenção'], ['--stop', 'Parar'],
];
const CUES = [['1', 'Início', 'is-saved', '#30b46c'], ['2', 'Drop', 'is-active', '#ff3d6e'], ['3', 'Break', 'is-saved', '#8b5cf6'], ['4', 'Saída', 'is-saved', '#e08a00'], ['5'], ['6'], ['7'], ['8']];
// Partes da música: [até onde (0 a 1), cor]
const PARTS = [[0.1, '#30b46c'], [0.26, '#8b5cf6'], [0.55, '#ff3d6e'], [0.68, '#8b5cf6'], [0.9, '#ff3d6e'], [1, '#e08a00']];
const LOOPS = ['¼', '½', '1', '2', '4', '8', '16', '32'].map((n) => [n, 'tempos']);
const PART_NAMES = ['Intro', 'Break', 'Drop', 'Break', 'Drop', 'Fim'];
const JUMPS = ['−32', '−16', '−8', '−4', '+4', '+8', '+16', '+32'].map((n) => [n, 'tempos']);

// Capas inventadas: [fundo (de, até), desenho]. As cores do fundo viram a luz da tela.
const COVERS = {
  noite: ['#ff2d87', '#3a0ca3', '<circle cx="50" cy="40" r="23" fill="#ffd166"/><path d="M0 62q25-14 50 0t50 0v38H0z" fill="#1b0650"/><path d="M0 74q25-10 50 0t50 0v26H0z" fill="#0c0230"/><path d="M36 64h28M40 70h20M45 76h10" stroke="#ffd166" stroke-width="2.500"/>'],
  laje: ['#ffb02e', '#d62828', '<path d="M8 100V58h22V42h24v20h18V50h20v50z" fill="#3d0a14"/><path d="M36 50h6v6h-6zM46 50h4v6h-4zM14 66h6v6h-6zM78 58h7v7h-7zM36 66h6v6h-6z" fill="#ffe08a"/><circle cx="74" cy="22" r="11" fill="#fff3d1"/>'],
  estrada: ['#7dd3c7', '#14395b', '<path d="M42 40h16l34 60H8z" fill="#0c1c2e"/><path d="M50 46v8m0 8v12m0 8v18" stroke="#fff" stroke-width="3"/>'],
  grave: ['#7c3aed', '#0b0320', '<g fill="none" stroke="#f0abfc" stroke-width="4"><circle cx="50" cy="50" r="12"/><circle cx="50" cy="50" r="24"/><circle cx="50" cy="50" r="36"/></g><circle cx="50" cy="50" r="5" fill="#fff"/>'],
};
const art = (name) => `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><linearGradient id="g" x2="0" y2="1"><stop stop-color="${COVERS[name][0]}"/><stop offset="1" stop-color="${COVERS[name][1]}"/></linearGradient><rect width="100" height="100" fill="url(#g)"/>${COVERS[name][2]}</svg>`)}`;
const lightOf = (name, x) => `radial-gradient(85% 95% at ${x}% 0%, ${COVERS[name][0]}, transparent), radial-gradient(95% 110% at ${x}% 100%, ${COVERS[name][1]} 15%, transparent)`;
const clock = (seconds) => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`;
const pads = (list) => list.map(([label, small, state = '', color = '']) => `<button class="ui-pad ui-num ${state}" type="button"${color ? ` style="--pad:${color}"` : ''}>${label}${small ? `<small>${small}</small>` : ''}</button>`).join('');

// ---------- Monta a amostra ----------
for (const [id, deck] of Object.entries(DECKS)) {
  const root = $(`[data-deck="${id}"]`);
  root.innerHTML = `
    <header class="deck-top">
      <img class="ui-art" alt="" src="${art(deck.art)}">
      <div><h3 class="ui-title">${deck.title}</h3><p>${deck.artist}</p><span class="ui-tag">${deck.key}</span> <span class="ui-tag hide-phone">${deck.part}</span></div>
      <div class="deck-now"><span class="bpm ui-hero">${deck.bpm},0</span><span class="ui-num time"></span></div>
    </header>
    <canvas class="map" aria-label="Música inteira: toque para pular"></canvas>
    <div class="keys">
      <button class="ui-btn wide-key" type="button" data-toggle aria-pressed="${id === 'b'}">SYNC</button>
      <button class="ui-btn" type="button" data-say="Corrige o BPM quando o app leu o dobro.">÷2</button>
      <button class="ui-btn" type="button" data-say="Corrige o BPM quando o app leu a metade.">×2</button>
      <button class="ui-btn" type="button" data-say="Marca aqui o começo da frase.">1 aqui</button>
      <button class="ui-btn" type="button" data-toggle aria-pressed="true">TOM</button>
    </div>
    <div class="ui-seg" aria-label="Pads"><button type="button" data-value="cues">Cues</button><button type="button" data-value="loops">Loops</button><button type="button" data-value="jumps">Pulos</button></div>
    <div class="ui-pads"></div>
    <div class="deck-play">
      <button class="ui-btn is-play ui-go" type="button"></button>
      <button class="ui-btn is-icon" type="button" data-icon="stop" data-stop aria-label="Parar e voltar ao começo"></button>
      <button class="ui-btn is-icon" type="button" data-nudge="-0.3" aria-label="Segurar para atrasar um pouco">−</button>
      <div class="speed"><span class="name"><span>Velocidade</span><output class="ui-num">0,0%</output></span><input type="range" min="-80" max="80" value="0" aria-label="Velocidade"></div>
      <button class="ui-btn is-icon" type="button" data-nudge="0.3" aria-label="Segurar para adiantar um pouco">+</button>
    </div>`;

  const padBox = $('.ui-pads', root);
  dressTabs($('.ui-seg', root), (page) => { padBox.innerHTML = pads({ cues: CUES, loops: LOOPS, jumps: JUMPS }[page]); });
  padBox.innerHTML = pads(CUES);
  padBox.addEventListener('click', (e) => {
    const pad = e.target.closest('.ui-pad');
    if (!pad) return;
    const wasActive = pad.classList.contains('is-active');
    for (const other of padBox.children) if (other.classList.replace('is-active', 'is-saved') && other.childElementCount === 0) other.classList.remove('is-saved');
    pad.classList.toggle('is-active', !wasActive);
    pad.classList.toggle('is-saved', wasActive);
  });

  const speed = $('input[type=range]', root);
  dressSlider(speed, { center: true });
  speed.addEventListener('input', () => {
    deck.rate = 1 + speed.value / 1000;
    $('output', root).textContent = `${speed.value > 0 ? '+' : ''}${(speed.value / 10).toFixed(1).replace('.', ',')}%`;
    $('.bpm', root).textContent = (deck.bpm * deck.rate).toFixed(1).replace('.', ',');
  });

  const play = $('.is-play', root);
  deck.showPlay = () => {
    play.dataset.icon = deck.playing ? 'pause' : 'play';
    play.classList.toggle('is-main', deck.playing);
    play.classList.toggle('is-tinted', !deck.playing);
    play.setAttribute('aria-label', deck.playing ? 'Pausar' : 'Tocar');
  };
  play.addEventListener('click', () => { deck.playing = !deck.playing; deck.showPlay(); });
  deck.showPlay();
  $('[data-stop]', root).addEventListener('click', () => { deck.playing = false; deck.position = 0; deck.showPlay(); });
  for (const button of all('[data-nudge]', root)) {
    button.addEventListener('pointerdown', () => { deck.nudge = Number(button.dataset.nudge); });
    for (const end of ['pointerup', 'pointerleave', 'pointercancel']) button.addEventListener(end, () => { deck.nudge = 0; });
  }
  root.style.setProperty('--cover', `linear-gradient(120deg, ${COVERS[deck.art].slice(0, 2).join(', ')})`);
  deck.time = $('.time', root);
  deck.map = $('.map', root);
  deck.map.addEventListener('click', (e) => { deck.position = deck.length * e.offsetX / deck.map.clientWidth; });
  document.documentElement.style.setProperty(`--light-${id}`, lightOf(deck.art, id === 'a' ? 0 : 100));

  const side = $(`[data-side="${id}"]`);
  side.innerHTML = `<div class="eq">${['Agudo', 'Médio', 'Grave', 'Filtro'].map((n, i) => `<div><input type="range" min="-100" max="100" value="${id === 'b' && i === 2 ? -100 : 0}"${i === 2 ? ' data-bass' : ''} aria-label="${n} do deck ${id.toUpperCase()}"><span class="name">${n}</span></div>`).join('')}</div>
    <input class="volume" type="range" min="0" max="100" value="${id === 'a' ? 86 : 72}" aria-label="Volume do deck ${id.toUpperCase()}"><div class="ui-meter is-up"></div>`;
  for (const input of all('.eq input', side)) dressSlider(input, { center: true, look: 'knob' });
  deck.volume = $('.volume', side);
  dressSlider(deck.volume, { look: 'fader' });
  deck.meter = $('.ui-meter', side);
}

// ---------- Mixer: crossfader e transição ----------
const cross = $('#cross');
dressSlider(cross);
$('.fill', cross.parentElement).remove();   // o crossfader não "enche": só está em algum lugar
let ride = null;
$('#auto').addEventListener('click', () => {
  if (ride) return;
  const from = Number(cross.value);
  const target = from < 500 ? 1000 : 0;
  const next = DECKS[target ? 'b' : 'a'];
  const old = DECKS[target ? 'a' : 'b'];
  next.playing = true;
  next.showPlay();
  ride = { from, target, old, start: performance.now() };
  say(`Misturando "${next.title}"`);
});
cross.addEventListener('input', () => { ride = null; });   // pegou na mão: é seu

// Trocar grave: o de um lado sai e o do outro entra.
$('#bass').addEventListener('click', () => {
  const [a, b] = ['a', 'b'].map((id) => $(`[data-side="${id}"] [data-bass]`));
  const bassOnB = Number(b.value) > Number(a.value);
  a.value = bassOnB ? 0 : -100;
  b.value = bassOnB ? -100 : 0;
});
const tiles = (list, toggle) => list.map(([icon, name]) => `<button class="ui-btn ui-b" type="button" data-icon="${icon}" ${toggle ? 'data-toggle aria-pressed="false"' : `data-say="${name}: na amostra não sai som."`}>${name}</button>`).join('');
$('[data-page="fx"]').innerHTML = tiles([['history', 'Eco'], ['impact', 'Reverb'], ['infinity', 'Flanger'], ['phrase', 'Trans']], true);
$('[data-page="extras"]').innerHTML = tiles([['rise', 'Subida'], ['impact', 'Impacto'], ['horn', 'Buzina'], ['siren', 'Sirene'], ['brake', 'Freio'], ['rewind', 'Rebobinar'], ['copy', 'Duplicar'], ['ear', 'Treino']], false);
dressTabs($('#mixer-tabs'), (name) => { for (const page of all('.mixer-page')) page.hidden = page.dataset.page !== name; });

// ---------- O resto da página ----------
dressTabs($('.pro-pick'), (view) => { $('.pro-desk').dataset.show = view; });
for (const tabs of all('[data-tabs]')) dressTabs(tabs);
for (const input of all('[data-slider]')) dressSlider(input, { center: input.dataset.slider === 'center' });
$('#swatches').innerHTML = COLORS.map(([token, name]) => `<div><i style="background:var(${token})"></i><span>${name}</span></div>`).join('');
$('#songs').innerHTML = SONGS.map(([title, artist, bpm, key, cover, where, side]) => `
  <li class="ui-row${side ? ` ui-${side}` : ''}"><img class="ui-art" alt="" src="${art(cover)}"><span class="grow"><strong>${title}</strong><small class="ui-num">${artist}, ${bpm} BPM, ${key}</small></span>${where ? `<span class="ui-tag">${where}</span>` : '<button class="ui-btn is-icon" type="button" data-icon="plus" aria-label="Carregar" data-say="Aqui você manda a música para um deck."></button>'}</li>`).join('');

const sayBox = $('.say');
let sayTimer;
function say(text) {
  sayBox.textContent = text;
  sayBox.hidden = false;
  clearTimeout(sayTimer);
  sayTimer = setTimeout(() => { sayBox.hidden = true; }, 2600);
}
document.addEventListener('click', (e) => {
  const button = e.target.closest('button');
  if (button?.dataset.say) say(button.dataset.say);
  if (button && 'toggle' in button.dataset) button.setAttribute('aria-pressed', String(button.getAttribute('aria-pressed') !== 'true'));
});

// ---------- Waveforms (desenho inventado, no ritmo do BPM) ----------
const SECONDS_ON_SCREEN = 7;
const css = getComputedStyle(document.documentElement);
const color = (name) => css.getPropertyValue(name).trim();
const canvases = all('canvas[data-wave]').map((canvas) => ({ canvas, deck: DECKS[canvas.dataset.wave], main: color(`--${canvas.dataset.wave}`), light: color(`--${canvas.dataset.wave}-ink`) }));
const noise = (n) => { const x = Math.sin(n * 91.7) * 43758.5; return x - Math.floor(x); };

// Volume de cada faixa num instante: bumbo no tempo, chimbal no contratempo.
function levels(deck, t, i) {
  if (t < 0 || t > deck.length) return null;
  const beat = t * deck.bpm / 60;
  const phase = beat % 1;
  const quiet = Math.floor(beat / 32) % 4 === 1;
  const low = quiet ? 0.08 : 0.95 * Math.exp(-phase * 4.5) + 0.12;
  const mid = 0.34 + 0.2 * noise(Math.floor(beat * 4)) + 0.1 * noise(i);
  const high = 0.1 + 0.32 * Math.exp(-((phase + 0.5) % 1) * 9) * (0.6 + 0.4 * noise(i + 7));
  return { low, mid: quiet ? mid * 1.25 : mid, high };
}

function drawWave({ canvas, deck, main, light }) {
  const scale = Math.min(2, devicePixelRatio);
  const width = canvas.clientWidth;
  const height = canvas.clientHeight;
  if (canvas.width !== Math.round(width * scale)) { canvas.width = Math.round(width * scale); canvas.height = Math.round(height * scale); }
  const g = canvas.getContext('2d');
  g.setTransform(scale, 0, 0, scale, 0, 0);
  g.clearRect(0, 0, width, height);
  const perPixel = SECONDS_ON_SCREEN / width;
  const step = 3 * perPixel;                       // barrinhas de 2 px, uma a cada 3
  const first = Math.floor((deck.position - SECONDS_ON_SCREEN / 2) / step);
  const count = Math.ceil(width / 3) + 1;
  const middle = height / 2;
  for (const [band, tone, size] of [['low', main, 0.92], ['mid', light, 0.62], ['high', '#ffffff', 0.5]]) {
    g.fillStyle = tone;
    g.beginPath();
    for (let i = first; i <= first + count; i++) {
      const level = levels(deck, i * step, i);
      if (!level) continue;
      const h = Math.max(2, Math.min(1, level[band]) * size * height * 0.94);
      g.rect((i * step - deck.position) / perPixel + width / 2, middle - h / 2, 2, h);
    }
    g.fill();
  }
  // Começo de cada compasso, e a agulha no meio.
  const bar = 240 / deck.bpm;
  g.fillStyle = 'rgba(255,255,255,0.55)';
  for (let n = Math.ceil((deck.position - SECONDS_ON_SCREEN / 2) / bar); n * bar < deck.position + SECONDS_ON_SCREEN / 2; n++) {
    const x = (n * bar - deck.position) / perPixel + width / 2;
    g.fillRect(x - 0.5, 0, 1, 7);
    g.fillRect(x - 0.5, height - 7, 1, 7);
  }
  g.fillStyle = '#ffffff';
  g.fillRect(width / 2 - 1, 0, 2, height);
}

// O mapa da música: o que já tocou fica apagado; embaixo, a cor de cada parte.
function drawMap(deck, main) {
  const { map } = deck;
  const now = Math.floor(deck.position / deck.length * map.clientWidth);
  const key = `${now}|${map.clientWidth}`;
  if (deck.mapKey === key) return;
  deck.mapKey = key;
  const scale = Math.min(2, devicePixelRatio);
  const [width, height] = [map.clientWidth, map.clientHeight];
  map.width = width * scale;
  map.height = height * scale;
  const g = map.getContext('2d');
  g.scale(scale, scale);
  for (let x = 0; x < width; x += 3) {
    const part = PARTS.findIndex(([end]) => x / width < end);
    const h = [0.45, 0.6, 1, 0.55, 1, 0.4][part] * (0.62 + 0.38 * noise(x + deck.bpm)) * (height - 20);
    g.globalAlpha = x < now ? 0.32 : 1;
    g.fillStyle = main;
    g.fillRect(x, (height - 16 - h) / 2, 2, h);
  }
  g.globalAlpha = 1;
  g.font = `700 10px ${css.getPropertyValue('--font')}`;
  PARTS.forEach(([end, tone], i) => {
    const start = i ? PARTS[i - 1][0] : 0;
    g.fillStyle = tone;
    g.fillRect(start * width + (i ? 1 : 0), height - 14, (end - start) * width - 1, 14);
    g.fillStyle = '#ffffff';
    if ((end - start) * width > 34) g.fillText(PART_NAMES[i], start * width + 5, height - 3.5);
  });
  g.fillStyle = '#ffffff';
  g.fillRect(now - 1, 0, 2, height);
}

let last = performance.now();
const master = { L: $('[data-meter="L"]'), R: $('[data-meter="R"]') };
function frame(now) {
  const elapsed = Math.min(0.1, (now - last) / 1000);
  last = now;
  if (ride) {
    const done = Math.min(1, (now - ride.start) / 8000);
    cross.value = Math.round(ride.from + (ride.target - ride.from) * done);
    if (done === 1) { ride.old.playing = false; ride.old.showPlay(); ride = null; }
  }
  const x = cross.value / 1000;
  let sum = 0;
  for (const [id, deck] of Object.entries(DECKS)) {
    if (deck.playing) deck.position = (deck.position + elapsed * ((deck.rate ?? 1) + (deck.nudge ?? 0))) % deck.length;
    const level = deck.playing ? levels(deck, deck.position, Math.floor(deck.position * 30)) : null;
    const out = level ? deck.loud * (0.45 + 0.55 * Math.min(1, level.low)) * (deck.volume.value / 100) : 0;
    deck.shown = Math.max(out, (deck.shown ?? 0) - elapsed * 1.1);
    deck.meter.style.setProperty('--level', deck.shown.toFixed(3));
    const heard = Math.cos((id === 'a' ? x : 1 - x) * Math.PI / 2) * (deck.volume.value / 100);
    const glow = (deck.playing ? 0.5 + 0.5 * heard : 0.5).toFixed(1);   // degraus: só repinta quando muda
    if (glow !== deck.glow) { deck.glow = glow; document.documentElement.style.setProperty(`--level-${id}`, glow); }
    drawMap(deck, color(`--${id}-ink`));
    sum += deck.shown * Math.cos((id === 'a' ? x : 1 - x) * Math.PI / 2);
    const text = clock(deck.length - deck.position);
    if (deck.time.textContent !== `−${text}`) deck.time.textContent = `−${text}`;
  }
  master.L.style.setProperty('--level', Math.min(1, sum).toFixed(3));
  master.R.style.setProperty('--level', Math.min(1, sum * 0.96).toFixed(3));
  canvases.forEach(drawWave);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
