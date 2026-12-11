// Playwright E2E tests for Phase 2: Quick session and Fixed-Window Countdown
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

const dir = mkdtempSync(join(tmpdir(), 'squadbench-session-tools-'));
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
  await page.waitForFunction(() => window.__SQUADBENCH_BOOTED);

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
  await page.waitForFunction(() => window.__SQUADBENCH_BOOTED);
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
    const raw = JSON.parse(localStorage.getItem('squadbench_session_tools_v1'));
    const now = Date.now();
    raw.activePlan.startedAt = now - 31 * 60000;
    raw.countdown.endsAt = now - 60000;
    localStorage.setItem('squadbench_session_tools_v1', JSON.stringify(raw));
    store.state.activeTimer.startedAt = now - 31 * 60000;
    store.save?.();
    return { jobId, logs: store.state.jobs.find(j => j.id === jobId).timeLogs.length };
  });
  await page.reload();
  await page.waitForFunction(() => window.__SQUADBENCH_BOOTED);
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

test('Pomodoro is gone: old saved Pomodoro state and flag are ignored, Focus has no panel', async () => {
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const page = await context.newPage();
  // A device that used Pomodoro before it was removed still has these keys.
  await context.addInitScript(() => {
    if (sessionStorage.getItem('seeded')) return;
    sessionStorage.setItem('seeded', '1');
    localStorage.setItem('squadbench_feature_pomodoro', '1');
    localStorage.setItem('squadbench_session_tools_v1', JSON.stringify({
      pomodoroPrefs: { workMin: 15, breakMin: 3 },
      pomodoro: { active: true, phase: 'work', endsAt: Date.now() - 5000, workMin: 15, breakMin: 3, blockCount: 1, jobId: 'job_2' },
      countdown: null,
      activePlan: null
    }));
  });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));

  await page.goto(APP_URL);
  await page.waitForFunction(() => window.__SQUADBENCH_BOOTED);

  const before = await page.evaluate(() => {
    const { store } = window.__modules['src/state/store.js'];
    const timer = window.__modules['src/state/timer.js'];
    return {
      logs: store.state.jobs.find(j => j.id === 'job_2').timeLogs.length,
      hasPomodoroState: 'pomodoro' in timer.getSessionToolsState() || 'pomodoroPrefs' in timer.getSessionToolsState(),
      pomodoroApi: Object.keys(timer).filter(k => /pomodoro/i.test(k))
    };
  });
  assert.equal(before.hasPomodoroState, false, 'old pomodoro keys are dropped on load');
  assert.deepEqual(before.pomodoroApi, []);

  await page.evaluate(() => window.__modules['src/views/deskMode.js'].openDeskMode('job_2'));
  await page.locator('#desk-live-clock').waitFor();
  assert.equal(await page.locator('#desk-pomodoro-box').count(), 0);
  assert.equal(await page.locator('#global-countdown-skip').count(), 0);
  assert.equal(await page.locator('.mobile-nav-btn#btn-open-desk-mobile span').textContent(), 'Focus');

  // The voice phrases no longer do anything Pomodoro-related, and nothing is logged.
  await page.evaluate(async () => {
    const { handleVoicePhrase } = window.__modules['src/views/deskMode.js'];
    await handleVoicePhrase('start pomodoro');
    await handleVoicePhrase('skip break');
  });
  const after = await page.evaluate(() => {
    const { store } = window.__modules['src/state/store.js'];
    return store.state.jobs.find(j => j.id === 'job_2').timeLogs.length;
  });
  assert.equal(after, before.logs, 'the stale Pomodoro block was not auto-logged');

  // The fixed-window countdown pill still works on its own.
  await page.evaluate(async () => {
    await window.__modules['src/views/deskMode.js'].closeDeskMode();
    window.__modules['src/state/timer.js'].startFixedCountdown(20);
  });
  await page.locator('#global-countdown-pill:not(.hidden)').waitFor();
  assert.match(await page.locator('#global-countdown-label').textContent(), /⏳ (19:5\d|20:00)/);
  await page.locator('#global-countdown-stop').click();
  await page.locator('#global-countdown-pill.hidden').waitFor({ state: 'attached' });

  assert.deepEqual(errors, []);
  await context.close();
});
