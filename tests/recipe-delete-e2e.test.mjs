// Playwright E2E: deleting a recipe asks for confirmation first, Cancel keeps it, Undo restores it.
// Run: cd tests && node --test recipe-delete-e2e.test.mjs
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

const dir = mkdtempSync(join(tmpdir(), 'squadbench-recipe-delete-'));
const testHtml = join(dir, 'index.html');
writeFileSync(testHtml, readFileSync(INDEX_HTML, 'utf8').replace(
  'const __modules = Object.create(null);',
  'const __modules = Object.create(null); window.__modules = __modules;'
));
const APP_URL = pathToFileURL(testHtml).href;

let browser;
before(async () => { browser = await chromium.launch(); });
after(async () => { await browser?.close(); });

test('deleting a recipe asks for confirmation, Cancel keeps it, Delete removes it, Undo restores it', async () => {
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));

  await page.goto(APP_URL);
  await page.waitForFunction(() => window.__SQUADBENCH_BOOTED);
  const recipeIds = () => page.evaluate(() => window.__modules['src/state/store.js'].store.state.recipes.map(r => r.id));

  await page.locator('[data-nav-tab="recipes"]:visible').first().click();
  // Open a recipe from the list; Delete lives in its ⋯ menu
  await page.locator('[data-select-recipe]').first().click();
  const openMenu = () => page.locator('#studio-more [data-menu-toggle]').click();
  await openMenu();
  const delBtn = page.locator('#studio-more [data-delete-recipe]');
  await delBtn.waitFor();
  const targetId = await delBtn.getAttribute('data-delete-recipe');
  const before = await recipeIds();
  assert.ok(before.includes(targetId));

  // Clicking Delete only opens the dialog
  await delBtn.click();
  await page.locator('#cfm-ok-btn').waitFor();
  assert.match(await page.locator('#modal-title').textContent(), /Delete this recipe\?/);
  const usedBy = await page.evaluate(id => window.__modules['src/state/store.js'].store.state.jobs
    .filter(j => (j.appliedRecipeIds || []).includes(id)).length, targetId);
  if (usedBy) assert.match(await page.locator('#modal-body').textContent(), new RegExp(`${usedBy} jobs? uses?`));
  assert.deepEqual(await recipeIds(), before, 'nothing deleted before confirming');

  // Cancel keeps the recipe
  await page.locator('#cfm-cancel-btn').click();
  assert.deepEqual(await recipeIds(), before);

  // Confirm deletes it, and the tab goes back to the list
  await openMenu();
  await delBtn.click();
  await page.locator('#cfm-ok-btn').click();
  await page.waitForFunction(id => !window.__modules['src/state/store.js'].store.state.recipes.some(r => r.id === id), targetId);
  await page.locator('#rec-search-in').waitFor();

  // Undo from the toast restores it
  await page.locator('.toast-undo-btn').last().click();
  await page.waitForFunction(id => window.__modules['src/state/store.js'].store.state.recipes.some(r => r.id === id), targetId);

  assert.deepEqual(errors, []);
  await context.close();
});
