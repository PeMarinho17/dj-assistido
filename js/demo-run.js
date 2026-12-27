// Demonstração: cria as músicas de exemplo, liga o Auto DJ e pula para perto da
// primeira troca. Em menos de um minuto a pessoa ouve o app fazendo o trabalho dele.

import { demoCount, demoName, isDemo, renderDemo } from './demo-songs.js';
import { wavFile } from './wav.js';

const CHECK_MS = 200;
const PATIENCE_MS = 90000;
const HEAR_BEFORE_SECONDS = 14;   // quanto ouvir da primeira antes da troca

// env: { library, autoDj, enter(), say(texto) }
export function createDemo({ library, autoDj, enter, say }) {
  let running = false;

  async function start() {
    if (running || autoDj.enabled) { enter(); return; }
    running = true;
    enter();
    try {
      say('Criando 3 músicas de exemplo…');
      const ids = [];
      for (let i = 0; i < demoCount; i++) {
        const known = library.entries.find((entry) => isDemo(entry.file.name) && entry.file.name === demoName(i));
        ids.push(known?.id ?? library.addFiles([await demoFile(i)])[0].id);
      }
      say('Agora o app está ouvindo cada uma: BPM, tom e onde fica o drop…');
      const ready = () => ids.every((id) => ['ready', 'error'].includes(library.find(id)?.status ?? 'error'));
      if (!await until(ready)) return;
      autoDj.setQueue(ids, { again: true });   // pode ouvir a demonstração de novo
      await autoDj.start();
      if (!await until(() => !autoDj.enabled || (autoDj.preview && !autoDj.busy)) || !autoDj.enabled) return;
      const { current } = autoDj;
      const target = autoDj.preview.musicStart - HEAR_BEFORE_SECONDS * current.rate;
      if (target > current.position) current.seek(target);
      say(`Pulei para perto da troca. Em ${HEAR_BEFORE_SECONDS} segundos a próxima música entra: escute.`);
      if (!await until(() => !autoDj.enabled || autoDj.lastDone) || !autoDj.enabled) return;
      say('Foi isso: ele escolheu o ponto, casou a batida e trocou o grave. Agora com as suas: "Mais músicas".');
    } finally { running = false; }
  }
  return { start };
}

// Quem já pôs as próprias músicas não precisa mais dos exemplos.
// keep: os que estão num deck agora (tirar um deles pararia a troca no meio).
export function dropDemos(library, keep = []) {
  const demos = library.entries.filter((entry) => isDemo(entry.file.name));
  if (!demos.length || demos.length === library.entries.length) return;
  library.removeMany(demos.map((entry) => entry.id).filter((id) => !keep.includes(id)));
}

async function demoFile(index) {
  await wait(30);   // deixa a tela respirar entre uma e outra
  const { samples, rate } = renderDemo(index);
  return wavFile({ numberOfChannels: 1, length: samples.length, sampleRate: rate, getChannelData: () => samples }, demoName(index));
}

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
async function until(done) {
  for (const end = Date.now() + PATIENCE_MS; Date.now() < end; await wait(CHECK_MS)) if (done()) return true;
  return false;
}
