// Grava o set: o que sai do master (o que a festa ouve) vira um arquivo.
//
// O navegador grava com o MediaRecorder: ligamos o master num
// "MediaStreamDestination" (o áudio vira um stream, como o de uma ligação)
// e o gravador comprime em pedaços de 1 s.
//   Safari (iPad/iPhone): AAC em .m4a · Chrome/Firefox: Opus em .webm
//
// Salvar: no link do claude.ai os downloads passam pela capacidade "downloads"
// (o app pede confirmação). Fora dele, um download comum.

const FORMATS = [
  { mime: 'audio/mp4', extension: 'm4a' },
  { mime: 'audio/webm;codecs=opus', extension: 'webm' },
  { mime: 'audio/webm', extension: 'webm' },
];

export class SetRecorder {
  constructor(ctx, source) {
    this.ctx = ctx;
    this.source = source;
    this.format = pickFormat();
    this.recorder = null;
    this.chunks = [];
    this.startedAt = 0;
    this.result = null; // { blob, at, seconds, filename } da última gravação
  }

  get supported() {
    return Boolean(this.format) && typeof this.ctx.createMediaStreamDestination === 'function';
  }

  get isRecording() {
    return this.recorder?.state === 'recording';
  }

  get elapsed() {
    return this.isRecording ? (performance.now() - this.startedAt) / 1000 : 0;
  }

  start() {
    if (!this.supported || this.isRecording) return false;
    if (!this.stream) {
      const destination = this.ctx.createMediaStreamDestination();
      this.source.connect(destination);
      this.stream = destination.stream;
    }
    this.chunks = [];
    this.result = null;
    this.recorder = new MediaRecorder(this.stream, { mimeType: this.format.mime, audioBitsPerSecond: 192000 });
    this.recorder.addEventListener('dataavailable', (event) => {
      if (event.data.size) this.chunks.push(event.data);
    });
    this.recorder.start(1000); // um pedaço por segundo: se algo der errado, não perde tudo
    this.startedAt = performance.now();
    return true;
  }

  // Para e monta o arquivo final.
  stop() {
    if (!this.isRecording) return Promise.resolve(this.result);
    const seconds = this.elapsed;
    const at = Date.now() - seconds * 1000;   // a que horas começou
    return new Promise((resolve) => {
      this.recorder.addEventListener('stop', () => {
        const blob = new Blob(this.chunks, { type: this.format.mime });
        this.result = { blob, at, seconds, filename: `set-${stamp()}.${this.format.extension}` };
        this.chunks = [];
        resolve(this.result);
      }, { once: true });
      this.recorder.stop();
    });
  }

  discard() {
    this.result = null;
  }
}

function pickFormat() {
  if (typeof MediaRecorder === 'undefined') return null;
  return FORMATS.find(({ mime }) => MediaRecorder.isTypeSupported?.(mime)) || null;
}

// "2026-12-19-2215" na hora local.
function stamp() {
  const d = new Date();
  const two = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}-${two(d.getHours())}${two(d.getMinutes())}`;
}

// Capacidade "downloads" do claude.ai: pedimos já na abertura, porque a
// resposta pode demorar. Fora do claude.ai fica null.
const downloadsReady = (async () => {
  try {
    if (typeof window.claude?.use !== 'function') return null;
    return await window.claude.use('downloads');
  } catch {
    return null;
  }
})();

// Espera a capacidade no máximo alguns segundos.
function downloadsApi() {
  const timeout = new Promise((resolve) => setTimeout(() => resolve(null), 3000));
  return Promise.race([downloadsReady, timeout]);
}

// Salva um arquivo: capacidade "downloads" do claude.ai, ou download comum.
export async function saveFile(filename, data) {
  const downloads = await downloadsApi();
  if (downloads) {
    try {
      await downloads.save({ filename, data });
      return { ok: true };
    } catch (error) {
      return { ok: false, code: error?.code || 'unavailable' };
    }
  }
  try {
    const url = URL.createObjectURL(data instanceof Blob ? data : new Blob([data]));
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
    return { ok: true };
  } catch {
    return { ok: false, code: 'unavailable' };
  }
}
