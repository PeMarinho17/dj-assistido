import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { offlineSource } from '../tools/make-offline.mjs';

test('offline: o sw.js tem todos os arquivos e a versão certa (senão: npm run offline)', () => {
  assert.equal(readFileSync(new URL('../sw.js', import.meta.url), 'utf8'), offlineSource());
});
