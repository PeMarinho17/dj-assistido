// Desenha as duas waveforms de um deck em <canvas>:
//   - zoom: rola com a música, agulha fixa no centro (como no CDJ)
//   - visão geral: a música inteira; tocar/arrastar pula para aquele ponto
//
// Detalhe de tela: o iPad tem "devicePixelRatio" 2 (cada px do CSS = 2x2 pixels
// reais). Ajustamos o tamanho interno do canvas para isso, senão fica borrado.

const VISIBLE_SECONDS = 6;      // quanto da música o zoom mostra
const SEEK_INTERVAL_MS = 80;    // ao arrastar, no máximo um pulo a cada 80 ms
const PLAYHEAD_COLOR = '#ffffff';
const PLAYED_SHADE = 'rgba(0, 0, 0, 0.5)';

export function createWaveformView(deck, zoomCanvas, overviewCanvas, color) {
  const zoomCtx = zoomCanvas.getContext('2d');
  const overviewCtx = overviewCanvas.getContext('2d');
  // A visão geral não muda durante a música: desenhamos uma vez numa imagem
  // guardada (cache) e a cada quadro só copiamos e pintamos a agulha por cima.
  let overviewCache = null;
  let cacheKey = null;

  setupSeekByTouch(deck, overviewCanvas);

  function render() {
    fitToScreen(zoomCanvas);
    const overviewResized = fitToScreen(overviewCanvas);
    drawZoom();
    drawOverview(overviewResized);
  }

  function drawZoom() {
    const { width, height } = zoomCanvas;
    zoomCtx.clearRect(0, 0, width, height);
    drawCenterLine(zoomCtx, width, height);

    const waveform = deck.waveform;
    if (waveform) {
      const pixelsPerSecond = width / VISIBLE_SECONDS;
      const binWidth = pixelsPerSecond / waveform.binsPerSecond;
      const startTime = deck.position - VISIBLE_SECONDS / 2;
      const firstBin = Math.max(0, Math.floor(startTime * waveform.binsPerSecond));
      const lastBin = Math.min(
        waveform.peaks.length - 1,
        Math.ceil((startTime + VISIBLE_SECONDS) * waveform.binsPerSecond),
      );
      const middle = height / 2;
      const xOf = (bin) => (bin / waveform.binsPerSecond - startTime) * pixelsPerSecond;

      drawBars(zoomCtx, waveform.peaks, firstBin, lastBin, xOf, binWidth, middle, 0.45);
      drawBars(zoomCtx, waveform.rms, firstBin, lastBin, xOf, binWidth, middle, 1);
    }

    // Agulha fixa no meio.
    zoomCtx.fillStyle = PLAYHEAD_COLOR;
    zoomCtx.fillRect(width / 2 - 1.5 * dpr(), 0, 3 * dpr(), height);
  }

  function drawBars(ctx, values, firstBin, lastBin, xOf, binWidth, middle, alpha) {
    ctx.fillStyle = color;
    ctx.globalAlpha = alpha;
    for (let bin = firstBin; bin <= lastBin; bin++) {
      const barHeight = values[bin] * middle * 0.95;
      ctx.fillRect(xOf(bin), middle - barHeight, binWidth + 0.5, barHeight * 2);
    }
    ctx.globalAlpha = 1;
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

    // Parte já tocada fica escura; agulha branca na posição atual.
    const x = (deck.position / deck.duration) * width;
    overviewCtx.fillStyle = PLAYED_SHADE;
    overviewCtx.fillRect(0, 0, x, height);
    overviewCtx.fillStyle = PLAYHEAD_COLOR;
    overviewCtx.fillRect(x - dpr(), 0, 2 * dpr(), height);
  }

  return { render };
}

// Desenha a música inteira (uma coluna por pixel) numa imagem fora da tela.
function renderOverviewImage(waveform, width, height, color) {
  const image = document.createElement('canvas');
  image.width = width;
  image.height = height;
  const ctx = image.getContext('2d');
  const middle = height / 2;
  const binsPerPixel = waveform.peaks.length / width;
  ctx.fillStyle = color;

  for (let x = 0; x < width; x++) {
    const from = Math.floor(x * binsPerPixel);
    const to = Math.max(from + 1, Math.floor((x + 1) * binsPerPixel));
    let peak = 0;
    let rms = 0;
    for (let bin = from; bin < to && bin < waveform.peaks.length; bin++) {
      if (waveform.peaks[bin] > peak) peak = waveform.peaks[bin];
      if (waveform.rms[bin] > rms) rms = waveform.rms[bin];
    }
    ctx.globalAlpha = 0.45;
    ctx.fillRect(x, middle - peak * middle, 1, peak * height);
    ctx.globalAlpha = 1;
    ctx.fillRect(x, middle - rms * middle, 1, rms * height);
  }
  return image;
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
