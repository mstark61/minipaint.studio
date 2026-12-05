// Loads the sync engine module straight out of index.html so tests always
// exercise the exact code that ships (the app is a single self-contained file).
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const here = dirname(fileURLToPath(import.meta.url));
export const INDEX_HTML = join(here, '..', 'index.html');

export function loadEngine() {
  const html = readFileSync(INDEX_HTML, 'utf8');
  const start = html.indexOf('// --- Module: src/sync/engine.js ---');
  const end = html.indexOf('// --- Module: src/db/storage.js ---');
  if (start < 0 || end < 0) throw new Error('Sync engine module not found in index.html');
  const code = html.slice(start, end);
  const modules = Object.create(null);
  new Function('__modules', code)(modules);
  return modules['src/sync/engine.js'];
}
