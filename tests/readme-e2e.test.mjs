// Playwright E2E: Tools › Read me shows FEATURES.md, search narrows it to
// matching sections, Contents links jump within the sheet, and the last copy
// is kept for offline reading.
// Run: cd tests && node --test readme-e2e.test.mjs
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { createServer } from 'node:http';
import { fileURLToPath } from 'node:url';
import { INDEX_HTML } from './load-engine.mjs';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');

const FEATURES = readFileSync(join(dirname(fileURLToPath(import.meta.url)), '..', 'FEATURES.md'), 'utf8');
const dir = mkdtempSync(join(tmpdir(), 'squadbench-readme-'));
const testHtml = join(dir, 'index.html');
writeFileSync(testHtml, readFileSync(INDEX_HTML, 'utf8').replace(
  'const __modules = Object.create(null);',
  'const __modules = Object.create(null); window.__modules = __modules;'
));

// Serve index.html and FEATURES.md the way GitHub Pages does; the test can
// switch FEATURES.md off to check the offline copy.
let serveFeatures = true;
let APP_URL, server, browser;
before(async () => {
  const html = readFileSync(testHtml);
  server = createServer((req, res) => {
    if (req.url.startsWith('/FEATURES.md')) {
      if (!serveFeatures) { res.writeHead(404); return res.end('not found'); }
      res.writeHead(200, { 'Content-Type': 'text/markdown; charset=utf-8' });
      return res.end(FEATURES);
    }
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(html);
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  APP_URL = `http://127.0.0.1:${server.address().port}/index.html?welcome=0`;
  browser = await chromium.launch();
});
after(async () => {
  await browser?.close();
  await new Promise(resolve => server ? server.close(resolve) : resolve());
});

test('Tools › Read me: renders the feature list, searches, jumps from Contents, works offline', async () => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
  // Never reach the network fallback from a test.
  await context.route('https://raw.githubusercontent.com/**', route => route.abort());
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.goto(APP_URL);
  await page.waitForFunction(() => window.__SQUADBENCH_BOOTED);

  await page.locator('[data-nav-tab="tools"]:visible').first().click();
  await page.locator('#tool-readme').click();
  await page.locator('#readme-doc h1').waitFor();
  assert.match(await page.locator('#modal-title').textContent(), /Read me/);
  assert.match(await page.locator('#readme-doc h1').textContent(), /Squad Bench/);
  assert.ok(await page.locator('#readme-doc .rm-section').count() > 20, 'one section per chapter');
  assert.ok(await page.locator('#readme-doc table').count() >= 1);

  // Search narrows to matching sections and highlights the hits.
  await page.locator('#readme-search').fill('wet-palette');
  await page.waitForFunction(() => document.querySelector('#readme-doc mark.rm-hit'));
  const visible = await page.locator('#readme-doc .rm-section:not([hidden])').count();
  assert.ok(visible >= 1 && visible < 5, `few sections match: ${visible}`);
  assert.match(await page.locator('#readme-count').textContent(), /match/);
  await page.locator('#readme-search').fill('zzzz-not-a-feature');
  await page.waitForFunction(() => /No matches/.test(document.getElementById('readme-count').textContent));
  await page.locator('#readme-search').fill('');
  await page.waitForFunction(() => !document.querySelector('#readme-doc .rm-section[hidden]'));

  // A Contents link scrolls its heading into view inside the sheet.
  await page.locator('#readme-doc a[href="#22-tests--ci"]').click();
  await page.waitForFunction(() => {
    const h = document.getElementById('22-tests--ci');
    const r = h.getBoundingClientRect();
    return r.top >= 0 && r.top < window.innerHeight;
  });

  // Offline: the copy read last time is shown.
  await page.locator('#modal-close').click();
  serveFeatures = false;
  await page.locator('#tool-readme').click();
  await page.locator('#readme-doc h1').waitFor();
  assert.match(await page.locator('.rm-offline').textContent(), /Offline copy/);
  serveFeatures = true;

  assert.deepEqual(errors, []);
  await context.close();
});
