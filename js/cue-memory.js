// Hot cues que ficam: o que você salva ou apaga num pad volta quando a música
// entra de novo num deck.
//
// Só guardamos o que VOCÊ mexeu: { número do pad: cue }, com null no pad que você
// apagou. Os automáticos (Início, Entrada, Drop, Saída) são refeitos a cada vez
// e não voltam para um pad que você apagou.

export function rememberCues(deck, id, memory) {
  if (!id || !deck.isLoaded || deck.isLoading) return true;
  if (deck.cuesCheckedFor !== deck.waveform) {
    deck.cuesCheckedFor = deck.waveform;   // uma vez por música carregada
    for (const [index, cue] of Object.entries(memory.get(id) ?? {})) {
      if (!(index in deck.cueEdits)) deck.hotCues[index] = cue && { ...cue };
    }
  }
  if (!Object.keys(deck.cueEdits).length) return true;
  const edits = deck.cueEdits;
  deck.cueEdits = {};
  return memory.set(id, { ...memory.get(id), ...edits });
}

// Põe os cues automáticos nos pads vazios, menos nos que você apagou.
export function fillEmptyCues(deck, cues, saved) {
  cues.forEach((cue, index) => {
    const touched = index in (saved ?? {}) || index in deck.cueEdits;
    if (cue && !deck.hotCues[index] && !touched) deck.hotCues[index] = cue;
  });
}
