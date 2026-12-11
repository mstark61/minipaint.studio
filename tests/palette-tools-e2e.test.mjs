// End-to-end tests for Phase 5 Color Tools:
// 5a Photo zoom & crop in Recipe from Photo & Mix Finder
// 5b Palette from Photo extraction, owned-first badges, Save & Make Recipe
// 5c Random Palette Generator (Space reroll, L lock, variations, Save, #palette= share import)
// Run: node --test tests/palette-tools-e2e.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const APP_URL = pathToFileURL(path.join(__dirname, '..', 'index.html')).href;

test('5a/5b/5c: Photo zoom/crop, Palette from Photo, Random Palette Generator, and #palette= import', async () => {
  const browser = await chromium.launch();
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const page = await context.newPage();

  const errors = [];
  page.on('pageerror', e => errors.push(e.message));

  await page.goto(APP_URL);
  await page.waitForFunction(() => window.__SQUADBENCH_BOOTED);

  // Create a synthetic high-contrast 3-color miniature test photo (dark blue, gold, bright crimson on neutral grey backdrop)
  const testPhotoDataUrl = await page.evaluate(() => {
    const c = document.createElement('canvas');
    c.width = 400; c.height = 300;
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#d4d4d8';
    ctx.fillRect(0, 0, 400, 300);
    ctx.fillStyle = '#0D407F';
    ctx.fillRect(60, 40, 140, 220);
    ctx.fillStyle = '#C89B3C';
    ctx.fillRect(200, 40, 90, 140);
    ctx.fillStyle = '#B91C1C';
    ctx.fillRect(200, 180, 90, 80);
    return c.toDataURL('image/png');
  });

  // 1) Navigate to Recipes & Mixes -> test 5b Palette from Photo + 5a zoom/crop
  await page.locator('[data-nav-tab="tools"]:visible').first().click();
  await page.locator('#tool-palette-photo').click();
  await page.locator('#pfp-root').waitFor();

  // Inject test photo via file input
  const pngBuf = Buffer.from(testPhotoDataUrl.split(',')[1], 'base64');
  await page.locator('#pfp-file').setInputFiles({ name: 'mini.png', mimeType: 'image/png', buffer: pngBuf });
  await page.locator('#pfp-canvas').waitFor();

  // Test 5a zoom controls (+) and Fit
  await page.locator('[data-pv-zoom-in]').click();
  const zoomText = await page.locator('[data-pv-zoom-label]').innerText();
  assert.notEqual(zoomText.trim(), '100%', 'zoom should increase above 100%');
  await page.locator('[data-pv-fit]').click();
  assert.equal((await page.locator('[data-pv-zoom-label]').innerText()).trim(), '100%');

  // Test 5a crop mode & aspect preset 1:1 -> Apply Crop
  await page.locator('[data-pv-crop-toggle]').click();
  await page.locator('[data-pv-aspect="1:1"]').click();
  await page.locator('[data-pv-crop-apply]').click();
  await page.locator('[data-pv-crop-bar]').waitFor({ state: 'hidden' });

  // Verify extracted swatches, harmony badge, and L* value check bar
  await page.locator('#pfp-harmony-badge').waitFor();
  await page.locator('[data-pal-value-check]').waitFor();
  const slotCount = await page.locator('[data-pfp-slot]').count();
  assert.ok(slotCount >= 3 && slotCount <= 6, `expected 3-6 extracted colors, got ${slotCount}`);

  // Save photo palette
  await page.locator('#pfp-name').fill('Test Photo Scheme');
  await page.locator('#pfp-save').click();
  await page.locator('#pfp-root').waitFor({ state: 'hidden' });

  // Verify it appears under Saved Palettes sub-tab
  await page.locator('#saved-palettes-grid').waitFor();
  const savedText = await page.locator('#saved-palettes-grid').innerText();
  assert.match(savedText, /Test Photo Scheme/);

  // 2) Test 5c Random Palette Generator: L lock, Space reroll, Variations, Save
  await page.locator('[data-nav-tab="tools"]:visible').first().click();
  await page.locator('#tool-palette-gen').click();
  await page.locator('#pg-root').waitFor();

  const initialHex0 = await page.locator('[data-pg-card="0"] .mono').innerText();
  const initialHex1 = await page.locator('[data-pg-card="1"] .mono').innerText();

  // Press L to lock swatch 0
  await page.keyboard.press('l');
  assert.ok(await page.locator('[data-pg-card="0"]').evaluate(el => el.classList.contains('is-locked')), 'L key should lock selected swatch 0');

  // Press Space to reroll -> swatch 0 stays locked!
  await page.keyboard.press('Space');
  const afterRerollHex0 = await page.locator('[data-pg-card="0"] .mono').innerText();
  assert.equal(afterRerollHex0, initialHex0, 'Space reroll must preserve locked swatch 0');

  // Apply Grimdark variation -> swatch 0 stays locked!
  await page.locator('[data-pg-var="grimdark"]').click();
  assert.equal(await page.locator('[data-pg-card="0"] .mono').innerText(), initialHex0, 'Grimdark variation must preserve locked swatch 0');

  // Save generated palette
  await page.locator('#pg-name').fill('Grimdark Test Palette');
  await page.locator('#pg-save').click();
  await page.locator('#pg-root').waitFor({ state: 'hidden' });
  await page.locator('#saved-palettes-grid').waitFor();
  assert.match(await page.locator('#saved-palettes-grid').innerText(), /Grimdark Test Palette/);

  // 3) Test #palette= share link round-trip
  await page.locator('[data-pal-share]').first().click();
  await page.locator('#pal-share-url').waitFor();
  const linkVal = await page.locator('#pal-share-url').inputValue();
  assert.ok(linkVal.includes('#palette='), 'share link should contain #palette=');
  await page.locator('#btn-close-pal-share').click();
  await page.locator('#pal-share-url').waitFor({ state: 'hidden' });

  // Navigate to the #palette= hash to trigger incoming shared palette import
  await page.evaluate((u) => { window.location.hash = u.slice(u.indexOf('#palette=')); }, linkVal);
  await page.locator('#btn-confirm-pal-import').waitFor();
  await page.locator('#btn-confirm-pal-import').click();
  await page.locator('#btn-confirm-pal-import').waitFor({ state: 'hidden' });

  // Verify Saved Palettes count increased to 3
  const palCards = await page.locator('[data-pal-card]').count();
  assert.equal(palCards, 3, 'importing shared palette link should add 3rd saved palette');

  assert.deepEqual(errors, [], `unexpected page errors: ${errors.join('; ')}`);
  await browser.close();
});
