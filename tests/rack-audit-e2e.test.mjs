// End-to-end test of the Rack Audit overlay in the real app (iPhone-sized, touch).
// Run: cd tests && node --test rack-audit-e2e.test.mjs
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

async function openApp() {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.goto(APP_URL);
  await page.waitForFunction(() => window.__SQUADBENCH_BOOTED);
  await page.locator('[data-nav-tab="paints"]:visible').first().click();
  await page.waitForSelector('#view-actions [data-menu-toggle]');
  return { page, errors, context };
}

const cardName = page => page.locator('#ra-card .ra-name').textContent();

async function swipe(page, dx, dy) {
  const box = await page.locator('#ra-card').boundingBox();
  const x = box.x + box.width / 2, y = box.y + box.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + dx / 2, y + dy / 2, { steps: 4 });
  await page.mouse.move(x + dx, y + dy, { steps: 4 });
  await page.mouse.up();
}

test('rack audit: tap, swipe, resume, summary, undo', async () => {
  const { page, errors, context } = await openApp();
  const total = await page.evaluate(() => document.querySelector('[data-paint-subtab="rack"]').dataset.count).then(Number);
  assert.ok(total >= 4, `rack has ${total} paints`);

  const stocks = () => page.evaluate(() => [...document.querySelectorAll('#view-paints [data-cycle-stock]')].map(b => b.className));
  const original = await stocks();
  await page.locator('#view-actions [data-menu-toggle]').click();
  await page.locator('#btn-rack-audit').click();
  await page.waitForSelector('#rack-audit [data-ra-start]');
  await page.locator('[data-ra-start]').click();
  await page.waitForSelector('#ra-card');
  assert.match(await page.locator('.ra-counter').textContent(), new RegExp(`^1 / ${total}$`));

  const first = await cardName(page);
  await page.locator('[data-ra-set="out"]').click();
  await page.waitForFunction(() => /^2 \//.test(document.querySelector('.ra-counter').textContent));

  // A tap without movement does nothing
  const second = await cardName(page);
  await page.locator('#ra-card').click();
  assert.equal(await cardName(page), second);
  assert.match(await page.locator('.ra-counter').textContent(), /^2 \//);

  // Swipe right = In stock
  await swipe(page, 200, 0);
  await page.waitForFunction(() => /^3 \//.test(document.querySelector('.ra-counter').textContent));

  // Short swipe does not commit
  await swipe(page, 30, 0);
  assert.match(await page.locator('.ra-counter').textContent(), /^3 \//);

  // Close mid-way, check the rack, reopen shows Resume
  await page.locator('[data-ra-close]').click();
  await page.waitForSelector('#rack-audit', { state: 'detached' });
  await page.waitForTimeout(300);
  const rows = await page.evaluate(() => [...document.querySelectorAll('#view-paints [data-cycle-stock]')].map(b => ({
    text: b.closest('tr, li, div.card, div').parentElement.textContent, cls: b.className })));
  assert.ok(rows.some(r => r.text.includes(first) && /stock-out/.test(r.cls)), 'first paint is Out in the rack');
  assert.ok(rows.some(r => r.text.includes(second) && /stock-in_stock/.test(r.cls)), 'second paint is In stock in the rack');

  await page.locator('#view-actions [data-menu-toggle]').click();
  await page.locator('#btn-rack-audit').click();
  assert.match(await page.locator('[data-ra-resume]').textContent(), new RegExp(`Resume \\(2 of ${total}\\)`));
  await page.locator('[data-ra-resume]').click();
  await page.waitForSelector('#ra-card');

  // Keyboard: 3 = Out, then finish now
  await page.keyboard.press('3');
  await page.waitForFunction(() => /^4 \//.test(document.querySelector('.ra-counter').textContent));
  await page.locator('[data-ra-finish]').click();
  await page.waitForSelector('.ra-stats');
  const txt = await page.locator('#rack-audit').textContent();
  assert.match(txt, /Audit summary/);
  assert.match(txt, /now on your Shopping List/);
  assert.equal(await page.evaluate(() => localStorage.getItem('squadbench_rack_audit_v1')), null);

  await page.locator('[data-ra-undo]').click();
  await page.waitForFunction(() => /Changes undone/.test(document.querySelector('#rack-audit').textContent));
  await page.locator('[data-ra-done]').click();
  await page.waitForSelector('#rack-audit', { state: 'detached' });
  assert.deepEqual(await stocks(), original, 'undo restored original stocks');

  assert.deepEqual(errors, []);
  await context.close();
});
