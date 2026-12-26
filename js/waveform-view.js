// Desenha as duas waveforms de um deck em <canvas>:
//   - zoom: rola com a música, agulha fixa no centro (como no CDJ). As dos dois
//     decks ficam uma em cima da outra: batida alinhada na tela = no ouvido
//   - visão geral: a música inteira; tocar/arrastar pula para aquele ponto
//
// Por cima da onda vem o beatgrid: linha fina = tempo, média = compasso
// (4 tempos), amarela = começo de frase (16 ou 32 tempos).
//
// Fio rosa em cima = trecho com voz (voice-detect.js).
//
// Detalhe de tela: o iPad tem "devicePixelRatio" 2 (cada px do CSS = 2x2 pixels
// reais). Ajustamos o tamanho interno do canvas para isso, senão fica borrado.

import { beatIndexAt, beatTime, isBarStart, isPhraseStart } from './beatgrid.js';
import { CUE_COLORS } from './deck-tools.js';
import { SECTION_COLORS, SECTION_NAMES } from './track-sections.js';
import { setupWaveZoom, waveZoom } from './wave-zoom.js';

const ZOOM_PX_PER_SECOND = 100;  // tela larga mostra mais tempo, não ondas mais gordas
const ZOOM_SECONDS = [5, 12];    // mínimo e máximo de tempo visível
const MIN_BAR_PX = 1.5;          // barra mais fina que isso não se vê: junta as vizinhas
const SEEK_INTERVAL_MS = 80;    // ao arrastar, no máximo um pulo a cada 80 ms
const PLAYHEAD_COLOR = '#ffffff';
const PLAYED_SHADE = 'rgba(0, 0, 0, 0.5)';
const PHRASE_COLOR = '#ffc845';
const BAR_COLOR = 'rgba(255, 255, 255, 0.4)';
const BEAT_COLOR = 'rgba(255, 255, 255, 0.14)';
const MARK_FILL = 'rgba(255, 255, 255, 0.16)';   // onde a troca acontece
const MARK_NAMES = { out: 'SAI', in: 'ENTRA' };
const NAME_MIN_HEIGHT = 60;      // onda mais baixa que isto fica sem o nome das partes
const ZOOM_STRIP = 4;            // altura (px) da faixa das partes na onda grande
const VOICE_COLOR = '#ff8ad8';     // trechos com voz
const VOICE_STRIP = 4;           // altura (px) do fio da voz
const LOOP_FILL = 'rgba(67, 160, 71, 0.28)';
const LOOP_EDGE = '#66bb6a';
const CUE_POINT_COLOR = '#ff9f2e';

const JOG_SENSITIVITY = 0.25;   // quanto a velocidade do dedo empurra a música
const JOG_MAX = 0.3;            // no máximo ±30% enquanto arrasta
const JOG_IDLE_MS = 60;         // dedo parado = volta à velocidade normal
const SECTION_STRIP = 12;       // altura (px) da faixa das partes na visão geral

// getPhraseBeats: função que diz o tamanho de frase escolhido (16 ou 32).
// isLocked: texto de trava (Auto DJ/transição) ou '' — o jog respeita a trava.
// getMark: onde a troca acontece nesta música (ver transition-marks.js), ou null.
export function createWaveformView(deck, zoomCanvas, overviewCanvas, color, getPhraseBeats, isLocked = () => '', getMark = () => null) {
  const zoomCtx = zoomCanvas.getContext('2d');
  const overviewCtx = overviewCanvas.getContext('2d');
  // A visão geral não muda durante a música: desenhamos uma vez numa imagem
  // guardada (cache) e a cada quadro só copiamos e pintamos a agulha por cima.
  let overviewCache = null;
  let cacheKey = null;

  setupSeekByTouch(deck, overviewCanvas);
  setupJog(deck, zoomCanvas, isLocked);

  function render() {
    // Painel escondido (abas do iPhone): não há onde desenhar.
    if (zoomCanvas.clientWidth) {
      fitToScreen(zoomCanvas);
      drawZoom();
    }
    if (overviewCanvas.clientWidth) drawOverview(fitToScreen(overviewCanvas));
  }

  function drawZoom() {
    const { width, height } = zoomCanvas;
    zoomCtx.clearRect(0, 0, width, height);
    drawCenterLine(zoomCtx, width, height);

    const waveform = deck.waveform;
    if (waveform) {
      const seconds = visibleSeconds(deck, zoomCanvas);
      const pixelsPerSecond = width / seconds;
      const binWidth = pixelsPerSecond / waveform.binsPerSecond;
      const startTime = deck.position - seconds / 2;
      const firstBin = Math.max(0, Math.floor(startTime * waveform.binsPerSecond));
      const lastBin = Math.min(
        waveform.peaks.length - 1,
        Math.ceil((startTime + seconds) * waveform.binsPerSecond),
      );
      const middle = height / 2;
      const xOf = (bin) => (bin / waveform.binsPerSecond - startTime) * pixelsPerSecond;

      for (const { values, fill, alpha, height: share } of layersOf(waveform, color)) {
        drawBars(values, fill, alpha, middle * share, firstBin, lastBin, xOf, binWidth, middle);
      }
      if (deck.grid) drawBeatLines(startTime, seconds, pixelsPerSecond, height);
      const xAt = (time) => (time - startTime) * pixelsPerSecond;
      drawSectionNames(xAt, width, height);
      drawVoice(zoomCtx, xAt, width, height);
      drawTransition(zoomCtx, xAt, width, height, true);
      drawMarks(zoomCtx, xAt, width, height, true);
    }

    // Agulha fixa no meio.
    zoomCtx.fillStyle = PLAYHEAD_COLOR;
    zoomCtx.fillRect(width / 2 - 1.5 * dpr(), 0, 3 * dpr(), height);
  }

  function drawBeatLines(startTime, seconds, pixelsPerSecond, height) {
    const grid = deck.grid;
    const phraseBeats = getPhraseBeats();
    const first = Math.ceil(beatIndexAt(grid, startTime));
    const last = Math.floor(beatIndexAt(grid, startTime + seconds));
    for (let index = first; index <= last; index++) {
      const x = (beatTime(grid, index) - startTime) * pixelsPerSecond;
      let lineWidth = 1;
      if (isPhraseStart(grid, index, phraseBeats)) {
        zoomCtx.fillStyle = PHRASE_COLOR;
        lineWidth = 4;
      } else if (isBarStart(grid, index)) {
        zoomCtx.fillStyle = BAR_COLOR;
        lineWidth = 2;
      } else {
        zoomCtx.fillStyle = BEAT_COLOR;
      }
      zoomCtx.fillRect(x - (lineWidth * dpr()) / 2, 0, lineWidth * dpr(), height);
    }
  }

  function drawBars(values, fill, alpha, size, firstBin, lastBin, xOf, binWidth, middle) {
    zoomCtx.fillStyle = fill;
    zoomCtx.globalAlpha = alpha;
    // Os grupos começam sempre nos mesmos pontos da música: a onda rola sem tremer.
    const step = Math.max(1, Math.ceil((MIN_BAR_PX * dpr()) / binWidth));
    for (let bin = firstBin - (firstBin % step); bin <= lastBin; bin += step) {
      let top = 0;
      for (let i = bin; i < bin + step && i < values.length; i++) if (values[i] > top) top = values[i];
      zoomCtx.fillRect(xOf(bin), middle - top * size, binWidth * step + 0.5, top * size * 2);
    }
    zoomCtx.globalAlpha = 1;
  }

  function drawOverview(resized) {
    const { width, height } = overviewCanvas;
    overviewCtx.clearRect(0, 0, width, height);
    const waveform = deck.waveform;
    if (!waveform) {
      drawCenterLine(overviewCtx, width, height);
      return;
    }

    if (resized || cacheKey !== waveform) {
      overviewCache = renderOverviewImage(waveform, width, height, color);
      cacheKey = waveform;
    }
    overviewCtx.drawImage(overviewCache, 0, 0);
    if (deck.grid) drawPhraseTicks(width, height);
    drawSections(width, height);
    drawVoice(overviewCtx, (time) => (time / deck.duration) * width, width);
    drawTransition(overviewCtx, (time) => (time / deck.duration) * width, width, height, false);
    drawMarks(overviewCtx, (time) => (time / deck.duration) * width, width, height, false);

    // Parte já tocada fica escura; agulha branca na posição atual.
    const x = (deck.position / deck.duration) * width;
    overviewCtx.fillStyle = PLAYED_SHADE;
    overviewCtx.fillRect(0, 0, x, height);
    overviewCtx.fillStyle = PLAYHEAD_COLOR;
    overviewCtx.fillRect(x - dpr(), 0, 2 * dpr(), height);
  }

  // Partes da música na onda grande: um fio colorido embaixo e o nome de cada uma.
  // O nome da parte em que a tela já está fica preso na esquerda.
  function drawSectionNames(xOf, width, height) {
    const strip = ZOOM_STRIP * dpr();
    const label = 13 * dpr();
    zoomCtx.font = `bold ${10 * dpr()}px sans-serif`;
    zoomCtx.textAlign = 'left';
    zoomCtx.textBaseline = 'middle';
    for (const section of deck.sections) {
      const x0 = Math.max(0, xOf(section.start));
      const x1 = Math.min(width, xOf(section.end));
      if (x1 <= x0) continue;
      zoomCtx.fillStyle = SECTION_COLORS[section.kind];
      zoomCtx.fillRect(x0, height - strip, x1 - x0, strip);
      if (height < NAME_MIN_HEIGHT * dpr()) continue;   // iPhone: a onda é baixa, o nome taparia
      const name = SECTION_NAMES[section.kind];
      const wide = zoomCtx.measureText(name).width + 10 * dpr();
      if (x1 - x0 < wide) continue;
      zoomCtx.fillRect(x0, height - strip - label, wide, label);
      zoomCtx.fillStyle = '#fff';
      zoomCtx.fillText(name, x0 + 5 * dpr(), height - strip - label / 2);
    }
  }

  // Onde tem voz: um fio rosa em cima. Na onda grande, com a etiqueta VOZ.
  function drawVoice(ctx, xOf, width, height = 0) {
    if (!deck.voice) return;
    ctx.fillStyle = VOICE_COLOR;
    const strip = VOICE_STRIP * dpr();
    for (const region of deck.voice.regions) {
      const x0 = Math.max(0, xOf(region.start));
      const x1 = Math.min(width, xOf(region.end));
      if (x1 <= x0) continue;
      ctx.fillRect(x0, 0, x1 - x0, strip);
      if (height < NAME_MIN_HEIGHT * dpr()) continue;
      ctx.font = `bold ${10 * dpr()}px sans-serif`;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      const wide = ctx.measureText('VOZ').width + 10 * dpr();
      if (x1 - x0 < wide) continue;
      ctx.fillRect(x0, 0, wide, 14 * dpr());
      ctx.fillStyle = '#000';
      ctx.fillText('VOZ', x0 + 5 * dpr(), 7.5 * dpr());
      ctx.fillStyle = VOICE_COLOR;
    }
  }

  // Onde a troca acontece: zona clara, com a etiqueta SAI ou ENTRA.
  function drawTransition(ctx, xOf, width, height, withName) {
    const mark = getMark();
    if (!mark) return;
    const x0 = xOf(mark.start);
    const x1 = xOf(mark.end);
    if (x1 < 0 || x0 > width) return;
    ctx.fillStyle = MARK_FILL;
    ctx.fillRect(x0, 0, x1 - x0, height);
    ctx.fillStyle = PLAYHEAD_COLOR;
    ctx.fillRect(x0 - dpr(), 0, 2 * dpr(), height);
    ctx.fillRect(x1 - dpr(), 0, 2 * dpr(), height);
    if (!withName) return;
    const name = MARK_NAMES[mark.kind];
    ctx.font = `bold ${10 * dpr()}px sans-serif`;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    const wide = ctx.measureText(name).width + 10 * dpr();
    const x = Math.min(Math.max(0, x0), x1 - wide) - wide * (x0 > 0 ? 1 : 0);   // fora da zona: não tapa o cue
    ctx.fillRect(x, 0, wide, 14 * dpr());
    ctx.fillStyle = '#000';
    ctx.fillText(name, x + 5 * dpr(), 7.5 * dpr());
  }

  // Loop ativo (faixa verde) e hot cues (linha colorida com o número).
  function drawMarks(ctx, xOf, width, height, withNumbers) {
    if (deck.loop) {
      const x0 = xOf(deck.loop.start);
      const x1 = xOf(deck.loop.end);
      ctx.fillStyle = LOOP_FILL;
      ctx.fillRect(x0, 0, x1 - x0, height);
      ctx.fillStyle = LOOP_EDGE;
      ctx.fillRect(x0 - dpr(), 0, 2 * dpr(), height);
      ctx.fillRect(x1 - dpr(), 0, 2 * dpr(), height);
    }
    if (deck.loopIn !== null) {   // começo do loop marcado, à espera do fim
      ctx.fillStyle = LOOP_EDGE;
      ctx.fillRect(xOf(deck.loopIn) - dpr(), 0, 2 * dpr(), height);
    }
    // Ponto do botão CUE: triângulo laranja no pé da onda.
    const cueX = xOf(deck.cuePoint);
    const half = 6 * dpr();
    ctx.fillStyle = CUE_POINT_COLOR;
    ctx.beginPath();
    ctx.moveTo(cueX, height - 1.6 * half);
    ctx.lineTo(cueX + half, height);
    ctx.lineTo(cueX - half, height);
    ctx.fill();
    const size = 14 * dpr();
    ctx.font = `bold ${11 * dpr()}px sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    deck.hotCues.forEach((cue, index) => {
      if (!cue) return;
      const x = xOf(cue.time);
      if (x < -size || x > width + size) return;
      ctx.fillStyle = CUE_COLORS[index];
      ctx.fillRect(x - dpr(), 0, 2 * dpr(), height);
      if (!withNumbers) return;
      ctx.fillRect(x - dpr(), 0, size, size);
      ctx.fillStyle = '#000';
      ctx.fillText(String(index + 1), x - dpr() + size / 2, size / 2 + dpr());
    });
  }

  // Faixa colorida embaixo da visão geral: INTRO / DROP / BREAK / OUTRO.
  function drawSections(width, height) {
    const strip = SECTION_STRIP * dpr();
    overviewCtx.font = `bold ${9 * dpr()}px sans-serif`;
    overviewCtx.textAlign = 'left';
    overviewCtx.textBaseline = 'middle';
    for (const section of deck.sections) {
      const x0 = (section.start / deck.duration) * width;
      const x1 = (section.end / deck.duration) * width;
      overviewCtx.fillStyle = SECTION_COLORS[section.kind];
      overviewCtx.fillRect(x0, height - strip, Math.max(1, x1 - x0 - dpr()), strip);
      const name = SECTION_NAMES[section.kind];
      if (x1 - x0 > overviewCtx.measureText(name).width + 6 * dpr()) {
        overviewCtx.fillStyle = '#fff';
        overviewCtx.fillText(name, x0 + 3 * dpr(), height - strip / 2);
      }
    }
  }

  // Marquinhas amarelas em cima e embaixo de cada começo de frase.
  function drawPhraseTicks(width, height) {
    const grid = deck.grid;
    const phraseBeats = getPhraseBeats();
    const tickHeight = height * 0.25;
    overviewCtx.fillStyle = PHRASE_COLOR;
    let index = ((grid.phraseOffset % phraseBeats) + phraseBeats) % phraseBeats;
    for (; beatTime(grid, index) < deck.duration; index += phraseBeats) {
      const x = (beatTime(grid, index) / deck.duration) * width;
      overviewCtx.fillRect(x - dpr() / 2, 0, dpr(), tickHeight);
      overviewCtx.fillRect(x - dpr() / 2, height - tickHeight, dpr(), tickHeight);
    }
  }

  return { render };
}

// Quanto da música o zoom mostra. Multiplica pela velocidade do deck: assim o
// mesmo tanto de tela vale o mesmo tempo REAL nos dois, e com SYNC as batidas
// de um caem embaixo das do outro.
function visibleSeconds(deck, canvas) {
  const [min, max] = ZOOM_SECONDS;
  return Math.min(max, Math.max(min, canvas.clientWidth / ZOOM_PX_PER_SECOND)) * (deck.rate / waveZoom());
}

// As camadas da onda, de trás para a frente: contorno, grave na cor do deck,
// médio mais claro, agudo branco. O bumbo salta aos olhos; no break ele some.
function layersOf(waveform, color) {
  return [
    { values: waveform.peaks, fill: color, alpha: 0.28, height: 0.95 },
    { values: waveform.low, fill: color, alpha: 1, height: 0.92 },
    { values: waveform.mid, fill: `color-mix(in srgb, ${color} 45%, #fff)`, alpha: 0.9, height: 0.5 },
    { values: waveform.high, fill: '#fff', alpha: 1, height: 0.26 },
  ];
}

// Desenha a música inteira (uma coluna por pixel) numa imagem fora da tela.
function renderOverviewImage(waveform, width, height, color) {
  const image = document.createElement('canvas');
  image.width = width;
  image.height = height;
  const ctx = image.getContext('2d');
  const middle = height / 2;
  const binsPerPixel = waveform.peaks.length / width;
  for (const { values, fill, alpha, height: share } of layersOf(waveform, color)) {
    ctx.fillStyle = fill;
    ctx.globalAlpha = alpha;
    for (let x = 0; x < width; x++) {
      const from = Math.floor(x * binsPerPixel);
      const to = Math.min(values.length, Math.max(from + 1, Math.floor((x + 1) * binsPerPixel)));
      let sum = 0;
      let top = 0;
      for (let bin = from; bin < to; bin++) { sum += values[bin]; if (values[bin] > top) top = values[bin]; }
      const size = ((sum / Math.max(1, to - from) + top) / 2) * middle * share;
      ctx.fillRect(x, middle - size, 1, size * 2);
    }
  }
  return image;
}

// JOG: arrastar a waveform com zoom, como mexer num prato de toca-discos.
//   - tocando: o arraste acelera/freia a música enquanto o dedo se move
//     (empurrar para a esquerda = adiantar; para a direita = atrasar)
//   - pausado: a música anda junto com o dedo, para achar o ponto exato
function setupJog(deck, canvas, isLocked) {
  let lastX = 0;
  let lastTime = 0;
  let pointer = null;
  let idleTimer = 0;

  const release = () => {
    pointer = null;
    clearTimeout(idleTimer);
    if (deck.nudge !== 1) deck.setNudge(1);
  };

  canvas.style.touchAction = 'none';
  const zoom = setupWaveZoom(canvas, release);   // antes do jog: o 2º dedo solta a música
  canvas.addEventListener('pointerdown', (event) => {
    if (!deck.isLoaded || isLocked() || zoom.isPinching()) return;
    pointer = event.pointerId;
    canvas.setPointerCapture(event.pointerId);
    lastX = event.clientX;
    lastTime = performance.now();
  });
  canvas.addEventListener('pointermove', (event) => {
    if (event.pointerId !== pointer) return;
    const now = performance.now();
    const dx = event.clientX - lastX;
    const dt = Math.max(1, now - lastTime);
    lastX = event.clientX;
    lastTime = now;
    if (deck.isPlaying) {
      const speed = Math.max(-JOG_MAX, Math.min(JOG_MAX, (-dx / dt) * JOG_SENSITIVITY));
      deck.setNudge(1 + speed);
      clearTimeout(idleTimer);
      idleTimer = setTimeout(() => deck.setNudge(1), JOG_IDLE_MS);
    } else {
      const secondsPerPixel = visibleSeconds(deck, canvas) / canvas.clientWidth;
      deck.seek(deck.position - dx * secondsPerPixel);
    }
  });
  canvas.addEventListener('pointerup', release);
  canvas.addEventListener('pointercancel', release);
}

// Tocar ou arrastar na visão geral leva a música para aquele ponto.
function setupSeekByTouch(deck, canvas) {
  let dragging = false;
  let lastSeek = 0;

  function seekTo(event, force) {
    if (!deck.isLoaded) return;
    const now = performance.now();
    if (!force && now - lastSeek < SEEK_INTERVAL_MS) return;
    lastSeek = now;
    const rect = canvas.getBoundingClientRect();
    const ratio = Math.min(1, Math.max(0, (event.clientX - rect.left) / rect.width));
    deck.seek(ratio * deck.duration);
  }

  canvas.addEventListener('pointerdown', (event) => {
    dragging = true;
    canvas.setPointerCapture(event.pointerId); // continua recebendo o arraste
    seekTo(event, true);
  });
  canvas.addEventListener('pointermove', (event) => {
    if (dragging) seekTo(event, false);
  });
  const stop = (event) => {
    if (dragging) seekTo(event, true);
    dragging = false;
  };
  canvas.addEventListener('pointerup', stop);
  canvas.addEventListener('pointercancel', () => { dragging = false; });
}

function drawCenterLine(ctx, width, height) {
  ctx.fillStyle = 'rgba(255, 255, 255, 0.12)';
  ctx.fillRect(0, height / 2 - dpr() / 2, width, dpr());
}

// Ajusta o tamanho interno do canvas ao tamanho na tela × densidade de pixels.
// Retorna true se mudou (aí o cache da visão geral precisa ser refeito).
function fitToScreen(canvas) {
  const width = Math.round(canvas.clientWidth * dpr());
  const height = Math.round(canvas.clientHeight * dpr());
  if (canvas.width === width && canvas.height === height) return false;
  canvas.width = width;
  canvas.height = height;
  return true;
}

function dpr() {
  return window.devicePixelRatio || 1;
}
