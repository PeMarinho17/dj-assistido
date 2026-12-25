// Relatório de um set: contas em cima do que o histórico REALMENTE registrou.
// O que não foi registrado (sets de versões antigas do app não tinham energia
// nem tempo no ar) vem como null, e a tela diz isso em vez de chutar.

import { keyMatch } from './compatibility.js';

const KEYS_MATCH = 0.6;   // daqui para cima os tons combinam (ver keyMatch)
const TECHNIQUE_NAMES = { manual: 'Na mão', 'Auto DJ': 'Entrada do Auto DJ' };

// set: { entries, start } (ver splitSets) · recordings: gravações salvas
export function setReport(set, recordings = []) {
  const { entries, start } = set;
  const last = entries.at(-1);
  const end = last.at + (last.seconds ?? 0) * 1000;
  const changes = entries.slice(1);
  const pairs = changes.map((entry, i) => [entries[i].key, entry.key]).filter(([a, b]) => a && b);
  return {
    start,
    end,
    seconds: (end - start) / 1000,
    // O fim da última música só existe se o tempo no ar foi registrado.
    endIsKnown: last.seconds !== undefined,
    songs: entries.length,
    different: new Set(entries.map(nameKey)).size,
    bpm: stats(entries, 'bpm'),
    energy: stats(entries, 'energy'),
    airtime: stats(entries, 'seconds'),
    transitions: changes.length,
    techniques: countBy(changes.filter((e) => e.via), (e) => TECHNIQUE_NAMES[e.via] ?? e.via),
    keys: pairs.length ? { good: pairs.filter(([a, b]) => keyMatch(a, b).score >= KEYS_MATCH).length, total: pairs.length } : null,
    recordings: recordings.filter((r) => r.at < end && r.at + r.seconds * 1000 > start),
  };
}

// As músicas que mais entraram, somando todos os sets: [{ name, count }].
export function mostPlayed(entries, limit = 10) {
  const names = new Map(entries.map((entry) => [nameKey(entry), entry.name]));   // o nome mais novo
  return countBy(entries, nameKey).slice(0, limit).map(({ name, count }) => ({ name: names.get(name), count }));
}

// Média, menor e maior dos que têm o valor; known = quantos têm.
function stats(entries, field) {
  const values = entries.map((e) => e[field]).filter((v) => Number.isFinite(v) && v > 0);
  if (!values.length) return null;
  return {
    average: values.reduce((sum, v) => sum + v, 0) / values.length,
    min: Math.min(...values),
    max: Math.max(...values),
    known: values.length,
  };
}

function countBy(items, nameOf) {
  const counts = new Map();
  for (const item of items) counts.set(nameOf(item), (counts.get(nameOf(item)) ?? 0) + 1);
  return [...counts].map(([name, count]) => ({ name, count })).sort((a, b) => b.count - a.count);
}

const nameKey = (entry) => entry.name.trim().toLowerCase();
