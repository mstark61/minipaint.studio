// Playwright E2E: linking paints to a job shows them in the job window, Back warns before discarding,
// unlinking works with Undo, and the linked paints can be saved as a new recipe.
// Run: cd tests && node --test job-linked-paints-e2e.test.mjs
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

const dir = mkdtempSync(join(tmpdir(), 'squadbench-linked-paints-'));
const testHtml = join(dir, 'index.html');
writeFileSync(testHtml, readFileSync(INDEX_HTML, 'utf8').replace(
  'const __modules = Object.create(null);',
  'const __modules = Object.create(null); window.__modules = __modules;'
));
const APP_URL = pathToFileURL(testHtml).href;

let browser;
before(async () => { browser = await chromium.launch(); });
after(async () => { await browser?.close(); });

test('linked paints: pick, save, see in job, discard guard, unlink + undo, save as recipe', async () => {
  const context = await browser.newContext({ viewport: { width: 430, height: 932 } });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));

  await page.goto(APP_URL);
  await page.waitForFunction(() => window.__SQUADBENCH_BOOTED);
  const jobPaints = () => page.evaluate(() => window.__modules['src/state/store.js'].store.state.jobs.find(j => j.id === 'job_2').paintIds.slice());

  const before = await jobPaints();
  const target = await page.evaluate(ids => window.__modules['src/state/store.js'].store.state.paints.find(p => !ids.includes(p.id)).id, before);

  await page.evaluate(() => { document.querySelector('[data-open-job="job_2"]').click(); });
  await page.locator('#jm-linked-paints').waitFor();
  assert.equal(await page.locator('#jm-linked-paints [data-linked-paint]').count(), before.length, 'job window lists linked paints');
  await page.locator('#jm-pick-paints').click();
  await page.locator('#picker-list').waitFor();

  // Already-linked paints are sorted to the top
  const firstIds = await page.locator('[data-toggle-pick]').evaluateAll(els => els.map(e => e.dataset.togglePick));
  assert.deepEqual(new Set(firstIds.slice(0, before.length)), new Set(before), 'linked paints first');

  // Tapping toggles visibly and marks unsaved
  const row = page.locator(`[data-toggle-pick="${target}"]`);
  await row.click();
  assert.match(await row.textContent(), /✓ Linked/);
  assert.match(await page.locator('#picker-status').textContent(), /\+1 to add · unsaved/);

  // Back with unsaved picks asks first; nothing saved yet
  await page.locator('#picker-back').click();
  assert.equal(await page.locator('#picker-back').textContent(), 'Discard changes?');
  assert.deepEqual(await jobPaints(), before);

  // Save Links persists and returns to the job window, showing the new chip
  await page.locator('#picker-save').click();
  await page.locator(`#jm-linked-paints [data-linked-paint="${target}"]`).waitFor();
  assert.ok((await jobPaints()).includes(target));

  // Unlink from the job window, then Undo
  await page.locator(`[data-unlink-job-paint="${target}"]`).click();
  await page.waitForFunction(t => !document.querySelector(`[data-linked-paint="${t}"]`), target);
  assert.ok(!(await jobPaints()).includes(target));
  await page.locator('.toast-undo-btn').last().click();
  await page.locator(`#jm-linked-paints [data-linked-paint="${target}"]`).waitFor();

  // Save as recipe, attached to the job
  const nRecipes = await page.evaluate(() => window.__modules['src/state/store.js'].store.state.recipes.length);
  await page.locator('#jm-pick-paints').click();
  await page.locator('#picker-as-recipe').click();
  await page.locator('#picker-recipe-name').fill('Test Palette Recipe');
  await page.locator('#picker-recipe-attach').check();
  await page.locator('#picker-recipe-create').click();
  await page.locator('#jm-linked-paints').waitFor();
  const res = await page.evaluate(() => {
    const st = window.__modules['src/state/store.js'].store.state;
    const r = st.recipes.find(x => x.name === 'Test Palette Recipe');
    const job = st.jobs.find(j => j.id === 'job_2');
    return { count: st.recipes.length, steps: r.sections[0].steps.map(s => s.paintId), attached: job.appliedRecipeIds.includes(r.id), linked: job.paintIds.slice() };
  });
  assert.equal(res.count, nRecipes + 1);
  assert.deepEqual(new Set(res.steps), new Set(res.linked), 'one step per linked paint');
  assert.ok(res.attached);

  assert.deepEqual(errors, []);
  await context.close();
});
