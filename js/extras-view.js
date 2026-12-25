// Tela dos extras (etapa 11): botões ⏺ REC e o painel do histórico.

import { saveFile } from './set-recorder.js';
import { clock, dayLabel, splitSets } from './play-history.js';
import { formatTime } from './format.js';
import { openMostPlayed, openReport } from './report-sheet.js';

const SAVE_ERRORS = {
  declined: 'Você não confirmou: nada foi salvo. Toque de novo quando quiser.',
  rate_limited: 'Já tem uma confirmação aberta. Responda ela primeiro.',
  host_unavailable: 'Este app não salva arquivos. Abra o link no Safari ou num computador para salvar.',
  rejected_extension: 'Este formato não pode ser salvo aqui.',
};

export function createExtrasView({ recorder, history, historyRoot, showMessage }) {
  const recButtons = [...document.querySelectorAll('.btn-rec')];
  const list = historyRoot.querySelector('.history-list');
  const empty = historyRoot.querySelector('.history-empty');
  const status = historyRoot.querySelector('.history-status');
  let shownCount = -1;
  let saving = false;

  // REC: grava → para → salva. Um botão só, três estados.
  for (const button of recButtons) {
    button.addEventListener('click', async () => {
      if (saving) return;
      if (!recorder.supported) {
        showMessage('Este navegador não grava áudio (precisa de MediaRecorder).');
        return;
      }
      if (recorder.isRecording) {
        saving = true; // ignora toques enquanto o arquivo é montado
        const result = await recorder.stop();
        saving = false;
        showMessage(`Set gravado (${formatTime(result.seconds)}). Toque em "Salvar set" para guardar o arquivo.`);
        return;
      }
      if (recorder.result) {
        await save(recorder.result);
        return;
      }
      recorder.start();
      showMessage('Gravando o set (o que a festa ouve). Toque de novo para parar.');
    });
  }

  async function save(result) {
    saving = true;
    const outcome = await saveFile(result.filename, result.blob);
    saving = false;
    if (outcome.ok) {
      history.addRecording({ at: result.at, seconds: result.seconds, filename: result.filename });   // entra no relatório do set
      recorder.discard();
      showMessage(`Set salvo! iPad: app Arquivos › Downloads.`);
    } else {
      showMessage(SAVE_ERRORS[outcome.code] || 'Não consegui salvar o arquivo aqui.');
    }
  }

  // Histórico
  function openHistory() {
    historyRoot.hidden = false;
    shownCount = -1;
  }
  for (const button of document.querySelectorAll('.open-history')) button.addEventListener('click', openHistory);
  historyRoot.querySelector('.history-close').addEventListener('click', () => { historyRoot.hidden = true; });
  // Limpar: pede um segundo toque, como na biblioteca (não tem volta).
  const clearButton = historyRoot.querySelector('.history-clear');
  let clearArmed = 0;
  clearButton.addEventListener('click', () => {
    if (Date.now() - clearArmed < 4000) {
      history.clear();
      shownCount = -1;
      clearArmed = 0;
      clearButton.textContent = 'Limpar';
      return;
    }
    clearArmed = Date.now();
    clearButton.textContent = 'Apagar tudo?';
    setTimeout(() => { clearButton.textContent = 'Limpar'; }, 4000);
  });
  historyRoot.querySelector('.history-copy').addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(history.toText());
      setStatus('Tracklist copiada.');
    } catch {
      setStatus('Não deu para copiar aqui. Use "Salvar tracklist".');
    }
  });
  historyRoot.querySelector('.history-save').addEventListener('click', async () => {
    const outcome = await saveFile(`tracklist-${localDate()}.txt`, history.toText());
    setStatus(outcome.ok ? 'Tracklist salva.' : (SAVE_ERRORS[outcome.code] || 'Não consegui salvar aqui.'));
  });

  historyRoot.querySelector('.history-most').addEventListener('click', () => openMostPlayed(history.entries));

  function setStatus(text) {
    status.textContent = text;
  }

  function render() {
    for (const button of recButtons) {
      let text = 'REC';
      let icon = 'rec';
      if (recorder.isRecording) { text = formatTime(recorder.elapsed); icon = 'stop'; }
      else if (recorder.result) { text = button.classList.contains('btn-rec-small') ? 'Salvar' : 'Salvar set'; icon = 'download'; }
      if (button.textContent !== text) button.textContent = text;
      button.dataset.icon = icon;
      button.classList.toggle('is-recording', recorder.isRecording);
      button.classList.toggle('is-pending', !recorder.isRecording && Boolean(recorder.result));
    }
    if (historyRoot.hidden || shownCount === history.entries.length) return;
    shownCount = history.entries.length;
    empty.hidden = shownCount > 0;
    for (const name of ['most', 'save', 'copy', 'clear']) historyRoot.querySelector(`.history-${name}`).disabled = !shownCount;
    if (!status.textContent || /música/.test(status.textContent)) {
      status.textContent = shownCount ? `${shownCount} música(s)` : '';
    }
    // Mais recente em cima, com um título por set.
    list.replaceChildren(...splitSets(history.entries).reverse().flatMap((set) => {
      const heading = document.createElement('li');
      heading.className = 'history-day';
      const count = set.entries.length;
      const title = document.createElement('span');
      title.textContent = `${dayLabel(set.start)}, das ${clock(set.start)} às ${clock(set.end)}: ${count} ${count === 1 ? 'música' : 'músicas'}`;
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'btn';
      button.dataset.icon = 'chart';
      button.textContent = 'Relatório';
      button.addEventListener('click', () => openReport(set, { recordings: history.recordings, remove: (old) => { history.removeSet(old); shownCount = -1; } }));
      heading.append(title, button);
      return [heading, ...set.entries.map(historyRow).reverse()];
    }));
  }

  function historyRow(entry, index) {
    const li = document.createElement('li');
    li.className = 'history-row';
    const time = document.createElement('span');
    time.className = 'history-time';
    time.textContent = clock(entry.at);
    const name = document.createElement('span');
    name.className = 'history-name';
    name.textContent = `${index + 1}. ${entry.name}`;
    const details = document.createElement('span');
    details.className = 'history-details';
    details.textContent = [entry.bpm ? `${Math.round(entry.bpm)} BPM` : '', entry.key, entry.via].filter(Boolean).join(' · ');
    li.append(time, name, details);
    return li;
  }

  return { render, openHistory };
}

// Data de hoje no fuso do aparelho: "2026-12-19".
function localDate() {
  const d = new Date();
  const two = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`;
}
