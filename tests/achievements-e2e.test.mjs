// End-to-end tests of Achievements in the real app: retroactive unlocks,
// live unlock toasts, the Achievements screen, persistence and sync merges.
// Run: cd tests && npm install && npx playwright install chromium && node --test achievements-e2e.test.mjs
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

// Same app, with the module table exposed so the test can drive the store.
const dir = mkdtempSync(join(tmpdir(), 'minipaint-ach-'));
const testHtml = join(dir, 'index.html');
writeFileSync(testHtml, readFileSync(INDEX_HTML, 'utf8').replace(
  'const __modules = Object.create(null);',
  'const __modules = Object.create(null); window.__modules = __modules;'
));
const APP_URL = pathToFileURL(testHtml).href;

let browser;
before(async () => { browser = await chromium.launch(); });
after(async () => { await browser?.close(); });

async function boot(context) {
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.goto(APP_URL);
  await page.waitForFunction(() => window.__MINIPAINT_BOOTED);
  return { page, errors };
}

test('past work unlocks quietly, new work toasts, and unlocks persist', async () => {
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const { page, errors } = await boot(context);

  // Seed data has a finished Dreadnought: earned retroactively with one summary toast
  await page.waitForSelector('[data-ach-toast]:has-text("unlocked")');
  const first = await page.evaluate(() => window.__modules['src/state/store.js'].store.state.achievements);
  const ids = first.map(a => a.id);
  assert.ok(ids.includes('paint_1'), 'Fresh Paint earned from the finished seed job');
  assert.ok(ids.includes('job_single'), 'Hero of the Hour earned from the seed single-model job');
  assert.ok(first.every(a => a.retro), 'all marked as earned from past work');
  assert.ok(!ids.includes('job_unit'), 'no squad finished yet');
  const total = await page.evaluate(() => window.__modules['src/views/achievementsView.js'].ACHIEVEMENTS.length);
  assert.ok(total >= 36, `${total} achievements defined`);
  assert.equal(await page.textContent('[data-ach-count]'), `${first.length}/${total}`);

  // Finish the Intercessor squad: Full Squad unlocks live with its own toast
  await page.evaluate(async () => {
    const { store } = window.__modules['src/state/store.js'];
    store.state.jobs.find(j => j.id === 'job_1').status = 'done';
    await store.persist();
    store.notify();
  });
  await page.waitForSelector('[data-ach-toast]:has-text("Full Squad")');
  const rec = await page.evaluate(() => window.__modules['src/state/store.js'].store.state.achievements.find(a => a.id === 'job_unit'));
  assert.ok(rec && !rec.retro && rec.unlockedAt > 0);

  // The Achievements screen lists everything, with filters
  await page.click('#btn-achievements');
  await page.waitForSelector('#modal-body [data-achievements]');
  assert.equal(await page.locator('#modal-body [data-ach-cat] .ach-card').count(), total);
  const unlockedNow = await page.evaluate(() => window.__modules['src/state/store.js'].store.state.achievements.length);
  await page.click('[data-ach-filter="unlocked"]');
  assert.equal(await page.locator('#modal-body [data-ach-cat] .ach-card').count(), unlockedNow);
  assert.equal(await page.locator('#modal-body [data-ach-cat] .ach-card.locked').count(), 0);
  await page.click('[data-ach-filter="locked"]');
  assert.equal(await page.locator('#modal-body [data-ach-cat] .ach-card').count(), total - unlockedNow);
  // Secret achievements stay hidden until earned
  assert.ok(await page.locator('#modal-body [data-ach-id="time_marathon"]:has-text("Secret achievement")').count() === 1);
  await page.click('#modal-close');

  // Stats tab shows the summary card
  await page.locator('[data-nav-tab="stats"]:visible').first().click();
  await page.waitForSelector('[data-ach-summary-card]');
  assert.match(await page.textContent('[data-ach-summary-card]'), new RegExp(`${unlockedNow} of ${total} unlocked`));

  // Reload: unlocks are kept and nothing toasts again
  await page.reload();
  await page.waitForFunction(() => window.__MINIPAINT_BOOTED);
  await page.waitForTimeout(800);
  assert.equal(await page.locator('[data-ach-toast]').count(), 0);
  const after = await page.evaluate(() => window.__modules['src/state/store.js'].store.state.achievements.map(a => a.id).sort());
  assert.equal(after.length, unlockedNow);

  // Unlocks stay earned even if the data that earned them goes away
  await page.evaluate(async () => {
    const { store } = window.__modules['src/state/store.js'];
    store.state.jobs.find(j => j.id === 'job_1').status = 'wip';
    await store.persist();
    store.notify();
  });
  await page.waitForTimeout(600);
  assert.ok(await page.evaluate(() => window.__modules['src/state/store.js'].store.state.achievements.some(a => a.id === 'job_unit')));

  assert.deepEqual(errors, []);
  await context.close();
});

test('checks read the right data (colors, streaks, weekends, color wheel)', async () => {
  const context = await browser.newContext();
  const { page, errors } = await boot(context);
  const res = await page.evaluate(() => {
    const { computeAchievements } = window.__modules['src/views/achievementsView.js'];
    const hues = ['#ff0000', '#ff8000', '#ffff00', '#80ff00', '#00ff00', '#00ff80', '#00ffff', '#0080ff', '#0000ff', '#8000ff', '#ff00ff', '#ff0080'];
    const paints = hues.map((hex, i) => ({ id: 'p' + i, brand: 'B' + (i % 6), name: 'P' + i, hex, paintType: i === 0 ? 'Metallic' : 'Base', stock: 'in_stock' }));
    const recipe = { id: 'r1', name: 'R', sections: [{ id: 's', partName: 'A', steps: [
      { id: 'a', components: [{ paintId: 'p5', parts: 1 }, { paintId: 'p6', parts: 1 }, { paintId: 'p7', parts: 1 }], technique: 'Glaze' }
    ] }] };
    // 2026-12-05 is a Saturday
    const logs = ['2026-12-05', '2026-12-06', '2026-12-07'].map((date, i) => ({ id: 't' + i, minutes: i === 0 ? 200 : 30, date }));
    const job = { id: 'j', title: 'Hero', jobType: 'single', modelCount: 1, status: 'done', paintIds: ['p0', 'p1', 'p2', 'p3'], appliedRecipeIds: ['r1'], completedSteps: ['a'], timeLogs: logs, photos: [], subAssemblies: [], folderId: 'f' };
    const state = { folders: [{ id: 'f', name: 'F', targetPoints: 0 }], paints, recipes: [recipe], jobs: [job], achievements: [] };
    const r = computeAchievements(state);
    const met = r.list.filter(a => a.met).map(a => a.def.id);
    return { met, ctx: r.ctx };
  });
  assert.equal(res.ctx.maxDoneColors, 7, 'job paints plus its recipe paints');
  assert.ok(res.met.includes('color_6'), 'Rainbow Warrior: more than 5 colors');
  assert.ok(!res.met.includes('color_10'));
  assert.ok(res.met.includes('job_book'), 'every recipe step checked');
  assert.ok(res.met.includes('rec_alch'), '3-paint mix');
  assert.ok(res.met.includes('color_metal'));
  assert.equal(res.ctx.longestStreak, 3);
  assert.ok(res.met.includes('streak_3'));
  assert.ok(res.met.includes('time_weekend'), 'Saturday + Sunday');
  assert.ok(res.met.includes('time_marathon'), '200 minute session');
  assert.equal(res.ctx.hueSlices, 12);
  assert.ok(res.met.includes('rack_wheel'));
  assert.ok(res.met.includes('rack_brands'));
  assert.ok(!res.met.includes('job_speed'), 'over an hour logged');
  assert.deepEqual(errors, []);
  await context.close();
});

test('smart merge unions unlocks from both devices and keeps the earliest time', async () => {
  const context = await browser.newContext();
  const { page, errors } = await boot(context);
  const out = await page.evaluate(() => {
    const { mergeStates, migrateStateToV2 } = window.__modules['src/db/storage.js'];
    const { createSeedState } = window.__modules['src/state/store.js'];
    const a = createSeedState();
    const b = JSON.parse(JSON.stringify(a));
    a.achievements = [{ id: 'paint_1', name: 'Fresh Paint', unlockedAt: 2000 }, { id: 'rec_1', name: 'Recipe Writer', unlockedAt: 5000 }];
    b.achievements = [{ id: 'paint_1', name: 'Fresh Paint', unlockedAt: 1000 }, { id: 'photo_1', name: 'Say Cheese', unlockedAt: 3000 }];
    a.syncMeta = { v: 1, t: { 'achievements/paint_1': 2000, 'achievements/rec_1': 5000 } };
    b.syncMeta = { v: 1, t: { 'achievements/paint_1': 1000, 'achievements/photo_1': 3000 } };
    const { merged, changes } = mergeStates(a, b);
    const again = migrateStateToV2(merged);
    return {
      list: again.achievements.map(x => [x.id, x.unlockedAt]).sort(),
      added: changes.filter(c => c.coll === 'achievements').map(c => `${c.type}:${c.label}`).sort()
    };
  });
  assert.deepEqual(out.list, [['paint_1', 1000], ['photo_1', 3000], ['rec_1', 5000]]);
  assert.ok(out.added.includes('added:Say Cheese'));
  assert.deepEqual(errors, []);
  await context.close();
});
