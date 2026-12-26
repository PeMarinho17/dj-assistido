// Escreve no sw.js a lista de arquivos do app e uma versão calculada do
// conteúdo deles. Rode "npm run offline" antes de cada commit (o teste
// tests/offline.test.mjs avisa se você esquecer).

import { createHash } from 'node:crypto';
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const FOLDERS = ['css', 'fonts', 'icons', 'js'];

export function offlineSource() {
  const files = ['index.html', 'manifest.json', 'termos.html', 'conheca/estilo.css',
    ...FOLDERS.flatMap((dir) => readdirSync(ROOT + dir).sort().map((name) => `${dir}/${name}`))]
    .filter((file) => !file.endsWith('.txt') && !file.includes('/.'));
  const hash = createHash('sha256');
  for (const file of files) hash.update(file).update(readFileSync(ROOT + file));
  const list = ['./', ...files].map((file) => `  '${file}',`).join('\n');
  return readFileSync(`${ROOT}sw.js`, 'utf8')
    .replace(/const VERSION = '.*';/, `const VERSION = '${hash.digest('hex').slice(0, 12)}';`)
    .replace(/const FILES = \[[^\]]*\];/, `const FILES = [\n${list}\n];`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  writeFileSync(`${ROOT}sw.js`, offlineSource());
  console.log('sw.js atualizado.');
}
