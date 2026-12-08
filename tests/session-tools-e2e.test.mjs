// Playwright E2E tests for Phase 2: "I have X minutes", Pomodoro, and Fixed-Window Countdown
// Run: cd tests && node --test session-tools-e2e.test.mjs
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

const dir = mkdtempSync(join(tmpdir(), 'minipaint-session-tools-'));
const testHtml = join(dir, 'index.html');
writeFileSync(testHtml, readFileSync(INDEX_HTML, 'utf8').replace(
  'const __modules = Object.create(null);',
  'const __modules = Object.create(null); window.__modules = __modules;'
));
const APP_URL = pathToFileURL(testHtml).href;

let browser;
before(async () => { browser = await chromium.launch(); });
after(async () => { await browser?.close(); });

test('I have X minutes modal: keyboard shortcut T, quick buttons, Reroll gives different plan, Start loads Desk Mode & countdown survives reload', async () => {
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));

  await page.goto(APP_URL);
  await page.waitForFunction(() => window.__MINIPAINT_BOOTED);

  // Press T to open "I have X minutes" modal
  await page.keyboard.press('t');
  await page.locator('#timebox-modal-body').waitFor();

  // Select 30m quick button
  await page.locator('[data-tb-quick="30"]').click();
  await page.locator('#tb-plan-timeline').waitFor();

  const plan1Text = await page.locator('#tb-plan-timeline').innerText();
  const counter1 = await page.locator('#tb-plan-counter').innerText();
  assert.match(counter1, /Plan 1 of [5-9]/, `expected at least 5 plans, got: ${counter1}`);

  // Reroll gives a different plan
  await page.locator('#tb-reroll-btn').click();
  const counter2 = await page.locator('#tb-plan-counter').innerText();
  const plan2Text = await page.locator('#tb-plan-timeline').innerText();
  assert.match(counter2, /Plan 2 of/);
  assert.notEqual(plan2Text, plan1Text, 'Reroll should show a different plan');

  // Start session -> opens Desk Mode, starts timer, arms 30m countdown
  await page.locator('#tb-start-btn').click();
  await page.locator('#desk-active-plan-bar').waitFor();
  await page.locator('#desk-countdown-row').waitFor();

  const cdPillVisible = await page.locator('#global-countdown-pill').evaluate(el => !el.classList.contains('hidden'));
  assert.equal(cdPillVisible, true, 'global countdown pill is visible');

  // Reload the page and verify countdown survives reload!
  await page.reload();
  await page.waitForFunction(() => window.__MINIPAINT_BOOTED);

  const afterReload = await page.evaluate(() => {
    const { getCountdownRemainingMs, getSessionToolsState } = window.__modules['src/state/timer.js'];
    return {
      remMs: getCountdownRemainingMs(),
      cdActive: Boolean(getSessionToolsState().countdown?.active),
      pillVisible: !document.getElementById('global-countdown-pill').classList.contains('hidden')
    };
  });
  assert.equal(afterReload.cdActive, true, 'countdown stays active across reload');
  assert.ok(afterReload.remMs > 28 * 60000 && afterReload.remMs <= 30 * 60000, `expected ~29-30m remaining, got ${afterReload.remMs}`);
  assert.equal(afterReload.pillVisible, true, 'countdown pill reappears after reload');

  assert.deepEqual(errors, []);
  await context.close();
});

test('Pomodoro custom presets, work block auto-logging across a reload, and voice commands (feature switched on)', async () => {
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const page = await context.newPage();
  // Pomodoro is switched off in the UI by default; this test turns it back on.
  await context.addInitScript(() => localStorage.setItem('minipaint_feature_pomodoro', '1'));
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));

  await page.goto(APP_URL);
  await page.waitForFunction(() => window.__MINIPAINT_BOOTED);

  // Open Queue tab -> spotlight has "I have X min" button
  await page.locator('[data-nav-tab="queue"]').first().click();
  await page.locator('[data-open-timebox]').first().waitFor();

  // Open Desk Mode on job_2 and start a 15/3 Pomodoro
  await page.evaluate(() => window.__modules['src/views/deskMode.js'].openDeskMode('job_2'));
  await page.locator('#desk-pomodoro-box').waitFor();
  await page.locator('[data-pomo-preset="15:3"]').click();
  await page.locator('#desk-pomo-start').click();
  await page.locator('#desk-pomo-clock').waitFor();

  // Record initial timeLog count for job_2
  const initialLogs = await page.evaluate(() => {
    const { store } = window.__modules['src/state/store.js'];
    return store.state.jobs.find(j => j.id === 'job_2').timeLogs.length;
  });

  // Simulate 15m work block finishing just before reload (endsAt = now - 5s, break still has ~2m55s left)
  await page.evaluate(async () => {
    const { store } = window.__modules['src/state/store.js'];
    const now = Date.now();
    store.state.activeTimer.startedAt = now - 15 * 60000 - 5000;
    await store.persist();
    const raw = JSON.parse(localStorage.getItem('minipaint_session_tools_v1'));
    raw.pomodoro.endsAt = now - 5000;
    localStorage.setItem('minipaint_session_tools_v1', JSON.stringify(raw));
  });

  // Reload page -> boot checkSessionTimers() should auto-log the 15m work block and transition to break!
  await page.reload();
  await page.waitForFunction(() => window.__MINIPAINT_BOOTED);
  // Wait briefly for async checkSessionTimers() to persist the log
  await page.waitForFunction((prevCount) => {
    const { store } = window.__modules['src/state/store.js'];
    const j = store.state.jobs.find(x => x.id === 'job_2');
    return j && j.timeLogs.length > prevCount;
  }, initialLogs);

  const pomoAfterReload = await page.evaluate(() => {
    const { store } = window.__modules['src/state/store.js'];
    const { getSessionToolsState } = window.__modules['src/state/timer.js'];
    const j = store.state.jobs.find(x => x.id === 'job_2');
    return {
      latestLog: j.timeLogs[0],
      pomoPhase: getSessionToolsState().pomodoro?.phase,
      timerRunning: Boolean(store.state.activeTimer)
    };
  });

  assert.equal(pomoAfterReload.latestLog.minutes, 15, 'auto-logged 15m Pomodoro work block across reload');
  assert.match(pomoAfterReload.latestLog.note, /Pomodoro work block/);
  assert.equal(pomoAfterReload.pomoPhase, 'break', 'transitioned into break phase');
  assert.equal(pomoAfterReload.timerRunning, false, 'session timer paused/stopped during break');

  // Voice command "skip break" starts the next work block!
  await page.evaluate(async () => {
    const { openDeskMode, handleVoicePhrase } = window.__modules['src/views/deskMode.js'];
    openDeskMode('job_2');
    await handleVoicePhrase('skip break');
  });

  const afterSkip = await page.evaluate(() => {
    const { store } = window.__modules['src/state/store.js'];
    const { getSessionToolsState } = window.__modules['src/state/timer.js'];
    return {
      phase: getSessionToolsState().pomodoro?.phase,
      blockCount: getSessionToolsState().pomodoro?.blockCount,
      timerJobId: store.state.activeTimer?.jobId
    };
  });
  assert.equal(afterSkip.phase, 'work');
  assert.equal(afterSkip.blockCount, 2);
  assert.equal(afterSkip.timerJobId, 'job_2');

  assert.deepEqual(errors, []);
  await context.close();
});

test('Focus hides the Pomodoro panel by default', async () => {
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const page = await context.newPage();
  await page.goto(APP_URL);
  await page.waitForFunction(() => window.__MINIPAINT_BOOTED);
  await page.evaluate(() => window.__modules['src/views/deskMode.js'].openDeskMode('job_2'));
  await page.locator('#desk-live-clock').waitFor();
  assert.equal(await page.locator('#desk-pomodoro-box').count(), 0);
  assert.equal(await page.locator('.mobile-nav-btn#btn-open-desk-mobile span').textContent(), 'Focus');
  await context.close();
});
