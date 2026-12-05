// End-to-end tests of sync without the File System Access API: the iPhone /
// Safari path through iCloud Drive (share sheet, multi-file Smart Merge), the
// sync status badge, and the linked file's "changes from another device" check.
// Run: cd tests && npm install && npx playwright install chromium && node --test sync-icloud-e2e.test.mjs
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { INDEX_HTML } from './load-engine.mjs';

const require = createRequire(import.meta.url);
const { chromium, devices } = require('playwright');

const APP_URL = pathToFileURL(INDEX_HTML).href;
const workDir = mkdtempSync(join(tmpdir(), 'minipaint-icloud-'));
let browser;

before(async () => { browser = await chromium.launch(); });
after(async () => { await browser?.close(); });

async function openDevice(opts = {}) {
  const context = await browser.newContext({ acceptDownloads: true, viewport: { width: 1280, height: 900 }, ...opts });
  if (opts.initScript) await context.addInitScript(opts.initScript);
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.goto(opts.url || APP_URL);
  await page.waitForSelector('#view-catalog .card, #view-catalog [data-open-job]');
  return { context, page, errors };
}

async function openSync(page) {
  await page.click('#btn-open-data');
  await page.waitForSelector('#bk-export-sync-json');
}

async function closeModal(page) {
  if (await page.isVisible('#modal-close')) await page.click('#modal-close');
}

async function exportSync(page, name) {
  await openSync(page);
  const [download] = await Promise.all([page.waitForEvent('download'), page.click('#bk-export-sync-json')]);
  const path = join(workDir, name);
  await download.saveAs(path);
  await closeModal(page);
  return path;
}

async function replaceWith(page, file) {
  await openSync(page);
  await page.setInputFiles('#bk-replace-json', file);
  await page.waitForSelector('#modal-root.hidden', { state: 'attached' });
}

async function jobTitles(page) {
  return page.evaluate(() => [...document.querySelectorAll('#view-catalog .card h3, #view-catalog .card [data-open-job]')].map(e => e.textContent.trim()));
}

async function deleteJob(page, title) {
  const card = page.locator('#view-catalog .card', { hasText: title }).first();
  await card.getByRole('button', { name: 'Details' }).click();
  await page.click('#jm-delete-job');
  await page.click('#cfm-ok-btn');
  await page.waitForFunction(t => !document.querySelector('#view-catalog')?.textContent.includes(t), title);
}

const badge = page => page.textContent('#storage-badge');

test('several iCloud copies merge in one pick, and the status badge tracks sync', async () => {
  const a = await openDevice();
  const start = await exportSync(a.page, 'start.json');
  assert.match(await badge(a.page), /Synced just now/);

  // Two other devices each make a different change from the same starting file
  // (Both load the start file first: "Replace State" counts as a fresh edit of
  // everything, so a device replaced later would out-vote earlier deletions.)
  const b = await openDevice();
  await replaceWith(b.page, start);
  const c = await openDevice();
  await replaceWith(c.page, start);

  await deleteJob(b.page, 'Termagant Brood');
  const fileB = await exportSync(b.page, 'minipaint_studio_sync.json');
  await deleteJob(c.page, 'Ballistus Dreadnought');
  const fileC = await exportSync(c.page, 'minipaint_studio_sync 2.json');

  // Device A edits locally, so it now has unsynced changes
  await deleteJob(a.page, 'Captain in Terminator Armour');
  await a.page.waitForFunction(() => document.getElementById('storage-badge').textContent.includes('Unsynced changes'));
  assert.ok(await a.page.isVisible('#btn-open-data.sync-behind'));

  // A picks both iCloud copies at once: one review, both deletions applied
  await openSync(a.page);
  assert.match(await a.page.textContent('#sync-status-line'), /not in your sync file yet/);
  await a.page.setInputFiles('#bk-merge-json', [fileB, fileC]);
  await a.page.waitForSelector('[data-merge-preview]');
  assert.match(await a.page.textContent('[data-merge-preview]'), /2 sync files/);
  const removed = await a.page.$$eval('[data-merge-group="removed"] li', lis => lis.map(l => l.textContent));
  assert.ok(removed.some(t => t.includes('Termagant Brood')), JSON.stringify(removed));
  assert.ok(removed.some(t => t.includes('Ballistus Dreadnought')), JSON.stringify(removed));
  await a.page.click('#merge-apply-btn');
  await a.page.waitForSelector('#modal-root.hidden', { state: 'attached' });
  const titles = await jobTitles(a.page);
  for (const gone of ['Termagant Brood', 'Ballistus Dreadnought', 'Captain in Terminator Armour']) {
    assert.ok(!titles.some(t => t.includes(gone)), `${gone} should be gone`);
  }

  // A is offered to save the combined file back; saving clears the badge
  await a.page.waitForSelector('#sync-saveback-banner');
  const [download] = await Promise.all([a.page.waitForEvent('download'), a.page.click('#sync-saveback-banner .toast-undo-btn')]);
  const combinedPath = join(workDir, 'combined.json');
  await download.saveAs(combinedPath);
  const combined = JSON.parse(readFileSync(combinedPath, 'utf8'));
  assert.ok(!combined.jobs.some(j => ['Termagant Brood', 'Ballistus Dreadnought', 'Captain in Terminator Armour'].includes(j.title)));
  await a.page.waitForFunction(() => document.getElementById('storage-badge').textContent.includes('Synced just now'));
  assert.ok(!(await a.page.isVisible('#btn-open-data.sync-behind')));

  // A bad file in the pick is skipped, the good one still merges
  const junk = join(workDir, 'notes.json');
  writeFileSync(junk, '{"hello": 1}');
  await openSync(a.page);
  await a.page.setInputFiles('#bk-merge-json', [junk, combinedPath]);
  await a.page.waitForSelector('.toast-item:has-text("Skipped notes.json")');
  await a.page.waitForSelector('.toast-item:has-text("Already up to date")');

  for (const d of [a, b, c]) {
    assert.deepEqual(d.errors, []);
    await d.context.close();
  }
});

test('on iPhone the sync file goes to the share sheet (Save to Files)', async () => {
  const shareStub = () => {
    window.__shared = [];
    navigator.canShare = data => Boolean(data && data.files && data.files.length);
    navigator.share = async data => {
      window.__shareKeys = Object.keys(data);
      for (const f of data.files) window.__shared.push({ name: f.name, type: f.type, text: await f.text() });
    };
  };
  const phone = await openDevice({ ...devices['iPhone 15'], acceptDownloads: true, initScript: shareStub });
  await openSync(phone.page);
  assert.match(await phone.page.textContent('#bk-export-sync-json'), /Save to Files \/ iCloud/);
  await phone.page.click('#bk-export-sync-json');
  await phone.page.waitForSelector('.toast-item:has-text("Save it to iCloud Drive")');
  const shared = await phone.page.evaluate(() => window.__shared);
  assert.equal(shared.length, 1);
  assert.equal(shared[0].name, 'minipaint_studio_sync.json');
  // Only the file: a title or text would be saved by iOS as a second .txt file
  assert.deepEqual(await phone.page.evaluate(() => window.__shareKeys), ['files']);
  const data = JSON.parse(shared[0].text);
  assert.ok(Array.isArray(data.jobs) && data.jobs.length > 0);
  assert.match(await phone.page.textContent('#sync-status-line'), /share sheet/);

  // Cancelling the share sheet does not count as synced
  await phone.page.evaluate(() => {
    navigator.share = async () => { throw new DOMException('cancelled', 'AbortError'); };
    localStorage.removeItem('minipaint_sync_status_v1');
  });
  await phone.page.click('#bk-export-sync-json');
  await phone.page.waitForTimeout(300);
  assert.equal(await phone.page.evaluate(() => localStorage.getItem('minipaint_sync_status_v1')), null);

  assert.deepEqual(phone.errors, []);
  await phone.context.close();
});

// The linked file lives in the browser's private file system so this runs headless.
async function serveApp() {
  const http = await import('node:http');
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
  const handle = async () => (await navigator.storage.getDirectory()).getFileHandle('minipaint_studio_sync.json', { create: true });
  window.showSaveFilePicker = handle;
  window.showOpenFilePicker = async () => [await handle()];
  window.__writeLinkedFile = async text => {
    const w = await (await handle()).createWritable();
    await w.write(text);
    await w.close();
  };
};

test('a linked file is checked for other devices\' changes when the app comes back to the front', async () => {
  const { server, url } = await serveApp();
  try {
    const a = await openDevice({ url, initScript: fakePickers });
    await openSync(a.page);
    await a.page.click('#fs-create-link-btn');
    await a.page.waitForSelector('#fs-sync-now-btn');
    await a.page.check('#fs-autosync-chk');
    await closeModal(a.page);

    // The auto-save setting survives a restart
    await a.page.reload();
    await a.page.waitForSelector('#view-catalog .card');
    assert.equal(await a.page.evaluate(() => localStorage.getItem('minipaint_linked_autosave_v1')), '1');
    await openSync(a.page);
    assert.ok(await a.page.isChecked('#fs-autosync-chk'));
    await closeModal(a.page);

    // Another device's edit lands in the shared file (as iCloud would deliver it)
    const start = await exportSync(a.page, 'linked-start.json');
    const b = await openDevice();
    await replaceWith(b.page, start);
    await deleteJob(b.page, 'Termagant Brood');
    const fromB = await exportSync(b.page, 'linked-b.json');
    await a.page.evaluate(t => window.__writeLinkedFile(t), readFileSync(fromB, 'utf8'));

    // Coming back to the app finds it and offers a review
    await a.page.waitForTimeout(16000); // checks are throttled to one per 15 s
    await a.page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
    await a.page.waitForSelector('#sync-linked-banner', { timeout: 5000 });
    assert.match(await a.page.textContent('#sync-linked-banner'), /change.* from another device/);
    assert.ok(await a.page.isVisible('#btn-open-data.sync-behind'));
    assert.match(await badge(a.page), /Changes to review/);
    await a.page.click('#sync-linked-banner .toast-undo-btn');
    await a.page.waitForSelector('[data-merge-preview]');
    const removed = await a.page.$$eval('[data-merge-group="removed"] li', lis => lis.map(l => l.textContent));
    assert.ok(removed.some(t => t.includes('Termagant Brood')));
    await a.page.click('#merge-apply-btn');
    await a.page.waitForSelector('.toast-item:has-text("Synced with")');
    await a.page.waitForSelector('#btn-open-data:not(.sync-behind)');
    assert.match(await badge(a.page), /Synced just now/);

    assert.deepEqual(a.errors, []);
    await a.context.close();
    await b.context.close();
  } finally {
    server.close();
  }
});
