// Playwright E2E: first-visit welcome sheet, 5-step tour, clean slate, and replay from Tools.
// Run: cd tests && node --test welcome-tour-e2e.test.mjs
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

const dir = mkdtempSync(join(tmpdir(), 'squadbench-welcome-'));
const testHtml = join(dir, 'index.html');
writeFileSync(testHtml, readFileSync(INDEX_HTML, 'utf8').replace(
  'const __modules = Object.create(null);',
  'const __modules = Object.create(null); window.__modules = __modules;'
));
const APP_URL = pathToFileURL(testHtml).href;

let browser;
before(async () => { browser = await chromium.launch(); });
after(async () => { await browser?.close(); });

const counts = page => page.evaluate(() => {
  const s = window.__modules['src/state/store.js'].store.state;
  return { paints: s.paints.length, recipes: s.recipes.length, jobs: s.jobs.length, folders: s.folders.length };
});
async function boot(page, query = '') {
  await page.goto(APP_URL + query);
  await page.waitForFunction(() => window.__SQUADBENCH_BOOTED);
  await page.waitForFunction(() => window.__modules['src/state/store.js'].store.storageMode !== undefined);
}

test('welcome shows on a first visit only, and the tour walks all five tabs', async () => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));

  await boot(page, '?welcome=auto');
  await page.locator('#welcome-tour-btn').waitFor();
  assert.match(await page.locator('#modal-title').textContent(), /Welcome to Squad Bench/);
  assert.match(await page.locator('#modal-body').textContent(), /Thanks and enjoy painting\./);
  assert.equal(await page.locator('.ach-toast, .toast-ach').count(), 0, 'no achievement toast over the welcome');

  await page.locator('#welcome-tour-btn').click();
  const expected = [['paints', 'Paints'], ['recipes', 'Recipes'], ['catalog', 'Home'], ['catalog', 'Session'], [null, 'Focus']];
  for (let i = 0; i < expected.length; i++) {
    await page.locator(`#tour-root[data-step="${i + 1}"]`).waitFor();
    assert.match(await page.locator('#tour-kicker').textContent(), new RegExp(`Step ${i + 1} of 5 · ${expected[i][1]}`));
    if (expected[i][0]) assert.ok(await page.locator(`#view-${expected[i][0]}`).isVisible(), `step ${i + 1} shows ${expected[i][0]}`);
    assert.equal(await page.locator('#tour-back').isDisabled(), i === 0);
    if (i === expected.length - 1) assert.equal((await page.locator('#tour-next').textContent()).trim(), 'Finish');
    await page.locator('#tour-next').click();
  }
  await page.waitForFunction(() => !document.getElementById('tour-root'));
  assert.ok(await page.locator('#view-catalog').isVisible(), 'finishing returns Home');

  // A returning visit (data now saved) never shows the welcome, even with ?welcome=auto
  await boot(page, '?welcome=auto');
  await page.waitForTimeout(400);
  assert.equal(await page.locator('#welcome-tour-btn').count(), 0);

  assert.deepEqual(errors, []);
  await context.close();
});

test('automated browsers skip the welcome unless asked, so other tests are unaffected', async () => {
  const context = await browser.newContext();
  const page = await context.newPage();
  await boot(page);
  await page.waitForTimeout(400);
  assert.equal(await page.locator('#welcome-tour-btn').count(), 0);
  assert.equal(await page.locator('#modal-root').getAttribute('class').then(c => c.includes('hidden')), true);
  await context.close();
});

test('clean slate empties the sample data and Undo brings it back', async () => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const page = await context.newPage();
  await boot(page, '?welcome=auto');
  const before = await counts(page);
  assert.ok(before.paints > 0 && before.recipes > 0 && before.jobs > 0);

  await page.locator('#welcome-clean-btn').click();
  await page.waitForFunction(() => window.__modules['src/state/store.js'].store.state.paints.length === 0);
  assert.deepEqual(await counts(page), { paints: 0, recipes: 0, jobs: 0, folders: 1 });
  await page.locator('#view-paints').waitFor({ state: 'visible' }); // lands on Paints to start the rack

  // Persisted: a reload keeps the empty workspace and shows no welcome
  await boot(page, '?welcome=auto');
  assert.deepEqual(await counts(page), { paints: 0, recipes: 0, jobs: 0, folders: 1 });
  assert.equal(await page.locator('#welcome-tour-btn').count(), 0);
  await context.close();

  const ctx2 = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const p2 = await ctx2.newPage();
  await boot(p2, '?welcome=auto');
  await p2.locator('#welcome-clean-btn').click();
  await p2.locator('.toast-undo-btn').last().click();
  await p2.waitForFunction(() => window.__modules['src/state/store.js'].store.state.paints.length > 0);
  assert.deepEqual(await counts(p2), before);
  await ctx2.close();
});

test('Tools › Settings replays the tour; Escape skips it', async () => {
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const page = await context.newPage();
  await boot(page);
  await page.locator('[data-nav-tab="tools"]:visible').first().click();
  await page.locator('#tool-tour').click();
  await page.locator('#tour-root[data-step="1"]').waitFor();
  await page.locator('#tour-next').click();
  await page.locator('#tour-root[data-step="2"]').waitFor();
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => !document.getElementById('tour-root'));
  await context.close();
});
