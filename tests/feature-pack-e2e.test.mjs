// End-to-end Playwright tests for the new feature pack:
// 1. Session Prep / "Pull These Paints" Tray (Job Studio + Desk Focus Mode)
// 2. Paint Rack Coverage Map & Duplicate Detector
// 4. Photo Studio Contrast & Value Analyzer (Notan, Saturation, Squint + Readout)
// 5. Pile of Potential Added vs. Painted Chart & Clearance Forecast
// 6. Printable Desk Reference Cards & Zero-Backend Recipe QR / Share Link Import
// Run: cd tests && node --test feature-pack-e2e.test.mjs
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import { INDEX_HTML } from './load-engine.mjs';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const APP_URL = pathToFileURL(INDEX_HTML).href;

let browser;
before(async () => { browser = await chromium.launch(); });
after(async () => { await browser?.close(); });

async function openApp(url = APP_URL) {
  const context = await browser.newContext({ viewport: { width: 1280, height: 860 } });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.goto(url);
  await page.waitForFunction(() => window.__SQUADBENCH_BOOTED);
  return { page, errors, context };
}

test('Session Prep Pull Paints tray: check-off, swap owned sub, and Desk Mode access', async () => {
  const { page, errors, context } = await openApp();

  // Open first seed job (Ultramarines Intercessor Squad)
  await page.locator('[data-open-job]').first().click();
  await page.waitForSelector('#jm-pull-paints');
  await page.locator('#jm-pull-paints').click();

  await page.waitForSelector('[data-sp-pull]');
  const initialCount = await page.locator('[data-sp-pull]').count();
  assert.ok(initialCount >= 2, `expected multiple paints to pull, got ${initialCount}`);

  // Check off first paint and verify On Desk counter increments
  await page.locator('[data-sp-pull]').first().check();
  await page.waitForFunction(() => /On Desk:\s*1 \//.test(document.getElementById('modal-body').textContent));

  // If a low/out paint has an in-stock sub button, test swapping it
  const swapBtns = page.locator('[data-sp-swap]');
  if ((await swapBtns.count()) > 0) {
    await swapBtns.first().click();
    await page.waitForTimeout(150);
  }

  // Pulling paints happens before Focus now (job details or the session
  // wizard): Focus itself has no Pull, Timer, Voice or Awake buttons.
  await page.locator('#modal-close').click();
  await page.locator('#btn-open-desk-top').click();
  await page.waitForSelector('#desk-check-step');
  for (const id of ['#desk-pull-paints-btn', '#desk-timebox-btn', '#desk-voice-btn', '#desk-wakelock-btn']) {
    assert.equal(await page.locator(id).count(), 0, `${id} is gone from Focus`);
  }

  assert.deepEqual(errors, []);
  await context.close();
});

test('Paint Rack Coverage Map & Duplicate Detector: inspect cells, add gap to shopping list, check duplicates', async () => {
  const { page, errors, context } = await openApp();

  await page.locator('[data-nav-tab="paints"]:visible').first().click();
  await page.locator('#view-actions [data-menu-toggle]').click();
  await page.locator('#btn-rack-map').click();
  await page.waitForSelector('.rack-map-grid');

  const cellCount = await page.locator('[data-rm-cell]').count();
  assert.equal(cellCount, 39, '3 lightness rows x 13 hue columns');

  // Click a gap cell and verify catalog suggestions appear
  await page.locator('.rack-map-cell.is-gap').first().click();
  await page.waitForSelector('[data-rm-shop]');
  await page.locator('[data-rm-shop]').first().click();
  await page.waitForTimeout(150);

  // Switch to Duplicates tab and move the ΔE slider
  await page.locator('[data-rm-tab="duplicates"]').click();
  await page.waitForSelector('#rm-de-slider');
  await page.locator('#rm-de-slider').fill('8');
  await page.locator('#rm-de-slider').dispatchEvent('input');

  assert.deepEqual(errors, []);
  await context.close();
});

test('Photo Studio Contrast & Value Analyzer: readout strip and Notan, Saturation, Squint filters', async () => {
  const { page, errors, context } = await openApp();

  // Attach a synthetic high-contrast PNG photo directly to the first job via file upload
  await page.locator('[data-open-job]').first().click();
  await page.waitForSelector('#jm-photo-input', { state: 'attached' });

  // Create a small 40x40 high-contrast PNG buffer in-browser and upload
  const pngBase64 = await page.evaluate(() => {
    const c = document.createElement('canvas');
    c.width = 40; c.height = 40;
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#10141c'; ctx.fillRect(0, 0, 20, 40);
    ctx.fillStyle = '#e63946'; ctx.fillRect(20, 0, 10, 40);
    ctx.fillStyle = '#f8fafc'; ctx.fillRect(30, 0, 10, 40);
    return c.toDataURL('image/png').split(',')[1];
  });
  await page.locator('#jm-photo-input').setInputFiles({
    name: 'wip.png',
    mimeType: 'image/png',
    buffer: Buffer.from(pngBase64, 'base64')
  });

  await page.waitForSelector('[data-open-studio-photo]');
  await page.locator('[data-open-studio-photo]').first().click();

  await page.waitForSelector('#studio-value-readout');
  const readoutText = await page.locator('#studio-value-readout').textContent();
  assert.match(readoutText, /Contrast Score:\s*\d+\/100/);
  assert.match(readoutText, /Shadows:/);

  for (const mode of ['notan3', 'saturation', 'squint']) {
    await page.locator(`[data-st-filter="${mode}"]`).click();
    await page.waitForSelector(`[data-st-filter="${mode}"].btn-soft`);
  }

  assert.deepEqual(errors, []);
  await context.close();
});

test('Stats & Momentum: Pile of Potential Added vs. Painted chart and Backlog Clearance Forecast', async () => {
  const { page, errors, context } = await openApp();

  await page.locator('[data-nav-tab="stats"]:visible').first().click();
  await page.waitForSelector('#stats-backlog-chart');

  const cols = await page.locator('#stats-backlog-chart .backlog-col').count();
  assert.equal(cols, 6, 'renders 6 monthly columns');
  const statsText = await page.locator('#view-stats').textContent();
  assert.match(statsText, /Added vs\. Painted \(Last 6 Months\)/);
  assert.match(statsText, /Backlog Clearance Forecast/);

  assert.deepEqual(errors, []);
  await context.close();
});

test('Printable Desk Card & Zero-Backend Recipe QR / Share Link round-trip import', async () => {
  const { page, errors, context } = await openApp();

  await page.locator('[data-nav-tab="recipes"]:visible').first().click();
  // Print and Share live in the open recipe's ⋯ menu
  await page.locator('[data-select-recipe]').first().click();
  await page.locator('#studio-more [data-menu-toggle]').click();
  await page.waitForSelector('[data-print-recipe]');

  // Stub window.print and click Print Card
  await page.evaluate(() => { window.__printed = false; window.print = () => { window.__printed = true; }; });
  await page.locator('[data-print-recipe]').first().click();
  const printed = await page.evaluate(() => ({
    called: window.__printed,
    html: document.getElementById('print-recipe-sheet').innerHTML
  }));
  assert.equal(printed.called, true);
  assert.match(printed.html, /Squad Bench · Desk Card/);
  assert.match(printed.html, /Ultramarines/);

  // Open Share / QR modal and extract the #recipe=... hash
  await page.locator('#studio-more [data-menu-toggle]').click();
  await page.locator('[data-share-recipe]').first().click();
  await page.waitForSelector('#share-qr-frame svg');
  const shareUrl = await page.locator('#share-recipe-url').inputValue();
  const hashIdx = shareUrl.indexOf('#recipe=');
  assert.ok(hashIdx >= 0, `expected #recipe= in share URL, got ${shareUrl}`);
  const hash = shareUrl.slice(hashIdx);

  // Open a fresh context with that #recipe= hash and import it
  const { page: page2, errors: errors2, context: ctx2 } = await openApp(`${APP_URL}${hash}`);
  await page2.waitForSelector('#imp-shared-confirm');
  const countBefore = await page2.evaluate(() => document.querySelectorAll('#view-recipes [data-select-recipe]').length);
  await page2.locator('#imp-shared-confirm').click();
  await page2.waitForSelector('#imp-shared-confirm', { state: 'detached' });

  // Verify hash was cleared and recipe was added
  const afterHash = await page2.evaluate(() => window.location.hash);
  assert.equal(afterHash, '');
  const countAfter = await page2.locator('#view-recipes [data-select-recipe]').count();
  assert.ok(countAfter > countBefore, `expected recipe count to increase (${countBefore} -> ${countAfter})`);

  assert.deepEqual(errors, []);
  assert.deepEqual(errors2, []);
  await ctx2.close();
  await context.close();
});
