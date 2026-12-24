// Capa da música (a "arte" que vem dentro do arquivo).
// Lê só os pedaços do arquivo onde a capa fica, sem decodificar o áudio:
//   MP3  → etiqueta ID3v2 no começo (quadro APIC, ou PIC nas versões antigas)
//   M4A  → átomo moov/udta/meta/ilst/covr (pode estar no fim do arquivo)
//   FLAC → bloco PICTURE no começo
// Na tela usamos uma cópia pequena (miniatura) e outra minúscula para o "brilho"
// de fundo do deck: assim não guardamos imagens enormes na memória do iPad.

// ---------- Parte pura (testada no Node): arquivo → bytes da imagem ----------

// Devolve { bytes: Uint8Array, mime } ou null se o arquivo não tem capa.
export async function extractCover(file) {
  try {
    const head = await readBytes(file, 0, 12);
    if (text(head, 0, 3) === 'ID3') return await fromId3(file);
    if (text(head, 0, 4) === 'fLaC') return await fromFlac(file);
    if (text(head, 4, 8) === 'ftyp') return await fromMp4(file);
  } catch {
    // arquivo estranho ou cortado: segue sem capa
  }
  return null;
}

export async function readBytes(file, start, length) {
  const end = Math.min(file.size, start + length);
  if (start >= end) return new Uint8Array(0);
  return new Uint8Array(await file.slice(start, end).arrayBuffer());
}

export function text(bytes, start, end) {
  let out = '';
  for (let i = start; i < end && i < bytes.length; i++) out += String.fromCharCode(bytes[i]);
  return out;
}

export const u32 = (b, i) => ((b[i] << 24) | (b[i + 1] << 16) | (b[i + 2] << 8) | b[i + 3]) >>> 0;
export const u24 = (b, i) => (b[i] << 16) | (b[i + 1] << 8) | b[i + 2];
export const syncsafe = (b, i) => (b[i] << 21) | (b[i + 1] << 14) | (b[i + 2] << 7) | b[i + 3];

// O tipo real vem dos primeiros bytes (mais confiável que o texto da etiqueta).
function sniffMime(bytes) {
  if (bytes[0] === 0xff && bytes[1] === 0xd8) return 'image/jpeg';
  if (bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) return 'image/png';
  if (text(bytes, 0, 4) === 'RIFF' && text(bytes, 8, 12) === 'WEBP') return 'image/webp';
  if (text(bytes, 0, 3) === 'GIF') return 'image/gif';
  return null;
}

function picture(bytes) {
  const mime = sniffMime(bytes);
  return mime && bytes.length > 16 ? { bytes, mime } : null;
}

// --- MP3 (ID3v2.2, 2.3 e 2.4) ---
// Alguns conversores gravam duas etiquetas seguidas: olhamos até 3.
async function fromId3(file) {
  let start = 0;
  let fallback = null;
  for (let guard = 0; guard < 3; guard++) {
    const header = await readBytes(file, start, 10);
    if (text(header, 0, 3) !== 'ID3') break;
    const size = syncsafe(header, 6);
    const tag = await readBytes(file, start + 10, size);
    const found = id3Frames(tag, header[3], header[5]);
    if (found?.front) return found.image;
    fallback = fallback || found?.image || null;
    start += 10 + size + (header[5] & 0x10 ? 10 : 0); // 0x10 = tem rodapé
  }
  return fallback;
}

// "Unsynchronisation": o gravador põe um 0 depois de cada 0xFF. Aqui desfaz.
export function undoUnsync(bytes) {
  const out = new Uint8Array(bytes.length);
  let n = 0;
  for (let i = 0; i < bytes.length; i++) {
    out[n++] = bytes[i];
    if (bytes[i] === 0xff && bytes[i + 1] === 0x00) i++;
  }
  return out.subarray(0, n);
}

function id3Frames(rawTag, version, flags) {
  const tagUnsync = Boolean(flags & 0x80);
  // Na v2.2/2.3 o embaralhamento vale para a etiqueta inteira; na v2.4, por quadro.
  const tag = tagUnsync && version < 4 ? undoUnsync(rawTag) : rawTag;
  let pos = 0;
  if (flags & 0x40 && version >= 3) {
    pos = version === 4 ? syncsafe(tag, 0) : u32(tag, 0) + 4; // cabeçalho estendido
  }
  const idLength = version === 2 ? 3 : 4;
  const headerLength = version === 2 ? 6 : 10;
  let fallback = null;
  while (pos + headerLength <= tag.length) {
    const id = text(tag, pos, pos + idLength);
    if (!/^[A-Z0-9]+$/.test(id)) break; // chegou no enchimento (zeros)
    let frameSize = version === 2 ? u24(tag, pos + 3)
      : version === 4 ? syncsafe(tag, pos + 4) : u32(tag, pos + 4);
    // Alguns programas gravam o tamanho "normal" na v2.4: se não fechar, tenta assim.
    if (version === 4 && !nextLooksValid(tag, pos + headerLength + frameSize)) {
      const plain = u32(tag, pos + 4);
      if (nextLooksValid(tag, pos + headerLength + plain)) frameSize = plain;
    }
    const format = version === 2 ? 0 : tag[pos + 9];
    let body = tag.subarray(pos + headerLength, pos + headerLength + frameSize);
    pos += headerLength + frameSize;
    if (id !== 'APIC' && id !== 'PIC') continue;
    if (version === 4) {
      if (format & 0x0c) continue; // comprimido ou criptografado: pula
      if (format & 0x01) body = body.subarray(4); // "tamanho original" na frente
      if (format & 0x02 || tagUnsync) body = undoUnsync(body);
    } else if (version === 3) {
      if (format & 0xc0) continue; // comprimido ou criptografado: pula
      if (format & 0x20) body = body.subarray(1); // byte de grupo
    }
    const found = id3Picture(body, id === 'PIC');
    if (found && found.type === 3) return { image: found.image, front: true };
    fallback = fallback || found?.image || null;
  }
  return fallback ? { image: fallback, front: false } : null;
}

// Depois de um quadro vem outro quadro (letras maiúsculas), zeros ou o fim.
export function nextLooksValid(tag, pos) {
  if (pos === tag.length) return true;
  if (pos > tag.length) return false;
  if (tag[pos] === 0) return true;
  return /^[A-Z0-9]{4}$/.test(text(tag, pos, pos + 4));
}

function id3Picture(body, isOld) {
  const encoding = body[0];
  let pos = 1;
  if (isOld) pos += 3; // formato de 3 letras ("JPG")
  else { while (pos < body.length && body[pos] !== 0) pos++; pos++; } // tipo MIME + zero
  const type = body[pos++];
  // Descrição: termina em 1 zero (latin1/utf8) ou 2 zeros (utf16).
  if (encoding === 1 || encoding === 2) {
    while (pos + 1 < body.length && !(body[pos] === 0 && body[pos + 1] === 0)) pos += 2;
    pos += 2;
  } else {
    while (pos < body.length && body[pos] !== 0) pos++;
    pos++;
  }
  const image = picture(body.subarray(pos));
  return image ? { type, image } : null;
}

// --- FLAC ---
async function fromFlac(file) {
  let pos = 4;
  let fallback = null;
  for (let guard = 0; guard < 64 && pos < file.size; guard++) {
    const h = await readBytes(file, pos, 4);
    const isLast = h[0] & 0x80;
    const type = h[0] & 0x7f;
    const length = u24(h, 1);
    if (type === 6) {
      const b = await readBytes(file, pos + 4, length);
      let p = 0;
      const picType = u32(b, p); p += 4;
      p += 4 + u32(b, p); // MIME
      p += 4 + u32(b, p); // descrição
      p += 16; // largura, altura, profundidade, cores
      const dataLength = u32(b, p); p += 4;
      const image = picture(b.subarray(p, p + dataLength));
      if (image && picType === 3) return image;
      fallback = fallback || image;
    }
    if (isLast) break;
    pos += 4 + length;
  }
  return fallback;
}

// --- M4A / MP4 ---
async function fromMp4(file) {
  const moov = await findTopAtom(file, 'moov');
  if (!moov) return null;
  const udta = childAtom(moov, 0, moov.length, 'udta');
  const meta = (udta && childAtom(moov, udta.start, udta.end, 'meta')) || childAtom(moov, 0, moov.length, 'meta');
  if (!meta) return null;
  // "meta" normalmente tem 4 bytes de versão/flags antes dos filhos.
  const metaStart = text(moov, meta.start + 4, meta.start + 8) === 'hdlr' ? meta.start : meta.start + 4;
  const ilst = childAtom(moov, metaStart, meta.end, 'ilst');
  if (!ilst) return null;
  const covr = childAtom(moov, ilst.start, ilst.end, 'covr');
  if (!covr) return null;
  const data = childAtom(moov, covr.start, covr.end, 'data');
  if (!data) return null;
  return picture(moov.subarray(data.start + 8, data.end)); // pula tipo + idioma
}

// Anda pelos átomos do arquivo lendo só os cabeçalhos; devolve o conteúdo do pedido.
export async function findTopAtom(file, wanted) {
  let pos = 0;
  for (let guard = 0; guard < 1000 && pos + 8 <= file.size; guard++) {
    const h = await readBytes(file, pos, 16);
    let size = u32(h, 0);
    const type = text(h, 4, 8);
    let headerLength = 8;
    if (size === 1) { size = u32(h, 8) * 2 ** 32 + u32(h, 12); headerLength = 16; }
    else if (size === 0) size = file.size - pos;
    if (size < headerLength) return null;
    if (type === wanted) return readBytes(file, pos + headerLength, size - headerLength);
    pos += size;
  }
  return null;
}

// Procura um filho direto dentro de [start, end) de um bloco já lido.
export function childAtom(bytes, start, end, wanted) {
  let pos = start;
  while (pos + 8 <= end) {
    const size = u32(bytes, pos);
    const type = text(bytes, pos + 4, pos + 8);
    if (size < 8 || pos + size > end) return null;
    if (type === wanted) return { start: pos + 8, end: pos + size };
    pos += size;
  }
  return null;
}

// ---------- Parte do navegador: miniatura + brilho, com cache ----------

const THUMB_SIZE = 200;
const GLOW_SIZE = 12;
const cache = new Map(); // chave do arquivo → { value } quando pronta

function keyOf(file) {
  return `${file.name}|${file.size}|${file.lastModified}`;
}

// Devolve a capa já pronta ({ thumb, glow } ou null) ou undefined enquanto lê.
// Pode ser chamada a cada quadro: a leitura acontece uma vez só por arquivo.
export function peekCover(file) {
  if (!file) return null;
  const key = keyOf(file);
  const hit = cache.get(key);
  if (hit) return hit.value;
  cache.set(key, { value: undefined });
  loadCover(file).then((value) => cache.set(key, { value }));
  return undefined;
}

// Versão com promessa (para quem quer ser avisado quando ficar pronta).
export async function coverFor(file) {
  peekCover(file);
  const key = keyOf(file);
  while (cache.get(key)?.value === undefined) await new Promise((r) => setTimeout(r, 50));
  return cache.get(key).value;
}

async function loadCover(file) {
  const found = await extractCover(file);
  if (!found) return null;
  const blob = new Blob([found.bytes], { type: found.mime });
  try {
    const bitmap = await createImageBitmap(blob);
    const thumb = await shrink(bitmap, THUMB_SIZE, 'blob');
    const glow = await shrink(bitmap, GLOW_SIZE, 'data');
    bitmap.close?.();
    return { thumb, glow };
  } catch {
    return { thumb: URL.createObjectURL(blob), glow: null };
  }
}

// Recorta no centro (quadrado) e reduz.
async function shrink(bitmap, size, kind) {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const side = Math.min(bitmap.width, bitmap.height);
  const ctx = canvas.getContext('2d');
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(bitmap, (bitmap.width - side) / 2, (bitmap.height - side) / 2, side, side, 0, 0, size, size);
  if (kind === 'data') return canvas.toDataURL('image/png');
  const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.85));
  return URL.createObjectURL(blob);
}

// Capa da música, ou um quadrado com o ícone de música se ela não tiver.
export function coverImage(cover, className) {
  if (cover?.thumb) {
    const img = document.createElement('img');
    img.className = className;
    img.src = cover.thumb;
    img.alt = '';
    return img;
  }
  const blank = document.createElement('span');
  blank.className = `${className} is-blank`;
  blank.dataset.icon = 'music';
  return blank;
}
