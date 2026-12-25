// Janela do relatório de um set, e a das músicas mais tocadas.

import { formatDecimal, formatLong, formatTime } from './format.js';
import { clock, dayLabel } from './play-history.js';
import { mostPlayed, setReport } from './set-report.js';

// env: { recordings, remove(set) }
export function openReport(set, env) {
  const report = setReport(set, env.recordings);
  const { dialog, footer } = sheet('Relatório do set', `Set de ${dayLabel(report.start)}, das ${clock(report.start)} às ${clock(report.end)}`);
  footer.before(facts(reportLines(report)));

  const withEnergy = set.entries.filter((e) => Number.isFinite(e.energy));
  if (withEnergy.length > 1) footer.before(heading('Energia, na ordem em que tocaram'), energyChart(withEnergy));
  if (report.techniques.length) footer.before(heading('Como as músicas entraram'), bars(report.techniques));
  if (set.entries.some((e) => e.energy === undefined || e.seconds === undefined)) {
    footer.before(make('p', 'report-note', 'Músicas tocadas antes da versão 10.4 não guardaram a energia nem o tempo no ar.'));
  }

  // Apagar pede um segundo toque: não tem volta.
  const remove = make('button', 'btn report-remove', 'Apagar este set');
  remove.type = 'button';
  remove.dataset.icon = 'trash';
  let armed = false;
  remove.addEventListener('click', () => {
    if (armed) { env.remove(set); dialog.close(); return; }
    armed = true;
    remove.textContent = 'Apagar mesmo?';
  });
  footer.prepend(remove);
  open(dialog);
}

export function openMostPlayed(entries) {
  const { dialog, footer } = sheet('Mais tocadas', 'Mais tocadas em todos os sets');
  footer.before(bars(mostPlayed(entries)));
  open(dialog);
}

// Os números do relatório em palavras: [[título, valor], …]. Só o que existe.
export function reportLines(report) {
  const whole = (v) => String(Math.round(v));
  const range = (s, text) => (text(s.min) === text(s.max) ? '' : `, de ${text(s.min)} a ${text(s.max)}`);
  return [
    ['Duração', report.seconds >= 60 ? formatLong(report.seconds) + (report.endIsKnown ? '' : ' até a última música entrar') : 'menos de 1 min'],
    ['Músicas', `${report.songs}${report.different < report.songs ? `, ${report.different} diferentes` : ''}`],
    ['Transições', String(report.transitions)],
    report.bpm && ['BPM médio', whole(report.bpm.average) + range(report.bpm, whole)],
    report.energy && ['Energia média', `${formatDecimal(report.energy.average)} de 10${range(report.energy, whole)}`],
    report.airtime && ['Tempo por música', `${formatTime(report.airtime.average)} em média`],
    report.keys && ['Tons que combinaram', `${report.keys.good} de ${report.keys.total} trocas`],
    ...report.recordings.map((r) => ['Gravação', `${r.filename} (${formatTime(r.seconds)})`]),
  ].filter(Boolean);
}

// Uma barra por música: largura = tempo no ar, altura = energia (como no Montar set).
function energyChart(entries) {
  const chart = make('div', 'set-chart report-chart');
  chart.append(...entries.map((entry) => {
    const bar = make('span', 'set-bar');
    bar.style.flexGrow = Math.max(20, entry.seconds ?? 120);
    bar.style.setProperty('--energy', entry.energy / 10);
    bar.setAttribute('role', 'img');
    bar.setAttribute('aria-label', `${entry.name}, energia ${entry.energy}`);
    return bar;
  }));
  return chart;
}

function bars(items) {
  const list = make('ol', 'report-bars');
  const top = items[0]?.count ?? 1;
  list.append(...items.map(({ name, count }) => {
    const row = make('li');
    const track = make('span', 'report-bar');
    track.style.setProperty('--part', count / top);
    row.append(make('span', 'report-name', name), track, make('b', '', String(count)));
    return row;
  }));
  return list;
}

function facts(lines) {
  const list = make('dl', 'report-facts');
  for (const [title, value] of lines) list.append(make('dt', '', title), make('dd', '', value));
  return list;
}

function sheet(label, title) {
  const dialog = make('dialog', 'sheet report-sheet');
  dialog.setAttribute('aria-label', label);
  const close = make('button', 'btn btn-add', 'Pronto');
  close.type = 'button';
  close.addEventListener('click', () => dialog.close());
  const footer = make('div', 'sheet-actions');
  footer.append(close);
  dialog.append(make('h3', 'report-title', title), footer);
  dialog.addEventListener('click', (event) => { if (event.target === dialog) dialog.close(); });
  dialog.addEventListener('close', () => dialog.remove());
  return { dialog, footer };
}

function open(dialog) {
  document.body.append(dialog);
  dialog.showModal();
  const title = dialog.querySelector('.report-title');
  title.tabIndex = -1;
  title.focus({ preventScroll: true });
}

const heading = (text) => make('h3', '', text);
function make(tag, className = '', text = '') {
  const element = document.createElement(tag);
  if (className) element.className = className;
  if (text) element.textContent = text;
  return element;
}
