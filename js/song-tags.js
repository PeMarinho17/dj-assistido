// Artista, título, álbum e gênero que vêm DENTRO do arquivo (MP3, M4A e FLAC).
// Lê só os pedaços onde isso fica. Usado para mostrar, buscar e ordenar; o nome
// da música na tela continua sendo o do arquivo (ou o que você corrigir).

import {
  childAtom, findTopAtom, nextLooksValid, readBytes, syncsafe, text, u24, u32, undoUnsync,
} from './cover-art.js';

const ID3 = { TPE1: 'artist', TIT2: 'title', TALB: 'album', TCON: 'genre', TP1: 'artist', TT2: 'title', TAL: 'album', TCO: 'genre' };
const MP4 = { '\u00a9ART': 'artist', '\u00a9nam': 'title', '\u00a9alb': 'album', '\u00a9gen': 'genre' };
const FLAC = { ARTIST: 'artist', TITLE: 'title', ALBUM: 'album', GENRE: 'genre' };
const LONGEST = 200;

// Devolve só o que achou: { artist?, title?, album?, genre? }
export async function readTags(file) {
  try {
    const head = await readBytes(file, 0, 12);
    if (text(head, 0, 3) === 'ID3') return await fromId3(file);
    if (text(head, 0, 4) === 'fLaC') return await fromFlac(file);
    if (text(head, 4, 8) === 'ftyp') return await fromMp4(file);
  } catch { /* arquivo estranho ou cortado: segue sem */ }
  return {};
}

function put(tags, name, value) {
  const clean = value?.replace(/\0+/g, ', ').replace(/\s+/g, ' ').replace(/^[, ]+|[, ]+$/g, '').slice(0, LONGEST);
  if (name && clean && !tags[name]) tags[name] = clean;
}

async function fromId3(file) {
  const header = await readBytes(file, 0, 10);
  const [version, flags] = [header[3], header[5]];
  const raw = await readBytes(file, 10, syncsafe(header, 6));
  const tag = flags & 0x80 && version < 4 ? undoUnsync(raw) : raw;
  const old = version === 2;
  const headerLength = old ? 6 : 10;
  let pos = flags & 0x40 && version >= 3 ? (version === 4 ? syncsafe(tag, 0) : u32(tag, 0) + 4) : 0;
  const tags = {};
  while (pos + headerLength <= tag.length) {
    const id = text(tag, pos, pos + (old ? 3 : 4));
    if (!/^[A-Z0-9]+$/.test(id)) break;
    let size = old ? u24(tag, pos + 3) : version === 4 ? syncsafe(tag, pos + 4) : u32(tag, pos + 4);
    if (version === 4 && !nextLooksValid(tag, pos + headerLength + size)) {
      const plain = u32(tag, pos + 4);
      if (nextLooksValid(tag, pos + headerLength + plain)) size = plain;
    }
    const format = old ? 0 : tag[pos + 9];
    let body = tag.subarray(pos + headerLength, pos + headerLength + size);
    pos += headerLength + size;
    if (!ID3[id] || format & (version === 4 ? 0x0c : 0xc0)) continue;   // comprimido: pula
    if (version === 4 && format & 0x01) body = body.subarray(4);
    if (version === 4 && format & 0x02) body = undoUnsync(body);
    const value = decodeText(body);
    put(tags, ID3[id], ID3[id] === 'genre' ? value.replace(/\(\d+\)/g, '').replace(/^\d+$/, '') : value);
  }
  return tags;
}

// O 1º byte diz como o texto foi escrito.
function decodeText(body) {
  const encoding = body[0];
  const bytes = body.subarray(1);
  if (encoding === 1) return new TextDecoder(bytes[0] === 0xfe ? 'utf-16be' : 'utf-16le').decode(bytes);
  if (encoding === 2) return new TextDecoder('utf-16be').decode(bytes);
  if (encoding === 3) return utf8(bytes);
  return new TextDecoder('windows-1252').decode(bytes);
}
const utf8 = (bytes) => new TextDecoder().decode(bytes);

async function fromFlac(file) {
  let pos = 4;
  for (let guard = 0; guard < 64 && pos < file.size; guard++) {
    const h = await readBytes(file, pos, 4);
    const length = u24(h, 1);
    if ((h[0] & 0x7f) === 4) return vorbisComments(await readBytes(file, pos + 4, length));
    if (h[0] & 0x80) break;
    pos += 4 + length;
  }
  return {};
}

function vorbisComments(bytes) {
  const le32 = (i) => (bytes[i] | (bytes[i + 1] << 8) | (bytes[i + 2] << 16) | (bytes[i + 3] << 24)) >>> 0;
  const tags = {};
  let pos = 4 + le32(0);
  const count = le32(pos);
  pos += 4;
  for (let i = 0; i < count && pos + 4 <= bytes.length; i++) {
    const length = le32(pos);
    const [name, ...value] = utf8(bytes.subarray(pos + 4, pos + 4 + length)).split('=');
    put(tags, FLAC[name.toUpperCase()], value.join('='));
    pos += 4 + length;
  }
  return tags;
}

async function fromMp4(file) {
  const moov = await findTopAtom(file, 'moov');
  if (!moov) return {};
  const udta = childAtom(moov, 0, moov.length, 'udta');
  const meta = (udta && childAtom(moov, udta.start, udta.end, 'meta')) || childAtom(moov, 0, moov.length, 'meta');
  if (!meta) return {};
  const start = text(moov, meta.start + 4, meta.start + 8) === 'hdlr' ? meta.start : meta.start + 4;
  const ilst = childAtom(moov, start, meta.end, 'ilst');
  const tags = {};
  for (const [atom, name] of Object.entries(MP4)) {
    const found = ilst && childAtom(moov, ilst.start, ilst.end, atom);
    const data = found && childAtom(moov, found.start, found.end, 'data');
    if (data) put(tags, name, utf8(moov.subarray(data.start + 8, data.end)));
  }
  return tags;
}
