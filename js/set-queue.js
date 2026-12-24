// A fila do Auto DJ: o que você escolheu primeiro e, depois, a previsão do app.
// É a mesma conta que o Auto DJ faz na hora de escolher (set-brain.js), só que
// repetida para frente. Muda se você mexer na fila ou na direção da pista.

import { compatibility } from './compatibility.js';
import { isSameSong, songIdentity } from './same-song.js';
import { rankNext, referenceOf, wantedEnergy } from './set-brain.js';

// pool: músicas que ainda podem tocar; from: a que toca agora (ou null)
// first: as já decididas, na ordem ([{ entry, chosen }])
// Devolve [{ entry, chosen, match }]: match = como ela combina com a anterior.
export function forecast(pool, { from = null, first = [], energies = [], playedCount = 0, intent = 'auto', bonus = () => 1, count = 6 }) {
  const list = [];
  const used = new Set();
  let last = from;
  if (from) use(from);

  function use(entry) {
    const song = songIdentity(entry);
    used.add(entry.id);
    for (const other of pool) if (isSameSong(songIdentity(other), song)) used.add(other.id);
  }
  const wanted = () => (last ? wantedEnergy({ intent, current: last.summary.energy, energies, playedCount: playedCount + list.length }) : 0);
  function add(entry, chosen) {
    const match = last ? compatibility(referenceOf(last.summary), entry.summary, wanted()) : null;
    list.push({ entry, chosen, match });
    use(entry);
    last = entry;
  }

  for (const { entry, chosen } of first) add(entry, chosen);
  while (list.length < count) {
    const previous = last;
    const best = rankNext(pool, previous && referenceOf(previous.summary), used, {
      wanted: wanted(), bonus: (entry) => bonus(previous, entry),
    })[0]?.entry;
    if (!best) break;
    add(best, false);
  }
  return list;
}
