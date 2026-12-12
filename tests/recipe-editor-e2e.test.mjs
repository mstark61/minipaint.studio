// Playwright E2E: the Recipes tab is a grouped list; a recipe opens as its own screen
// with tappable step rows that edit inline. Thinning now lives in the step note.
// Run: cd tests && node --test recipe-editor-e2e.test.mjs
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

const dir = mkdtempSync(join(tmpdir(), 'squadbench-recipe-editor-'));
const testHtml = join(dir, 'index.html');
writeFileSync(testHtml, readFileSync(INDEX_HTML, 'utf8').replace(
  'const __modules = Object.create(null);',
  'const __modules = Object.create(null); window.__modules = __modules;'
));
const APP_URL = pathToFileURL(testHtml).href;

let browser;
before(async () => { browser = await chromium.launch(); });
after(async () => { await browser?.close(); });

for (const [label, viewport] of [['desktop', { width: 1280, height: 900 }], ['phone', { width: 390, height: 844 }]]) {
  test(`recipe list opens a recipe screen; steps edit inline (${label})`, async () => {
    const context = await browser.newContext({ viewport });
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    await page.goto(APP_URL);
    await page.waitForFunction(() => window.__SQUADBENCH_BOOTED);
    const recipe = id => page.evaluate(rid => JSON.parse(JSON.stringify(
      window.__modules['src/state/store.js'].store.state.recipes.find(r => r.id === rid))), id);

    await page.locator('[data-nav-tab="recipes"]:visible').first().click();

    // List: grouped by folder, cards show parts and how many jobs use the recipe
    const card = page.locator('[data-select-recipe]').first();
    await card.waitFor();
    assert.ok(await page.locator('[data-rec-group]').count() >= 1);
    assert.match(await card.innerText(), /\d+ parts?/);
    const id = await card.getAttribute('data-select-recipe');
    const usedBy = await page.evaluate(rid => window.__modules['src/state/store.js'].store.state.jobs
      .filter(j => (j.appliedRecipeIds || []).includes(rid)).length, id);
    if (usedBy) assert.match(await card.innerText(), new RegExp(`Used by ${usedBy}`));

    // Folding a group hides its cards
    const groupBtn = page.locator('[data-rec-group]').first();
    await groupBtn.click();
    assert.equal(await page.locator(`[data-select-recipe="${id}"]`).count(), 0);
    await page.locator('[data-rec-group]').first().click();

    // Open the recipe: list is replaced by its screen
    await page.locator(`[data-select-recipe="${id}"]`).click();
    await page.locator('#studio-back').waitFor();
    assert.equal(await page.locator('[data-select-recipe]').count(), 0);
    assert.equal(await page.locator('#studio-rec-name').inputValue(), (await recipe(id)).name);
    assert.ok(await page.locator('[data-apply-recipe-modal]').isVisible());
    // No thinning or dry-time inputs anywhere
    assert.equal(await page.locator('[data-studio-medium], [data-studio-dry]').count(), 0);

    // Details holds folder / tags / notes
    assert.equal(await page.locator('#studio-rec-folder').count(), 0);
    await page.locator('#studio-details-toggle').click();
    await page.locator('#studio-rec-folder').waitFor();

    // A step row opens its editor inline; the note shows thinning folded in
    const firstRow = page.locator('[data-studio-step-toggle]').first();
    const before = (await recipe(id)).sections[0].steps[0];
    await firstRow.click();
    const note = page.locator('[data-studio-note="0:0"]');
    await note.waitFor();
    const expected = [before.note, before.medium].map(s => String(s || '').trim()).filter(Boolean).join(', ');
    assert.equal(await note.inputValue(), expected);
    assert.ok(await page.locator('[data-studio-tech="0:0"]').isVisible());

    // Editing the note saves it and clears the old thinning field
    await note.fill('Thin coats, Water 2:1');
    await note.blur();
    await page.waitForFunction(rid => {
      const st = window.__modules['src/state/store.js'].store.state.recipes.find(r => r.id === rid).sections[0].steps[0];
      return st.note === 'Thin coats, Water 2:1' && !st.medium;
    }, id);

    // Tapping the row again closes it
    await page.locator('[data-studio-step-toggle]').first().click();
    assert.equal(await page.locator('[data-studio-note="0:0"]').count(), 0);

    // Stock label only shows for out-of-stock paints
    const stockTags = await page.locator('.rec-comp .rec-out-tag').allInnerTexts();
    assert.ok(stockTags.every(t => t === 'Out of stock'));
    assert.equal(await page.getByText('In stock', { exact: true }).count(), 0);

    // Back returns to the list
    await page.locator('#studio-back').click();
    await page.locator(`[data-select-recipe="${id}"]`).waitFor();

    assert.deepEqual(errors, []);
    await context.close();
  });
}

for (const [label, viewport] of [['desktop', { width: 1280, height: 900 }], ['phone', { width: 390, height: 844 }]]) {
  test(`recipe parts reorder from the part menu (${label})`, async () => {
    const context = await browser.newContext({ viewport });
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    await page.goto(APP_URL);
    await page.waitForFunction(() => window.__SQUADBENCH_BOOTED);
    const partNames = rid => page.evaluate(id => window.__modules['src/state/store.js'].store.state.recipes
      .find(r => r.id === id).sections.map(s => s.partName), rid);

    await page.locator('[data-nav-tab="recipes"]:visible').first().click();
    const id = await page.evaluate(() => window.__modules['src/state/store.js'].store.state.recipes
      .find(r => (r.sections || []).length >= 3).id);
    await page.locator(`[data-select-recipe="${id}"]`).click();
    await page.locator('#studio-back').waitFor();
    const start = await partNames(id);

    const openMenu = async idx => {
      await page.locator(`[data-studio-sec-idx="${idx}"] [data-menu-toggle]`).click();
    };

    // First part has no "up"; last part has no "down"
    await openMenu(0);
    assert.equal(await page.locator('[data-studio-move-sec="0:-1"]').count(), 0);
    await page.locator('[data-studio-move-sec="0:1"]').click();
    await page.waitForFunction(([rid, want]) => window.__modules['src/state/store.js'].store.state.recipes
      .find(r => r.id === rid).sections[0].partName === want, [id, start[1]]);
    assert.deepEqual((await partNames(id)).slice(0, 2), [start[1], start[0]]);
    await page.waitForFunction(want => document.querySelector('[data-studio-sec-name="0"]')?.value === want, start[1]);

    // Move the last part to the top
    const last = start.length - 1;
    await openMenu(last);
    assert.equal(await page.locator(`[data-studio-move-sec="${last}:1"]`).count(), 0);
    await page.locator(`[data-studio-move-sec-to="${last}:0"]`).click();
    await page.waitForFunction(([rid, want]) => window.__modules['src/state/store.js'].store.state.recipes
      .find(r => r.id === rid).sections[0].partName === want, [id, start[last]]);
    await page.waitForFunction(want => document.querySelector('[data-studio-sec-name="0"]')?.value === want, start[last]);

    // Grip drag only on desktop
    const grips = page.locator('[data-studio-sec-grip]:visible');
    if (label === 'desktop') {
      assert.equal(await grips.count(), start.length);
      const before = await partNames(id);
      // Collapse so every part fits on screen, then drop on the lower half of the third part
      await page.locator('#studio-toggle-all-secs').click();
      await page.locator('.rec-steps').first().waitFor({ state: 'detached' });
      const target = page.locator('[data-studio-sec-idx="2"]');
      const box = await target.boundingBox();
      await page.locator('[data-studio-sec-grip="0"]').dragTo(target, { targetPosition: { x: 40, y: box.height - 8 } });
      await page.waitForFunction(([rid, want]) => window.__modules['src/state/store.js'].store.state.recipes
        .find(r => r.id === rid).sections[2]?.partName === want, [id, before[0]]);
      const after = await partNames(id);
      assert.deepEqual(after.slice(0, 3), [before[1], before[2], before[0]]);
    } else {
      assert.equal(await grips.count(), 0);
    }

    assert.deepEqual(errors, []);
    await context.close();
  });
}
