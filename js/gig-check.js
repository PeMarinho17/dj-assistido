// Checagem antes da festa: confere sozinho o que costuma dar errado.
// Devolve uma lista de { ok, text }: ok = true (certo), false (resolver),
// null (só você pode conferir).

const MIN_SONGS = 15;

export function gigCheck({ entries, audioRunning, savedCount, online, limiterOn, wakeLock }) {
  const ready = entries.filter((e) => e.status === 'ready');
  const waiting = entries.filter((e) => e.status === 'waiting' || e.status === 'analyzing').length;
  const failed = entries.filter((e) => e.status === 'error');
  const unsure = ready.filter((e) => e.summary.bpmConfidence === 'baixa');
  const quiet = ready.filter((e) => e.summary.loudness !== null && e.summary.loudness < -18.5);
  const minutes = Math.round(ready.reduce((sum, e) => sum + e.summary.duration, 0) / 60);

  return [
    { ok: audioRunning, text: audioRunning ? 'Som liberado.' : 'Som pausado: toque na tela.' },
    { ok: ready.length >= MIN_SONGS, text: ready.length >= MIN_SONGS
      ? `${ready.length} músicas prontas (${minutes} min de som).`
      : `Só ${ready.length} música(s) pronta(s), ${minutes} min de som: leve pelo menos ${MIN_SONGS}, melhor o dobro do tempo da festa.` },
    waiting ? { ok: false, text: `${waiting} música(s) ainda em análise: espere terminar.` } : null,
    failed.length ? { ok: false, text: `Não abriram: ${names(failed)}.` } : null,
    { ok: savedCount >= entries.length && entries.length > 0, text: savedCount >= entries.length && entries.length > 0
      ? 'Músicas guardadas no aparelho: se o app fechar, elas continuam lá.'
      : 'Nem todas as músicas estão guardadas no aparelho: não feche o app durante a festa.' },
    unsure.length ? { ok: false, text: `BPM com pouca certeza, ouça antes: ${names(unsure)}.` } : { ok: true, text: 'BPM confiável em todas.' },
    quiet.length ? { ok: false, text: `Gravação muito baixa (o auto-ganho não alcança): ${names(quiet)}.` } : null,
    { ok: limiterOn, text: 'Limitador ligado: segura o som para não estourar a caixa.' },
    { ok: wakeLock, text: wakeLock ? 'A tela não vai apagar sozinha.' : 'Ajustes › Tela e Brilho › Bloqueio Automático: ponha "Nunca".' },
    { ok: null, text: online
      ? 'Ligue o Modo Avião (ou Não Perturbe): ligação corta o som.'
      : 'Sem internet: tudo certo, o app funciona offline.' },
    { ok: null, text: 'Carregador na tomada e cabo da caixa testado no volume da festa.' },
    { ok: null, text: 'Plano B: outro aparelho com uma playlist pronta.' },
  ].filter(Boolean);
}

function names(entries) {
  const shown = entries.slice(0, 3).map((e) => e.name).join(', ');
  return entries.length > 3 ? `${shown} e mais ${entries.length - 3}` : shown;
}
