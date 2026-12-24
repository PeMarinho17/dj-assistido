// Busca e filtros da biblioteca (só contas, sem tela).
// Filtros: { energy: [ids], bpm: [ids], use: [ids], tags: [nomes] }.
// Dentro de um grupo vale qualquer um ("Calma" OU "Média"); entre grupos, todos.

import { isSameSong, songIdentity } from './same-song.js';
import { splitArtist } from './now-playing-view.js';

const WEEK_MS = 7 * 24 * 60 * 60 * 1000;

export const FILTER_GROUPS = [
  { id: 'energy', label: 'Energia', options: [
    { id: 'low', label: 'Calma (1 a 4)', test: (e) => e.summary?.energy <= 4 },
    { id: 'mid', label: 'Média (5 e 6)', test: (e) => e.summary?.energy >= 5 && e.summary.energy <= 6 },
    { id: 'high', label: 'Alta (7 a 10)', test: (e) => e.summary?.energy >= 7 },
  ] },
  { id: 'bpm', label: 'BPM', options: [
    bpmRange(0, 100, 'até 99'), bpmRange(100, 120, '100 a 119'), bpmRange(120, 130, '120 a 129'),
    bpmRange(130, 150, '130 a 149'), bpmRange(150, 999, '150 ou mais'),
  ] },
  { id: 'use', label: 'Uso', options: [
    { id: 'never', label: 'Nunca tocou', test: (e, info) => !info.meta.plays },
    { id: 'fresh', label: 'Não tocou hoje', test: (e, info) => !info.heardToday },
    { id: 'new', label: 'Chegou esta semana', test: (e, info) => info.now - (info.meta.addedAt ?? 0) < WEEK_MS },
  ] },
];

function bpmRange(from, to, label) {
  return { id: `${from}-${to}`, label, test: (e) => e.summary?.bpm >= from && e.summary.bpm < to };
}

export const noFilters = () => ({ energy: [], bpm: [], use: [], tags: [] });
export const countFilters = (filters) => Object.values(filters).reduce((sum, picked) => sum + picked.length, 0);

// info: { meta, heardToday, now }
export function passes(entry, info, filters) {
  const tags = info.meta.tags ?? [];
  if (filters.tags?.length && !filters.tags.some((tag) => tags.includes(tag))) return false;
  return FILTER_GROUPS.every(({ id, options }) => {
    const picked = options.filter((option) => filters[id]?.includes(option.id));
    return !picked.length || picked.some((option) => option.test(entry, info));
  });
}

// O artista vem do nome ("Artista - Música") ou, se não tiver, do arquivo.
export const artistOf = (entry) => splitArtist(entry.name).artist || entry.tags?.artist || '';

export function plain(text) {
  return text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
}

// Cada palavra tem que bater com alguma coisa: nome, artista, álbum, gênero,
// etiqueta, tom ("8a") ou BPM ("128").
export function matchesSearch(entry, meta, query) {
  const words = plain(query).split(/\s+/).filter(Boolean);
  if (!words.length) return true;
  const { artist = '', album = '', genre = '' } = entry.tags ?? {};
  const text = plain([entry.name, artist, album, genre, ...(meta.tags ?? [])].join(' '));
  const exact = [entry.summary?.key?.camelot?.toLowerCase(), entry.summary?.bpm ? String(Math.round(entry.summary.bpm)) : null];
  return words.every((word) => text.includes(word) || exact.includes(word));
}

// Músicas que parecem a mesma: Map id → número do grupo (só grupos de 2 ou mais).
export function findDuplicates(entries) {
  const songs = entries.map(songIdentity);
  const groups = new Map();
  let count = 0;
  songs.forEach((song, i) => {
    if (groups.has(song.id)) return;
    const copies = songs.slice(i + 1).filter((other) => !groups.has(other.id) && isSameSong(song, other));
    if (!copies.length) return;
    for (const { id } of [song, ...copies]) groups.set(id, count);
    count += 1;
  });
  return groups;
}
