// Playwright E2E tests: the Start session wizard and the Fixed-Window Countdown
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

const SESSION_LS = 'squadbench_session_tools_v1';
const wizardStep = page => page.locator('#session-wizard').getAttribute('data-step');
const planState = page => page.evaluate(() => {
  const t = window.__modules['src/state/timer.js'];
  const st = t.getSessionToolsState();
  return { plan: st.activePlan, cd: st.countdown, running: t.isQuickSessionRunning(), remMs: t.getCountdownRemainingMs() };
});

test('Start session by time: Plan → Build → Review → Pull → Focus, plan-led Done, reload, Home desk card, time-up logs', async () => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));

  await page.goto(APP_URL + '?welcome=0');
  await page.waitForFunction(() => window.__SQUADBENCH_BOOTED);
  // The Queue tab is gone from the nav: five slots on mobile.
  assert.equal(await page.locator('[data-nav-tab="queue"]').count(), 0);
  assert.equal(await page.locator('.mobile-nav-btn').count(), 5);

  // Plan: three ways to build the session.
  await page.locator('#btn-start-session').click();
  await page.locator('#session-wizard[data-step="plan"]').waitFor();
  assert.equal(await page.locator('[data-sw-mode]').count(), 3);
  assert.equal(await page.locator('#sw-repeat').count(), 0, 'no "same as last time" before a first session');

  // Build (by time): 15/30/45/60/open, pick 60.
  await page.locator('[data-sw-mode="time"]').click();
  assert.equal(await wizardStep(page), 'build');
  assert.equal(await page.locator('[data-sw-len]').count(), 5);
  await page.locator('[data-sw-len="60"]').click();
  await page.locator('#sw-to-review').click();

  // Review: paint runs and a timeline; the plan fits 55 min (5 kept to clean up).
  assert.equal(await wizardStep(page), 'review');
  assert.ok(await page.locator('.sw-run').count() >= 1, 'at least one paint run');
  await page.locator('[data-sw-view="timeline"]').click();
  await page.locator('.sw-timeline .sw-tl-block.cleanup').waitFor();
  await page.locator('#sw-to-pull').click();

  // Pull: tick a bottle onto the desk, then Start.
  assert.equal(await wizardStep(page), 'pull');
  await page.locator('[data-sw-pulled]').first().check();
  await page.waitForFunction(() => /On desk 1 \//.test(document.querySelector('.sw-ondesk').textContent));
  assert.match(await page.locator('#sw-start').innerText(), /60 min/);
  await page.locator('#sw-start').click();

  // Focus: the session card, a timer chip, and a slim thumb bar.
  await page.locator('#desk-active-plan-bar.desk-session-bar').waitFor();
  let st = await planState(page);
  assert.equal(st.plan.kind, 'quick');
  assert.equal(st.plan.mode, 'time');
  assert.equal(st.plan.bufferMin, 5);
  assert.ok(st.plan.totalEstMin <= 55, `plan fits 55 min: ${st.plan.totalEstMin}`);
  assert.ok(st.plan.jobIds.length <= 3);
  assert.ok(st.remMs > 59 * 60000 && st.remMs <= 60 * 60000);
  await page.locator('#desk-top-clock').waitFor();
  for (const id of ['#desk-timebox-btn', '#desk-pull-paints-btn', '#desk-voice-btn', '#desk-wakelock-btn']) {
    assert.equal(await page.locator(id).count(), 0, `${id} removed`);
  }
  await page.waitForFunction(() => /left/.test(document.getElementById('global-timer-label').textContent));
  assert.equal(await page.locator('#global-timer-stop').innerText(), 'End');

  // Expand the runs list; Done follows the plan to its next step.
  await page.locator('#desk-session-toggle').click();
  await page.locator('.desk-run-step.now').waitFor();
  const firstItem = st.plan.items[0];
  await page.locator('#desk-check-step').click();
  await page.waitForFunction(id => {
    const { store } = window.__modules['src/state/store.js'];
    return store.state.jobs.some(j => (j.completedSteps || []).includes(id));
  }, firstItem.stepKey);
  st = await planState(page);
  if (st.plan.items.length > 1) {
    const second = st.plan.items[1];
    const at = await page.evaluate(() => {
      const { store } = window.__modules['src/state/store.js'];
      const job = store.state.jobs.find(j => j.id === store.deskState.jobId);
      return { jobId: job.id, stepKey: store.getFlattenedJobSteps(job)[store.deskState.stepIdx].stepKey };
    });
    assert.deepEqual(at, { jobId: second.jobId, stepKey: second.stepKey }, 'Focus moved to the plan\u2019s next step');
  }

  // Survives a reload; Home shows the "On the desk" card instead of Start session.
  await page.reload();
  await page.waitForFunction(() => window.__SQUADBENCH_BOOTED);
  st = await planState(page);
  assert.equal(st.running, true);
  await page.locator('#home-desk-card').waitFor();
  assert.equal(await page.locator('#btn-start-session').count(), 0);
  await page.waitForFunction(() => /\d\d:\d\d/.test(document.getElementById('home-desk-clock')?.textContent || ''));

  // Time runs out while the app is closed: on load it logs the window and stops.
  const before = await page.evaluate((key) => {
    const { store } = window.__modules['src/state/store.js'];
    const jobId = store.state.activeTimer.jobId;
    const raw = JSON.parse(localStorage.getItem(key));
    const now = Date.now();
    raw.activePlan.startedAt = now - 61 * 60000;
    raw.countdown.endsAt = now - 60000;
    localStorage.setItem(key, JSON.stringify(raw));
    store.state.activeTimer.startedAt = now - 61 * 60000;
    store.save?.();
    return { jobId, logs: store.state.jobs.find(j => j.id === jobId).timeLogs.length };
  }, SESSION_LS);
  await page.reload();
  await page.waitForFunction(() => window.__SQUADBENCH_BOOTED);
  await page.waitForFunction(() => !window.__modules['src/state/timer.js'].getSessionToolsState().activePlan);
  const done = await page.evaluate((jobId) => {
    const { store } = window.__modules['src/state/store.js'];
    const logs = store.state.jobs.find(j => j.id === jobId).timeLogs;
    return { count: logs.length, last: logs[0], timer: store.state.activeTimer };
  }, before.jobId);
  assert.equal(done.count, before.logs + 1, 'one time log added');
  assert.match(done.last.note || '', /Session \(60 min\)/);
  assert.ok(!done.timer, 'timer stopped');

  // The wizard remembers the last session: "Same as last time" goes to Review.
  await page.locator('#btn-start-session').click();
  await page.locator('#sw-repeat').click();
  assert.equal(await wizardStep(page), 'review');
  assert.match(await page.locator('#session-wizard').innerText(), /60 min/);

  assert.deepEqual(errors, []);
  await context.close();
});

test('Queue toggle limits the wizard; card ▶ pins its job; open-ended session ends from Home', async () => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.goto(APP_URL + '?welcome=0');
  await page.waitForFunction(() => window.__SQUADBENCH_BOOTED);

  // Take job_2 out of the queue: By job no longer offers it.
  await page.evaluate(async () => {
    const { store } = window.__modules['src/state/store.js'];
    store.state.jobs.find(j => j.id === 'job_2').inQueue = false;
    await store.persist();
    store.notify();
  });
  await page.locator('#btn-start-session').click();
  await page.locator('[data-sw-mode="job"]').click();
  const offered = await page.locator('[data-sw-job]').evaluateAll(els => els.map(e => e.dataset.swJob));
  assert.ok(!offered.includes('job_2'), `unqueued job not offered: ${offered}`);
  assert.ok(offered.includes('job_1'));
  await page.locator('#modal-close').click();

  // The card's ▶ opens the wizard with that job pinned, even when it is not queued.
  await page.locator('[data-start-session="job_2"]').click();
  await page.locator('#session-wizard').waitFor();
  await page.locator('[data-sw-mode="time"]').click();
  await page.locator('[data-sw-len="open"]').click();
  await page.locator('#sw-to-review').click();
  await page.locator('#sw-to-pull').click();
  await page.locator('#sw-start').click();
  await page.locator('#desk-active-plan-bar.desk-session-bar').waitFor();
  const st = await planState(page);
  assert.equal(st.plan.openEnded, true);
  assert.equal(st.plan.bufferMin, 0);
  assert.equal(st.cd, null, 'no countdown for an open-ended session');
  assert.equal(st.running, true);
  assert.equal(st.plan.items[0].jobId, 'job_2', 'the pinned job comes first');

  // Home: Done marks the desk step without opening Focus; End logs "Open session".
  await page.locator('#desk-exit-btn').click();
  await page.locator('#home-desk-card').waitFor();
  const doneBefore = await page.evaluate(() => window.__modules['src/state/store.js'].store.state.jobs.find(j => j.id === 'job_2').completedSteps.length);
  await page.locator('#home-desk-done').click();
  await page.waitForFunction(n => window.__modules['src/state/store.js'].store.state.jobs.find(j => j.id === 'job_2').completedSteps.length === n + 1, doneBefore);
  await page.locator('#home-session-end').click();
  await page.waitForFunction(() => !window.__modules['src/state/timer.js'].getSessionToolsState().activePlan);
  const last = await page.evaluate(() => window.__modules['src/state/store.js'].store.state.jobs.find(j => j.id === 'job_2').timeLogs[0]);
  assert.match(last.note || '', /Open session/);

  assert.deepEqual(errors, []);
  await context.close();
});

test('Start session by paint: the plan only uses palette paints; Always start with last choice skips Plan', async () => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.goto(APP_URL + '?welcome=0');
  await page.waitForFunction(() => window.__SQUADBENCH_BOOTED);

  await page.locator('#btn-start-session').click();
  await page.locator('#sw-always').check();
  await page.locator('[data-sw-mode="paint"]').click();
  await page.locator('.sw-palette').waitFor();
  // Start from an empty palette, then add the top two paints.
  // (each tap re-renders the palette, so pick blobs by paint id)
  const ids = await page.locator('.sw-blob').evaluateAll(els => els.map(e => e.dataset.swPaint));
  while (await page.locator('.sw-blob.on').count()) await page.locator('.sw-blob.on').first().click();
  await page.locator(`.sw-blob[data-sw-paint="${ids[0]}"]`).click();
  await page.locator(`.sw-blob[data-sw-paint="${ids[1]}"]`).click();
  const chosen = await page.locator('.sw-blob.on').evaluateAll(els => els.map(e => e.dataset.swPaint));
  assert.equal(chosen.length, 2);
  await page.locator('#sw-to-review').click();
  assert.equal(await wizardStep(page), 'review');
  await page.locator('#sw-to-pull').click();
  await page.locator('#sw-start').click();
  await page.locator('#desk-active-plan-bar.desk-session-bar').waitFor();
  const st = await planState(page);
  assert.equal(st.plan.mode, 'paint');
  for (const it of st.plan.items) {
    assert.ok((it.paintIds || []).every(p => chosen.includes(p)), `step ${it.stepLabel} uses only palette paints`);
  }
  await page.locator('#desk-active-plan-bar #desk-session-toggle').click();
  await page.locator('#desk-qs-end').click();
  await page.waitForFunction(() => !window.__modules['src/state/timer.js'].getSessionToolsState().activePlan);

  // "Always start with my last choice": the wizard opens straight on Build.
  await page.locator('#btn-start-session').click();
  assert.equal(await wizardStep(page), 'build');
  assert.equal(await page.locator('#session-wizard').getAttribute('data-mode'), 'paint');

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
