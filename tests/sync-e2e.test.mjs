// End-to-end test of Smart Merge in the real app: two isolated browser
// profiles act as two devices and pass sync files back and forth.
// Run: cd tests && npm install && npx playwright install chromium && npm run test:e2e
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { INDEX_HTML } from './load-engine.mjs';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');

const APP_URL = pathToFileURL(INDEX_HTML).href;
const workDir = mkdtempSync(join(tmpdir(), 'minipaint-e2e-'));
let browser;

before(async () => { browser = await chromium.launch(); });
after(async () => { await browser?.close(); });

async function openDevice() {
  const context = await browser.newContext({ acceptDownloads: true, viewport: { width: 1280, height: 900 } });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.goto(APP_URL);
  await page.waitForSelector('#view-catalog .card, #view-catalog [data-open-job]');
  return { context, page, errors };
}

async function openSync(page) {
  await page.click('#btn-open-data');
  await page.waitForSelector('#bk-export-sync-json');
}

async function exportSync(page, name) {
  await openSync(page);
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.click('#bk-export-sync-json')
  ]);
  const path = join(workDir, name);
  await download.saveAs(path);
  await page.click('#modal-close');
  return path;
}

async function replaceWith(page, file) {
  await openSync(page);
  await page.setInputFiles('#bk-replace-json', file);
  await page.waitForSelector('#modal-root.hidden', { state: 'attached' });
}

async function startMerge(page, file) {
  await openSync(page);
  await page.setInputFiles('#bk-merge-json', file);
  await page.waitForSelector('[data-merge-preview]');
  const groups = {};
  for (const type of ['added', 'updated', 'removed']) {
    groups[type] = await page.$$eval(`[data-merge-group="${type}"] li`, lis => lis.map(li => li.textContent.replace(/\s+/g, ' ').trim()));
  }
  return groups;
}

async function applyMerge(page) {
  await page.click('#merge-apply-btn');
  await page.waitForSelector('#modal-root.hidden', { state: 'attached' });
}

async function jobTitles(page) {
  await page.click('.desktop-nav [data-nav-tab="catalog"]');
  return page.$$eval('#view-catalog h3, #view-catalog .card [data-open-job]', els =>
    [...new Set(els.map(e => e.textContent.trim()).filter(Boolean))]);
}

async function deleteJob(page, title) {
  await page.click('.desktop-nav [data-nav-tab="catalog"]');
  const card = page.locator('#view-catalog .card', { hasText: title }).first();
  await card.getByRole('button', { name: 'Details' }).click();
  await page.click('#jm-delete-job');
  await page.click('#cfm-ok-btn');
  await page.waitForFunction(t => !document.querySelector('#view-catalog')?.textContent.includes(t), title);
}

async function stockOf(page, paintName) {
  await page.click('.desktop-nav [data-nav-tab="paints"]');
  return page.evaluate(name => {
    const btns = [...document.querySelectorAll('#view-paints [data-cycle-stock]')];
    for (const b of btns) {
      let el = b;
      // climb to the paint's own row: stop once the row would include other paints
      for (let i = 0; i < 8 && el && el.querySelectorAll('[data-cycle-stock]').length <= 1; i++, el = el.parentElement) {
        if (el.textContent.includes(name)) return b.textContent.trim();
      }
    }
    return null;
  }, paintName);
}

async function cycleStock(page, paintName) {
  await page.click('.desktop-nav [data-nav-tab="paints"]');
  await page.evaluate(name => {
    const btns = [...document.querySelectorAll('#view-paints [data-cycle-stock]')];
    for (const b of btns) {
      let el = b;
      // climb to the paint's own row: stop once the row would include other paints
      for (let i = 0; i < 8 && el && el.querySelectorAll('[data-cycle-stock]').length <= 1; i++, el = el.parentElement) {
        if (el.textContent.includes(name)) { b.click(); return; }
      }
    }
    throw new Error('paint not found: ' + name);
  }, paintName);
  await page.waitForTimeout(150);
}

test('deletes and stock changes survive a round trip between two devices', async () => {
  const desktop = await openDevice();
  const phone = await openDevice();

  // Start both devices from the same data
  const start = await exportSync(desktop.page, 'start.json');
  await replaceWith(phone.page, start);
  assert.deepEqual((await jobTitles(phone.page)).sort(), (await jobTitles(desktop.page)).sort());

  const victim = 'Captain in Terminator Armour';
  assert.ok((await jobTitles(desktop.page)).includes(victim));

  // Desktop deletes a job; phone (separately) changes a paint's stock
  await deleteJob(desktop.page, victim);
  const phoneStockBefore = await stockOf(phone.page, 'Macragge Blue');
  await cycleStock(phone.page, 'Macragge Blue');
  const phoneStockAfter = await stockOf(phone.page, 'Macragge Blue');
  assert.notEqual(phoneStockAfter, phoneStockBefore);

  // Phone merges the desktop file: preview lists the deletion, apply removes it
  const fromDesktop = await exportSync(desktop.page, 'desktop.json');
  const preview = await startMerge(phone.page, fromDesktop);
  assert.ok(preview.removed.some(t => t.includes(victim)), `preview should list removal: ${JSON.stringify(preview)}`);
  await applyMerge(phone.page);
  assert.ok(!(await jobTitles(phone.page)).includes(victim), 'deleted job is gone on the phone');
  assert.equal(await stockOf(phone.page, 'Macragge Blue'), phoneStockAfter, 'phone keeps its own newer stock change');

  // Survives a reload (persisted to IndexedDB)
  await phone.page.reload();
  await phone.page.waitForSelector('#view-catalog .card');
  assert.ok(!(await jobTitles(phone.page)).includes(victim));

  // Desktop merges the phone file: stock change arrives, deleted job stays deleted
  const fromPhone = await exportSync(phone.page, 'phone.json');
  const back = await startMerge(desktop.page, fromPhone);
  assert.equal(back.removed.length, 0);
  assert.ok(back.updated.some(t => t.includes('Macragge Blue')), `preview should list the stock update: ${JSON.stringify(back)}`);
  await applyMerge(desktop.page);
  assert.equal(await stockOf(desktop.page, 'Macragge Blue'), phoneStockAfter);
  assert.ok(!(await jobTitles(desktop.page)).includes(victim), 'merge did not resurrect the deleted job');

  // Merging the same file again is a no-op
  await openSync(desktop.page);
  await desktop.page.setInputFiles('#bk-merge-json', fromPhone);
  await desktop.page.waitForSelector('.toast-item:has-text("Already up to date")');

  assert.deepEqual(desktop.errors, []);
  assert.deepEqual(phone.errors, []);
  await desktop.context.close();
  await phone.context.close();
});

test('cancelling a merge preview changes nothing', async () => {
  const a = await openDevice();
  const b = await openDevice();
  const start = await exportSync(a.page, 'start2.json');
  await replaceWith(b.page, start);
  await deleteJob(a.page, 'Termagant Brood');
  const file = await exportSync(a.page, 'a2.json');
  const preview = await startMerge(b.page, file);
  assert.ok(preview.removed.some(t => t.includes('Termagant Brood')));
  await b.page.click('#merge-cancel-btn');
  await b.page.click('#modal-close');
  assert.ok((await jobTitles(b.page)).includes('Termagant Brood'));
  await a.context.close();
  await b.context.close();
});

// ---------------------------------------------------------------------------
// Linked sync file (File System Access API). The file pickers are swapped for
// a file in the browser's private file system so the test runs headless.
// ---------------------------------------------------------------------------

async function serveApp() {
  const http = await import('node:http');
  const { readFileSync } = await import('node:fs');
  const html = readFileSync(INDEX_HTML);
  const server = http.createServer((req, res) => {
    if (req.url === '/' || req.url.startsWith('/index.html')) {
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
      res.end(html);
    } else {
      res.writeHead(404);
      res.end();
    }
  });
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  return { server, url: `http://127.0.0.1:${server.address().port}/` };
}

const fakePickers = () => {
  const handle = async () => {
    const root = await navigator.storage.getDirectory();
    return root.getFileHandle('minipaint_studio_sync.json', { create: true });
  };
  window.showSaveFilePicker = handle;
  window.showOpenFilePicker = async () => [await handle()];
  window.__readLinkedFile = async () => (await (await handle()).getFile()).text();
  window.__writeLinkedFile = async text => {
    const w = await (await handle()).createWritable();
    await w.write(text);
    await w.close();
  };
};

test('auto-save never overwrites another device\'s changes in the linked file', async () => {
  const { server, url } = await serveApp();
  try {
    const ctxA = await browser.newContext({ acceptDownloads: true, viewport: { width: 1280, height: 900 } });
    await ctxA.addInitScript(fakePickers);
    const a = await ctxA.newPage();
    const errors = [];
    a.on('pageerror', e => errors.push(e.message));
    await a.goto(url);
    await a.waitForSelector('#view-catalog .card');

    // Device A links a new sync file and turns on auto-save
    await openSync(a);
    await a.click('#fs-create-link-btn');
    await a.waitForSelector('#fs-sync-now-btn');
    await a.check('#fs-autosync-chk');
    await a.click('#modal-close');

    // Device B starts from A's data, deletes a job, and its copy lands in the shared file
    const start = await exportSync(a, 'linked-start.json');
    const b = await openDevice();
    await replaceWith(b.page, start);
    await deleteJob(b.page, 'Ballistus Dreadnought');
    const fromB = await exportSync(b.page, 'linked-b.json');
    const { readFileSync } = await import('node:fs');
    await a.evaluate(t => window.__writeLinkedFile(t), readFileSync(fromB, 'utf8'));

    // A edits locally: auto-save must pause instead of overwriting B's work
    await cycleStock(a, 'Macragge Blue');
    await a.waitForSelector('#btn-open-data.sync-behind');
    const fileNow = JSON.parse(await a.evaluate(() => window.__readLinkedFile()));
    assert.ok(!fileNow.jobs.some(j => j.title === 'Ballistus Dreadnought'), 'B\'s deletion is still in the file');

    // Sync Now: review B's change, apply, and the file gets the combined result
    await openSync(a);
    await a.click('#fs-sync-now-btn');
    await a.waitForSelector('[data-merge-preview]');
    const removed = await a.$$eval('[data-merge-group="removed"] li', lis => lis.map(l => l.textContent));
    assert.ok(removed.some(t => t.includes('Ballistus Dreadnought')));
    await a.click('#merge-apply-btn');
    await a.waitForSelector('.toast-item:has-text("Synced with")');
    await a.waitForSelector('#btn-open-data:not(.sync-behind)');

    const merged = JSON.parse(await a.evaluate(() => window.__readLinkedFile()));
    assert.ok(!merged.jobs.some(j => j.title === 'Ballistus Dreadnought'));
    const blueA = merged.paints.find(p => p.name === 'Macragge Blue');
    const blueB = fileNow.paints.find(p => p.name === 'Macragge Blue');
    assert.notEqual(blueA.stock, blueB.stock, 'A\'s own stock change made it into the file');
    await a.click('#modal-close');
    assert.ok(!(await jobTitles(a)).includes('Ballistus Dreadnought'));
    assert.deepEqual(errors, []);
    await ctxA.close();
    await b.context.close();
  } finally {
    server.close();
  }
});
