// Barra da música no Auto DJ: a música inteira em barrinhas (volume de cada
// trecho). Branco = já tocou. Dá para ver onde ela cresce e onde esvazia.

const BAR = 3;
const GAP = 2;

export function createSongStrip(canvas) {
  const ctx = canvas.getContext('2d');
  let shown = '';
  let heights = [];
  let heightsKey = null;

  function render(deck) {
    const width = canvas.clientWidth;
    const height = canvas.clientHeight;
    if (!width) return;
    const count = Math.floor((width + GAP) / (BAR + GAP));
    const waveform = deck?.waveform ?? null;
    const played = deck ? Math.floor((count * deck.position) / (deck.duration || 1)) : -1;
    const key = `${width}x${height}|${played}`;
    if (key === shown && heightsKey === waveform) return;
    if (heightsKey !== waveform || heights.length !== count) heights = measure(waveform, count);
    heightsKey = waveform;
    shown = key;

    const scale = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = Math.round(width * scale);
    canvas.height = Math.round(height * scale);
    ctx.scale(scale, scale);
    for (let i = 0; i < count; i++) {
      const h = Math.max(3, heights[i] * height);
      ctx.fillStyle = i <= played ? '#fff' : 'rgba(255, 255, 255, 0.36)';
      ctx.fillRect(i * (BAR + GAP), height - h, BAR, h);
    }
  }
  return { render };
}

// Volume médio de cada pedaço, esticado para o contraste aparecer.
function measure(waveform, count) {
  const heights = new Array(count).fill(0);
  if (!waveform) return heights;
  const { rms } = waveform;
  const size = rms.length / count;
  for (let i = 0; i < count; i++) {
    const from = Math.floor(i * size);
    const to = Math.max(from + 1, Math.floor((i + 1) * size));
    let sum = 0;
    for (let k = from; k < to; k++) sum += rms[k] || 0;
    heights[i] = sum / (to - from);
  }
  const max = Math.max(...heights) || 1;
  return heights.map((h) => (h / max) ** 1.4);
}
