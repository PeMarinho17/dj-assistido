// Converte segundos em "m:ss".
export function formatTime(seconds) {
  const safe = Math.max(0, Math.floor(seconds || 0));
  const minutes = Math.floor(safe / 60);
  const rest = String(safe % 60).padStart(2, '0');
  return `${minutes}:${rest}`;
}

// Tira a extensão do nome do arquivo: "musica.mp3" → "musica".
export function trackNameFromFile(fileName) {
  return fileName.replace(/\.[^.]+$/, '');
}
