// Playwright E2E: the per-model Batch Matrix is gone; multi-model jobs use the plain step checklist.
// Run: cd tests && node --test batch-matrix-removed-e2e.test.mjs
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

const dir = mkdtempSync(join(tmpdir(), 'squadbench-no-matrix-'));
const testHtml = join(dir, 'index.html');
writeFileSync(testHtml, readFileSync(INDEX_HTML, 'utf8').replace(
  'const __modules = Object.create(null);',
  'const __modules = Object.create(null); window.__modules = __modules;'
));
const APP_URL = pathToFileURL(testHtml).href;

let browser;
before(async () => { browser = await chromium.launch(); });
after(async () => { await browser?.close(); });

test('multi-model job: no matrix toggle, checklist ticks persist, Paints opens, Focus has no per-model grid', async () => {
  const context = await browser.newContext({ viewport: { width: 1024, height: 1366 } });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));

  await page.goto(APP_URL);
  await page.waitForFunction(() => window.__SQUADBENCH_BOOTED);

  // Make the seeded recipe job a 30-model squad
  await page.evaluate(() => {
    const { store } = window.__modules['src/state/store.js'];
    const job = store.state.jobs.find(j => j.id === 'job_2');
    job.modelCount = 30;
    store.notify();
  });

  await page.locator('[data-open-job="job_2"]').first().click();
  await page.locator('[data-toggle-step-check="st_u1"]').waitFor();
  assert.equal(await page.locator('[data-jm-viewmode]').count(), 0, 'Checklist/Batch Matrix toggle removed');
  assert.equal(await page.locator('[data-matrix-cell], [data-matrix-row]').count(), 0, 'no matrix cells');

  // Ticking a step on a multi-model job keeps the checklist (used to flip into matrix mode)
  await page.locator('[data-toggle-step-check="st_u1"]').check();
  await page.locator('[data-toggle-step-check="st_u1"]:checked').waitFor();
  const done = await page.evaluate(() => {
    const { store } = window.__modules['src/state/store.js'];
    return store.state.jobs.find(j => j.id === 'job_2').completedSteps.includes('st_u1');
  });
  assert.ok(done, 'step marked complete');

  // Paints button opens the picker
  await page.locator('#jm-pick-paints').click();
  await page.waitForFunction(() => !document.getElementById('jm-pick-paints'));

  // Focus mode has no M1..Mn buttons
  await page.keyboard.press('Escape');
  await page.locator('[data-open-job="job_2"]').first().click();
  await page.locator('#jm-open-desk').click();
  await page.locator('#desk-prev-step').waitFor();
  assert.equal(await page.locator('[data-desk-model], #desk-select-all-models').count(), 0, 'no per-model grid in Focus');

  assert.deepEqual(errors, []);
  await context.close();
});
