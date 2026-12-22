// O gosto do DJ: você dá 👍 ou 👎 numa transição e o Auto DJ aprende.
//   - a técnica usada ganha (ou perde) um pouco de força;
//   - o par de músicas A → B também (repete o que deu certo, evita o que não deu).
// Fica guardado só no aparelho. O efeito é limitado de propósito: um voto não
// vira regra; precisa de vários para mudar bastante.

const KEY = 'dj-taste';
const STYLE_POWER = 0.3;   // no máximo ±30% na técnica
const PAIR_POWER = 0.35;
const PRIOR = 2;           // "votos neutros" iniciais: segura as primeiras opiniões

export class Taste {
  constructor(storage = safeStorage()) {
    this.storage = storage;
    this.votes = { styles: {}, pairs: {} };
    try {
      const saved = JSON.parse(storage?.getItem(KEY) ?? 'null');
      if (saved?.styles && saved?.pairs) this.votes = saved;
    } catch { /* nada salvo ainda */ }
  }

  rate(style, fromId, toId, good) {
    add(this.votes.styles, style, good);
    if (fromId && toId) add(this.votes.pairs, pairKey(fromId, toId), good);
    try { this.storage?.setItem(KEY, JSON.stringify(this.votes)); } catch { /* sem espaço */ }
  }

  // Multiplicadores perto de 1 (1 = sem opinião).
  styleWeight(style) { return weight(this.votes.styles[style], STYLE_POWER); }
  pairWeight(fromId, toId) { return weight(this.votes.pairs[pairKey(fromId, toId)], PAIR_POWER); }
}

function add(table, key, good) {
  const vote = table[key] ??= { up: 0, down: 0 };
  vote[good ? 'up' : 'down']++;
}

function weight(vote, power) {
  if (!vote) return 1;
  return 1 + (power * (vote.up - vote.down)) / (vote.up + vote.down + PRIOR);
}

const pairKey = (a, b) => `${a}→${b}`;

function safeStorage() {
  try { return globalThis.localStorage ?? null; } catch { return null; }
}
