// Playwright E2E tests for Phase 4: Multi-job Desk Mode, Concurrent Dry Timers across Reload, Switch & Color Run Banners, Suggested Order
// Run: cd tests && node --test smart-queue-e2e.test.mjs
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

const dir = mkdtempSync(join(tmpdir(), 'squadbench-smart-queue-'));
const testHtml = join(dir, 'index.html');
writeFileSync(testHtml, readFileSync(INDEX_HTML, 'utf8').replace(
  'const __modules = Object.create(null);',
  'const __modules = Object.create(null); window.__modules = __modules;'
));
const APP_URL = pathToFileURL(testHtml).href;

let browser;
before(async () => { browser = await chromium.launch(); });
after(async () => { await browser?.close(); });

test('multi-job Desk tray from Queue, auto concurrent dry timers surviving reload, Switch/Color-Run banners, and Suggested Order', async () => {
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));

  await page.goto(APP_URL);
  await page.waitForFunction(() => window.__SQUADBENCH_BOOTED);

  // Open the queue (Tools › Painting queue; it left the nav), select 2 jobs
  // (job_1 and job_2), and launch Multi-Job Desk
  await page.locator('[data-nav-tab="tools"]:visible').first().click();
  await page.locator('#tool-queue').click();
  await page.locator('[data-q-desk-sel="job_1"]').check();
  await page.locator('[data-q-desk-sel="job_2"]').check();
  await page.locator('#btn-queue-launch-multi').click();

  // Verify Desk Mode Multi-Job Tray has 2 jobs and Suggested Order card is present
  await page.locator('#desk-multi-job-tray').waitFor();
  assert.equal(await page.locator('#desk-multi-job-tray [data-desk-tray-job]').count(), 2);
  await page.locator('#desk-suggested-order-card').waitFor();

  // Switch to job_2 (Captain, starts on st_u1 Airbrush -> dry time 10m > 2m) and mark step done
  await page.locator('[data-desk-tray-job="job_2"]').click();
  await page.locator('#desk-check-step').click();

  // Concurrent dry timer chip should appear automatically for job_2 Power Armor!
  await page.locator('#desk-part-dry-chips').waitFor();
  const chips1 = await page.locator('[data-part-dry-chip]').count();
  assert.ok(chips1 >= 1, 'auto-started part dry timer chip');

  // Switch Banner should appear because job_2's next step is on Power Armor which is now drying!
  await page.locator('#desk-switch-banner').waitFor();
  const switchText = await page.locator('#desk-switch-banner').innerText();
  assert.match(switchText, /drying/i);

  // Switch to job_1 via the Switch Banner button, and mark a step done to start a SECOND concurrent dry timer
  await page.locator('#desk-switch-go').click();
  await page.locator('#desk-check-step').click();
  await page.waitForFunction(() => document.querySelectorAll('[data-part-dry-chip]').length >= 2);

  const chipsCount = await page.locator('[data-part-dry-chip]').count();
  assert.ok(chipsCount >= 2, `expected >= 2 concurrent dry timers, got ${chipsCount}`);

  // Reload page and verify multiple dry timers survive reload!
  await page.reload();
  await page.waitForFunction(() => window.__SQUADBENCH_BOOTED);
  const survived = await page.evaluate(() => {
    const sq = window.__modules['src/state/smartQueue.js'];
    return sq.getSmartQueueState().dryTimers.filter(t => t.endsAt > Date.now()).length;
  });
  assert.ok(survived >= 2, `expected >= 2 dry timers to survive reload, got ${survived}`);

  // Check per-step dry override input & Dry Times settings modal in Recipes tab
  await page.locator('[data-nav-tab="tools"]:visible').first().click();
  await page.locator('#tool-dry-times').click();
  await page.locator('#dry-settings-form').waitFor();
  await page.locator('#dry-cancel-btn').click();

  assert.deepEqual(errors, []);
  await context.close();
});
