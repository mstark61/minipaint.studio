// Job status stages: the dropdown shows the nine stages, and older saves,
// imports and sync files map to the nearest stage instead of breaking.
// Run: cd tests && npm install && npx playwright install chromium && node --test job-status-e2e.test.mjs
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { INDEX_HTML } from './load-engine.mjs';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');

const dir = mkdtempSync(join(tmpdir(), 'minipaint-status-'));
const testHtml = join(dir, 'index.html');
writeFileSync(testHtml, readFileSync(INDEX_HTML, 'utf8').replace(
  'const __modules = Object.create(null);',
  'const __modules = Object.create(null); window.__modules = __modules;'
));
const APP_URL = pathToFileURL(testHtml).href;
const LABELS = ['Box', 'Built', 'Primed', 'Base Color', 'Shading', 'Highlights', 'Details', 'Edge Highlighting', 'Basing', 'Complete'];

let browser;
before(async () => { browser = await chromium.launch(); });
after(async () => { await browser?.close(); });

test('job card status dropdown lists the ten stages and saves a new one', async () => {
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.goto(APP_URL);
  await page.waitForFunction(() => window.__MINIPAINT_BOOTED);

  await page.locator('[data-open-job]').first().click();
  const sel = page.locator('#jm-status');
  await sel.waitFor();
  const opts = await sel.locator('option').allTextContents();
  assert.deepEqual(opts.map(s => s.trim()), LABELS);

  await sel.selectOption({ label: 'Highlights' });
  const saved = await page.evaluate(() => {
    const { store } = window.__modules['src/state/store.js'];
    return store.state.jobs.map(j => j.status);
  });
  assert.ok(saved.includes('highlight'));
  assert.deepEqual(errors, []);
  await context.close();
});

test('old and hand-written statuses map to the nearest stage on load, import and merge', async () => {
  const context = await browser.newContext();
  const page = await context.newPage();
  await page.goto(APP_URL);
  await page.waitForFunction(() => window.__MINIPAINT_BOOTED);
  const out = await page.evaluate(() => {
    const { migrateStateToV2, mergeStates } = window.__modules['src/db/storage.js'];
    const raw = ['wip', 'based', 'primed', 'unbuilt', 'done', 'Box', 'Base Color', 'Shading', 'Highlights',
      'Details', 'Edge Highlighting', 'edge-highlight', 'Complete', 'nonsense', undefined]
      .map((status, i) => ({ id: 'j' + i, title: 'Job ' + i, status }));
    const migrated = migrateStateToV2({ jobs: raw }).jobs.map(j => j.status);
    const base = migrateStateToV2({ jobs: [{ id: 'a', title: 'A', status: 'shade' }] });
    const merged = mergeStates(base, { ...base, jobs: [{ id: 'a', title: 'A', status: 'wip' }, { id: 'b', title: 'B', status: 'Highlights' }] });
    return { migrated, merged: merged.merged.jobs.map(j => j.status).sort() };
  });
  assert.deepEqual(out.migrated, ['base', 'basing', 'primed', 'unbuilt', 'done', 'unbuilt', 'base', 'shade', 'highlight',
    'details', 'edge_highlight', 'edge_highlight', 'done', 'unbuilt', 'unbuilt']);
  for (const s of out.merged) assert.ok(['unbuilt', 'built', 'primed', 'base', 'shade', 'highlight', 'details', 'edge_highlight', 'basing', 'done'].includes(s), s);
  assert.ok(out.merged.includes('highlight'));
  await context.close();
});

test('header no longer shows a version number', async () => {
  const context = await browser.newContext();
  const page = await context.newPage();
  await page.goto(APP_URL);
  await page.waitForFunction(() => window.__MINIPAINT_BOOTED);
  const title = (await page.locator('.brand-title').innerText()).trim();
  assert.equal(title, 'MiniPaint Studio');
  await context.close();
});
