// Relógio do app: chama uma função várias vezes por segundo, sem depender do
// desenho da tela (requestAnimationFrame para quando a aba some ou trava).
//
// O "tique" vem de um Worker porque o navegador atrasa os timers comuns das
// páginas escondidas. Se o Worker não puder ser criado, usa um timer comum.
// Obs.: no iPad o sistema ainda pode pausar o app inteiro em segundo plano.

const WORKER_CODE = 'onmessage = (e) => setInterval(() => postMessage(0), e.data);';

export function startClock(intervalMs, onTick) {
  let timer = null;
  const useTimer = () => { timer ??= setInterval(onTick, intervalMs); };
  try {
    const url = URL.createObjectURL(new Blob([WORKER_CODE], { type: 'text/javascript' }));
    const worker = new Worker(url);
    worker.onmessage = () => { if (timer === null) onTick(); };
    worker.onerror = useTimer;
    worker.postMessage(intervalMs);
  } catch {
    useTimer();
  }
}
