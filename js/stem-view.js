// Botões VOZ e BASE de cada canal do mixer:
//   VOZ  = só a voz da música     BASE = a música sem a voz
// Tocar de novo volta à música inteira. A separação só é feita quando você pede.

const NEAR_END = 3;       // segundos que faltam do trecho pronto: hora de pegar mais
const NAMES = { voice: 'Só voz', base: 'Só base' };

// env: { showMessage, lockReason() } (lockReason: Auto DJ ou transição no comando)
export function createStemView(maker, env) {
  const rows = new Map();   // deck → { buttons, wanted, buffer }

  function addDeck(deck) {
    const cue = document.querySelector(`#channel-${deck.label.toLowerCase()} .btn-cue`);
    const top = document.createElement('div');
    top.className = 'channel-top';
    cue.before(top);
    const buttons = Object.entries({ voice: 'Voz', base: 'Base' }).map(([stem, label]) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'btn btn-stem';
      button.dataset.stem = stem;
      button.textContent = label;
      button.setAttribute('aria-label', `${NAMES[stem]} do deck ${deck.label}`);
      button.addEventListener('click', () => env.showMessage(toggle(deck, stem)));
      return { stem, label, button };
    });
    top.append(cue, ...buttons.map((b) => b.button));
    rows.set(deck, { buttons, wanted: null, buffer: null });
  }

  // Devolve o texto que explica o que vai acontecer.
  function toggle(deck, stem) {
    const row = rows.get(deck);
    if (!deck.isLoaded || deck.isLoading) return `Carregue uma música no deck ${deck.label} primeiro.`;
    if (deck.stem === stem || row.wanted === stem) {
      row.wanted = null;
      deck.setStem('full');
      return `Deck ${deck.label}: música inteira.`;
    }
    if (deck.voiceTrack) {
      row.wanted = null;
      deck.setStem(stem);
      return `Deck ${deck.label}: ${NAMES[stem].toLowerCase()}. Toque de novo para voltar.`;
    }
    if (env.lockReason()) return 'Espere a transição terminar (ou desligue o Auto DJ) para separar a voz.';
    row.wanted = stem;
    maker.request(deck.buffer, deck.position);
    return `Separando a voz do deck ${deck.label}: entra sozinho em alguns segundos.`;
  }

  // A cada quadro: entrega ao deck a voz que ficou pronta e mostra o andamento.
  function render() {
    for (const [deck, row] of rows) {
      if (row.buffer !== deck.buffer) {   // trocou de música
        if (row.buffer && ![...rows.keys()].some((d) => d.buffer === row.buffer)) maker.cancel(row.buffer);
        row.buffer = deck.buffer;
        row.wanted = null;
      }
      const job = maker.jobOf(deck.buffer);
      if (job) follow(deck, row, job);
      for (const { stem, label, button } of row.buttons) {
        const waiting = row.wanted === stem;
        const text = waiting ? `${Math.round((job?.progress ?? 0) * 100)}%` : label;
        if (button.textContent !== text) button.textContent = text;
        button.classList.toggle('is-on', deck.stem === stem);
        button.classList.toggle('is-waiting', waiting);
        button.setAttribute('aria-pressed', String(deck.stem === stem));
      }
    }
  }

  function follow(deck, row, job) {
    if (job.error) {
      if (row.wanted) env.showMessage(navigator.onLine === false
        ? 'Separar a voz precisa de internet só na primeira vez, para baixar 10 MB.'
        : 'Não consegui separar a voz neste aparelho. A música segue normal.');
      row.wanted = null;
      return;
    }
    if (env.lockReason()) return;   // a transição está usando a fonte do deck
    const { position } = deck;
    const ready = job.covered && position >= job.covered.from && (job.done || position < job.covered.to - NEAR_END);
    // Já toca com o começo pronto; troca pela versão maior quando ela acaba ou completa.
    const isOld = deck.voiceTrack && !deck.voiceCover.done && (job.done || position > deck.voiceCover.to - NEAR_END);
    if (ready && ((row.wanted && !deck.voiceTrack) || isOld)) deck.attachVoice(job.track, { ...job.covered, done: job.done });
    // Aparelho lento: a agulha alcançou o fim do que está pronto. Volta a música
    // inteira e a voz entra de novo quando chegar mais.
    if (deck.voiceTrack && !deck.voiceCover.done && deck.stem !== 'full' && position > deck.voiceCover.to - 0.3) {
      row.wanted = deck.stem;
      deck.setStem('full');
    }
    if (row.wanted && deck.voiceTrack && (deck.voiceCover.done || position < deck.voiceCover.to - NEAR_END)) { deck.setStem(row.wanted); row.wanted = null; }
  }

  return { addDeck, toggle, render };
}
