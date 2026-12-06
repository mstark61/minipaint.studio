// End-to-end tests of the Scheme Planner and Blend Ladder in the real app.
// Run: cd tests && npm install && npx playwright install chromium && node --test paint-tools-e2e.test.mjs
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

// Serve a copy that exposes the app's modules on window so the test can read state.
const workDir = mkdtempSync(join(tmpdir(), 'minipaint-tools-'));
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
  await page.waitForFunction(() => window.__MINIPAINT_BOOTED);
  await page.locator('[data-nav-tab="recipes"]:visible').first().click();
  return { page, errors, context };
}

const recipes = page => page.evaluate(() => window.__modules['src/state/store.js'].store.state.recipes);

async function pickFromRack(page, slotSelector, paintId) {
  await page.click(slotSelector);
  await page.waitForSelector('#paint-picker-backdrop');
  await page.click(`[data-pp-pick="${paintId}"]`);
  await page.waitForSelector('#paint-picker-backdrop', { state: 'detached' });
}

test('ladder math: endpoints are pure paints and steps get steadily lighter', async () => {
  const { page, errors, context } = await openRecipes({ width: 1280, height: 900 });
  const out = await page.evaluate(() => {
    const T = window.__modules['src/views/schemeTools.js'];
    const C = window.__modules['src/utils/color.js'];
    const A = { id: 'a', name: 'Dark', hex: '#08085A' };
    const B = { id: 'b', name: 'White', hex: '#FFFFFF' };
    const M = { id: 'm', name: 'Mid', hex: '#4272B8' };
    const two = T.buildBlendLadder([A, B], 5);
    const three = T.buildBlendLadder([A, M, B], 7);
    const L = l => l.map(s => C.hexToLab(s.hex).L);
    return {
      twoLen: two.length, threeLen: three.length,
      twoFirst: two[0].components.length, twoLast: two[4].components.map(c => c.paint.id),
      threeMid: three[3].components.map(c => c.paint.id),
      twoL: L(two), threeL: L(three)
    };
  });
  assert.equal(out.twoLen, 5);
  assert.equal(out.threeLen, 7);
  assert.equal(out.twoFirst, 1, 'first step is the pure dark paint');
  assert.deepEqual(out.twoLast, ['b'], 'last step is the pure light paint');
  assert.deepEqual(out.threeMid, ['m'], 'the middle paint sits in the middle of a 3-paint ladder');
  for (const arr of [out.twoL, out.threeL]) {
    for (let i = 1; i < arr.length; i++) assert.ok(arr[i] > arr[i - 1], `step ${i} is lighter: ${arr.join(', ')}`);
  }
  assert.deepEqual(errors, []);
  await context.close();
});

test('harmonies follow the painter\'s wheel: blue pairs with orange', async () => {
  const { page, context } = await openRecipes({ width: 1280, height: 900 });
  const hue = await page.evaluate(() => {
    const T = window.__modules['src/views/schemeTools.js'];
    const C = window.__modules['src/utils/color.js'];
    const t = T.computeSchemeTargets('#1E4FA0', { harmony: 'complementary' });
    const { a, b } = C.hexToLab(t.accent);
    return ((Math.atan2(b, a) * 180 / Math.PI) + 360) % 360;
  });
  assert.ok(hue > 40 && hue < 85, `accent hue ${hue.toFixed(0)} should be orange`);
  await context.close();
});

test('Blend Ladder on an iPhone-sized screen builds and saves a 5-step recipe', async () => {
  const { page, errors, context } = await openRecipes({ width: 390, height: 844 });
  await page.click('#btn-blend-ladder');
  await page.waitForSelector('#bl-root');
  await pickFromRack(page, '[data-bl-pick="0"]', 'pnt_10'); // Dark Prussian Blue
  await page.click('[data-bl-suggest="2"]');                 // ✨ Suggest a highlight
  assert.ok(await page.locator('[data-bl-pick="2"] .swatch-dot').count(), 'a highlight paint was suggested');
  assert.equal(await page.locator('.bl-strip-cell').count(), 5);
  await page.click('[data-bl-count="7"]');
  assert.equal(await page.locator('.bl-strip-cell').count(), 7);
  await page.click('[data-bl-count="5"]');
  const bodyWidth = await page.locator('#bl-root').evaluate(e => e.scrollWidth <= e.clientWidth + 1);
  assert.ok(bodyWidth, 'nothing overflows sideways on a phone');
  if (SHOTS) await page.screenshot({ path: join(SHOTS, 'blend-ladder-phone.png') });

  const before = (await recipes(page)).length;
  await page.click('#bl-save');
  await page.waitForSelector('#bl-root', { state: 'detached' });
  const after = await recipes(page);
  assert.equal(after.length, before + 1);
  const rec = after[after.length - 1];
  assert.match(rec.name, /^Blend: Dark Prussian Blue → /);
  assert.equal(rec.sections[0].steps.length, 5);
  assert.equal(rec.sections[0].steps[0].components[0].paintId, 'pnt_10');
  assert.ok(rec.sections[0].steps.some(s => s.components.length === 2), 'middle steps are mixes');
  assert.deepEqual(errors, []);
  await context.close();
});

test('Blend Ladder can add the ladder to an existing recipe', async () => {
  const { page, errors, context } = await openRecipes({ width: 1280, height: 900 });
  await page.click('#btn-blend-ladder');
  await pickFromRack(page, '[data-bl-pick="0"]', 'pnt_10');
  await pickFromRack(page, '[data-bl-pick="2"]', 'pnt_8');
  await page.click('[data-bl-dest="add"]');
  const targetId = await page.locator('#bl-target').inputValue();
  const sectionsBefore = (await recipes(page)).find(r => r.id === targetId).sections.length;
  await page.fill('#bl-part', 'Armor highlight ladder');
  await page.click('#bl-save');
  await page.waitForSelector('#bl-root', { state: 'detached' });
  const target = (await recipes(page)).find(r => r.id === targetId);
  assert.equal(target.sections.length, sectionsBefore + 1);
  assert.equal(target.sections.at(-1).partName, 'Armor highlight ladder');
  assert.deepEqual(errors, []);
  await context.close();
});

for (const vp of [{ width: 390, height: 844, tag: 'phone' }, { width: 1280, height: 900, tag: 'desktop' }]) {
  test(`Scheme Planner (${vp.tag}): switch schemes, repaint a part, save a recipe`, async () => {
    const { page, errors, context } = await openRecipes(vp);
    await page.click('#btn-scheme-planner');
    await page.waitForSelector('#sp-root');
    assert.equal(await page.locator('[data-sp-harm]').count(), 5);
    const noOverflow = await page.locator('#sp-root').evaluate(e => e.scrollWidth <= e.clientWidth + 1);
    assert.ok(noOverflow, 'nothing overflows sideways');

    // Start from a paint in the rack
    await pickFromRack(page, '#sp-from-rack', 'pnt_2'); // Mephiston Red
    assert.match(await page.locator('.sp-maincolor').textContent(), /Mephiston Red/);

    await page.click('[data-sp-harm="triadic"]');
    assert.equal(await page.locator('[data-sp-harm="triadic"]').getAttribute('aria-selected'), 'true');
    await page.click('[data-sp-mood="grimdark"]');
    await page.click('[data-sp-metal="silver"]');

    // Repaint the cloak with the accent colour
    await page.click('[data-sp-brush="accent"]');
    await page.locator('[data-sp-region="cloak"]').dispatchEvent('click');
    const accentFill = await page.locator('[data-sp-brush="accent"] .sp-role-sw').nth(1).evaluate(e => getComputedStyle(e).backgroundColor);
    const cloakFill = await page.locator('[data-sp-region="cloak"]').getAttribute('fill');
    const toRgb = h => `rgb(${parseInt(h.slice(1, 3), 16)}, ${parseInt(h.slice(3, 5), 16)}, ${parseInt(h.slice(5, 7), 16)})`;
    assert.equal(toRgb(cloakFill), accentFill, 'the cloak now uses the accent color');
    if (SHOTS) await page.screenshot({ path: join(SHOTS, `scheme-planner-${vp.tag}.png`) });

    const before = (await recipes(page)).length;
    await page.click('#sp-save');
    await page.waitForSelector('#sp-root', { state: 'detached' });
    const all = await recipes(page);
    assert.equal(all.length, before + 1);
    const rec = all.at(-1);
    assert.match(rec.name, /Mephiston Red · Triadic scheme/);
    assert.equal(rec.source.type, 'scheme');
    assert.equal(rec.source.regions.cloak, 'accent');
    const armor = rec.sections.find(s => s.partName === 'Armor');
    assert.ok(armor, 'has an Armor part');
    assert.equal(armor.steps[0].components[0].paintId, 'pnt_2', 'the chosen main paint is the armor basecoat');
    assert.ok(armor.steps.length >= 3, 'basecoat, shade and highlight');
    assert.ok(rec.sections.some(s => s.partName === 'Metal trim'));
    assert.deepEqual(errors, []);
    await context.close();
  });
}
