// Pede as contas do analysis-jobs.js a um Worker e espera a resposta.
// Se o navegador não deixar criar o Worker (ou ele morrer), faz na página:
// mais devagar para a tela, mas com o mesmo resultado.

const READY_MS = 5000;     // o Worker não respondeu em 5 s: usa a página
const JOB_MS = 60000;      // conta que não volta em 1 min: o Worker morreu

export class Analyzer {
  constructor() {
    this.pending = new Map();   // id → { resolve, reject, timer }
    this.nextId = 1;
    this.worker = null;
    this.whenReady = null;
    this.lastPlace = null;      // onde foi a última conta ('worker' ou 'page'): o teste confere
  }

  // giveAway: o áudio não vai mais ser usado aqui, então vai inteiro para o
  // Worker sem gastar memória com uma cópia. Se o Worker falhar depois disso, o
  // áudio se perdeu: devolve erro e quem chamou decodifica de novo.
  // onlyWorker: conta demorada que não é essencial. Sem Worker, devolve null em vez
  // de travar a tela.
  async run(job, buffer, { giveAway = false, onlyWorker = false } = {}) {
    if (await this.#start()) {
      let given = false;
      try {
        const audio = await packAudio(buffer, giveAway);
        given = giveAway;
        const result = await this.#send(job, audio);
        this.lastPlace = 'worker';
        return result;
      } catch (error) {
        if (given) throw error;
        console.warn('Análise no Worker falhou; fazendo na página', error);
      }
    }
    if (onlyWorker) return null;
    this.lastPlace = 'page';
    const { JOBS } = await import('./analysis-jobs.js');
    return JOBS[job](buffer);
  }

  // Cria o Worker no primeiro uso. Resolve true se ele está pronto.
  #start() {
    this.whenReady ??= new Promise((resolve) => {
      const giveUp = () => { this.#drop(new Error('Worker indisponível')); resolve(false); };
      const timer = setTimeout(giveUp, READY_MS);
      try {
        this.worker = new Worker(new URL('./analysis-worker.js', import.meta.url), { type: 'module' });
      } catch {
        clearTimeout(timer);
        resolve(false);
        return;
      }
      let isReady = false;
      this.worker.onerror = () => {
        clearTimeout(timer);
        giveUp();
        if (isReady) this.whenReady = null;   // funcionava e morreu: a próxima tenta de novo
      };
      this.worker.onmessage = ({ data }) => {
        if (data.ready) { clearTimeout(timer); isReady = true; resolve(true); return; }
        const waiting = this.pending.get(data.id);
        if (!waiting) return;
        this.pending.delete(data.id);
        clearTimeout(waiting.timer);
        if (data.error) waiting.reject(new Error(data.error));
        else waiting.resolve(data.result);
      };
    });
    return this.whenReady;
  }

  #send(job, audio) {
    return new Promise((resolve, reject) => {
      if (!this.worker) { reject(new Error('Worker indisponível')); return; }
      const id = this.nextId++;
      const timer = setTimeout(() => {
        this.#drop(new Error('Worker não respondeu'));
        this.whenReady = null;            // a próxima música tenta um Worker novo
      }, JOB_MS);
      this.pending.set(id, { resolve, reject, timer });
      this.worker.postMessage({ id, job, audio }, audio.channels.map((c) => c.buffer));
    });
  }

  // Desiste deste Worker: quem estava esperando recebe o erro.
  #drop(error) {
    this.worker?.terminate();
    this.worker = null;
    for (const { reject, timer } of this.pending.values()) { clearTimeout(timer); reject(error); }
    this.pending.clear();
  }
}

async function packAudio(buffer, giveAway) {
  const channels = [];
  for (let c = 0; c < buffer.numberOfChannels; c++) {
    const data = buffer.getChannelData(c);
    channels.push(giveAway ? data : await copyInPieces(data));
  }
  return { sampleRate: buffer.sampleRate, length: buffer.length, channels };
}

// Copiar ~50 MB de uma vez já dá uma engasgada: copia aos poucos, com pausas.
const PIECE = 2 ** 21;
async function copyInPieces(data) {
  const copy = new Float32Array(data.length);
  for (let i = 0; i < data.length; i += PIECE) {
    copy.set(data.subarray(i, i + PIECE), i);
    await new Promise((resolve) => setTimeout(resolve));
  }
  return copy;
}
