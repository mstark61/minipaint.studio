// Playwright E2E tests for Phase 1: Step time profile
// Run: cd tests && node --test step-profile-e2e.test.mjs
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

const dir = mkdtempSync(join(tmpdir(), 'squadbench-step-profile-'));
const testHtml = join(dir, 'index.html');
writeFileSync(testHtml, readFileSync(INDEX_HTML, 'utf8').replace(
  'const __modules = Object.create(null);',
  'const __modules = Object.create(null); window.__modules = __modules;'
));
const APP_URL = pathToFileURL(testHtml).href;

let browser;
before(async () => { browser = await chromium.launch(); });
after(async () => { await browser?.close(); });

test('timer pause/resume, step completion sampling, recipe/job/queue/stats surfacing, and sample edit/exclude with Undo', async () => {
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));

  await page.goto(APP_URL);
  await page.waitForFunction(() => window.__SQUADBENCH_BOOTED);

  // Open Job 2 (Captain in Terminator Armour, 1 model, Ultramarines recipe)
  await page.locator('[data-open-job="job_2"]').first().click();
  await page.locator('#jm-timer-start').waitFor();

  // Start timer, pause, resume, then backdate startedAt by 12 min with a 4 min pause (net 8 min)
  await page.locator('#jm-timer-start').click();
  await page.locator('#jm-timer-pause').waitFor();
  await page.locator('#jm-timer-pause').click();
  await page.locator('#jm-timer-resume').waitFor();
  await page.locator('#jm-timer-resume').click();
  await page.locator('#jm-timer-pause').waitFor();

  await page.evaluate(() => {
    const { store } = window.__modules['src/state/store.js'];
    const now = Date.now();
    store.state.activeTimer.startedAt = now - 12 * 60000;
    store.state.activeTimer.pauses = [{ start: now - 8 * 60000, end: now - 4 * 60000 }];
  });

  // Tick first step (st_u1) -> should record ~8m sample and stepDoneAt
  await page.locator('[data-toggle-step-check="st_u1"]').check();
  await page.locator('#jm-step-samples').waitFor();

  const sampleInfo = await page.evaluate(() => {
    const { store } = window.__modules['src/state/store.js'];
    const j = store.state.jobs.find(x => x.id === 'job_2');
    return {
      doneAt: j.stepDoneAt.st_u1,
      samples: j.stepSamples
    };
  });
  assert.ok(sampleInfo.doneAt > 0, 'stepDoneAt recorded');
  assert.equal(sampleInfo.samples.length, 1);
  assert.ok(sampleInfo.samples[0].perModelMin >= 7.5 && sampleInfo.samples[0].perModelMin <= 8.5, `expected ~8m, got ${sampleInfo.samples[0].perModelMin}`);

  // Header estimate pill now uses per-step estimate (not default)
  const estText = await page.locator('#jm-est-remaining').innerText();
  assert.match(estText, /Est\. Remaining:/);
  assert.match(estText, /measured|n=/);

  // Edit sample to 15 min, verify, then Exclude and Undo
  const sid = sampleInfo.samples[0].id;
  await page.locator(`[data-sample-edit-btn="${sid}"]`).click();
  await page.locator(`[data-sample-edit-input="${sid}"]`).fill('15');
  await page.locator(`[data-sample-save-btn="${sid}"]`).click();

  const editedVal = await page.evaluate((id) => {
    const { store } = window.__modules['src/state/store.js'];
    return store.state.jobs.find(x => x.id === 'job_2').stepSamples.find(s => s.id === id).editedMin;
  }, sid);
  assert.equal(editedVal, 15);

  await page.locator(`[data-sample-toggle-exclude="${sid}"]`).click();
  const exclAfter = await page.evaluate((id) => {
    const { store } = window.__modules['src/state/store.js'];
    return store.state.jobs.find(x => x.id === 'job_2').stepSamples.find(s => s.id === id).excluded;
  }, sid);
  assert.equal(exclAfter, true);

  // Click Undo on the toast to restore the sample
  await page.locator('.toast-undo-btn').last().click();
  const exclUndone = await page.evaluate((id) => {
    const { store } = window.__modules['src/state/store.js'];
    return store.state.jobs.find(x => x.id === 'job_2').stepSamples.find(s => s.id === id).excluded;
  }, sid);
  assert.equal(exclUndone, false);

  // Stop & log timer and close modal
  await page.locator('#jm-timer-stop').click();
  await page.locator('#jm-timer-start').waitFor();
  await page.keyboard.press('Escape');
  await page.locator('#modal-root').waitFor({ state: 'hidden' });

  // Check Recipes tab: the recipe's ⋯ menu shows ~X min/model, and Time per part breaks it down
  await page.locator('[data-nav-tab="recipes"]').first().click();
  await page.locator('[data-select-recipe="rec_ultra"]').click();
  await page.locator('#studio-more [data-menu-toggle]').click();
  const menuTimeText = await page.locator('#studio-time-btn').innerText();
  assert.match(menuTimeText, /~\d+ min\/model/);
  await page.locator('#studio-time-btn').click();
  await page.locator('#studio-time-profile').waitFor();
  const studioTimeText = await page.locator('#studio-time-profile').innerText();
  assert.match(studioTimeText, /~\d+ min\/model/);
  assert.match(studioTimeText, /Power Armor/);
  await page.keyboard.press('Escape');
  await page.locator('#modal-root').waitFor({ state: 'hidden' });

  // Stats tab no longer shows the "Where your time goes" card
  await page.locator('[data-nav-tab="stats"]').first().click();
  await page.locator('#stats-heatmap, .heatmap-grid').first().waitFor();
  assert.equal(await page.locator('#stats-where-time-goes').count(), 0);

  assert.deepEqual(errors, []);
  await context.close();
});
