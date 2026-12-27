// Regressão no navegador: abre o app de verdade, mexe em cada controle e
// confere se o MOTOR DE ÁUDIO obedeceu (não só se o botão existe).
//
//   npm run test:tela               (precisa do Playwright com Chromium)
//   npm run test:tela -- offline    (só os testes com "offline" no nome)
//
// As músicas são sintéticas (tests/synth.mjs). O que ele NÃO vê: a qualidade
// do som e as manias do Safari. Isso continua sendo teste de ouvido, no iPad.

import { execSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { synthSongTrack } from '../synth.mjs';

const ROOT = fileURLToPath(new URL('../..', import.meta.url));
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.woff2': 'font/woff2', '.wasm': 'application/wasm', '.bin': 'application/octet-stream' };
const IPAD = { width: 1194, height: 834 };

// ---------- Ferramentas ----------
function loadPlaywright() {
  const require = createRequire(import.meta.url);
  try { return require('playwright'); } catch { /* tenta o instalado no computador */ }
  return require(join(execSync('npm root -g').toString().trim(), 'playwright'));
}

let stalled = false;   // true = Wi-Fi que conecta mas não responde
async function serve() {
  const server = createServer(async (req, res) => {
    if (stalled) return;
    const path = normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname));
    try {
      const body = await readFile(join(ROOT, path === '/' ? 'index.html' : path));
      res.writeHead(200, { 'content-type': TYPES[extname(path)] ?? 'text/html' }).end(body);
    } catch { res.writeHead(404).end(); }
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  return { url: `http://localhost:${server.address().port}/`, close: () => { server.closeAllConnections(); server.close(); } };
}

// Uma música sintética como arquivo .wav (mono, 16 bits), numa pasta temporária.
function song(name, bpm) {
  const track = synthSongTrack(bpm);
  const data = track.getChannelData(0);
  const wav = Buffer.alloc(44 + data.length * 2);
  wav.write('RIFF', 0); wav.writeUInt32LE(36 + data.length * 2, 4); wav.write('WAVEfmt ', 8);
  wav.writeUInt32LE(16, 16); wav.writeUInt16LE(1, 20); wav.writeUInt16LE(1, 22);
  wav.writeUInt32LE(track.sampleRate, 24); wav.writeUInt32LE(track.sampleRate * 2, 28);
  wav.writeUInt16LE(2, 32); wav.writeUInt16LE(16, 34); wav.write('data', 36); wav.writeUInt32LE(data.length * 2, 40);
  data.forEach((v, i) => wav.writeInt16LE(Math.round(Math.max(-1, Math.min(1, v * 0.7)) * 32767), 44 + i * 2));
  const path = join(TEMP, `${name}.wav`);
  writeFileSync(path, wav);
  return path;
}

const TEMP = mkdtempSync(join(tmpdir(), 'dj-teste-'));
const SONGS = [song('Casa 124', 124), song('Baile 128', 128), song('Pista 126', 126)];

const near = (a, b, tolerance) => Math.abs(a - b) <= tolerance;
function check(condition, detail = '') {
  if (!condition) throw new Error(`não bateu: ${typeof detail === 'string' ? detail : JSON.stringify(detail)}`);
}

// ---------- Roda tudo ----------
const only = process.argv[2]?.toLowerCase();
const results = { ok: 0, fail: 0 };
async function test(name, run) {
  if (only && !name.toLowerCase().includes(only)) return;
  try {
    await run();
    results.ok += 1;
    console.log(`ok     ${name}`);
  } catch (error) {
    results.fail += 1;
    console.log(`FALHA  ${name}\n       ${error.message.split('\n')[0]}`);
  }
}

const { chromium } = loadPlaywright();
const server = await serve();
const browser = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
const pageErrors = [];

// Abre o app numa sessão limpa. freezable: dá para "congelar" o desenho da tela.
async function openApp({ mode = 'pro', viewport = IPAD, freezable = false, setup = null } = {}) {
  const context = await browser.newContext({ viewport, hasTouch: true });
  const page = await context.newPage();
  page.on('pageerror', (e) => pageErrors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error' && !m.text().includes('ERR_INTERNET')) pageErrors.push(m.text()); });
  if (setup) await page.addInitScript(setup);
  if (freezable) {
    await page.addInitScript(() => {
      const real = window.requestAnimationFrame.bind(window);
      window.requestAnimationFrame = (draw) => real((t) => { if (!window.frozen) draw(t); });
    });
  }
  await page.goto(server.url);
  await page.click(`#start-${mode}`);
  return { context, page };
}
const allReady = (page, count) => page.waitForFunction((n) => dj.library.entries.length === n
  && dj.library.entries.every((e) => e.status === 'ready'), count, { timeout: 90000 });

async function proTests() {
  const { context, page } = await openApp();
  const at = (fn, arg) => page.evaluate(fn, arg);
  const wait = (ms) => page.waitForTimeout(ms);
  const A = '#deck-a '; const B = '#deck-b ';
  const slide = (selector, value) => at(([s, v]) => {
    const input = document.querySelector(s);
    input.value = v;
    input.dispatchEvent(new Event('input', { bubbles: true }));
  }, [selector, value]);
  const tab = (deck, index) => page.locator(`${deck}.pad-tab`).nth(index).click();
  const pad = (deck, index) => page.locator(`${deck}.pad`).nth(index).click();
  const mixerPage = (name) => page.click(`.mixer-tab[data-page=${name}]`);
  const extra = (name) => page.locator('.extra-btn', { hasText: name });
  // Deixa os decks num estado conhecido: A tocando aos 20 s, B parado.
  const reset = async () => {
    await at(() => {
      if (dj.performer.isRunning) dj.performer.cancel();
      for (const deck of [dj.deckA, dj.deckB]) { deck.setLoop(null); deck.stop(); deck.setRate(1); }
      dj.crossfader.setPosition(0);
      dj.deckA.seek(20);
      dj.deckA.play();
    });
    await wait(80);
  };

  await page.setInputFiles(`${A}.file-input`, SONGS[0]);
  await page.setInputFiles(`${B}.file-input`, SONGS[1]);
  await allReady(page, 2);
  await page.waitForFunction(() => dj.deckA.grid && dj.deckB.grid);
  await wait(300);

  await test('carregar: BPM certo nos dois decks', async () => {
    const bpm = await at(() => [dj.deckA.bpm, dj.deckB.bpm]);
    check(near(bpm[0], 124, 0.1) && near(bpm[1], 128, 0.1), bpm);
  });
  await test('play e pausa: a posição fica onde parou', async () => {
    await page.click(`${A}.btn-play`); await wait(500);
    await page.click(`${A}.btn-play`);
    const first = await at(() => dj.deckA.position); await wait(250);
    check(first > 0.2 && first === await at(() => dj.deckA.position), first);
  });
  await test('stop: protegido no ar, livre fora do ar', async () => {
    await reset();
    await page.click(`${A}.btn-stop`);
    check(await at(() => dj.deckA.isPlaying), 'parou no ar com um toque');
    const box = await page.locator(`${A}.btn-stop`).boundingBox();
    await page.mouse.move(box.x + 20, box.y + 20); await page.mouse.down(); await wait(800); await page.mouse.up();
    check(await at(() => !dj.deckA.isPlaying && dj.deckA.position === 0), 'segurar não parou');
  });
  await test('SYNC iguala o BPM; 0% volta ao original', async () => {
    await reset();
    await page.click(`${B}.btn-play`); await page.click(`${B}.btn-sync`); await wait(300);
    check(await at(() => Math.abs(dj.deckA.currentBpm - dj.deckB.currentBpm) < 0.05), 'BPM diferente');
    await page.click(`${B}.btn-reset-rate`);
    check(await at(() => Math.abs(dj.deckB.rate - 1) < 1e-6), '0% não voltou');
  });
  await test('pitch, TOM e nudge', async () => {
    await reset();
    await slide(`${A}.pitch-fader`, 500);
    check(near(await at(() => dj.deckA.rate), 1.04, 0.001), 'pitch');
    await page.click(`${A}.btn-keylock`);
    check(await at(() => dj.deckA.keylock), 'TOM não ligou');
    await page.click(`${A}.btn-keylock`);
    const box = await page.locator(`${A}.btn-nudge[data-nudge="1"]`).boundingBox();
    await page.mouse.move(box.x + 9, box.y + 9); await page.mouse.down(); await wait(120);
    const held = await at(() => dj.deckA.nudge); await page.mouse.up(); await wait(50);
    check(held > 1 && await at(() => dj.deckA.nudge) === 1, 'nudge');
  });
  await test('÷2 e ×2 corrigem o BPM', async () => {
    const before = await at(() => dj.deckB.bpm);
    await page.click(`${B}.btn-half`);
    check(near(await at(() => dj.deckB.bpm), before / 2, 0.1), '÷2');
    await page.click(`${B}.btn-double`);
    check(near(await at(() => dj.deckB.bpm), before, 0.1), '×2');
  });
  await test('pads: cue salva, pula e apaga', async () => {
    await reset(); await tab(A, 0); await wait(50);
    await pad(A, 6); await wait(1000);
    const before = await at(() => dj.deckA.position);
    await pad(A, 6); await wait(60);
    check(await at(() => dj.deckA.position) < before, 'não voltou para o cue');
    await page.click(`${A}.pad-delete`); await pad(A, 6);
    check(await at(() => dj.deckA.hotCues[6] === null), 'não apagou');
  });
  await test('pads: loop repete; SLIP volta para onde estaria', async () => {
    await reset(); await tab(A, 1); await wait(50);
    await page.click(`${A}.pad-slip`);
    const start = await at(() => [dj.deckA.position, dj.ctx.currentTime]);
    await pad(A, 2); await wait(1300);
    const loop = await at(() => ({ beats: dj.deckA.loop?.beats, inside: dj.deckA.position <= dj.deckA.loop?.end }));
    await pad(A, 2); await wait(60);
    const end = await at(() => [dj.deckA.position, dj.ctx.currentTime]);
    await page.click(`${A}.pad-slip`);
    check(loop.beats === 1 && loop.inside, loop);
    check(near(end[0] - start[0], end[1] - start[1], 0.1), { start, end });
  });
  await test('pads: pulo de 4 tempos', async () => {
    await reset(); await tab(A, 2); await wait(50);
    const before = await at(() => dj.deckA.position); await pad(A, 5);
    const jumped = await at(() => dj.deckA.position) - before;
    check(near(jumped, 4 * 60 / 124, 0.25), jumped); await tab(A, 0);
  });
  await test('loop na mão: INÍCIO, FIM e SAIR', async () => {
    await reset(); await tab(A, 1); await wait(50);
    await pad(A, 8); await wait(950); await pad(A, 9); await wait(50);
    const loop = await at(() => dj.deckA.loop);
    const beats = (loop.end - loop.start) / (60 / 124);
    check(beats >= 1 && near(beats, Math.round(beats), 0.01), beats);
    await wait(1500);
    check(await at(() => dj.deckA.position <= dj.deckA.loop.end), 'não repetiu');
    await pad(A, 9);
    check(await at(() => dj.deckA.loop === null && dj.deckA.isPlaying), 'não saiu'); await tab(A, 0);
  });
  await test('botão CUE: marca, toca segurando, o Play assume, e é protegido no ar', async () => {
    await reset();
    const hold = async (ms) => { await page.hover(`${A}.btn-cdj`); await page.mouse.down(); await wait(ms); };
    await hold(100); await page.mouse.up();
    check(await at(() => dj.deckA.isPlaying), 'toque curto parou a música no ar');
    await page.click(`${A}.btn-play`); await page.click(`${A}.btn-cdj`);
    const point = await at(() => dj.deckA.cuePoint);
    await hold(400);
    const during = await at(() => [dj.deckA.isPlaying, dj.deckA.position]);
    await page.mouse.up();
    const after = await at(() => [dj.deckA.isPlaying, dj.deckA.position]);
    check(point > 19 && during[0] && during[1] > point + 0.2 && !after[0] && after[1] === point, { point, during, after });
    await hold(900); await page.mouse.up();   // no ar: segurar 0,6 s volta, mas aqui estava parado: só prévia
    check(await at(() => !dj.deckA.isPlaying), 'a prévia não parou');
    await page.click(`${A}.btn-play`); await wait(200); await hold(750); await page.mouse.up();
    check(await at((p) => !dj.deckA.isPlaying && dj.deckA.position === p, point), 'segurar no ar não voltou');
  });
  await test('tom na mão: sobe, volta, combina e some ao trocar de música', async () => {
    await reset(); await tab(A, 3); await wait(50);
    const pitch = () => at(() => dj.deckA.keylockNode.parameters.get('pitch').value);
    await pad(A, 2); await pad(A, 2); await wait(100);
    check(near(await pitch(), 2 ** (2 / 12), 1e-4) && await at(() => dj.deckA.rate === 1), await pitch());
    await pad(A, 1); await wait(100);
    check(await pitch() === 1, 'não voltou ao original');
    // Corrige os dois tons: 8A e 10A estão a 2 semitons.
    for (const [deck, key] of [[B, '10A'], [A, '8A']]) {
      await tab(deck, 3); await wait(50); await pad(deck, 4);
      await page.locator('.key-grid .btn', { hasText: new RegExp(`^${key}`) }).click();
      await page.locator('.key-sheet .btn', { hasText: 'Salvar' }).click();
    }
    await pad(A, 3); await wait(100);
    const shown = await page.textContent(`${A}.deck-key`);
    check(await at(() => Math.abs(dj.deckA.keyShift) > 0.9 && Math.abs(dj.deckA.keyShift) <= 2) && /(9|10|11)A/.test(shown.split('→')[1] ?? ''), shown);
    await page.setInputFiles(`${B}.file-input`, SONGS[1]);
    await pad(A, 1); await tab(A, 0);
  });
  await test('disco: arranha, o SLIP devolve no ritmo, REVERSO volta, CORTA cala, e o pause manda', async () => {
    await reset(); await tab(A, 4); await wait(80);
    const box = await page.locator(`${A}.disc-surface`).boundingBox();
    const y = box.y + 20; const x = box.x + box.width / 2;
    const start = await at(() => [dj.deckA.position, dj.ctx.currentTime]);
    await page.mouse.move(x, y); await page.mouse.down(); await wait(120);
    const held = await at(() => [dj.deckA.position, dj.deckA.isPlaying, dj.deckA.gate.gain.value]);
    await page.mouse.move(x - 70, y, { steps: 6 }); await wait(120);
    const back = await at(() => dj.deckA.position);
    check(held[1] && held[2] < 0.05 && back < held[0] - 0.05, { held, back });
    await page.mouse.up(); await wait(200);
    const end = await at(() => [dj.deckA.position, dj.ctx.currentTime, dj.deckA.gate.gain.value, dj.deckA.scratchOut.gain.value]);
    check(near(end[0] - start[0], end[1] - start[1], 0.02) && end[2] === 1 && end[3] === 0, { start, end });
    const hold = async (text, ms) => { const b = await page.locator(`${A}.disc-hold`, { hasText: text }).boundingBox(); await page.mouse.move(b.x + 20, b.y + 40); await page.mouse.down(); await wait(ms); };
    await hold('REVERSO', 60); const r0 = await at(() => dj.deckA.position); await wait(400);
    check(await at(() => dj.deckA.position) < r0 - 0.25, 'não tocou ao contrário'); await page.mouse.up(); await wait(150);
    await hold('CORTA', 80); const closed = await at(() => dj.deckA.cutGain.gain.value); await page.mouse.up(); await wait(60);
    check(closed < 0.01 && await at(() => dj.deckA.cutGain.gain.value) > 0.99, closed);
    // Sem SLIP segue de onde parou; e um pulo no meio do scratch larga o disco.
    await page.click(`${A}.pad-slip`);
    await page.mouse.move(x, y); await page.mouse.down(); await wait(500); const stuck = await at(() => dj.deckA.position); await page.mouse.up(); await wait(60);
    check(near(await at(() => dj.deckA.position), stuck, 0.12), stuck);
    await page.click(`${A}.pad-slip`); await wait(200);
    await page.mouse.move(x, y); await page.mouse.down(); await wait(60);
    await at(() => dj.deckA.pause()); await page.mouse.up(); await wait(150);
    check(await at(() => !dj.deckA.isPlaying && !dj.deckA.scratch.isActive && dj.deckA.gate.gain.value === 1), 'pause no meio');
    await tab(A, 0);
  });
  await test('EQ, filtro e volume chegam no motor', async () => {
    const state = await at(() => {
      const inputs = [...document.querySelectorAll('#channel-a input[type=range]')];
      const old = inputs.map((i) => i.value);
      const set = (i, v) => { i.value = v; i.dispatchEvent(new Event('input', { bubbles: true })); };
      inputs.forEach((i) => set(i, i.min));
      const seen = { ...dj.deckA.strip.state, volume: dj.deckA.volume };
      inputs.forEach((i, n) => set(i, old[n]));
      return seen;
    });
    check(state.low === -26 && state.mid === -26 && state.high === -26 && state.filter === -1 && state.volume === 0, state);
  });
  await test('dois dedos: volume A e B ao mesmo tempo', async () => {
    const moved = await at(() => {
      const faders = ['a', 'b'].map((d) => [...document.querySelectorAll(`#channel-${d} input[type=range]`)].at(-1));
      const boxes = faders.map((f) => f.getBoundingClientRect());
      // Dedos de mentira não podem ser "capturados" pelo navegador.
      const capture = Element.prototype.setPointerCapture;
      Element.prototype.setPointerCapture = () => {};
      const send = (type, n, dx, dy) => faders[n].dispatchEvent(new PointerEvent(type, { pointerId: 50 + n, pointerType: 'touch', bubbles: true, cancelable: true, clientX: boxes[n].x + 30 + dx, clientY: boxes[n].y + 10 + dy }));
      send('pointerdown', 0, 0, 0); send('pointerdown', 1, 0, 0);
      send('pointermove', 0, -30, 60); send('pointermove', 1, -30, 60);
      const volumes = [dj.deckA.volume, dj.deckB.volume];
      send('pointerup', 0, 0, 0); send('pointerup', 1, 0, 0);
      Element.prototype.setPointerCapture = capture;
      faders.forEach((f) => { f.value = f.max; f.dispatchEvent(new Event('input', { bubbles: true })); });
      return volumes;
    });
    check(moved[0] < 1 && moved[1] < 1, moved);
  });
  await test('crossfader', async () => {
    await slide('#crossfader', 250);
    check(near(await at(() => dj.crossfader.position), 0.25, 0.01));
  });
  await test('efeitos: todos ligam, fazem som e desligam no deck A', async () => {
    await reset(); await mixerPage('fx');
    for (const [label, id] of [['ECO', 'echo'], ['REVERB', 'reverb'], ['FLANGER', 'flanger'], ['TRANS', 'trans'], ['PHASER', 'phaser'], ['CRUSH', 'crush'], ['FREEZE', 'freeze']]) {
      await page.locator('.fx-effects .btn', { hasText: label }).click();
      await page.click('.fx-on'); await wait(80);
      const on = await at(() => { const u = dj.fxUnits.get(dj.deckA); return [[...u.effects].join('+'), u.on]; });
      await page.click('.fx-on');
      check(on[0] === id && on[1] && !(await at(() => dj.fxUnits.get(dj.deckA).on)), [label, on]);
    }
  });
  await test('efeitos: CRUSH e FREEZE tomam o lugar do som seco e devolvem', async () => {
    await reset(); await mixerPage('fx');
    const levels = () => at(() => {
      const u = dj.fxUnits.get(dj.deckA);
      const rms = (node) => { const ear = dj.ctx.createAnalyser(); node.connect(ear); return new Promise((done) => setTimeout(() => { const d = new Float32Array(2048); ear.getFloatTimeDomainData(d); node.disconnect(ear); done(Math.sqrt(d.reduce((s, v) => s + v * v, 0) / d.length)); }, 120)); };
      return Promise.all([u.dry, u.crush, u.freeze].map(rms)).then(([dry, crush, freeze]) => ({ dry, crush, freeze, gain: u.dry.gain.value }));
    });
    await at(() => dj.fxUnits.get(dj.deckA).setAmount(1));
    for (const id of ['crush', 'freeze']) {
      await page.locator('.fx-effects .btn', { hasText: id.toUpperCase() }).click(); await page.click('.fx-on'); await wait(300);
      const on = await levels(); await page.click('.fx-on'); await wait(300); const off = await levels();
      check(on[id] > 0.005 && on.dry < 0.001 && off[id] < 0.001 && off.gain > 0.999, { id, on, off });
    }
    await at(() => dj.fxUnits.get(dj.deckA).setAmount(0.6));
    await page.locator('.fx-effects .btn', { hasText: 'ECO' }).click();
  });
  await test('efeitos: o quadro liga só com o dedo, dois efeitos juntos e presets guardados', async () => {
    await reset(); await mixerPage('fx');
    const unit = () => at(() => { const u = dj.fxUnits.get(dj.deckA); return { fx: [...u.effects].sort().join('+'), on: u.on, active: u.isActive, division: u.division, amount: u.amount, flanger: u.flanger.gain.value, trans: u.transDepth.gain.value, osc: Boolean(u.transOsc) }; });
    await page.locator('.fx-effects .btn', { hasText: 'FLANGER' }).click();
    await page.click('.fx-join');
    await page.locator('.fx-effects .btn', { hasText: 'TRANS' }).click();
    const box = await page.locator('.fx-pad').boundingBox();
    await page.mouse.move(box.x + box.width * 0.3, box.y + box.height * 0.2); await page.mouse.down(); await wait(250);
    const held = await unit();
    check(held.fx === 'flanger+trans' && held.active && !held.on && held.division === 0.5 && near(held.amount, 0.8, 0.03), held);
    check(held.flanger > 0.4 && held.trans > 0.3 && held.osc, held);
    const osc = () => at(() => { const u = dj.fxUnits.get(dj.deckA); window.sameOsc = window.osc === u.transOsc; window.osc = u.transOsc; return window.sameOsc; });
    await osc(); await page.mouse.move(box.x + box.width * 0.3, box.y + box.height * 0.6, { steps: 4 });
    check(await osc(), 'arrastar a quantidade reiniciou o ritmo do TRANS');
    await page.mouse.up(); await wait(250);
    const free = await unit();
    check(!free.active && free.flanger < 0.02 && free.trans < 0.02 && !free.osc, free);
    // Preset: salva, muda tudo, aplica, sobrevive a reabrir (localStorage) e some ao segurar.
    await page.locator('.fx-preset').first().click();
    await page.click('.fx-join'); await page.locator('.fx-effects .btn', { hasText: 'ECO' }).click();
    check((await unit()).fx === 'echo', await unit());
    await page.locator('.fx-preset').first().click();
    check((await unit()).fx === 'flanger+trans' && !(await unit()).on, await unit());
    check(await at(() => JSON.parse(localStorage['dj-fx-presets'])[0].effects.length === 2), 'não guardou');
    await page.locator('.fx-preset').first().click({ delay: 750 });
    check(await page.locator('.fx-preset').first().textContent() === 'Salvar aqui', 'segurar não apagou');
    // SOS solta tudo.
    await page.click('.fx-on'); await page.click('#panic'); await wait(100);
    check(!(await unit()).active, 'SOS deixou efeito ligado');
    await page.click('.fx-join'); await page.locator('.fx-effects .btn', { hasText: 'ECO' }).click();
  });
  await test('ondas: dois dedos na mesma onda dão zoom, sem empurrar a música', async () => {
    await reset();
    const result = await at(async () => {
      const { waveZoom, setWaveZoom } = await import('./js/wave-zoom.js');
      const wave = document.querySelector('#wave-a'); const other = document.querySelector('#wave-b');
      const capture = Element.prototype.setPointerCapture; Element.prototype.setPointerCapture = () => {};
      const fire = (el, type, id, x) => el.dispatchEvent(new PointerEvent(type, { pointerId: id, clientX: x, clientY: 100, bubbles: true }));
      fire(wave, 'pointerdown', 31, 400); fire(wave, 'pointerdown', 32, 500);
      fire(wave, 'pointermove', 31, 350); fire(wave, 'pointermove', 32, 550);
      const zoomed = [waveZoom(), dj.deckA.nudge];
      fire(wave, 'pointerup', 31, 350); fire(wave, 'pointerup', 32, 550);
      setWaveZoom(1);
      // Um dedo em cada onda: jog, sem zoom.
      fire(wave, 'pointerdown', 33, 400); fire(other, 'pointerdown', 34, 500);
      await new Promise((r) => setTimeout(r, 20));
      fire(wave, 'pointermove', 33, 380); fire(other, 'pointermove', 34, 700);
      const both = [waveZoom(), dj.deckA.nudge];
      fire(wave, 'pointerup', 33, 380); fire(other, 'pointerup', 34, 700);
      Element.prototype.setPointerCapture = capture;
      return { zoomed, both, after: dj.deckA.nudge };
    });
    check(near(result.zoomed[0], 2, 0.05) && result.zoomed[1] === 1, result);
    check(result.both[0] === 1 && result.both[1] > 1 && result.after === 1, result);
  });
  await test('extras: subida, impacto, buzina e sirene fazem som', async () => {
    await at(() => { dj.deckA.stop(); dj.deckB.stop(); }); await mixerPage('extras'); await wait(400);
    // Escuta a saída dos sons de festa e devolve o pico.
    const peak = (ms) => at(async (time) => {
      const ear = dj.ctx.createAnalyser(); dj.sfx.bus.connect(ear);
      const data = new Float32Array(ear.fftSize); let top = 0; const end = performance.now() + time;
      while (performance.now() < end) { ear.getFloatTimeDomainData(data); for (const v of data) top = Math.max(top, Math.abs(v)); await new Promise((r) => setTimeout(r, 15)); }
      dj.sfx.bus.disconnect(ear); return top;
    }, ms);
    for (const name of ['Impacto', 'Buzina', 'Subida']) {
      await extra(name).click();
      // Sem música, a subida leva 4 s e começa baixinho.
      check(await peak(name === 'Subida' ? 3500 : 700) > 0.01, `${name} sem som`); await wait(1500);
    }
    const box = await extra('Sirene').boundingBox();
    await page.mouse.move(box.x + 20, box.y + 15); await page.mouse.down();
    check(await peak(400) > 0.01 && await at(() => dj.sfx.siren !== null), 'sirene sem som');
    await page.mouse.up(); check(await at(() => dj.sfx.siren === null), 'sirene não parou');
  });
  await test('extras: a Virada encurta o loop e solta no começo da frase; tocar de novo cancela', async () => {
    await reset(); await mixerPage('extras');
    await at(() => { const { grid } = dj.deckA; const t = grid.firstBeat + (grid.phraseOffset + 64 + 7) * grid.period; dj.deckA.seek(t - 0.05); });
    const start = await at(() => [dj.deckA.position, dj.ctx.currentTime]);
    await extra('Virada').click();
    const seen = await at(async () => {
      const sizes = []; let filter = 0; let landed = null;
      while (dj.buildUp.isRunning) {
        const beats = dj.deckA.loop?.beats ?? null;
        if (beats !== sizes.at(-1)) sizes.push(beats);
        filter = Math.max(filter, dj.deckA.strip.state.filter);
        await new Promise((r) => setTimeout(r, 5));
      }
      const { grid } = dj.deckA;
      landed = ((dj.deckA.position - grid.firstBeat) / grid.period - grid.phraseOffset) % 16;
      return { sizes: sizes.filter(Boolean), filter, landed, position: dj.deckA.position, time: dj.ctx.currentTime, slip: dj.deckA.slip, loop: dj.deckA.loop, after: dj.deckA.strip.state.filter };
    });
    check(seen.sizes.join() === '1,0.5,0.25' && seen.filter > 0.5 && seen.after === 0 && !seen.slip && !seen.loop, seen);
    check((seen.landed > 15.85 || seen.landed < 0.1) && near(seen.position - start[0], seen.time - start[1], 0.04), { ...seen, start });
    await extra('Virada').click(); await wait(50); await extra('Virada').click();
    check(await at(() => !dj.buildUp.isRunning && !dj.deckA.loop), 'não cancelou');
  });
  await test('extras: freio, rebobinar e duplicar', async () => {
    await mixerPage('extras');
    for (const name of ['Freio', 'Rebobinar']) {
      await reset(); await extra(name).click();
      check(await at(() => !dj.deckA.isPlaying), `${name} não parou o deck`);
    }
    const old = await at(() => dj.deckB.name);
    await reset(); await extra('Duplicar').click(); await wait(60);
    const copy = await at(() => [dj.deckA.name === dj.deckB.name, Math.abs(dj.deckA.position - dj.deckB.position)]);
    check(copy[0] && copy[1] < 0.3, copy);
    await at(() => dj.deckB.stop());
    await page.setInputFiles(`${B}.file-input`, SONGS[1]);
    await page.waitForFunction((name) => dj.deckB.name === name && dj.deckB.grid, old); await wait(200);
  });
  await test('treino: abre as lições, mede, devolve o mixer e sai', async () => {
    const lesson = (n) => page.locator('.lesson').nth(n - 1).click();
    const again = async (n) => { await page.click('.trainer-list'); await lesson(n); };
    const checks = () => at(() => [...document.querySelectorAll('.trainer-checks li')].map((li) => `${li.className}: ${li.textContent}`));
    await at(() => { dj.deckA.stop(); dj.deckB.stop(); dj.deckA.strip.setFilter(0.4); dj.deckB.setVolume(0.6); dj.crossfader.setPosition(0.2); });
    await extra('Treino').click(); await lesson(1); await wait(300);
    check(await at(() => dj.trainer.active && dj.deckA.isPlaying && dj.deckB.isPlaying), 'não começou');
    check(await at(() => getComputedStyle(document.querySelector('#wave-a')).visibility) === 'hidden', 'deu para ver a onda');
    await page.click('.trainer-check');
    check((await checks()).length === 2 && await at(() => !dj.trainer.passed), await checks());
    // Encaixar: põe no lugar por código e confere.
    await again(3); await wait(200);
    await at(() => { const e = dj.deckA.position - dj.deckB.position; dj.deckB.shiftBy(e); }); await wait(200);
    await page.click('.trainer-check');
    check(await at(() => dj.trainer.passed), await checks());
    // Grave: pelos controles de verdade, em cima da frase.
    await page.click('.trainer-list'); check(/feito 1×/.test(await page.locator('.lesson').nth(2).textContent()), 'não contou como feita');
    await lesson(5); await mixerPage('mixer'); await wait(100);
    check(await page.locator('#channel-b .fader').nth(2).inputValue() === '-100', 'grave do B não apareceu zerado');
    await page.waitForFunction(() => /Próxima frase em 1\./.test(document.querySelector('.trainer-hint').textContent), null, { timeout: 15000, polling: 20 });
    await at(() => { for (const [id, v] of [['a', -100], ['b', 0]]) { const f = document.querySelectorAll(`#channel-${id} .fader`)[2]; f.value = v; f.dispatchEvent(new Event('input')); } });
    await page.waitForFunction(() => dj.trainer.result, null, { timeout: 5000 });
    check(await at(() => dj.trainer.passed), await checks());
    // Loop de 4 num compasso, pelos botões.
    await again(8); await wait(100);
    await at(() => { const { grid } = dj.deckA; dj.deckA.seek(grid.firstBeat + (grid.phraseOffset + 32) * grid.period); });
    await page.click('#deck-a .pad-tab:text("LOOP")'); await page.click('#deck-a .pad:text-is("4")');
    await wait(4400); await page.click('#deck-a .pad:text-is("4")');
    await page.waitForFunction(() => dj.trainer.result, null, { timeout: 3000 });
    check((await checks())[0].startsWith('is-ok') && (await checks())[2].startsWith('is-ok'), await checks());
    // Tons: responde certo as cinco.
    await again(10);
    for (let i = 0; i < 5; i++) {
      const right = await at(() => { const s = dj.trainer.state; return s.questions[s.answers.length].right; });
      await page.click(`.trainer-choices .btn:text-is("${right}")`);
    }
    check(await at(() => dj.trainer.passed), await checks());
    await again(1); await page.click('.trainer-exit');
    const after = await at(() => [dj.trainer.active, dj.deckB.isPlaying, dj.playHistory.entries.length]);
    check(!after[0] && !after[1], after);
    await at(() => { dj.deckA.strip.setFilter(0); dj.deckB.setVolume(1); });
    await page.setInputFiles(`${B}.file-input`, SONGS[1]);
    await page.waitForFunction(() => dj.deckB.name === 'Baile 128' && dj.deckB.grid); await wait(200);
  });
  await test('trocar grave no compasso', async () => {
    await mixerPage('mixer'); await reset(); await at(() => dj.deckB.play());
    await page.click('#bass-swap'); await wait(2400);
    const low = await at(() => [dj.deckA.strip.state.low, dj.deckB.strip.state.low]);
    check(low[0] === -26 && low[1] === 0, low);
    await at(() => { dj.deckA.strip.apply({ low: 0, mid: 0, high: 0, filter: 0 }); });
  });
  await test('transição automática: troca de deck e entra no histórico com a técnica', async () => {
    await reset(); await at(() => { dj.playHistory.clear(); dj.playHistory.lastTrack = null; }); await wait(250);
    await page.click('#auto-transition');
    const label = await at(() => dj.performer.lastEntry?.label);
    await page.waitForFunction(() => !dj.performer.isRunning && !dj.autoTransition.isRunning, null, { timeout: 80000 });
    await wait(250);
    check(await at(() => dj.crossfader.position === 1 && dj.deckB.isPlaying && !dj.deckA.isPlaying), 'não trocou');
    const via = await at(() => dj.playHistory.entries.map((e) => e.via));
    check(via[0] === 'manual' && via[1] === label && label, via);
  });
  await test('ouvir antes: calcula a troca, sai no fone, muda o jeito e faz a que você ouviu', async () => {
    await reset(); await page.click('#hear-mix');
    const button = page.locator('.mix-card-listen');
    const text = (selector) => page.locator(selector).textContent();
    const ready = () => page.waitForFunction(() => document.querySelector('.mix-card-listen')?.textContent === 'Ouvir', null, { timeout: 30000 });
    await ready();
    check(await at(() => !dj.cueBus.preview && dj.deckA.isPlaying && !dj.deckB.isPlaying), 'tocou na caixa sem pedir');
    await button.click(); await wait(300);
    check(await at(() => dj.cueBus.previewTime > 0.1 && dj.cueBus.direct.gain.value < 0.1 && !dj.deckB.isPlaying), 'não tocou ou não abaixou a festa');
    await button.click(); await wait(200);
    check(await at(() => dj.cueBus.direct.gain.value > 0.95), 'a festa não voltou');
    const first = await text('.mix-card-plan');
    await page.click('.mix-card-other'); await wait(150); await ready();
    const second = await text('.mix-card-plan');
    check(first.split('.')[0] !== second.split('.')[0], [first, second]);
    await page.click('.mix-card-accept'); await wait(100);
    const done = await at(() => ({ open: dj.mixCard.isOpen, waiting: dj.performer.isWaiting, label: dj.performer.current?.plan.label }));
    check(!done.open && done.waiting && second.startsWith(done.label), { done, second });
    await page.click('#auto-transition'); await wait(100);
    // Com o fone dividido já sai tocando, só do lado do fone.
    await page.click('.mixer-tab[data-page=mixer]'); await page.click('#cue-mode'); await reset(); await page.click('#hear-mix');
    await page.waitForFunction(() => dj.cueBus.previewTime > 0.2, null, { timeout: 30000 });
    check(await at(() => dj.cueBus.mode === 'split' && dj.cueBus.masterInCue.gain.value < 0.05 && dj.cueBus.splitOut.gain.value > 0.95), 'fone');
    await page.click('.mix-card-close'); await wait(150);
    check(await at(() => !dj.cueBus.preview && dj.cueBus.cueLevel.gain.value > 0.95), 'não parou ao fechar');
    await page.click('#cue-mode');
  });
  await test('cancelar antes de entrar: a outra música não toca', async () => {
    await reset(); await page.click('#auto-transition'); await wait(150);
    check(await at(() => dj.performer.isWaiting), 'não ficou esperando');
    await page.click('#auto-transition');
    check(await at(() => !dj.performer.isRunning && !dj.deckB.isPlaying && dj.deckA.isPlaying && dj.performer.lastEntry === null));
  });
  await test('SOS: loop de 8 tempos e efeitos desligados', async () => {
    await reset(); await at(() => dj.fxUnits.get(dj.deckA).toggle());
    await page.click('#panic');
    check(await at(() => dj.deckA.loop?.beats === 8 && !dj.fxUnits.get(dj.deckA).on));
  });
  await test('REC grava um arquivo', async () => {
    await reset(); await page.click('.topbar .btn-rec'); await wait(1500); await page.click('.topbar .btn-rec');
    await page.waitForFunction(() => dj.recorder.result?.blob.size > 1000, null, { timeout: 5000 });
  });
  await test('trocar de modo não mexe no som', async () => {
    await reset();
    const drift = () => at(() => dj.deckA.position - dj.ctx.currentTime);
    const before = await drift();
    await page.click('.topbar .open-home'); await wait(500);
    check(await page.isVisible('.home-now'), 'Início não mostra a música tocando');
    await page.click('#start-easy'); await wait(400); await page.click('.autodj-to-pro'); await wait(200);
    check(near(await drift(), before, 0.02) && await at(() => dj.deckA.isPlaying), await drift() - before);
  });
  await test('reabrir: as músicas e o histórico continuam lá', async () => {
    const songs = await at(() => dj.library.entries.length);
    const played = await at(() => dj.playHistory.entries.length);
    await page.reload(); await allReady(page, songs);
    check(played > 0 && await at(() => dj.playHistory.entries.length) === played, played);
  });
  await context.close();
}

// Carrega 2 músicas na biblioteca e 1 no deck; devolve o que o app calculou.
async function analyze(setup, during = null) {
  const { context, page } = await openApp({ setup });
  await page.evaluate(() => {
    window.longest = 0;
    new PerformanceObserver((list) => { for (const e of list.getEntries()) window.longest = Math.max(window.longest, e.duration); }).observe({ entryTypes: ['longtask'] });
  });
  await page.setInputFiles('#library input[type=file]', SONGS.slice(1));   // a 3ª entra pelo deck
  if (during) await during(page);
  await page.setInputFiles('#deck-a .file-input', SONGS[0]);
  await page.waitForFunction(() => dj.deckA.grid && !dj.deckA.isLoading, null, { timeout: 60000 });
  await allReady(page, 3);
  const result = await page.evaluate(() => ({
    places: [dj.analyzers.deck.lastPlace, dj.analyzers.library.lastPlace],
    longest: window.longest,
    data: JSON.stringify([dj.library.entries.map((e) => e.summary), dj.deckA.tempo, dj.deckA.grid, dj.deckA.loudnessDb,
      Array.from(dj.deckA.waveform.peaks), Array.from(dj.deckA.waveform.bands.low)]),
  }));
  await context.close();
  return result;
}

async function analysisTests() {
  const inWorker = await analyze();
  await test('análise: roda no Worker, sem travar a tela', async () => {
    check(inWorker.places.join() === 'worker,worker', inWorker.places);
    check(inWorker.longest < 150, `travou ${Math.round(inWorker.longest)} ms`);
  });
  await test('análise: sem Worker, faz na página e dá o mesmo resultado', async () => {
    const inPage = await analyze(() => { window.Worker = class { constructor() { throw new Error('bloqueado'); } }; });
    check(inPage.places.join() === 'page,page', inPage.places);
    check(inPage.data === inWorker.data, 'resultados diferentes');
  });
  await test('análise: o Worker morre no meio e a música não se perde', async () => {
    const died = await analyze(null, async (page) => {
      await page.waitForFunction(() => dj.analyzers.library.pending.size > 0, null, { polling: 5 });
      await page.evaluate(() => dj.analyzers.library.worker.onerror());
    });
    check(died.data === inWorker.data, 'resultados diferentes');
  });
  await test('análise: trocar de música no meio do carregamento vale a última', async () => {
    const { context, page } = await openApp();
    await page.setInputFiles('#deck-a .file-input', SONGS[0]);
    await page.setInputFiles('#deck-a .file-input', SONGS[1]);
    await page.waitForFunction(() => dj.deckA.grid && !dj.deckA.isLoading, null, { timeout: 30000 });
    await page.waitForTimeout(1500);
    const deck = await page.evaluate(() => [dj.deckA.name, dj.deckA.bpm]);
    check(deck[0] === 'Baile 128' && near(deck[1], 128, 0.1), deck);
    await context.close();
  });
}

async function autoDjTest(frozen) {
  const { context, page } = await openApp({ mode: 'easy', freezable: true });
  await page.setInputFiles('.autodj-empty .autodj-add-input', SONGS);
  await allReady(page, 3);
  await page.click('.btn-autodj-toggle');
  await page.waitForFunction(() => dj.deckA.isPlaying && dj.deckB.isLoaded && !dj.deckB.isLoading, null, { timeout: 20000 });
  await page.evaluate((freeze) => { window.frozen = freeze; dj.deckA.seek(dj.deckA.duration - 40); }, frozen);
  // Mistura de verdade = os dois decks tocando juntos.
  await page.waitForFunction(() => dj.deckA.isPlaying && dj.deckB.isPlaying, null, { timeout: 40000, polling: 200 });
  await page.waitForFunction(() => dj.autoDj.current === dj.deckB && !dj.performer.isRunning, null, { timeout: 60000, polling: 200 });
  const via = await page.evaluate(() => dj.playHistory.entries.map((e) => e.via));
  check(via[0] === 'Auto DJ' && via.length === 2 && via[1] !== 'Auto DJ', via);
  await context.close();
}

// Ouvir antes no Auto DJ: a técnica que você deixou é a que acontece.
async function autoDjPreviewTest() {
  const { context, page } = await openApp({ mode: 'easy' });
  await page.setInputFiles('.autodj-empty .autodj-add-input', SONGS);
  await allReady(page, 3);
  await page.evaluate(() => dj.transitionVoices.setEnabled(false));   // sem esperar a IA da voz
  await page.click('.btn-autodj-toggle');
  await page.waitForFunction(() => dj.autoDj.preview, null, { timeout: 20000 });
  await page.evaluate(() => dj.deckA.seek(dj.autoDj.preview.musicStart - 40)); await page.waitForTimeout(400);
  const before = await page.evaluate(() => dj.autoDj.preview.style);
  await page.click('.autodj-hear');
  const ready = () => page.waitForFunction(() => document.querySelector('.mix-card-listen')?.textContent === 'Ouvir', null, { timeout: 30000 });
  await ready(); await page.click('.mix-card-other'); await page.waitForTimeout(150); await ready();
  const chosen = await page.evaluate(() => { const p = dj.autoDj.preview; return { style: p.style, musicStart: p.musicStart, toOffset: p.toOffset }; });
  check(chosen.style !== before, { before, chosen });
  await page.click('.mix-card-close');
  await page.waitForFunction(() => dj.performer.isRunning, null, { timeout: 60000, polling: 100 });
  const real = await page.evaluate(() => { const p = dj.performer.current.plan; return { style: p.style, musicStart: p.musicStart, toOffset: p.toOffset }; });
  check(real.style === chosen.style && near(real.musicStart, chosen.musicStart, 0.001) && near(real.toOffset, chosen.toOffset, 0.005), { chosen, real });
  await page.waitForFunction(() => dj.deckB.isPlaying && dj.deckA.isPlaying && !dj.performer.isWaiting, null, { timeout: 40000, polling: 100 });
  await context.close();
}

// Cada fim de música puxa a próxima: dá para ver a ordem sem esperar as músicas inteiras.
async function autoDjRepeatTest() {
  const { context, page } = await openApp({ mode: 'easy' });
  await page.setInputFiles('.autodj-empty .autodj-add-input', SONGS);
  await allReady(page, 3);
  // A mesma música escolhida de novo (o iPhone muda a data) e uma cópia com outro nome.
  await page.evaluate(() => {
    const { file } = dj.library.entries[0];
    dj.library.addFiles([new File([file], file.name, { lastModified: 1 }), new File([file], file.name.replace('.wav', ' (1).wav'))]);
  });
  await allReady(page, 4);
  const order = [];
  const play = async (count) => {
    await page.evaluate(() => dj.autoDj.start());
    for (let i = 0; i < count; i++) {
      await page.waitForFunction(() => dj.autoDj.current?.isPlaying && !dj.autoDj.busy && dj.autoDj.preview, null, { timeout: 30000 });
      order.push(await page.evaluate(() => {
        const { autoDj } = dj;
        if (!autoDj.held) autoDj.toggleHold();
        window.before = autoDj.current;
        autoDj.current.seek(autoDj.current.duration - 0.4);
        return autoDj.current.name.replace(' (1)', '');
      }));
      await page.waitForFunction(() => dj.autoDj.current !== window.before && dj.autoDj.current.isPlaying, null, { timeout: 30000 });
      await page.evaluate(() => { dj.autoDj.preview = null; });
    }
  };
  await play(2);
  // Só há 3 músicas: a tela avisa, e a fila recusa a que já tocou (o 2º toque insiste).
  await page.waitForFunction(() => dj.autoDj.current?.isPlaying && !dj.autoDj.busy, null, { timeout: 30000 });
  await page.locator('.autodj-runout').waitFor();
  const note = await page.textContent('.autodj-runout p');
  check(/última música nova/.test(note), note);
  await page.click('.autodj-library');
  const heardRow = page.locator('.track-row', { hasText: order[0] }).first();
  await heardRow.locator('.btn-queue').click();
  check(/Já tocou às/.test(await page.textContent('.library-toast')) && await page.evaluate(() => !dj.autoDj.queue.length), 'recusa');
  await heardRow.locator('.btn-queue').click();
  check(await page.evaluate(() => dj.autoDj.queuedIds.length) === 1, 'aceita no 2º toque');
  await page.evaluate(() => { dj.autoDj.queuedIds.forEach((id) => dj.autoDj.unqueue(id)); dj.autoDj.again.clear(); });
  await page.click('#library .library-close');
  // A última acaba: silêncio, sem repetir. Só volta com "Pode repetir".
  await page.evaluate(() => dj.autoDj.current.seek(dj.autoDj.current.duration - 0.4));
  await page.waitForFunction(() => dj.autoDj.endedPending, null, { timeout: 10000 });
  await page.waitForTimeout(1500);
  check(await page.evaluate(() => !dj.deckA.isPlaying && !dj.deckB.isPlaying && dj.autoDj.enabled), 'não repete sozinho');
  await page.click('.autodj-runout .btn');
  await page.waitForFunction(() => dj.autoDj.current.isPlaying, null, { timeout: 30000 });
  await page.evaluate(() => { dj.autoDj.preview = null; });
  await play(3);
  check(new Set(order.slice(0, 2)).size === 2 && order.slice(3).every((name, i) => name !== order[i + 2]), order);
  // Fechou e abriu: continua sabendo o que tocou por último.
  const last = await page.evaluate(() => { dj.autoDj.stop(); return dj.autoDj.current.name.replace(' (1)', ''); });
  await page.reload(); await allReady(page, 4);
  await page.mouse.click(5, 5);
  order.length = 0;
  await page.evaluate(() => dj.autoDj.setRepeatOk(true));
  await play(1);
  check(order[0] !== last, { last, order });
  await context.close();
}

async function offlineTest(cutInternet) {
  const { context, page } = await openApp();
  await page.evaluate(() => navigator.serviceWorker.ready);
  await cutInternet(context);
  await page.reload();
  await page.waitForFunction(() => window.dj, null, { timeout: 15000 });
  await page.click('#start-pro');   // o app sempre abre no Início
  await page.setInputFiles('#deck-a .file-input', SONGS[0]);
  await page.waitForFunction(() => dj.deckA.grid, null, { timeout: 20000 });
  await page.click('#deck-a .btn-play'); await page.waitForTimeout(400);
  const state = await page.evaluate(async () => {
    await document.fonts.ready;
    return { playing: dj.deckA.position > 0.1, keylock: Boolean(dj.deckA.keylockNode), worker: dj.analyzers.deck.lastPlace === 'worker', font: document.fonts.check('700 16px Archivo') };
  });
  check(state.playing && state.keylock && state.worker && state.font, state);
  await context.close();
}

const onlyOthers = only && ['auto dj', 'offline', 'análise'].some((name) => name.includes(only) || only.includes(name));
if (!onlyOthers) await proTests();
if (!onlyOthers || 'análise'.includes(only)) await analysisTests();
await test('voz: chega depois da música, vinda do Worker, e some ao trocar', async () => {
  const { context, page } = await openApp();
  await page.setInputFiles('#deck-a .file-input', SONGS[0]);
  await page.waitForFunction(() => dj.deckA.isLoaded, null, { timeout: 20000 });
  const early = await page.evaluate(() => dj.deckA.voice === null);
  await page.waitForFunction(() => dj.deckA.voice, null, { timeout: 30000 });
  const state = await page.evaluate(() => {
    const { chances, regions } = dj.deckA.voice;
    return { worker: dj.analyzers.deck.lastPlace === 'worker', half: Math.abs(chances.length / 2 - dj.deckA.duration), regions };
  });
  check(early && state.worker && state.half < 2 && Array.isArray(state.regions), { early, ...state });
  const first = await page.evaluate(() => dj.deckA.name);
  await page.setInputFiles('#deck-a .file-input', SONGS[1]);
  await page.waitForFunction((old) => !dj.deckA.isLoading && dj.deckA.voice && dj.deckA.name !== old, first, { timeout: 30000 });
  await context.close();
});
await test('sampler: toca, segura, loop no compasso, arquivo, pegar do deck, SOS e reabrir', async () => {
  const { context, page } = await openApp();
  await page.click('.mixer-tab[data-page=sampler]');
  const pads = page.locator('.sampler-pad');
  const state = (i) => page.evaluate((index) => dj.sampler.stateOf(index), i);
  await page.waitForFunction(() => dj.sampler.pads.slice(0, 8).every((pad) => pad?.buffer));
  // Som de verdade saindo.
  await pads.nth(2).click();
  const peak = await page.evaluate(async () => {
    const ear = dj.ctx.createAnalyser(); dj.sampler.bus.connect(ear);
    const data = new Float32Array(ear.fftSize); let top = 0;
    for (let i = 0; i < 25; i++) { ear.getFloatTimeDomainData(data); for (const v of data) top = Math.max(top, Math.abs(v)); await new Promise((r) => setTimeout(r, 15)); }
    return top;
  });
  check(peak > 0.05, `sem som: ${peak}`);
  // Apito: só enquanto segura.
  const box = await pads.nth(3).boundingBox();
  await page.mouse.move(box.x + 20, box.y + 20); await page.mouse.down(); await page.waitForTimeout(150);
  check(await state(3) === 'playing', 'apito não tocou');
  await page.mouse.up(); check(await state(3) === '', 'apito não parou');
  // Tecla 1.
  await page.keyboard.press('1'); check(await state(0) === 'playing', 'tecla 1');
  // Loop: espera o compasso da música e acompanha o BPM dela.
  await page.setInputFiles('#deck-a .file-input', SONGS[0]);
  await page.waitForFunction(() => dj.deckA.grid && !dj.deckA.isLoading, null, { timeout: 20000 });
  await page.evaluate(() => { dj.deckA.seek(20); dj.deckA.play(); dj.crossfader.setPosition(0); });
  await pads.nth(6).click();
  await page.waitForFunction(() => dj.sampler.stateOf(6) === 'playing', null, { timeout: 4000 });
  await page.evaluate(() => { dj.deckA.rate = 1; });
  await page.waitForTimeout(2500);
  const loop = await page.evaluate(() => {
    const voice = dj.sampler.voices.get(6);
    const clock = dj.sampler.clock();
    const off = (((voice.beat + (dj.ctx.currentTime - voice.checkedAt) * voice.rate * 8 / voice.pad.buffer.duration) / voice.fold - clock.beat + 1000.5) % 1) - 0.5;
    return { off, bpm: (voice.rate * 8 * 60) / voice.pad.buffer.duration / voice.fold, song: dj.deckA.currentBpm };
  });
  check(Math.abs(loop.off) < 0.05 && near(loop.bpm, loop.song, 2), loop);
  await page.click('#panic'); check(await page.evaluate(() => dj.sampler.voices.size) === 0, 'SOS não parou o sampler');
  // Banco 2: arquivo num botão, 8 tempos do deck em outro.
  await page.locator('.sampler-banks .btn').nth(1).click();
  await pads.nth(0).click();
  await page.setInputFiles('.sampler-sheet input[type=file]', SONGS[1]);
  await page.waitForFunction(() => dj.sampler.pads[8]?.buffer, null, { timeout: 20000 });
  check(await page.evaluate(() => dj.sampler.pads[8].buffer.duration) <= 30.01, 'arquivo não foi cortado em 30 s');
  await page.fill('.sampler-sheet .sheet-input', 'Vinheta'); await page.click('.sampler-sheet .btn-add');
  await page.evaluate(() => dj.deckA.setLoop(null));
  await pads.nth(1).click();
  await page.click('.sampler-sheet .btn:text("Do deck A")');
  await page.waitForFunction(() => dj.sampler.pads[9]?.buffer, null, { timeout: 10000 });
  const grabbed = await page.evaluate(() => ({ seconds: dj.sampler.pads[9].buffer.duration, wanted: 8 * dj.deckA.grid.period, mode: dj.sampler.pads[9].mode }));
  check(near(grabbed.seconds, grabbed.wanted, 0.01) && grabbed.mode === 'loop', grabbed);
  await page.click('.sampler-sheet .btn-add');
  await page.waitForTimeout(300);
  // Reabrir: tudo continua lá.
  await page.reload(); await page.waitForFunction(() => window.dj); await page.click('#start-pro');
  await page.click('.mixer-tab[data-page=sampler]');
  await page.waitForFunction(() => dj.sampler.pads[8]?.buffer && dj.sampler.pads[9]?.buffer, null, { timeout: 15000 });
  check((await pads.nth(0).textContent()).includes('Vinheta'), await pads.nth(0).textContent());
  await context.close();
});
await test('relatório: conta o set, apaga um, e cabe no iPad e no iPhone', async () => {
  const setup = () => {
    if (localStorage.getItem('dj-history')) return;
    const hour = 3600000; const old = Date.now() - 50 * hour;
    const vias = ['Auto DJ', 'Troca de grave', 'Mistura longa', 'Troca de grave', 'Corte no 1'];
    localStorage.setItem('dj-history', JSON.stringify(vias.map((via, i) => ({ at: old + i * 180000, name: `Uma música de nome bem comprido ${i % 4}`, bpm: 124 + i, key: '8A', energy: 3 + i, via, seconds: 180 }))));
  };
  for (const viewport of [IPAD, { width: 393, height: 852 }]) {
    const { context, page } = await openApp({ viewport, setup });
    if (viewport === IPAD) {   // uma tocada de verdade entra com energia e tempo no ar
      await page.setInputFiles('#deck-a .file-input', SONGS[0]);
      await allReady(page, 1);
      await page.evaluate(() => { dj.crossfader.setPosition(0); dj.deckA.play(); });
      await page.waitForFunction(() => dj.playHistory.entries.length === 6 && dj.playHistory.entries.at(-1).seconds > 1.5 && dj.playHistory.entries.at(-1).energy, null, { timeout: 8000 });
      const live = await page.evaluate(() => dj.playHistory.entries.at(-1));
      check(live.energy >= 1 && live.name === 'Casa 124', live);
      await page.evaluate(() => dj.deckA.stop());
    }
    await page.click('.open-home'); await page.click('[data-go=openHistory]');
    await page.locator('.history-day .btn').last().click();
    const text = await page.textContent('.report-sheet');
    check(/15 min/.test(text) && /5, 4 diferentes/.test(text) && /126, de 124 a 128/.test(text) && /Troca de grave2/.test(text), text);
    const over = await page.evaluate(() => { const d = document.querySelector('.report-sheet'); const h = document.querySelector('#history .library-header'); return [d.scrollWidth - d.clientWidth, h.scrollWidth - h.clientWidth]; });
    check(Math.max(...over) <= 1, over);
    const before = await page.evaluate(() => dj.playHistory.entries.length);
    await page.click('.report-remove'); await page.click('.report-remove');
    check(await page.evaluate(() => dj.playHistory.entries.length) === before - 5, 'não apagou só o set');
    await context.close();
  }
});
await test('assistente: vê o problema, o botão resolve, e a música não para', async () => {
  const { context, page } = await openApp();
  await page.setInputFiles('.library-add-input, #library input[type=file]', SONGS);
  await allReady(page, 3);
  const open = async () => { await page.click('.mixer-tab[data-page=extras]'); await page.locator('.extra-btn', { hasText: 'Assistente' }).click(); };
  const act = (name) => page.locator('.assistant-act', { hasText: name }).first().click();
  await open();
  await act('Pôr no A'); await page.waitForFunction(() => dj.deckA.grid && !dj.deckA.isLoading, null, { timeout: 15000 });
  await act('Tocar o A'); check(await page.evaluate(() => dj.deckA.isPlaying), 'não tocou');
  await act('Pôr no B'); await page.waitForFunction(() => dj.deckB.grid && !dj.deckB.isLoading, null, { timeout: 15000 });
  check(/Boa saída|Já dá para trocar/.test(await page.textContent('.assistant-todo')), await page.textContent('.assistant-todo'));
  // Grave esquecido no zero: ele percebe sozinho e devolve.
  await page.evaluate(() => dj.deckA.strip.setEq('low', -26));
  await page.waitForSelector('.assistant-act:text("Devolver o grave")'); await act('Devolver o grave');
  check(await page.evaluate(() => dj.deckA.strip.state.low) === 0, 'grave não voltou');
  // Dois tocando em velocidades diferentes.
  await page.evaluate(() => { dj.crossfader.setPosition(0.4); dj.deckB.setRate(1.03); dj.deckB.play(); });
  await page.waitForSelector('.assistant-act:text("SYNC no B")'); await act('SYNC no B');
  check(await page.evaluate(() => Math.abs(dj.deckA.currentBpm - dj.deckB.currentBpm)) < 0.05, 'SYNC');
  await page.waitForSelector('.assistant-act:text("Trocar grave")'); await act('Trocar grave');
  await page.waitForFunction(() => dj.deckA.strip.state.low < -20 && dj.deckB.strip.state.low === 0, null, { timeout: 5000 });
  check(await page.evaluate(() => dj.deckA.isPlaying && dj.deckB.isPlaying), 'algo parou');
  await page.locator('.assistant .sheet-actions .btn').click();
  check(await page.locator('.assistant').count() === 0, 'não fechou');
  // Pergunta que leva à lição.
  await page.evaluate(() => { dj.deckA.stop(); dj.deckB.stop(); });
  await open(); await page.locator('.assistant-help summary').nth(4).click(); await page.locator('.assistant-help details[open] .assistant-act').click();
  check(await page.evaluate(() => dj.trainer.lesson?.id) === 'eq', 'lição errada');
  await context.close();
});
await test('quatro decks: C e D tocam no lado certo, trocam de painel e saem da memória', async () => {
  const { context, page } = await openApp();
  const show = (label) => page.locator(`.deck:not(.is-behind) .deck-flip[data-deck="${label}"]`).click();
  const load = async (label, file) => {
    await page.setInputFiles(`#deck-${label.toLowerCase()} .file-input`, file);
    await page.waitForFunction((l) => dj.four.decks[l].grid && !dj.four.decks[l].isLoading, label, { timeout: 15000 });
  };
  await load('A', SONGS[0]); await load('B', SONGS[1]);
  await page.click('#deck-a .btn-play');
  await page.click('.mixer-tab[data-page=extras]');
  await page.locator('.extra-btn', { hasText: '4 decks' }).click();
  check(await page.evaluate(() => dj.deckA.isPlaying && document.body.classList.contains('four-decks')), 'ligou sem parar a música');
  check(await page.locator('.waves canvas:visible').count() === 4, 'quatro ondas');
  await show('C'); await load('C', SONGS[1]);
  check(await page.locator('#deck-a').isHidden() && await page.locator('#deck-c').isVisible(), 'painel C');
  await page.click('#deck-c .btn-sync'); await page.click('#deck-c .btn-play');
  check(await page.evaluate(() => { const { C } = dj.four.decks; return C.isPlaying && dj.deckA.isPlaying && Math.abs(C.currentBpm - dj.deckA.currentBpm) < 0.05; }), 'C segue o que toca');
  await show('D'); await load('D', SONGS[0]); await page.click('#deck-d .btn-play');
  // Som de verdade: com o crossfader todo no A, C passa e D não.
  const level = (label, position) => page.evaluate(async ([l, p]) => {
    const { decks } = dj.four;
    dj.crossfader.setPosition(p);
    for (const d of Object.values(decks)) d.setVolume(d.label === l ? 1 : 0);
    const tap = dj.ctx.createAnalyser(); dj.limiter.connect(tap);
    await new Promise((r) => setTimeout(r, 500));
    let peak = 0; const data = new Float32Array(tap.fftSize);
    for (let i = 0; i < 12; i++) { tap.getFloatTimeDomainData(data); peak = Math.max(peak, ...data.map(Math.abs)); await new Promise((r) => setTimeout(r, 60)); }
    dj.limiter.disconnect(tap);
    return peak;
  }, [label, position]);
  check(await level('C', 0) > 0.05 && await level('C', 1) < 0.01, 'C no lado do A');
  check(await level('D', 1) > 0.05 && await level('D', 0) < 0.01, 'D no lado do B');
  // Volume de quem está atrás (A) e canal próprio, efeito e fone do C.
  await page.click('.mixer-tab[data-page=mixer]');
  check(await page.locator('.behind-deck .fader').count() === 2 && await page.locator('#channel-c').isVisible(), 'mixer');
  await page.evaluate(() => { const f = document.querySelector('.behind-deck .fader'); f.value = 40; f.dispatchEvent(new Event('input', { bubbles: true })); });
  check(await page.evaluate(() => dj.deckA.volume) === 0.4, 'volume de trás');
  await page.click('#channel-c .btn-cue');
  check(await page.evaluate(() => dj.cueBus.isCued(dj.four.decks.C)), 'CUE do C');
  await page.click('.mixer-tab[data-page=fx]'); await page.click('.fx-deck-c'); await page.click('.fx-on');
  check(await page.evaluate(() => dj.fxUnits.get(dj.four.decks.C).isActive), 'efeito no C');
  // Não desliga com C tocando; parado, solta a memória.
  await page.click('.mixer-tab[data-page=extras]');
  await page.locator('.extra-btn', { hasText: '4 decks' }).click();
  check(await page.evaluate(() => dj.four.isOn), 'desligou com música tocando');
  // Auto DJ: usa A e B, e os outros saem.
  await page.evaluate(() => { dj.deckB.stop(); dj.deckA.setVolume(1); dj.crossfader.setPosition(0); dj.autoDj.start(); });
  await page.waitForFunction(() => !dj.four.extras.some((d) => d.isPlaying), null, { timeout: 8000 });
  check(await page.evaluate(() => dj.deckA.isPlaying), 'A parou');
  await page.evaluate(() => dj.autoDj.stop());
  await page.locator('.extra-btn', { hasText: '4 decks' }).click();
  check(await page.evaluate(() => !dj.four.isOn && dj.four.decks.C.buffer === null && dj.four.decks.D.buffer === null && !dj.cueBus.isCued(dj.four.decks.C)), 'memória');
  check(await page.locator('#deck-a').isVisible() && await page.locator('.waves canvas:visible').count() === 2, 'voltou a dois');
  await context.close();
});
// Dois decks com a "voz" já pronta, A tocando aos 20 s.
async function fakeVoices(page) {
  // "Voz" de mentira, já pronta: aqui o que se testa é a transição, não a rede.
  await page.evaluate(() => {
    dj.transitionVoices.maker.prepare = () => {};
    for (const deck of [dj.deckA, dj.deckB]) {
      const { buffer } = deck;
      const track = dj.ctx.createBuffer(1, buffer.length, buffer.sampleRate);
      track.getChannelData(0).set(buffer.getChannelData(0).map((v) => v * 0.5));
      dj.voiceMaker.byBuffer.set(buffer, { id: 0, track, have: new Set(), count: 1, progress: 1, done: true, error: null });
    }
    dj.crossfader.setPosition(0); dj.deckA.seek(20); dj.deckA.play();
  });
}
await test('voz nas transições: uma voz por vez, cancela limpo e termina inteira', async () => {
  const { context, page } = await openApp();
  await page.setInputFiles('#deck-a .file-input', SONGS[0]);
  await page.setInputFiles('#deck-b .file-input', SONGS[1]);
  await page.waitForFunction(() => dj.deckA.grid && dj.deckB.grid && !dj.deckA.isLoading && !dj.deckB.isLoading, null, { timeout: 20000 });
  await fakeVoices(page);
  const gains = () => page.evaluate(() => [dj.deckA, dj.deckB].map((d) => [d.fullGain.gain.value, d.voiceGain.gain.value]));
  const start = () => page.evaluate(async () => {
    const { planStyled } = await import('/js/transition-planner.js');
    const v = dj.transitionVoices;
    const plan = planStyled(dj.deckA, dj.deckB, { mixOutTime: 100, energy: 6 }, { dropTime: null, energy: 6 }, dj.ctx.currentTime,
      { immediate: true, forcedStyle: 'bassSwap', keyLabel: 'mesmo tom', hasVoice: v.ready });
    dj.performer.start(plan, dj.deckA, dj.deckB, 1);
    window.plan = plan;
    return { stems: plan.stems, style: plan.style, fromSings: plan.fromSings };
  });
  const until = (beat) => page.waitForFunction((b) => dj.ctx.currentTime > plan.startTime + b * plan.beatClock, beat, { timeout: 60000 });
  const chosen = await start();
  check(chosen.stems && chosen.style === 'bassSwap', chosen);
  await until(4);
  let [a, b] = await gains();
  check(near(a[0], 1, 0.02) && near(a[1], chosen.fromSings ? 0 : -1, 0.05), { quando: 'antes da troca, a que sai', a });
  if (chosen.fromSings) check(near(b[0], 1, 0.02) && near(b[1], -1, 0.05), { quando: 'antes da troca, a nova sem voz', b });
  await page.evaluate(() => dj.performer.cancel());
  await page.waitForTimeout(150);
  check(await page.evaluate(() => !dj.deckA.stemsAutomated && !dj.deckB.stemsAutomated), 'cancelou e a voz ficou presa');
  // De novo, agora até o fim.
  await page.evaluate(() => { dj.deckB.stop(); dj.deckB.seek(0); dj.deckB.setStem('full'); dj.crossfader.setPosition(0); dj.deckA.setStem('full'); dj.deckA.seek(20); if (!dj.deckA.isPlaying) dj.deckA.play(); });
  await start();
  await page.waitForFunction(() => !dj.performer.isRunning, null, { timeout: 90000 });
  await page.waitForTimeout(100);
  [a, b] = await gains();
  check(near(b[0], 1, 0.01) && near(b[1], 0, 0.01), { quando: 'no fim, a nova inteira', b });
  check(await page.evaluate(() => dj.deckB.isPlaying && !dj.deckA.isPlaying && dj.deckB.stem === 'full'), 'fim');
  await context.close();
});
await test('voz nas transições: afina só na hora, picota no ritmo e volta ao normal', async () => {
  const { context, page } = await openApp();
  await page.setInputFiles('#deck-a .file-input', SONGS[0]);
  await page.setInputFiles('#deck-b .file-input', SONGS[1]);
  await page.waitForFunction(() => dj.deckA.grid && dj.deckB.grid && dj.deckA.keylockNode && !dj.deckA.isLoading && !dj.deckB.isLoading, null, { timeout: 20000 });
  await fakeVoices(page);
  const start = (style, tune) => page.evaluate(async ([forcedStyle, semis]) => {
    const { planStyled } = await import('/js/transition-planner.js');
    const { deckA, deckB, transitionVoices, performer } = dj;
    performer.cancel(); deckB.stop(); deckA.setStem('full'); dj.crossfader.setPosition(0); deckA.seek(20); if (!deckA.isPlaying) deckA.play();
    window.plan = { ...planStyled(deckA, deckB, { mixOutTime: 100, energy: 6 }, { dropTime: null, energy: 6 }, dj.ctx.currentTime,
      { immediate: true, forcedStyle, keyLabel: 'mesmo tom', hasVoice: transitionVoices.ready, voiceHeard: () => 1 }), tune: semis };
    performer.start(plan, deckA, deckB, 1);
    return plan.style;
  }, [style, tune]);
  const until = (beat) => page.waitForFunction((b) => dj.ctx.currentTime > plan.startTime + b * plan.beatClock, beat, { timeout: 60000 });
  const pitch = () => page.evaluate(() => dj.deckA.keylockNode.parameters.get('pitch').value);
  check(await start('acapella', 2) === 'acapella', 'acapella não entrou');
  await until(2);
  check(near(await pitch(), 1, 0.001), 'afinou antes da troca');
  await until(await page.evaluate(() => plan.swapBeat + 1));
  check(near(await pitch(), 2 ** (2 / 12), 0.001), `voz não afinou: ${await pitch()}`);
  await page.evaluate(() => dj.performer.cancel());
  await page.waitForTimeout(150);
  check(near(await pitch(), 1, 0.001), 'cancelou e a voz ficou afinada');
  check(await start('chop', 0) === 'chop', 'picote não entrou');
  await until(1);
  const count = await page.evaluate(() => dj.performer.current.extraSources.length);
  check(count > 10, `só ${count} pedaços`);
  // Só a voz da música cala; a batida segue até os 2 últimos tempos.
  check(await page.evaluate(() => Math.abs(dj.deckA.fullGain.gain.value - 1) < 0.05 && Math.abs(dj.deckA.voiceGain.gain.value + 1) < 0.05), 'voz original não calou');
  await page.evaluate(() => dj.performer.cancel());
  await page.waitForTimeout(150);
  check(await page.evaluate(() => dj.deckA.stem === 'full' && Math.abs(dj.deckA.voiceGain.gain.value) < 0.05), 'cancelou o picote e a voz não voltou');
  await start('chop', 0);
  await page.waitForFunction(() => !dj.performer.isRunning, null, { timeout: 60000 });
  check(await page.evaluate(() => dj.deckB.isPlaying && !dj.deckA.isPlaying), 'fim');
  await context.close();
});
await test('mashup: entra na frase, uma voz por vez, volta inteiro, e pular tira da frente', async () => {
  const { context, page } = await openApp({ mode: 'easy' });
  await page.setInputFiles('.autodj-empty .autodj-add-input', SONGS);
  await allReady(page, 3);
  await page.click('.btn-autodj-toggle');
  await page.waitForFunction(() => dj.autoDj.preview && dj.autoDj.current.voice && dj.autoDj.nextDeck.voice, null, { timeout: 40000 });
  // "Voz" de mentira, pronta na hora: aqui se testa o show, não a rede.
  await page.evaluate(() => {
    const { voiceMaker: maker, autoDj, mashup, ctx } = dj;
    maker.prepare = (buffer) => {
      if (maker.jobOf(buffer)?.done) return;
      const track = ctx.createBuffer(1, buffer.length, buffer.sampleRate);
      track.getChannelData(0).set(buffer.getChannelData(0).map((v) => v * 0.5));
      maker.byBuffer.set(buffer, { id: 0, track, have: new Set(), count: 1, progress: 1, done: true, error: null });
    };
    for (const deck of autoDj.env.decks) {
      const count = Math.ceil(deck.duration * 2);
      deck.voice = { chances: new Array(count).fill(1), regions: [{ start: 0, end: deck.duration }] };
    }
    autoDj.setLength('full');
    // Só a próxima serve de convidada, no mesmo tom.
    const [now, next] = [autoDj.current, autoDj.nextDeck].map((d) => mashup.env.entryOf(d));
    mashup.badGuests = new Set(dj.library.entries.filter((e) => e !== now && e !== next).map((e) => e.id));
    next.summary = { ...next.summary, key: now.summary.key, keyIn: null };
    Object.defineProperty(mashup, 'pace', { value: 0.05 });
  });
  await page.click('.btn-mashup');
  await page.locator('.mashup-level').nth(1).click();
  await page.click('.mashup-now');
  await page.click('.mashup-close');
  await page.waitForFunction(() => dj.mashup.isLive, null, { timeout: 60000, polling: 50 }).catch(async () => {
    throw new Error(`não entrou: ${JSON.stringify(await page.evaluate(() => ({ note: dj.mashup.note, phase: dj.mashup.phase, limit: dj.autoDj.preview?.musicStart, pos: dj.autoDj.current.position, songs: dj.library.entries.map((e) => [e.name, e.summary.bpm, e.summary.key?.camelot, e.summary.duration]), pace: dj.mashup.pace, level: dj.mashup.level.id, first: dj.autoDj.enteredAt })))}`);
  });
  check(await page.locator('.mashup-map').isVisible() && await page.locator('.mashup-lane').count() === 2, 'mapa');
  const state = () => page.evaluate(() => {
    const { host, guest } = dj.mashup.show.cast;
    const level = (deck) => { const full = deck.fullGain.gain.value; return { beat: full, voice: full + deck.voiceGain.gain.value }; };
    const part = dj.mashup.show.parts.find((p) => dj.mashup.beat < p.to);
    return { host: level(host.deck), guest: level(guest.deck), part, phase: (dj.mashup.show.start - host.deck.grid.firstBeat) / host.deck.grid.period - host.deck.grid.phraseOffset };
  });
  await page.waitForFunction(() => dj.mashup.beat > 3, null, { timeout: 60000, polling: 30 });
  const s = await state();
  check(near(s.phase / 16, Math.round(s.phase / 16), 0.01), { quando: 'fora da frase', s });
  check(s.part.voice === 'guest' && s.host.voice < 0.05 && s.host.beat > 0.95 && s.guest.voice > 0.2 && s.guest.beat < 0.05, s);
  await page.waitForFunction(() => !dj.mashup.isLive, null, { timeout: 60000, polling: 50 });
  await page.waitForTimeout(600);
  check(await page.evaluate(() => { const d = dj.autoDj.current; return d.isPlaying && near(d.fullGain.gain.value, 1) && near(d.voiceGain.gain.value, 0) && near(d.strip.bands.low.gain.value, 0); function near(a, b) { return Math.abs(a - b) < 0.02; } }), 'a música não voltou inteira');
  check(await page.evaluate(() => dj.mashup.env.decks.every((d) => !d.buffer)), 'C e D não soltaram a memória');
  // Outro show, e "Pular" no meio dele.
  await page.evaluate(() => dj.mashup.now());
  await page.waitForFunction(() => dj.mashup.isLive && dj.mashup.beat > 1, null, { timeout: 90000, polling: 50 });
  await page.click('.btn-autodj-skip');
  await page.waitForFunction(() => dj.autoDj.transition && !dj.mashup.isLive, null, { timeout: 10000 });
  await page.waitForFunction(() => dj.autoDj.current === dj.deckB && !dj.performer.isRunning, null, { timeout: 90000 });
  check(await page.evaluate(() => dj.deckB.isPlaying && dj.deckB.stem === 'full' && !dj.deckB.stemsAutomated), 'depois de pular');
  await context.close();
});
await test('voz nas transições: o Auto DJ mistura e o botão desliga', async () => {
  const { context, page } = await openApp({ mode: 'easy' });
  await page.setInputFiles('.autodj-empty .autodj-add-input', SONGS);
  await allReady(page, 3);
  await page.evaluate(() => { window.asked = 0; dj.voiceMaker.prepare = () => { asked += 1; }; });
  await page.click('.btn-autodj-toggle');
  await page.waitForFunction(() => window.asked > 0, null, { timeout: 30000 });
  await page.click('.autodj-more summary');
  await page.locator('.autodj-voices button').nth(1).click();
  await page.waitForTimeout(700);
  const asked = await page.evaluate(() => window.asked);
  await page.waitForTimeout(1500);
  check(await page.evaluate(() => window.asked) === asked, 'desligado e continua separando');
  check(await page.evaluate(() => !dj.transitionVoices.enabled), 'botão');
  await context.close();
});
await test('só voz e só base: separa, troca, segue junto no pitch, no loop e no pulo', async () => {
  const { context, page } = await openApp();
  await page.setInputFiles('#deck-a .file-input', SONGS[0]);
  await page.waitForFunction(() => dj.deckA.grid && !dj.deckA.isLoading, null, { timeout: 15000 });
  await page.evaluate(() => { dj.crossfader.setPosition(0); dj.deckA.seek(12); dj.deckA.play(); });
  // Quanto som sai do deck agora (média em 1,5 s).
  const level = () => page.evaluate(async () => {
    const tap = dj.ctx.createAnalyser(); tap.fftSize = 4096; dj.deckA.sourceInput.connect(tap);
    await new Promise((r) => setTimeout(r, 250));
    let sum = 0; const data = new Float32Array(4096);
    for (let i = 0; i < 25; i++) { tap.getFloatTimeDomainData(data); sum += data.reduce((s, v) => s + v * v, 0) / 4096; await new Promise((r) => setTimeout(r, 50)); }
    dj.deckA.sourceInput.disconnect(tap);
    return Math.sqrt(sum / 25);
  });
  const full = await level();
  await page.click('#channel-a .btn-stem[data-stem=voice]');
  await page.waitForFunction(() => dj.deckA.stem === 'voice', null, { timeout: 90000 });
  check(await page.evaluate(() => dj.deckA.isPlaying), 'a música parou');
  // A música de teste não tem voz: em "só voz" sobra quase nada, e a base fica igual.
  const voice = await level();
  check(voice < full * 0.35, `só voz: ${voice.toFixed(3)} de ${full.toFixed(3)}`);
  await page.click('#channel-a .btn-stem[data-stem=base]');
  const base = await level();
  check(base > full * 0.75, `só base: ${base.toFixed(3)} de ${full.toFixed(3)}`);
  // Um dos Workers cai no meio (falta de memória): os outros terminam o serviço.
  await page.waitForFunction(() => dj.voiceMaker.jobOf(dj.deckA.buffer).progress > 0.7, null, { timeout: 200000 });
  await page.evaluate(() => { const { crew } = dj.voiceMaker; if (crew.length > 1) crew[0].worker.onerror({ message: 'teste' }); });
  await page.waitForFunction(() => dj.voiceMaker.jobOf(dj.deckA.buffer).done && dj.deckA.voiceCover.done, null, { timeout: 200000 });
  // Separar pode demorar mais que a música: garante que ela ainda está tocando.
  await page.evaluate(() => { dj.deckA.seek(12); if (!dj.deckA.isPlaying) dj.deckA.play(); });
  // Prova de que as duas fontes andam juntas: "voz" = a própria música → a base tem que ZERAR.
  await page.evaluate(() => {
    const { deckA } = dj; const [l, r] = [0, deckA.buffer.numberOfChannels - 1].map((c) => deckA.buffer.getChannelData(c));
    const copy = dj.ctx.createBuffer(1, l.length, deckA.buffer.sampleRate);
    copy.getChannelData(0).set(l.map((v, i) => (v + r[i]) / 2));
    deckA.attachVoice(copy, { from: 0, to: Infinity, done: true }); deckA.setStem('base');
  });
  const silent = async (when) => { const v = await level(); check(await page.evaluate(() => dj.deckA.isPlaying), `${when}: parou`); check(v < full * 0.01, `${when}: sobrou ${v.toFixed(4)} de ${full.toFixed(3)}`); };
  await silent('parado no lugar');
  await page.evaluate(() => dj.deckA.setRate(1.04)); await silent('mais rápido');
  await page.evaluate(() => dj.deckA.seek(30)); await silent('depois do pulo');
  await page.evaluate(() => dj.deckA.shiftBy(0.013)); await silent('depois do encaixe');
  await page.evaluate(() => { const p = dj.deckA.position; dj.deckA.setLoop({ start: p, end: p + 0.4, beats: 1 }); }); await silent('no loop');
  // Tocar de novo volta ao normal; música nova começa inteira.
  await page.click('#channel-a .btn-stem[data-stem=base]');
  await page.evaluate(() => { dj.deckA.setLoop(null); dj.deckA.seek(12); });
  check(await level() > full * 0.8, 'não voltou');
  await page.evaluate(() => dj.deckA.stop());
  await page.setInputFiles('#deck-a .file-input', SONGS[1]);
  await page.waitForFunction(() => dj.deckA.grid && !dj.deckA.isLoading, null, { timeout: 15000 });
  check(await page.evaluate(() => dj.deckA.stem === 'full' && dj.deckA.voiceTrack === null), 'voz da música antiga');
  // Guardada no aparelho: da segunda vez, sem internet.
  await page.evaluate(() => { dj.voiceMaker.dismiss(); });
  await context.route('**/models/**', (route) => route.abort());
  await page.click('#channel-a .btn-stem[data-stem=voice]');
  await page.waitForFunction(() => dj.deckA.stem === 'voice', null, { timeout: 90000 });
  await context.close();
});
await test('Auto DJ mistura sozinho', () => autoDjTest(false));
await test('Auto DJ: ouvir antes, pedir outro jeito, e é essa que toca', autoDjPreviewTest);
await test('Auto DJ mistura mesmo com a tela parada', () => autoDjTest(true));
await test('Início: leva a tudo e volta, sem mexer no som', async () => {
  for (const viewport of [IPAD, { width: 375, height: 667 }]) {
    const { context, page } = await openApp({ mode: 'easy', viewport });
    const size = `${viewport.width}: `;
    await page.setInputFiles('.autodj-empty .autodj-add-input', SONGS);
    await allReady(page, 3);
    await page.click('.btn-autodj-toggle');
    await page.waitForFunction(() => dj.deckA.isPlaying, null, { timeout: 20000 });
    const drift = () => page.evaluate(() => dj.deckA.position - dj.ctx.currentTime);
    const before = await drift();
    await page.click('.autodj .open-home');
    await page.waitForFunction(() => !document.querySelector('.home-now').hidden);
    check((await page.textContent('[data-info=library]')).startsWith('3 músicas'), size + 'resumo da biblioteca');
    for (const [go, panel, close] of [['openSets', '#sets', '.library-close'], ['openLibrary', '#library', '.library-close'], ['openHistory', '#history', '.history-close'], ['openCheck', '#checkup', '.library-close'], ['openAssistant', '.assistant', '.sheet-actions .btn'], ['openVisual', '#visual', '']]) {
      await page.click(`[data-go=${go}]`);
      check(await page.isVisible(panel), size + go);
      await page.click(`${panel} ${close}`);   // o toque só chega se o painel estiver por cima
      check(!await page.isVisible(panel) && await page.isVisible('.home-links'), `${size}${go} não voltou para o Início`);
    }
    await page.click('.home-now');
    check(await page.isVisible('.btn-autodj-skip') && !await page.isVisible('.home-links'), size + 'Voltar');
    // Som cortado pelo aparelho: um toque em qualquer lugar traz de volta, sem apertar nada.
    await page.evaluate(() => dj.ctx.suspend());
    await page.waitForSelector('.overlay.is-paused');
    check(!await page.isVisible('.overlay-modes'), size + 'pausado mostra botões');
    await page.mouse.click(viewport.width / 2, viewport.height - 60);
    await page.waitForFunction(() => dj.ctx.state === 'running' && document.querySelector('#start-overlay').classList.contains('is-hidden'));
    check(await page.evaluate(() => dj.autoDj.enabled && dj.deckA.isPlaying), size + 'o toque parou o Auto DJ');
    check(near(await drift(), before, 0.03), `${size}o som andou ${await drift() - before} s`);
    const over = await page.evaluate(() => { const h = document.querySelector('.autodj-header'); return h.scrollWidth - h.clientWidth; });
    check(over <= 1, `${size}cabeçalho passa ${over} px`);
    await context.close();
  }
});
await test('Modo Fácil: a fila manda, e a previsão se cumpre', async () => {
  const { context, page } = await openApp({ mode: 'easy' });
  await page.setInputFiles('.autodj-empty .autodj-add-input', SONGS);
  await allReady(page, 3);
  const names = () => page.locator('.autodj-option-name').allTextContents();
  const current = () => page.evaluate(() => dj.autoDj.current?.name);
  // Desligado: a ordem mostrada é a que vai tocar, e dá para mudar antes de começar.
  await page.locator('.autodj-option').nth(1).click();
  const chosen = await page.evaluate(() => dj.library.find(dj.autoDj.queue[0]).name);
  await page.waitForFunction((n) => document.querySelector('.autodj-option-name').textContent === n, chosen);
  await page.click('.btn-autodj-toggle');
  await page.waitForFunction(() => dj.autoDj.preview, null, { timeout: 20000 });
  check(await current() === chosen, `começou com ${await current()}, não ${chosen}`);
  check(await page.isVisible('.mix-picture canvas') && (await page.textContent('.autodj-reason')).startsWith('Por que ela'), 'explicação');
  // Trocar: outra vira a próxima, e é ela que carrega.
  const [before] = await names();
  await page.click('.queue-swap');
  await page.waitForFunction((old) => dj.autoDj.nextDeck.name !== old && dj.autoDj.preview && dj.autoDj.chosenId, before, { timeout: 20000 });
  const [next] = await names();
  check(next !== before && await page.evaluate(() => dj.autoDj.nextDeck.name) === next, `trocar: ${before} → ${next}`);
  // Mudar a direção não derruba a sua escolha.
  await page.locator('.autodj-intents .btn-chip').nth(3).click(); await page.waitForTimeout(500);
  check((await names())[0] === next, 'a direção derrubou a escolha');
  // Tirar da fila devolve a decisão ao app; pôr pela biblioteca vale de novo.
  await page.click('.queue-remove');
  await page.waitForFunction(() => !dj.autoDj.chosenId && !document.querySelector('.queue-remove') && dj.autoDj.preview, null, { timeout: 20000 });
  await page.click('.autodj-library');
  check(!await page.isVisible('#library .btn-load-deck'), 'A / B na fila');
  await page.locator('.track-row', { hasText: next }).locator('.btn-queue').click();
  await page.waitForFunction(() => /1º na fila/.test(document.querySelector('#library').textContent));
  await page.click('#library .library-close');
  await page.waitForFunction((n) => dj.autoDj.nextDeck.name === n && dj.autoDj.preview, next, { timeout: 20000 });
  await page.click('.btn-autodj-skip');
  await page.waitForFunction(() => dj.autoDj.isMixing && !document.querySelector('.mix-picture-head').hidden, null, { timeout: 20000 });
  await page.waitForFunction((n) => dj.autoDj.current.name === n && !dj.autoDj.isMixing, next, { timeout: 60000 });
  check(await page.evaluate(() => !dj.autoDj.queuedIds.length && dj.autoDj.energies.length === 2), 'a fila não andou');
  // No Pro, a biblioteca volta a ter A e B.
  await page.click('.autodj-to-pro'); await page.click('#open-library');
  check(await page.isVisible('#library .btn-load-deck') && !await page.isVisible('#library .btn-queue'), 'A / B no Pro');
  await context.close();
});
// Biblioteca: tudo que você organiza tem que continuar lá depois de fechar o app.
await test('biblioteca: favoritas, nome, playlists, filtros, seleção e reabrir', async () => {
  const { context, page } = await openApp({ mode: 'pro' });
  await page.setInputFiles('#library input[type=file]', SONGS);
  await allReady(page, 3);
  await page.click('#open-library');
  const row = (name) => page.locator('.track-row', { hasText: name });
  const chip = (text) => page.locator('.library-lists .btn', { hasText: text });
  const names = () => page.locator('.track-title').allTextContents();
  const waitRows = (count) => page.waitForFunction((n) => document.querySelectorAll('.track-row').length === n, count);
  // Favorita e ficha.
  await row('Casa').locator('.btn-star').click();
  await chip('Favoritas').click(); await waitRows(1);
  await row('Casa').locator('.track-more').click();
  await page.locator('.sheet-fields input').first().fill('Casa Nova'); await page.locator('.sheet-fields input').nth(1).fill('DJ Tal');
  await page.locator('.song-sheet .btn', { hasText: 'Pronto' }).click();
  await page.waitForFunction(() => dj.library.entries.some((e) => e.name === 'DJ Tal - Casa Nova'));
  await chip('Todas').click(); await waitRows(3);
  // Busca pelo artista e filtro de BPM.
  await page.fill('.library-search', 'dj tal'); await waitRows(1); await page.fill('.library-search', ''); await waitRows(3);
  await page.click('.library-filter-toggle');
  await page.locator('.filter-group .btn', { hasText: '120 a 129' }).click(); await waitRows(3);
  await page.locator('.filter-group .btn', { hasText: 'Nunca tocou' }).click(); await waitRows(3);
  await page.locator('.filter-footer .btn', { hasText: 'inteligente' }).click();
  await page.fill('.ask input', 'Novinhas'); await page.keyboard.press('Enter');
  await chip('Novinhas 3').waitFor();
  await page.evaluate(() => dj.library.meta.played(dj.library.entries[0].id));
  await chip('Novinhas 2').waitFor();
  // Selecionar duas e criar playlist.
  await chip('Todas').click(); await waitRows(3);
  await page.click('.library-pick');
  await row('Baile').click(); await row('Pista').click();
  await page.locator('.pick-actions .btn', { hasText: /^Playlist$/ }).click();
  await page.fill('.ask input', 'Festa'); await page.keyboard.press('Enter');
  await chip('Festa 2').click(); await waitRows(2);
  check(!await page.isVisible('.library-pick-bar'), 'seleção continuou aberta');
  // Playlist inteira para a fila do Auto DJ.
  await page.click('.library-queue-all');
  check(await page.evaluate(() => dj.autoDj.queuedIds.length) === 2, 'fila');
  // O deck mostra o nome corrigido, também depois de reabrir.
  await page.reload(); await page.click('#start-pro'); await allReady(page, 3);
  await page.click('#open-library'); await chip('Festa 2').waitFor(); await chip('Favoritas 1').click(); await waitRows(1);
  check((await names())[0] === 'Casa Nova', await names());
  await row('Casa Nova').locator('[data-load=A]').click();
  await page.waitForFunction(() => dj.deckA.isLoaded && dj.deckA.name === 'DJ Tal - Casa Nova', null, { timeout: 20000 });
  // Num deck não dá para tirar; as outras saem com dois toques, e a playlist sabe.
  await page.click('#open-library'); await chip('Todas').click(); await waitRows(3);
  await page.click('.library-pick'); await page.locator('.pick-actions .btn', { hasText: 'Todas' }).click();
  const remove = page.locator('.pick-actions .btn').last();
  await remove.click(); await waitRows(3); await remove.click(); await waitRows(1);
  await chip('Festa 0').waitFor();
  // Analisar de novo termina sozinho.
  await page.evaluate(() => dj.library.reanalyze([dj.library.entries[0].id]));
  await allReady(page, 1);
  await context.close();
});
await test('cues e tom corrigido continuam depois de fechar o app', async () => {
  const { context, page } = await openApp();
  const load = async () => {
    await page.waitForFunction(() => dj.deckA.grid && dj.deckA.hotCues[0], null, { timeout: 60000 });
    await page.waitForTimeout(300);
  };
  await page.setInputFiles('#deck-a .file-input', SONGS[0]); await allReady(page, 1); await load();
  await page.evaluate(() => dj.deckA.seek(33));
  await page.locator('#deck-a .pad').nth(6).click();
  await page.click('#deck-a .pad-delete'); await page.locator('#deck-a .pad').nth(0).click();
  await page.locator('#deck-a .pad-tab').nth(3).click(); await page.locator('#deck-a .pad').nth(4).click();
  await page.locator('.key-grid .btn', { hasText: /^3B/ }).click(); await page.locator('.key-sheet .btn', { hasText: 'Salvar' }).click();
  await page.waitForTimeout(300);
  const saved = await page.evaluate(() => dj.deckA.hotCues[6].time);
  await page.reload(); await page.click('#start-pro'); await allReady(page, 1);
  await page.setInputFiles('#deck-a .file-input', SONGS[0]);
  await page.waitForFunction(() => dj.deckA.hotCues[6], null, { timeout: 60000 }); await page.waitForTimeout(400);
  const back = await page.evaluate(() => ({ cue: dj.deckA.hotCues[6].time, gone: dj.deckA.hotCues[0], auto: dj.deckA.hotCues.filter((c) => c?.auto).length, key: dj.library.entries[0].summary.key.camelot }));
  check(back.cue === saved && back.gone === null && back.auto > 0 && back.key === '3B', { saved, ...back });
  // E dá para voltar ao tom que o app achou, pela ficha.
  await page.click('#open-library'); await page.locator('.track-more').first().click();
  await page.locator('.song-sheet .btn', { hasText: 'Corrigir tom' }).click();
  await page.locator('.key-sheet .btn', { hasText: 'Voltar ao que' }).click();
  check(await page.evaluate(() => !dj.library.entries[0].summary.key?.fixed), 'não voltou');
  await context.close();
});
await test('tela: biblioteca cabe no iPad, iPad mini e iPhone, com ficha e seleção', async () => {
  for (const [width, height] of [[1210, 834], [1133, 744], [834, 1210], [393, 852], [375, 667], [852, 393]]) {
    const { context, page } = await openApp({ mode: 'pro', viewport: { width, height } });
    await page.setInputFiles('#library input[type=file]', SONGS);
    await page.evaluate(() => { for (let i = 0; i < 9; i++) dj.library.meta.createList(`Playlist ${i}`); });
    await page.click('#open-library'); await page.locator('.track-row').first().waitFor();
    const fits = () => page.evaluate(() => {
      const visible = [...document.querySelectorAll('#library .btn, .sheet .btn')].filter((b) => b.offsetParent && !b.closest('.library-lists, .library-sort, .pick-actions, .library-list'));
      return [...visible].filter((b) => { const r = b.getBoundingClientRect(); return r.left < 0 || r.right > innerWidth + 0.5; }).map((b) => b.textContent)
        .concat(document.documentElement.scrollWidth > innerWidth ? ['página larga'] : []);
    });
    check(!(await fits()).length, `${width}: ${await fits()}`);
    check(await page.evaluate(() => document.querySelector('.library-list').clientHeight) > (height < 500 ? 40 : 200), `${width}: lista espremida`);
    await page.locator('.track-info').first().click();
    check(!(await fits()).length, `${width} ficha: ${await fits()}`);
    await context.close();
  }
});
// Montar set: a ordem é sua, e é ela que toca.
await test('montar set: criar, arrastar, desfazer, trocar, reabrir e tocar na ordem', async () => {
  const { context, page } = await openApp({ mode: 'pro' });
  await page.setInputFiles('#library input[type=file]', SONGS);
  await allReady(page, 3);
  await page.click('.topbar .open-home'); await page.click('[data-go=openSets]');
  const titles = () => page.locator('.set-songs .track-title').allTextContents();
  const waitSongs = (count) => page.waitForFunction((n) => document.querySelectorAll('.set-row').length === n, count);
  const tool = (text) => page.locator('.set-tools .btn', { hasText: text });
  await page.locator('#sets .btn', { hasText: 'Novo set' }).click();
  await page.fill('.ask input', 'Festa'); await page.keyboard.press('Enter');
  await tool('Adicionar').click();
  for (const name of ['Pista', 'Casa', 'Baile']) await page.locator('.track-row', { hasText: name }).locator('.btn-queue').click();
  await page.waitForFunction(() => /3º no set/.test(document.querySelector('#library').textContent));
  await page.click('#library .library-close'); await waitSongs(3);
  check((await titles()).join() === 'Pista 126,Casa 124,Baile 128', await titles());
  // Arrastar a 1ª para o fim, com o dedo (mouse) na alça.
  const drag = async (from, to) => {
    const a = await page.locator('.set-grip').nth(from).boundingBox(); const b = await page.locator('.set-grip').nth(to).boundingBox();
    await page.mouse.move(a.x + 20, a.y + 20); await page.mouse.down();
    await page.mouse.move(a.x + 20, b.y + 40, { steps: 8 }); await page.waitForTimeout(80); await page.mouse.up();
  };
  await drag(0, 2);
  await page.waitForFunction(() => document.querySelector('.set-songs .track-title').textContent === 'Casa 124');
  check((await titles()).join() === 'Casa 124,Baile 128,Pista 126', await titles());
  await tool('Desfazer').click();
  await page.waitForFunction(() => document.querySelector('.set-songs .track-title').textContent === 'Pista 126');
  await page.locator('.set-grip').nth(2).focus(); await page.keyboard.press('ArrowUp');
  await page.waitForFunction(() => document.querySelectorAll('.set-songs .track-title')[1].textContent === 'Baile 128');
  // Tirar uma, e pôr de volta no meio pela sugestão da passagem.
  await page.locator('.set-remove').nth(1).click(); await waitSongs(2);
  await page.click('.set-passage'); await page.locator('.set-fix .btn', { hasText: 'no meio' }).click();
  check(await page.locator('.fix-option').count() === 1, 'sugere música que já está no set');
  await page.click('.fix-option'); await waitSongs(3);
  check((await titles()).join() === 'Pista 126,Baile 128,Casa 124', await titles());
  // Cópia não mexe no original; reabrir guarda tudo.
  await tool('Copiar').click(); await page.waitForFunction(() => dj.library.meta.sets.length === 2);
  await page.locator('.set-remove').first().click(); await waitSongs(2);
  await page.locator('.set-list .btn', { hasText: /^Festa$/ }).click(); await waitSongs(3);
  await page.reload(); await page.click('#start-pro'); await allReady(page, 3);
  await page.click('.topbar .open-home');
  await page.waitForFunction(() => /2 sets/.test(document.querySelector('[data-info=sets]').textContent));
  await page.click('[data-go=openSets]'); await page.locator('.set-list .btn', { hasText: /^Festa$/ }).click(); await waitSongs(3);
  // No Pro: as duas primeiras nos decks, e a biblioteca na ordem do set.
  await tool('Abrir no Pro').click();
  await page.waitForFunction(() => dj.deckA.name === 'Pista 126' && dj.deckB.name === 'Baile 128' && !dj.deckB.isLoading, null, { timeout: 20000 });
  await page.click('#open-library');
  check((await page.locator('#library .track-title').allTextContents()).join() === 'Pista 126,Baile 128,Casa 124', 'ordem na biblioteca');
  // No Auto DJ: toca na ordem do set.
  await page.click('.open-sets'); await tool('Tocar no Auto DJ').click();
  await page.waitForFunction(() => dj.autoDj.current?.name === 'Pista 126' && dj.autoDj.nextDeck.name === 'Baile 128' && dj.autoDj.preview, null, { timeout: 40000 });
  check(await page.isVisible('.btn-autodj-skip') && !await page.isVisible('#sets'), 'não foi para o Auto DJ');
  await page.click('.btn-autodj-skip');
  await page.waitForFunction(() => dj.autoDj.current?.name === 'Baile 128' && dj.autoDj.nextDeck.name === 'Casa 124', null, { timeout: 70000 });
  await context.close();
});
await test('tela: Início e Montar set cabem no iPad, iPad mini e iPhone', async () => {
  for (const [width, height] of [[1210, 834], [1133, 744], [834, 1210], [393, 852], [375, 667], [852, 393]]) {
    const { context, page } = await openApp({ mode: 'pro', viewport: { width, height } });
    await page.setInputFiles('#library input[type=file]', SONGS); await allReady(page, 3);
    await page.locator('.open-home:visible').first().click();
    const home = await page.evaluate(() => { const o = document.querySelector('#start-overlay'); return [o.scrollHeight - o.clientHeight, o.scrollWidth - o.clientWidth]; });
    check(home[1] <= 0 && (home[0] <= 0 || height < 700), `${width} Início passa ${home}`);
    await page.evaluate(() => dj.library.meta.createSet('Festa', dj.library.entries.map((e) => e.id)));
    await page.click('[data-go=openSets]'); await page.locator('.set-list .btn', { hasText: 'Festa' }).click(); await page.locator('.set-row').nth(2).waitFor();
    const size = await page.evaluate(() => [document.documentElement.scrollWidth - innerWidth, document.querySelector('.set-songs').clientHeight, document.querySelector('.set-songs').scrollWidth - document.querySelector('.set-songs').clientWidth]);
    check(size[0] <= 0 && size[2] <= 0 && size[1] > (height < 500 ? 100 : 250), `${width}: ${size}`);
    await context.close();
  }
});
// Instalado na Tela de Início, o iPad desconta a barra de status e a de baixo.
await test('tela: mixer inteiro à vista com o app instalado (área segura do iPad)', async () => {
  for (const [width, height, top, bottom] of [[1210, 834, 24, 20], [1180, 820, 24, 20], [1133, 744, 24, 20], [1376, 1032, 24, 20], [834, 1210, 24, 20], [1210, 834, 40, 34]]) {
    const { context, page } = await openApp({ mode: 'pro', viewport: { width, height } });
    const cdp = await context.newCDPSession(page);
    await cdp.send('Emulation.setSafeAreaInsetsOverride', { insets: { top, bottom, left: 0, right: 0 } });
    for (const phones of [false, true]) {
      for (const tab of ['mixer', 'fx', 'sampler', 'extras']) {
        const over = await page.evaluate(([hidden, name]) => {
          document.querySelector('.cue-settings').hidden = hidden;
          document.querySelector(`.mixer-tab[data-page="${name}"]`).click();
          return [...document.querySelectorAll('.mixer, .mixer-page, .channel')].filter((e) => e.offsetParent)
            .map((e) => e.scrollHeight - e.clientHeight).filter((extra) => extra > 1);
        }, [!phones, tab]);
        check(!over.length, `${width}x${height} ${tab} fone ${phones}: passa ${over} px`);
      }
    }
    await context.close();
  }
});
await test('Auto DJ não repete música (nem cópia, nem depois de reabrir)', autoDjRepeatTest);
await test('offline: abre e toca sem internet logo depois da 1ª visita', () => offlineTest((context) => context.setOffline(true)));
await test('offline: Wi-Fi que não responde abre a cópia guardada', () => offlineTest(() => { stalled = true; }));
stalled = false;
await test('tela: tudo cabe, alvos de 44 px no iPad e ondas na largura toda', async () => {
  for (const [width, height, panel] of [[1194, 834], [1180, 745], [1080, 810], [1366, 650], [834, 1194], [390, 844, 'mixer'], [390, 844, 'deck-a'], [844, 390, 'mixer'], [844, 390, 'deck-a']]) {
    const { context, page } = await openApp({ viewport: { width, height } });
    if (panel) await page.click(`.phone-tab[data-panel=${panel}]`);
    const found = await page.evaluate(() => {
      const visible = (selector) => [...document.querySelectorAll(selector)].filter((e) => e.checkVisibility());
      const wave = document.querySelector('#wave-a').getBoundingClientRect();
      return {
        cut: visible('.topbar, .waves, .deck, .mixer, .channels').filter((e) => e.scrollHeight > e.clientHeight + 1 || e.scrollWidth > e.clientWidth + 1).map((e) => e.className),
        outside: visible('.app button, .app label.btn, .app input').filter((e) => { const r = e.getBoundingClientRect(); return r.right > innerWidth + 1 || r.bottom > innerHeight + 1; }).length,
        small: visible('.app button, .app label.btn, .app input[type=range]').filter((e) => { const r = e.getBoundingClientRect(); return Math.min(r.width, r.height) < 43.5; }).map((e) => e.textContent || e.className),
        wave: wave.width / innerWidth,
      };
    });
    check(!found.cut.length && !found.outside && found.wave > 0.9 && (height !== 834 || !found.small.length), { width, height, panel, ...found });
    // As outras páginas do mixer também cabem, sem rolar (menos no iPhone deitado).
    for (const step of height > 500 && panel !== 'deck-a' ? ['[data-page=fx]', '[data-page=sampler]', '[data-page=extras]', '[data-page=mixer]', '#cue-mode'] : []) {
      await page.click(`.mixer ${step}`);
      const extra = await page.evaluate(() => { const m = document.querySelector('.mixer'); return m.scrollHeight - m.clientHeight; });
      check(extra <= 1, `${width}x${height} ${step}: passa ${extra} px`);
    }
    await context.close();
  }
});
await test('EQ: o dedo anda 180 px do mínimo ao máximo, mais que o trilho', async () => {
  const { context, page } = await openApp();
  const box = await page.locator('#channel-a .fader').nth(2).boundingBox();
  const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
  await page.mouse.move(x, y); await page.mouse.down(); await page.mouse.move(x - 45, y, { steps: 5 }); await page.mouse.up();
  const value = Number(await page.locator('#channel-a .fader').nth(2).inputValue());
  check(near(value, -50, 2) && box.width < 180, { value, width: box.width });
  await context.close();
});
await test('exemplos: quem abre vazio ouve uma troca, e eles saem quando entra música de verdade', async () => {
  const context = await browser.newContext({ viewport: IPAD });
  const page = await context.newPage();
  page.on('pageerror', (error) => pageErrors.push(error.message));
  await page.goto(server.url);
  await page.click('.home-demo');
  await page.waitForFunction(() => dj.performer.isRunning && !dj.performer.isWaiting, null, { timeout: 90000 });
  check(await page.evaluate(() => dj.library.entries.length === 3 && dj.autoDj.enabled), 'exemplos tocando');
  await page.setInputFiles('.autodj-add-input >> nth=0', SONGS);
  const left = await page.evaluate(() => dj.library.entries.filter((e) => e.name.startsWith('Exemplo')).length);
  check(left === 2, `sobram só os dois dos decks: ${left}`);
  await page.waitForFunction(() => dj.autoDj.lastDone, null, { timeout: 60000 });
  check(await page.evaluate(() => dj.autoDj.enabled), 'segue tocando');
  await context.close();
});
await test('opinião e termos: a mensagem sai completa e a música não para', async () => {
  const context = await browser.newContext({ viewport: IPAD });
  const page = await context.newPage();
  await page.addInitScript(() => { navigator.share = async (data) => { window.shared = data.text; }; localStorage.setItem('dj-errors', '["erro de teste"]'); });
  await page.goto(server.url);
  await page.click('.home-feedback');
  await page.click('.feedback .btn-chip >> nth=3');
  await page.fill('.feedback-text', 'travou no loop');
  await page.click('.feedback-send');
  const text = await page.evaluate(() => window.shared);
  check(/nº [\d.]+: Deu problema\ntravou no loop/.test(text) && text.includes('erro de teste'), text);
  await page.click('.home-legal');
  await page.locator('.legal-sheet h2').first().waitFor();
  check(page.url() === server.url, 'continua no app');
  await context.close();
});
await test('apresentação: o crossfader toca e a página cabe no iPhone', async () => {
  const context = await browser.newContext({ viewport: { width: 375, height: 667 } });
  const page = await context.newPage();
  page.on('pageerror', (error) => pageErrors.push(error.message));
  await page.goto(`${server.url}conheca/index.html`);
  await page.click('.play');
  await page.locator('.cross:enabled').waitFor();
  await page.fill('.cross', '100');
  check(/coral assumiu/.test(await page.textContent('.try-text')), 'texto do fim');
  check(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'largura');
  await context.close();
});
await test('nenhum erro no console', async () => check(pageErrors.length === 0, pageErrors.slice(0, 3)));

await browser.close();
server.close();
rmSync(TEMP, { recursive: true });
console.log(`\n${results.ok} certos, ${results.fail} com falha`);
process.exitCode = results.fail ? 1 : 0;
