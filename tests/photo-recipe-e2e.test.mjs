// End-to-end test of Recipe from Photo and Convert to My Paints in the real app.
// Run: cd tests && npm install && npx playwright install chromium && npm run test:photo-e2e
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

// The app keeps its modules inside a closure. For the test we serve a copy
// that also exposes them on window, so the test can seed paints and inspect state.
const workDir = mkdtempSync(join(tmpdir(), 'minipaint-photo-'));
const testHtml = join(workDir, 'index.html');
writeFileSync(testHtml, readFileSync(INDEX_HTML, 'utf8').replace(
  'const __modules = Object.create(null);',
  'const __modules = Object.create(null); window.__modules = __modules;'
));
const APP_URL = pathToFileURL(testHtml).href;
const PHOTO = join(workDir, 'mini.png');

let browser;
before(async () => { browser = await chromium.launch(); });
after(async () => { await browser?.close(); });

const OWNED = ['Mephiston Red', 'Evil Sunz Scarlet', 'Wild Rider Red', 'Khorne Red', 'Abaddon Black', 'Corax White',
  'Macragge Blue', 'Retributor Armour', 'Agrax Earthshade', 'Nuln Oil', 'Leadbelcher', 'Rakarth Flesh', 'Wraithbone',
  'Averland Sunset', 'Caliban Green', 'Mournfang Brown', 'Carroburg Crimson'];

async function openApp(viewport = { width: 1280, height: 900 }) {
  const context = await browser.newContext({ viewport });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.goto(APP_URL);
  await page.waitForFunction(() => window.__MINIPAINT_BOOTED);
  await page.evaluate(owned => {
    const { store } = window.__modules['src/state/store.js'];
    const { MASTER_PAINTS } = window.__modules['src/data/masterPaints.js'];
    owned.forEach((n, i) => {
      const mp = MASTER_PAINTS.find(m => m.brand === 'Citadel / Warhammer' && m.name === n);
      if (!mp) return;
      const ex = store.state.paints.find(p => p.brand === mp.brand && p.name === mp.name);
      if (ex) ex.stock = 'in_stock';
      else store.state.paints.push({ id: `pnt_test_${i}`, brand: mp.brand, name: mp.name, productNumber: mp.productNumber, setName: mp.setName, paintType: mp.paintType, hex: mp.hex, stock: 'in_stock' });
    });
    store.notify();
  }, OWNED);
  // Synthetic "miniature": warm background, shaded red armour, gold trim with a specular dot
  const b64 = await page.evaluate(() => {
    const c = document.createElement('canvas'); c.width = 600; c.height = 450;
    const ctx = c.getContext('2d');
    ctx.fillStyle = 'rgb(150,135,110)'; ctx.fillRect(0, 0, 600, 450);
    let g = ctx.createLinearGradient(0, 100, 0, 350); g.addColorStop(0, '#E8483A'); g.addColorStop(0.5, '#A8231C'); g.addColorStop(1, '#4A0E0A');
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(180, 225, 125, 0, 7); ctx.fill();
    g = ctx.createLinearGradient(0, 120, 0, 330); g.addColorStop(0, '#F5D27A'); g.addColorStop(0.5, '#B8862E'); g.addColorStop(1, '#4E3510');
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(440, 225, 105, 0, 7); ctx.fill();
    ctx.fillStyle = '#FFFFFF'; ctx.beginPath(); ctx.arc(410, 180, 9, 0, 7); ctx.fill();
    return c.toDataURL('image/png').split(',')[1];
  });
  writeFileSync(PHOTO, Buffer.from(b64, 'base64'));
  return { context, page, errors };
}

async function tapCanvas(page, fx, fy) {
  const box = await page.locator('#pw-canvas').boundingBox();
  await page.mouse.click(box.x + box.width * fx, box.y + box.height * fy);
}

function getRecipe(page, name) {
  return page.evaluate(n => {
    const { store } = window.__modules['src/state/store.js'];
    const r = store.state.recipes.find(x => x.name === n);
    if (!r) return null;
    return {
      id: r.id,
      source: r.source ? { ...r.source, thumb: (r.source.thumb || '').slice(0, 23) } : null,
      thumbBytes: (r.source?.thumb || '').length,
      sections: r.sections.map(s => ({
        partName: s.partName,
        steps: s.steps.map(st => ({ technique: st.technique, paints: st.components.map(c => store.getPaint(c.paintId)) }))
      }))
    };
  }, name);
}

test('Recipe from Photo: white balance, two parts, detailed mode, saved with a thumbnail', async () => {
  const { context, page, errors } = await openApp();
  await page.click('[data-nav-tab="recipes"]');
  await page.click('#btn-photo-recipe');
  await page.setInputFiles('#pw-file', PHOTO);
  await page.waitForSelector('#pw-canvas');

  await page.click('[data-pw-tool="wb"]');
  await tapCanvas(page, 0.03, 0.05);
  await tapCanvas(page, 0.30, 0.5);
  await tapCanvas(page, 0.733, 0.6);
  // Layout B: one chip per part in the bottom sheet, the newest part is open
  assert.equal(await page.locator('[data-pw-active]').count(), 2);
  assert.equal(await page.locator('[data-pw-name]').count(), 1, 'only the open part is shown');
  assert.equal(await page.locator('[data-pw-pick]').count(), 3, 'shadow, midtone, highlight');

  // Red part: midtone should match a red paint from the rack
  await page.locator('[data-pw-active]').first().click();
  const firstRow = await page.locator('[data-pw-pick]').first().innerText();
  if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT });
  assert.match(firstRow, /Red|Scarlet/);

  // Settings stay tucked away behind one pill
  assert.equal(await page.locator('input[name="pw-detail"]').count(), 0);
  await page.click('#pw-settings-toggle');
  assert.ok(await page.locator('[data-pw-chip]').count() >= 3, 'main color chips shown');
  await page.check('input[name="pw-detail"][value="detailed"]');
  assert.equal(await page.locator('[data-pw-pick]').count(), 4, '4 detailed steps for the open part');
  await page.locator('[data-pw-name]').fill('Armor');
  await page.fill('#pw-rname', 'E2E photo recipe');
  await page.click('#pw-save');
  await page.waitForSelector('#modal-root.hidden', { state: 'attached' });

  const r = await getRecipe(page, 'E2E photo recipe');
  assert.ok(r, 'recipe saved');
  assert.equal(r.sections.length, 2);
  assert.equal(r.sections[0].partName, 'Armor');
  assert.deepEqual(r.sections[0].steps.map(s => s.technique).slice(0, 1), ['Basecoat']);
  assert.equal(r.source.type, 'photo');
  assert.equal(r.source.thumb, 'data:image/jpeg;base64,');
  assert.ok(r.thumbBytes > 1000 && r.thumbBytes < 60000, `thumbnail size ${r.thumbBytes}`);
  // Steps in a part don't repeat a paint when the photo tones differ
  const ids = r.sections[0].steps.map(s => s.paints.map(p => p?.id).join('+'));
  assert.ok(new Set(ids).size >= 3, `armor steps too repetitive: ${ids}`);
  // Every paint used is one the rack really has
  for (const sec of r.sections) for (const st of sec.steps) for (const p of st.paints) assert.ok(p, 'paint exists in rack');

  // The editor shows it, with the source thumbnail, and it survives a reload
  assert.equal(await page.locator('.recipe-list-card.active h3').innerText(), 'E2E photo recipe');
  assert.ok(await page.locator('img[alt="Source photo with parts outlined"]').count());
  await page.reload();
  await page.waitForFunction(() => window.__MINIPAINT_BOOTED);
  const again = await getRecipe(page, 'E2E photo recipe');
  assert.equal(again.thumbBytes, r.thumbBytes, 'thumbnail persisted');
  assert.deepEqual(errors, []);
  await context.close();
});

test('Convert to My Paints: preset uses owned paints, brand + slider change results, buy goes to shopping list only on tap', async () => {
  const { context, page, errors } = await openApp();
  await page.click('[data-nav-tab="recipes"]');
  await page.click('#btn-preset-recipes');
  await page.click('[data-convert-preset="pre_blood_angels"]');
  await page.waitForSelector('#cv-root');
  const text = await page.locator('#cv-root').innerText();
  assert.match(text, /Owned/);
  const extrasBefore = await page.evaluate(() => (window.__modules['src/state/store.js'].store.state.shoppingExtras || []).length);

  // Strict slider -> more steps need a buy
  const buyCount = () => page.locator('#cv-root').innerText().then(t => Number((t.match(/(\d+) need a buy/) || [])[1]));
  const looseBuys = await buyCount();
  await page.locator('#cv-thr').evaluate(el => { el.value = '2.5'; el.dispatchEvent(new Event('change')); });
  const strictBuys = await buyCount();
  assert.ok(strictBuys >= looseBuys, `strict ${strictBuys} vs loose ${looseBuys}`);

  // Nothing was added to the shopping list just by converting
  assert.equal(await page.evaluate(() => (window.__modules['src/state/store.js'].store.state.shoppingExtras || []).length), extrasBefore);
  const buyBtn = page.locator('[data-cv-buy]:not([disabled])').first();
  if (await buyBtn.count()) {
    await buyBtn.click();
    assert.equal(await page.evaluate(() => (window.__modules['src/state/store.js'].store.state.shoppingExtras || []).length), extrasBefore + 1);
  }
  await page.fill('#cv-name', 'E2E converted');
  await page.click('#cv-save');
  await page.waitForSelector('#modal-root.hidden', { state: 'attached' });
  const r = await getRecipe(page, 'E2E converted');
  assert.ok(r);
  assert.equal(r.source.type, 'converted');
  assert.equal(r.source.fromPresetId, 'pre_blood_angels');
  // Washes stay washes, metallics stay metallics: every converted paint has the same type family as the preset's paint
  const familyMismatches = await page.evaluate(id => {
    const { store } = window.__modules['src/state/store.js'];
    const { MASTER_PAINTS } = window.__modules['src/data/masterPaints.js'];
    const { PRESET_RECIPES } = window.__modules['src/data/presetRecipes.js'];
    const { typeFamily } = window.__modules['src/state/recipeTools.js'];
    const pr = PRESET_RECIPES.find(x => x.presetId === 'pre_blood_angels');
    const r = store.state.recipes.find(x => x.id === id);
    const bad = [];
    pr.sections.forEach((sec, s) => sec.steps.forEach((st, i) => {
      if (st.paints.length !== 1) return;
      const orig = MASTER_PAINTS.find(m => m.brand === st.paints[0].brand && m.name === st.paints[0].name);
      const used = r.sections[s].steps[i].components.map(c => store.getPaint(c.paintId));
      used.forEach(p => { if (orig && p && typeFamily(p.paintType) !== typeFamily(orig.paintType)) bad.push(`${orig.name} -> ${p.name}`); });
    }));
    return bad;
  }, r.id);
  assert.deepEqual(familyMismatches, []);

  // Convert a saved recipe from the editor, replace in place
  await page.click('[data-convert-recipe]');
  await page.waitForSelector('#cv-root');
  await page.check('input[name="cv-mode"][value="replace"]');
  await page.click('#cv-save');
  await page.waitForSelector('#modal-root.hidden', { state: 'attached' });
  assert.deepEqual(errors, []);
  await context.close();
});

test('Preset loading still works after the refactor', async () => {
  const { context, page, errors } = await openApp();
  await page.click('[data-nav-tab="recipes"]');
  const before = await page.evaluate(() => window.__modules['src/state/store.js'].store.state.recipes.length);
  await page.click('#btn-preset-recipes');
  await page.click('[data-load-preset="pre_black_templars"]');
  await page.waitForSelector('#modal-root.hidden', { state: 'attached' });
  const after = await page.evaluate(() => {
    const { store } = window.__modules['src/state/store.js'];
    const r = store.state.recipes[store.state.recipes.length - 1];
    return { n: store.state.recipes.length, name: r.name, steps: r.sections.map(s => s.steps.length), allResolved: r.sections.every(s => s.steps.every(st => st.components.every(c => store.getPaint(c.paintId)))) };
  });
  assert.equal(after.n, before + 1);
  assert.equal(after.name, 'Black Templars Cold Grimdark Armor');
  assert.deepEqual(after.steps, [4, 3]);
  assert.ok(after.allResolved);
  assert.deepEqual(errors, []);
  await context.close();
});

test('Photo Studio opens the wizard on a job photo and applies the recipe to the job', async () => {
  const { context, page, errors } = await openApp();
  const jobId = await page.evaluate(async () => {
    const { store } = window.__modules['src/state/store.js'];
    const job = store.state.jobs[0];
    const c = document.createElement('canvas'); c.width = 200; c.height = 150;
    const ctx = c.getContext('2d'); ctx.fillStyle = '#777'; ctx.fillRect(0, 0, 200, 150);
    ctx.fillStyle = '#A8231C'; ctx.beginPath(); ctx.arc(100, 75, 50, 0, 7); ctx.fill();
    job.photos = job.photos || [];
    job.photos.push({ id: 'ph_test', dataUrl: c.toDataURL('image/jpeg', 0.9), pins: [], createdAt: Date.now() });
    await store.persist();
    window.__modules['src/views/catalogView.js'].openPhotoStudioModal(job.id, 'ph_test');
    return job.id;
  });
  await page.click('#st-photo-recipe');
  await page.waitForSelector('#pw-canvas');
  await tapCanvas(page, 0.5, 0.5);
  await page.click('#pw-save');
  await page.waitForSelector('#modal-root.hidden', { state: 'attached' });
  const applied = await page.evaluate(id => {
    const { store } = window.__modules['src/state/store.js'];
    const job = store.state.jobs.find(j => j.id === id);
    const r = store.state.recipes[store.state.recipes.length - 1];
    return { applied: (job.appliedRecipeIds || []).includes(r.id), name: r.name };
  }, jobId);
  assert.ok(applied.applied, 'recipe applied to the job');
  assert.match(applied.name, /from photo/);
  assert.deepEqual(errors, []);
  await context.close();
});

test('Phone: a screenshot is trimmed to the photo, and the part tools work in the bottom sheet', async () => {
  const { context, page, errors } = await openApp({ width: 390, height: 844 });
  // Tall "screenshot": black app bars with caption text, the photo in the middle
  const shot = join(workDir, 'shot.png');
  const b64 = await page.evaluate(() => {
    const c = document.createElement('canvas'); c.width = 390; c.height = 844;
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#000'; ctx.fillRect(0, 0, 390, 844);
    ctx.fillStyle = '#fff'; ctx.font = '16px sans-serif'; ctx.fillText('10:59', 20, 24); ctx.fillText('a caption under the photo', 16, 640);
    ctx.fillStyle = 'rgb(150,135,110)'; ctx.fillRect(0, 200, 390, 390);
    // Two red plates split by a dark recess, and a gold disc
    let g = ctx.createLinearGradient(0, 260, 0, 520); g.addColorStop(0, '#E8483A'); g.addColorStop(1, '#6A160F');
    ctx.fillStyle = g; ctx.fillRect(40, 260, 150, 110); ctx.fillRect(40, 380, 150, 140);
    ctx.fillStyle = '#1a1a1a'; ctx.fillRect(40, 370, 150, 10);
    g = ctx.createLinearGradient(0, 280, 0, 500); g.addColorStop(0, '#F5D27A'); g.addColorStop(1, '#4E3510');
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(290, 395, 70, 0, 7); ctx.fill();
    return c.toDataURL('image/png').split(',')[1];
  });
  writeFileSync(shot, Buffer.from(b64, 'base64'));
  await page.locator('[data-nav-tab="recipes"]:visible').first().click();
  await page.click('#btn-photo-recipe');
  await page.setInputFiles('#pw-file', shot);
  await page.waitForSelector('#pw-canvas');
  const dims = await page.evaluate(() => { const c = document.getElementById('pw-canvas'); return { w: c.width, h: c.height }; });
  assert.ok(Math.abs(dims.w / dims.h - 1) < 0.08, `cropped to the square photo, got ${dims.w}x${dims.h}`);

  // Tap the upper red plate: with Same color elsewhere the lower plate joins too
  const area = () => page.evaluate(() => {
    const c = document.getElementById('pw-canvas');
    return [...document.querySelectorAll('[data-pw-active]')].length;
  });
  await tapCanvas(page, 0.30, 0.25);
  assert.equal(await area(), 1);
  const lowerIn = () => page.evaluate(() => window.__pwDebug?.inActive(0.30, 0.50));
  const hasDebug = await page.evaluate(() => !!window.__pwDebug);
  if (hasDebug) assert.equal(await lowerIn(), true, 'lower plate picked up');
  await page.uncheck('[data-pw-similar]');
  if (hasDebug) assert.equal(await lowerIn(), false, 'only the tapped plate without it');
  // Add area brings it back, Undo removes it again
  await page.click('[data-pw-tool="add"]');
  await tapCanvas(page, 0.30, 0.65);
  if (hasDebug) assert.equal(await lowerIn(), true, 'Add area joins the lower plate');
  await page.click('#pw-undo');
  if (hasDebug) assert.equal(await lowerIn(), false, 'Undo takes it back out');
  // A second part, then save
  await page.click('[data-pw-tool="part"]');
  await tapCanvas(page, 0.74, 0.5);
  assert.equal(await area(), 2);
  if (process.env.SHOT_PHONE) await page.screenshot({ path: process.env.SHOT_PHONE, fullPage: false });
  await page.fill('#pw-rname', 'Phone photo recipe');
  await page.click('#pw-save');
  await page.waitForSelector('#modal-root.hidden', { state: 'attached' });
  const r = await getRecipe(page, 'Phone photo recipe');
  assert.equal(r.sections.length, 2);
  assert.deepEqual(errors, []);
  await context.close();
});

test('Layouts A (step by step) and C (one page) can be picked in settings and both save a recipe', async () => {
  const { context, page, errors } = await openApp({ width: 390, height: 844 });
  const open = async () => {
    await page.locator('[data-nav-tab="recipes"]:visible').first().click();
    await page.click('#btn-photo-recipe');
    await page.setInputFiles('#pw-file', PHOTO);
    await page.waitForSelector('#pw-canvas');
  };
  const pickLayout = async id => {
    await page.click('#pw-settings-toggle');
    await page.click(`.pw-seg label:has(input[value="${id}"])`);
  };

  // A: Parts -> Paints -> Save
  await open();
  await pickLayout('A');
  assert.equal(await page.locator('.pw-stepper').count(), 1);
  await tapCanvas(page, 0.30, 0.5);
  await tapCanvas(page, 0.733, 0.6);
  assert.equal(await page.locator('[data-pw-active]').count(), 2);
  assert.equal(await page.locator('[data-pw-pick]').count(), 0, 'paints wait for the next step');
  if (process.env.SHOT_A) await page.screenshot({ path: process.env.SHOT_A + '-2.png' });
  await page.click('button[data-pw-astep="3"].btn');
  assert.equal(await page.locator('[data-pw-pick]').count(), 3);
  if (process.env.SHOT_A) await page.screenshot({ path: process.env.SHOT_A + '-3.png' });
  await page.click('button[data-pw-astep="4"].btn');
  if (process.env.SHOT_A) await page.screenshot({ path: process.env.SHOT_A + '-4.png' });
  await page.fill('#pw-rname', 'Layout A recipe');
  await page.click('#pw-save');
  await page.waitForSelector('#modal-root.hidden', { state: 'attached' });
  assert.equal((await getRecipe(page, 'Layout A recipe')).sections.length, 2);

  // The choice is remembered on this device; switch to C
  await open();
  assert.equal(await page.locator('.pw-stepper').count(), 1, 'A remembered');
  await pickLayout('C');
  await tapCanvas(page, 0.30, 0.5);
  await tapCanvas(page, 0.733, 0.6);
  assert.equal(await page.locator('.pw-card-open').count(), 1, 'newest part open');
  assert.equal(await page.locator('.pw-card-row[data-pw-active]').count(), 1, 'other part collapsed');
  await page.click('.pw-card-row[data-pw-active]');
  assert.match(await page.locator('.pw-card-open [data-pw-pick]').first().innerText(), /Red|Scarlet/);
  if (process.env.SHOT_C) await page.screenshot({ path: process.env.SHOT_C, fullPage: true });
  await page.fill('#pw-rname', 'Layout C recipe');
  await page.click('#pw-save');
  await page.waitForSelector('#modal-root.hidden', { state: 'attached' });
  assert.equal((await getRecipe(page, 'Layout C recipe')).sections.length, 2);
  assert.deepEqual(errors, []);
  await context.close();
});
