// End-to-end test of the Master Catalog "Show all" control in the real app.
// Run: cd tests && npm install && npx playwright install chromium && node --test master-catalog-e2e.test.mjs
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

async function openCatalog(viewport) {
  const context = await browser.newContext({ viewport, hasTouch: true, isMobile: viewport.width < 600 });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.goto(APP_URL);
  await page.waitForFunction(() => window.__MINIPAINT_BOOTED);
  await page.locator('[data-nav-tab="paints"]:visible').first().click();
  await page.locator('[data-paint-subtab="master"]').click();
  await page.waitForSelector('#master-grid');
  return { page, errors, context };
}

const cardCount = page => page.locator('#master-grid > .card').count();

// Scroll to the bottom until the list stops growing.
async function scrollToEnd(page) {
  let last = -1;
  for (let i = 0; i < 60; i++) {
    const n = await cardCount(page);
    if (n === last) break;
    last = n;
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    await page.waitForTimeout(150);
  }
  return last;
}

test('Show all reveals every catalog paint on an iPhone-sized screen', async () => {
  const { page, errors, context } = await openCatalog({ width: 390, height: 844 });
  const total = await page.evaluate(() => document.querySelector('[data-paint-subtab="master"]').textContent.match(/\((\d+)\)/)[1]).then(Number);
  assert.ok(total > 90, `catalog has ${total} paints`);
  assert.equal(await cardCount(page), 90, 'first page is capped at 90');

  const btn = page.locator('#btn-master-show-all');
  assert.match(await btn.textContent(), new RegExp(`Show all ${total} paints`));
  await btn.click();
  assert.match(await page.locator('#master-count-note').textContent(), new RegExp(`Showing all ${total}`));

  assert.equal(await scrollToEnd(page), total, 'every paint is rendered after scrolling');

  // Buttons on cards added later still work (delegated listener).
  const before = await page.locator('#master-grid [data-add-master-rack]').count();
  await page.locator('#master-grid > .card').last().locator('[data-add-master-rack]').click();
  await page.waitForTimeout(200);
  // Re-render keeps the full list loaded instead of dropping back to 90.
  assert.equal(await cardCount(page), total, 'list stays fully loaded after adding a paint');
  assert.equal(await page.locator('#master-grid [data-add-master-rack]').count(), before - 1);

  await page.locator('#btn-master-show-all').click();
  assert.equal(await cardCount(page), 90, 'Show fewer goes back to the first page');
  assert.deepEqual(errors, []);
  await context.close();
});

test('Show all with a brand filter shows every match on a desktop screen', async () => {
  const { page, errors, context } = await openCatalog({ width: 1280, height: 900 });
  await page.selectOption('#master-brand-sel', 'Vallejo');
  const expected = await page.evaluate(() => {
    const m = document.getElementById('master-count-note').textContent.match(/of (\d+)/);
    return Number(m[1]);
  });
  assert.ok(expected > 90);
  await page.locator('#btn-master-show-all').click();
  assert.equal(await scrollToEnd(page), expected);
  const brands = await page.$$eval('#master-grid > .card p.truncate', ps => [...new Set(ps.map(p => p.textContent.split(' · ')[0]))]);
  assert.deepEqual(brands, ['Vallejo']);

  // Searching keeps "show all" on and resets to the matching set.
  await page.fill('#master-search-in', 'blue');
  const n = await cardCount(page);
  assert.ok(n > 0 && n <= expected);
  assert.deepEqual(errors, []);
  await context.close();
});
