// End-to-end tests of the Mix Finder (target color -> owned paint mixes) in the real app.
// Run: cd tests && npm install && npx playwright install chromium && node --test mix-finder-e2e.test.mjs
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

const workDir = mkdtempSync(join(tmpdir(), 'squadbench-mix-'));
const testHtml = join(workDir, 'index.html');
writeFileSync(testHtml, readFileSync(INDEX_HTML, 'utf8').replace(
  'const __modules = Object.create(null);',
  'const __modules = Object.create(null); window.__modules = __modules;'
));
const APP_URL = pathToFileURL(testHtml).href;
const SHOTS = process.env.SHOTS_DIR || '';

let browser;
before(async () => { browser = await chromium.launch(); });
after(async () => { await browser?.close(); });

async function openRecipes(viewport) {
  const context = await browser.newContext({ viewport, hasTouch: viewport.width < 600, isMobile: viewport.width < 600 });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.goto(APP_URL);
  await page.waitForFunction(() => window.__SQUADBENCH_BOOTED);
  await page.locator('[data-nav-tab="recipes"]:visible').first().click();
  return { page, errors, context };
}

const recipes = page => page.evaluate(() => window.__modules['src/state/store.js'].store.state.recipes);

test('pigment model: pure paints round-trip, blue + yellow makes green, black + white makes grey', async () => {
  const { page, errors, context } = await openRecipes({ width: 1280, height: 900 });
  const out = await page.evaluate(() => {
    const P = window.__modules['src/utils/pigmentMix.js'];
    const C = window.__modules['src/utils/color.js'];
    const lch = hex => { const l = C.hexToLab(hex); return { L: l.L, C: Math.hypot(l.a, l.b), h: (Math.atan2(l.b, l.a) * 180 / Math.PI + 360) % 360 }; };
    return {
      pure: ['#0D407F', '#991115', '#FBB81C', '#FFFFFF', '#181818'].map(h => [h, P.mixPigments([{ hex: h, parts: 1 }, { hex: h, parts: 2 }])]),
      green: lch(P.mixPigments([{ hex: '#0D407F', parts: 1 }, { hex: '#FBB81C', parts: 2 }])),
      grey: lch(P.mixPigments([{ hex: '#181818', parts: 1 }, { hex: '#FFFFFF', parts: 1 }])),
      greyLight: lch(P.mixPigments([{ hex: '#181818', parts: 1 }, { hex: '#FFFFFF', parts: 3 }])),
      pink: lch(P.mixPigments([{ hex: '#991115', parts: 1 }, { hex: '#FFFFFF', parts: 1 }]))
    };
  });
  for (const [h, mixed] of out.pure) assert.ok(C2(h, mixed), `${h} mixed with itself stays ${h}, got ${mixed}`);
  assert.ok(out.green.h > 105 && out.green.h < 165 && out.green.C > 25, `blue + yellow is a real green: ${JSON.stringify(out.green)}`);
  assert.ok(out.grey.C < 3 && out.grey.L > 28 && out.grey.L < 50, `1:1 black/white is a darkish grey: ${JSON.stringify(out.grey)}`);
  assert.ok(out.greyLight.L > out.grey.L + 8, 'more white makes it lighter');
  assert.ok(out.pink.L > 45 && (out.pink.h < 40 || out.pink.h > 340), `red + white is a lighter red/pink: ${JSON.stringify(out.pink)}`);
  assert.deepEqual(errors, []);
  await context.close();
});

function C2(a, b) {
  const p = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
  return p(a).every((v, i) => Math.abs(v - p(b)[i]) <= 1);
}

test('search finds a known mix again, respects max paints, and stays fast', async () => {
  const { page, errors, context } = await openRecipes({ width: 1280, height: 900 });
  const out = await page.evaluate(() => {
    const P = window.__modules['src/utils/pigmentMix.js'];
    const paints = [
      ['a', '#0D407F'], ['b', '#991115'], ['c', '#FBB81C'], ['d', '#3D4B4E'], ['e', '#640909'], ['f', '#FFFFFF'],
      ['g', '#181818'], ['h', '#08085A'], ['i', '#4272B8'], ['j', '#434F38'], ['k', '#C47652'], ['l', '#A29E91'],
      ['m', '#3F8F39'], ['n', '#47125A'], ['o', '#2C9BCC'], ['p', '#D6A875'], ['q', '#BE0B0C'], ['r', '#00506F'],
      ['s', '#F36D2C'], ['t', '#64C02D'], ['u', '#5A3F23'], ['v', '#70756E'], ['w', '#FFDA00'], ['x', '#3D3354'],
      ['y', '#AC8F64'], ['z', '#90A8A8']
    ].map(([id, hex]) => ({ id, name: id.toUpperCase(), brand: 'Test', hex }));
    const target = P.mixPigments([{ hex: '#991115', parts: 2 }, { hex: '#FFDA00', parts: 1 }]);
    const t0 = performance.now();
    const r = P.findMixRecipes(target, paints, { maxPaints: 4, maxParts: 12 });
    const ms = performance.now() - t0;
    const two = P.findMixRecipes('#7A9A3A', paints, { maxPaints: 2, maxParts: 6 });
    return {
      ms, top: r.recipes[0], count: r.recipes.length,
      maxK: Math.max(...two.recipes.map(x => x.components.length)),
      maxTotal: Math.max(...two.recipes.map(x => x.totalParts)),
      sorted: r.recipes.every(x => x.components.length >= 2)
    };
  });
  assert.ok(out.count >= 3, 'several candidate mixes');
  assert.ok(out.top.deltaE <= 1.5, `top result essentially hits a reachable target (ΔE ${out.top.deltaE})`);
  assert.equal(out.maxK, 2, 'max paints is respected');
  assert.ok(out.maxTotal <= 6, 'simple ratios stay small');
  assert.ok(out.sorted, 'results are mixes of 2+ paints');
  assert.ok(out.ms < 1500, `search is fast (${out.ms.toFixed(0)} ms)`);
  assert.deepEqual(errors, []);
  await context.close();
});

test('Mix Finder on an iPhone-sized screen: hex target, paint search, save as recipe', async () => {
  const { page, errors, context } = await openRecipes({ width: 390, height: 844 });
  await page.locator('[data-nav-tab="tools"]:visible').first().click();
  await page.click('#tool-mix-finder');
  await page.waitForSelector('#mf-root');
  await page.fill('#mf-hex', '#5E8A9C');
  await page.waitForFunction(() => document.querySelectorAll('.mf-card').length >= 2);
  const cards = await page.locator('.mf-card').count();
  assert.ok(cards >= 2 && cards <= 5, `shows a short list of mixes (${cards})`);
  const ratio = await page.locator('.mf-card .mf-ratio').first().textContent();
  assert.match(ratio, /^\d+( : \d+){1,4}$/, `ratio label like 3 : 1 (${ratio})`);
  const fits = await page.locator('#mf-root').evaluate(e => e.scrollWidth <= e.clientWidth + 1);
  assert.ok(fits, 'nothing overflows sideways on a phone');
  if (SHOTS) await page.screenshot({ path: join(SHOTS, 'mix-finder-phone.png') });

  // Target from a catalog paint the user doesn't own
  await page.click('[data-mf-source="paint"]');
  await page.fill('#mf-paint-q', 'kantor blue');
  await page.locator('[data-mf-hit]').first().click();
  assert.match(await page.locator('#mf-target-label').textContent(), /Kantor Blue/);
  const hex = await page.locator('#mf-hex').inputValue();
  assert.match(hex, /^#[0-9A-F]{6}$/);
  await page.waitForFunction(() => document.querySelectorAll('.mf-card').length >= 1);

  const before = (await recipes(page)).length;
  await page.click('[data-mf-save="0"]');
  await page.click('#mf-save-go');
  await page.waitForSelector('#mf-root', { state: 'detached' });
  const after = await recipes(page);
  assert.equal(after.length, before + 1);
  const rec = after.at(-1);
  assert.match(rec.name, /^Mix: Kantor Blue/);
  const step = rec.sections[0].steps[0];
  assert.ok(step.components.length >= 2, 'saved step is a mix');
  assert.ok(step.components.every(c => c.parts >= 1 && c.paintId));
  assert.equal(rec.source.type, 'mix');
  assert.deepEqual(errors, []);
  await context.close();
});

test('Mix Finder samples a target color from a photo', async () => {
  const { page, errors, context } = await openRecipes({ width: 1280, height: 900 });
  const b64 = await page.evaluate(() => {
    const c = document.createElement('canvas'); c.width = 200; c.height = 100;
    const x = c.getContext('2d');
    x.fillStyle = '#B03A2E'; x.fillRect(0, 0, 100, 100);
    x.fillStyle = '#2E6FB0'; x.fillRect(100, 0, 100, 100);
    return c.toDataURL('image/png').split(',')[1];
  });
  await page.locator('[data-nav-tab="tools"]:visible').first().click();
  await page.click('#tool-mix-finder');
  await page.waitForSelector('#mf-root');
  await page.locator('[data-mf-source="photo"]').click();
  await page.setInputFiles('#mf-photo-in', { name: 'mini.png', mimeType: 'image/png', buffer: Buffer.from(b64, 'base64') });
  await page.waitForSelector('#mf-photo');
  await page.waitForFunction(() => document.querySelector('#mf-photo').complete);
  const box = await page.locator('#mf-photo').boundingBox();
  // object-fit: contain may letterbox, so click the middle of the right half of the image's own area
  const geo = await page.locator('#mf-photo').evaluate(img => ({ nw: img.naturalWidth, nh: img.naturalHeight }));
  assert.ok(geo.nw === 200);
  await page.mouse.click(box.x + box.width * 0.75, box.y + box.height * 0.5);
  const hex = await page.locator('#mf-hex').inputValue();
  assert.equal(await page.locator('#mf-target-label').textContent(), 'Sampled from your photo');
  assert.ok(C2(hex, '#2E6FB0'), `sampled the blue half of the photo (${hex})`);
  assert.deepEqual(errors, []);
  await context.close();
});
