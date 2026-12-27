// O aviso de que as músicas novas estão acabando, com um botão só:
//   antes de começar: "Festa nova" (as que tocaram hoje voltam a valer);
//   durante a festa:  "Pode repetir" / "Não repetir".

const FEW = 3;

export function createRunoutNotice(autoDj, root) {
  const text = root.querySelector('p');
  const button = root.querySelector('button');
  let act = null;
  button.addEventListener('click', () => act?.());

  // left: quantas novas ainda vêm; isEmpty: a tela está pedindo as primeiras músicas
  function render(left, isEmpty) {
    const notice = isEmpty ? null : describe(autoDj, left);
    root.hidden = !notice;
    if (!notice) return;
    act = notice.act;
    if (text.textContent !== notice.text) text.textContent = notice.text;
    if (button.textContent !== notice.button) button.textContent = notice.button;
  }
  return { render };
}

function describe(autoDj, left) {
  const { library, decks } = autoDj.env;
  if (!autoDj.enabled) {
    const heard = decks.some((deck) => deck.isPlaying) ? 0 : autoDj.heardCount();
    if (!heard) return null;
    return {
      text: `${heard === 1 ? '1 música já tocou hoje e fica' : `${heard} músicas já tocaram hoje e ficam`} de fora, para não repetir.`,
      button: 'Festa nova: valer todas', act: () => autoDj.newParty(),
    };
  }
  if (autoDj.repeatOk) {
    return { text: 'Quando acabarem as novas, voltam as que tocaram há mais tempo.', button: 'Não repetir', act: () => autoDj.setRepeatOk(false) };
  }
  if (left > FEW) return null;
  const pending = library.pendingCount;
  const more = pending ? ` Analisando mais ${pending}.` : ' Ponha mais, senão o som para no fim.';
  return {
    text: (left > 1 ? `Só faltam ${left} músicas novas.` : left === 1 ? 'Só falta 1 música nova.' : autoDj.endedPending ? 'Acabaram as músicas novas.' : 'Esta é a última música nova.')
      + (autoDj.endedPending && !pending ? ' Ponha mais para o som voltar.' : more),
    button: 'Pode repetir', act: () => autoDj.setRepeatOk(true),
  };
}
