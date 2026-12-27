// Converte segundos em "m:ss".
export function formatTime(seconds) {
  const safe = Math.max(0, Math.floor(seconds || 0));
  const minutes = Math.floor(safe / 60);
  const rest = String(safe % 60).padStart(2, '0');
  return `${minutes}:${rest}`;
}

// Tempo comprido: 2880 → "48 min"; 3900 → "1 h 05".
export function formatLong(seconds) {
  const minutes = Math.round(seconds / 60);
  return minutes < 60 ? `${minutes} min` : `${Math.floor(minutes / 60)} h ${String(minutes % 60).padStart(2, '0')}`;
}

// Nome para mostrar: sem a extensão e sem os "_" que os conversores põem.
// "Mtg_-_Vai_na_rola.mp3" → "Mtg - Vai na rola"
// O carimbo que os sites de baixar música deixam no fim do nome.
const SITE_STAMP = /[\s_\-([]*(?:spot(?:i?down(?:loader)?|isaver|imate)(?:\.\w{2,4})?|y2mate(?:\.\w{2,4})?|ssyoutube(?:\.\w{2,4})?|snaptube)[\s_)\]]*(?=(?: ?\(\d+\))?$)/i;

export function trackNameFromFile(fileName) {
  const tidy = (text) => text.replace(/_+/g, ' ').replace(/ {2,}/g, ' ').trim();
  const name = fileName.replace(/\.[^.]+$/, '');
  return tidy(name.replace(SITE_STAMP, ' ')) || tidy(name);
}

// Número com vírgula (padrão brasileiro): 128.04 → "128,0".
export function formatDecimal(value, digits = 1) {
  return value.toFixed(digits).replace('.', ',');
}

// Número com sinal: formatSigned(3.2, 1, '%') → "+3,2%" ; formatSigned(-0.5) → "−0,5".
export function formatSigned(value, digits = 1, suffix = '') {
  const text = formatDecimal(Math.abs(value), digits);
  const sign = Number(text.replace(',', '.')) === 0 ? '±' : value > 0 ? '+' : '−';
  return `${sign}${text}${suffix}`;
}
