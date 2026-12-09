// Playwright E2E tests for Phase 2: Quick session, Pomodoro, and Fixed-Window Countdown
// Run: cd tests && node --test session-tools-e2e.test.mjs
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from 'node:http';
import { INDEX_HTML } from './load-engine.mjs';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');

const dir = mkdtempSync(join(tmpdir(), 'minipaint-session-tools-'));
const testHtml = join(dir, 'index.html');
writeFileSync(testHtml, readFileSync(INDEX_HTML, 'utf8').replace(
  'const __modules = Object.create(null);',
  'const __modules = Object.create(null); window.__modules = __modules;'
));
// Serve the page over http rather than file://: headless Chromium can drop a
// file:// page's localStorage when it reloads, which loses the session-tools
// state these reload tests depend on.
let APP_URL;
let server;
let browser;
before(async () => {
  const html = readFileSync(testHtml);
  server = createServer((req, res) => {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(html);
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  APP_URL = `http://127.0.0.1:${server.address().port}/index.html`;
  browser = await chromium.launch();
});
after(async () => {
  await browser?.close();
  await new Promise(resolve => server ? server.close(resolve) : resolve());
});

test('Quick session: Home button, Up Next plan, Focus card, countdown survives reload, time-up logs and stops', async () => {
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));

  await page.goto(APP_URL);
  await page.waitForFunction(() => window.__MINIPAINT_BOOTED);

  // Home shows the Quick session button; it opens the sheet with 4 length chips.
  await page.locator('#btn-quick-session').click();
  await page.locator('#timebox-modal-body').waitFor();
  assert.equal(await page.locator('[data-qs-min]').count(), 4);
  await page.locator('[data-qs-min="45"]').click();
  assert.match(await page.locator('#qs-start-btn').innerText(), /45-min/);
  await page.locator('[data-qs-min="30"]').click();
  assert.match(await page.locator('#qs-start-btn').innerText(), /30-min/);

  // The plan starts with the Up Next job (top of the Queue).
  const expected = await page.evaluate(() => {
    const { store } = window.__modules['src/state/store.js'];
    const { collectCandidateSteps } = window.__modules['src/state/sessionPlanner.js'];
    const c = collectCandidateSteps(store.state, store.getStepTimeProfiles(), 45);
    return c.slice().sort((a, b) => a.queueRank - b.queueRank)[0].jobTitle;
  });
  assert.match(await page.locator('#qs-plan').innerText(), new RegExp(expected.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));

  // Start: Focus opens with the quick-session card and the timer running.
  await page.locator('#qs-start-btn').click();
  await page.locator('#desk-active-plan-bar.qs-card').waitFor();
  assert.equal(await page.locator('#desk-countdown-clock').count(), 1, 'one countdown clock');
  assert.equal(await page.locator('#desk-countdown-row').count(), 0, 'no duplicate countdown row');
  // One header pill: time left and End; the separate countdown pill stays hidden.
  await page.waitForFunction(() => /left/.test(document.getElementById('global-timer-label').textContent));
  assert.equal(await page.locator('#global-timer-stop').innerText(), 'End');
  assert.equal(await page.locator('#global-countdown-pill').evaluate(el => el.classList.contains('hidden')), true);

  // Survives a reload.
  await page.reload();
  await page.waitForFunction(() => window.__MINIPAINT_BOOTED);
  const after = await page.evaluate(() => {
    const t = window.__modules['src/state/timer.js'];
    return { remMs: t.getCountdownRemainingMs(), kind: t.getSessionToolsState().activePlan?.kind };
  });
  assert.equal(after.kind, 'quick');
  assert.ok(after.remMs > 28 * 60000 && after.remMs <= 30 * 60000, `remaining ${after.remMs}`);
  assert.match(await page.locator('#btn-quick-session').innerText(), /running/);

  // Time runs out while the app is closed: on load it logs the window and stops.
  const before = await page.evaluate(() => {
    const { store } = window.__modules['src/state/store.js'];
    const jobId = store.state.activeTimer.jobId;
    const raw = JSON.parse(localStorage.getItem('minipaint_session_tools_v1'));
    const now = Date.now();
    raw.activePlan.startedAt = now - 31 * 60000;
    raw.countdown.endsAt = now - 60000;
    localStorage.setItem('minipaint_session_tools_v1', JSON.stringify(raw));
    store.state.activeTimer.startedAt = now - 31 * 60000;
    store.save?.();
    return { jobId, logs: store.state.jobs.find(j => j.id === jobId).timeLogs.length };
  });
  await page.reload();
  await page.waitForFunction(() => window.__MINIPAINT_BOOTED);
  await page.waitForFunction(() => !window.__modules['src/state/timer.js'].getSessionToolsState().activePlan);
  const done = await page.evaluate((jobId) => {
    const { store } = window.__modules['src/state/store.js'];
    const logs = store.state.jobs.find(j => j.id === jobId).timeLogs;
    return { count: logs.length, last: logs[0], timer: store.state.activeTimer, cd: window.__modules['src/state/timer.js'].getSessionToolsState().countdown };
  }, before.jobId);
  assert.equal(done.count, before.logs + 1, 'one time log added');
  assert.match(done.last.note || '', /Quick session \(30 min\)/);
  assert.ok(!done.timer, 'timer stopped');
  assert.ok(!done.cd, 'countdown cleared');

  // End now: a second session ends by hand and also logs.
  await page.locator('#btn-quick-session').click();
  await page.locator('[data-qs-min="15"]').click();
  await page.locator('#qs-start-btn').click();
  await page.locator('#desk-qs-end').click();
  await page.waitForFunction(() => !window.__modules['src/state/timer.js'].getSessionToolsState().activePlan);
  assert.equal(await page.evaluate(() => window.__modules['src/state/store.js'].store.state.activeTimer), null);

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

  // Open Queue tab
  await page.locator('[data-nav-tab="queue"]').first().click();
  await page.locator('.spotlight-actions [data-launch-desk]').first().waitFor();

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
