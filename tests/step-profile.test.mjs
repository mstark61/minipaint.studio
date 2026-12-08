// Unit tests for Phase 1: Step time profile engine (src/state/stepProfile.js)
// Run: cd tests && node --test step-profile.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { INDEX_HTML } from './load-engine.mjs';

function loadModules(names) {
  const html = readFileSync(INDEX_HTML, 'utf8');
  const modules = Object.create(null);
  let seq = 0;
  modules['src/db/storage.js'] = { uid: p => `${p}_${++seq}` };

  for (const name of names) {
    const marker = `// --- Module: ${name} ---`;
    const start = html.indexOf(marker);
    if (start < 0) throw new Error(`Module not found: ${name}`);
    const nextMod = html.indexOf('// --- Module: ', start + marker.length);
    const end = nextMod > 0 ? nextMod : html.indexOf('</script>', start);
    const code = html.slice(start, end);
    new Function('__modules', code)(modules);
  }
  return modules;
}

const mods = loadModules(['src/state/stepProfile.js']);
const {
  activeElapsedMs,
  median,
  idleThresholdMinutes,
  isIdleGap,
  buildStepTimeProfiles,
  estimateStepMinutes,
  estimateJobStepTotal,
  estimateRecipeTime,
  estimateJobRemainingFromSteps,
  recordStepCompletion,
  recordBatchTick,
  computeTimeBreakdown
} = mods['src/state/stepProfile.js'];

function makeFixtureState() {
  return {
    paints: [
      { id: 'p_base', name: 'Macragge Blue', paintType: 'Base', hex: '#0D407F', stock: 'in_stock' },
      { id: 'p_shade', name: 'Nuln Oil', paintType: 'Shade', hex: '#141414', stock: 'in_stock' },
      { id: 'p_layer', name: 'Calgar Blue', paintType: 'Layer', hex: '#4272B8', stock: 'in_stock' },
      { id: 'p_contrast', name: 'Ultramarines Blue', paintType: 'Contrast', hex: '#12468F', stock: 'in_stock' }
    ],
    recipes: [
      {
        id: 'rec_1',
        name: 'Test Armor',
        sections: [
          {
            id: 'sec_1',
            partName: 'Armor',
            steps: [
              { id: 'st_1', paintId: 'p_base', components: [{ paintId: 'p_base', parts: 1 }], technique: 'Basecoat' },
              { id: 'st_2', paintId: 'p_shade', components: [{ paintId: 'p_shade', parts: 1 }], technique: 'Recess Shade' },
              { id: 'st_3', paintId: 'p_layer', components: [{ paintId: 'p_layer', parts: 1 }], technique: 'Edge Highlight' }
            ]
          },
          {
            id: 'sec_2',
            partName: 'Cloak',
            steps: [
              { id: 'st_4', paintId: 'p_contrast', components: [{ paintId: 'p_contrast', parts: 1 }], technique: 'Contrast / Speedpaint' }
            ]
          }
        ]
      }
    ],
    jobs: [
      {
        id: 'job_single',
        title: 'Captain',
        modelCount: 1,
        status: 'base',
        appliedRecipeIds: ['rec_1'],
        completedSteps: [],
        batchMatrix: {},
        stepDoneAt: {},
        batchDoneAt: {},
        stepSamples: []
      },
      {
        id: 'job_batch',
        title: 'Intercessors',
        modelCount: 5,
        status: 'base',
        appliedRecipeIds: ['rec_1'],
        completedSteps: [],
        batchMatrix: {},
        stepDoneAt: {},
        batchDoneAt: {},
        stepSamples: []
      }
    ],
    activeTimer: null
  };
}

test('pause subtraction removes overlapping and multiple pauses from elapsed time', () => {
  const t0 = 1_000_000;
  const MIN = 60_000;
  const pauses = [
    { start: t0 + 5 * MIN, end: t0 + 15 * MIN },   // 10m pause
    { start: t0 + 12 * MIN, end: t0 + 20 * MIN },  // overlapping 5m extension -> total 15m
    { start: t0 + 30 * MIN, end: t0 + 35 * MIN }   // separate 5m pause -> total 20m paused
  ];
  const elapsed = activeElapsedMs(t0, t0 + 40 * MIN, pauses);
  assert.equal(elapsed, 20 * MIN);
});

test('idle-gap exclusion drops gaps > max(3 * techniqueMedian, 45 min) and gaps crossing timer stop/start', () => {
  assert.equal(idleThresholdMinutes(0), 45);
  assert.equal(idleThresholdMinutes(10), 45);
  assert.equal(idleThresholdMinutes(20), 60);
  assert.equal(isIdleGap(44, 10), false);
  assert.equal(isIdleGap(46, 10), true);
  assert.equal(isIdleGap(55, 20), false);
  assert.equal(isIdleGap(61, 20), true);

  const state = makeFixtureState();
  const job = state.jobs[0];
  const MIN = 60_000;
  const t0 = 10_000_000;

  // Session 1: tick st_1 after 10 min -> recorded
  state.activeTimer = { jobId: job.id, startedAt: t0, pausedAt: null, pauses: [] };
  const s1 = recordStepCompletion(state, job, 'st_1', { now: t0 + 10 * MIN });
  assert.ok(s1);
  assert.equal(s1.totalMin, 10);

  // Idle gap of 50 min (> 45 min floor) -> dropped
  const sIdle = recordStepCompletion(state, job, 'st_2', { now: t0 + 60 * MIN });
  assert.equal(sIdle, null);
  assert.equal(job.stepDoneAt.st_2, t0 + 60 * MIN, 'timestamp is still recorded');
  assert.equal(job.stepSamples.length, 1, 'idle gap did not poison samples');

  // Timer stopped and restarted later -> next step measures from NEW session start, not across stop/start
  const tNewSession = t0 + 300 * MIN;
  state.activeTimer = { jobId: job.id, startedAt: tNewSession, pausedAt: null, pauses: [] };
  const s3 = recordStepCompletion(state, job, 'st_3', { now: tNewSession + 8 * MIN });
  assert.ok(s3);
  assert.equal(s3.totalMin, 8, 'measured from new session start, ignoring 240m gap across stop/start');
  assert.equal(s3.startedAt, tNewSession);
});

test('pause subtraction applies during live step completion recording', () => {
  const state = makeFixtureState();
  const job = state.jobs[0];
  const MIN = 60_000;
  const t0 = 20_000_000;
  state.activeTimer = {
    jobId: job.id,
    startedAt: t0,
    pausedAt: null,
    pauses: [{ start: t0 + 4 * MIN, end: t0 + 14 * MIN }] // 10 min paused
  };
  const s = recordStepCompletion(state, job, 'st_1', { now: t0 + 22 * MIN });
  assert.ok(s);
  assert.equal(s.totalMin, 12);
  assert.equal(s.perModelMin, 12);
});

test('batch matrix per-model math uses span(first..last) / models ticked and subtracts pauses', () => {
  const state = makeFixtureState();
  const job = state.jobs[1]; // 5-model squad
  const MIN = 60_000;
  const t0 = 30_000_000;
  state.activeTimer = {
    jobId: job.id,
    startedAt: t0,
    pausedAt: null,
    pauses: [{ start: t0 + 10 * MIN, end: t0 + 15 * MIN }] // 5m pause between model 1 and model 2
  };

  // First tick: no span yet
  assert.equal(recordBatchTick(state, job, 'st_1', 0, { now: t0 + 5 * MIN }), null);
  // Second tick at t0+17m (active span = 12m - 5m pause = 7m across 2 models -> 3.5m/model)
  const s2 = recordBatchTick(state, job, 'st_1', 1, { now: t0 + 17 * MIN });
  assert.ok(s2);
  assert.equal(s2.totalMin, 7);
  assert.equal(s2.modelCount, 2);
  assert.equal(s2.perModelMin, 3.5);

  // Third tick at t0+25m (active span = 20m - 5m pause = 15m across 3 models -> 5m/model)
  const s3 = recordBatchTick(state, job, 'st_1', 2, { now: t0 + 25 * MIN });
  assert.ok(s3);
  assert.equal(s3.id, s2.id, 'updates the same batch session sample');
  assert.equal(s3.totalMin, 15);
  assert.equal(s3.modelCount, 3);
  assert.equal(s3.perModelMin, 5);
});

test('fallback chain resolves step -> technique×paintType -> technique -> paintType -> default with confidence', () => {
  const state = makeFixtureState();
  state.jobs[0].stepSamples = [
    // st_1 own data (Basecoat + Base): median of [6, 8, 10] = 8
    { id: 'a1', stepKey: 'st_1', recipeId: 'rec_1', technique: 'Basecoat', paintType: 'Base', totalMin: 6, modelCount: 1, perModelMin: 6, excluded: false, editedMin: null },
    { id: 'a2', stepKey: 'st_1', recipeId: 'rec_1', technique: 'Basecoat', paintType: 'Base', totalMin: 8, modelCount: 1, perModelMin: 8, excluded: false, editedMin: null },
    { id: 'a3', stepKey: 'st_1', recipeId: 'rec_1', technique: 'Basecoat', paintType: 'Base', totalMin: 10, modelCount: 1, perModelMin: 10, excluded: false, editedMin: null },
    // Other step with Layer + Layer = 12
    { id: 'b1', stepKey: 'other_layer', recipeId: 'rec_x', technique: 'Layer', paintType: 'Layer', totalMin: 12, modelCount: 1, perModelMin: 12, excluded: false, editedMin: null },
    // Other step with Glaze + Contrast = 7
    { id: 'c1', stepKey: 'other_glaze', recipeId: 'rec_x', technique: 'Glaze', paintType: 'Contrast', totalMin: 7, modelCount: 1, perModelMin: 7, excluded: false, editedMin: null },
    // Excluded outlier (99 min) must be ignored
    { id: 'bad', stepKey: 'st_1', recipeId: 'rec_1', technique: 'Basecoat', paintType: 'Base', totalMin: 99, modelCount: 1, perModelMin: 99, excluded: true, editedMin: null }
  ];

  const profiles = buildStepTimeProfiles(state);

  // 1. Own step data
  const e1 = estimateStepMinutes({ id: 'st_1', technique: 'Basecoat' }, { recipeId: 'rec_1', paintType: 'Base' }, profiles, 5);
  assert.equal(e1.source, 'step');
  assert.equal(e1.perModelMin, 8);
  assert.equal(e1.samples, 3);
  assert.equal(e1.confidenceLabel, '3 samples');

  // 2. Technique × paintType
  const e2 = estimateStepMinutes({ id: 'st_new', technique: 'Layer' }, { recipeId: 'rec_1', paintType: 'Layer' }, profiles, 5);
  assert.equal(e2.source, 'technique_paint');
  assert.equal(e2.perModelMin, 12);
  assert.equal(e2.samples, 1);

  // 3. Technique only (Layer + Metallic: no Layer×Metallic, falls back to Layer)
  const e3 = estimateStepMinutes({ id: 'st_new2', technique: 'Layer' }, { recipeId: 'rec_1', paintType: 'Metallic' }, profiles, 5);
  assert.equal(e3.source, 'technique');
  assert.equal(e3.perModelMin, 12);

  // 4. Paint type only (Drybrush + Contrast: no Drybrush, falls back to Contrast)
  const e4 = estimateStepMinutes({ id: 'st_new3', technique: 'Drybrush' }, { recipeId: 'rec_1', paintType: 'Contrast' }, profiles, 5);
  assert.equal(e4.source, 'paint_type');
  assert.equal(e4.perModelMin, 7);

  // 5. Default velocity fallback (Airbrush + Primer: no match anywhere)
  const e5 = estimateStepMinutes({ id: 'st_new4', technique: 'Airbrush' }, { recipeId: 'rec_1', paintType: 'Primer' }, profiles, 11);
  assert.equal(e5.source, 'default');
  assert.equal(e5.perModelMin, 11);
  assert.equal(e5.samples, 0);
  assert.equal(e5.confidenceLabel, 'default');

  // Profile #2: total per step for a 5-model job
  const jobStepTotal = estimateJobStepTotal(state.jobs[1], { id: 'st_1', technique: 'Basecoat' }, { recipeId: 'rec_1', paintType: 'Base' }, profiles, 5);
  assert.equal(jobStepTotal.totalMin, 40);
});

test('edited samples, recipe breakdown, remaining job time, and Stats breakdown reflect overrides', () => {
  const state = makeFixtureState();
  state.jobs[0].stepSamples = [
    { id: 's1', stepKey: 'st_1', recipeId: 'rec_1', sectionId: 'sec_1', partName: 'Armor', stepLabel: 'Basecoat: Macragge Blue', technique: 'Basecoat', paintType: 'Base', totalMin: 10, modelCount: 1, perModelMin: 10, excluded: false, editedMin: 4 },
    { id: 's2', stepKey: 'st_3', recipeId: 'rec_1', sectionId: 'sec_1', partName: 'Armor', stepLabel: 'Edge Highlight: Calgar Blue', technique: 'Edge Highlight', paintType: 'Layer', totalMin: 12, modelCount: 1, perModelMin: 12, excluded: false, editedMin: null }
  ];

  const profiles = buildStepTimeProfiles(state);
  assert.equal(profiles.byStep.get('rec_1::st_1').median, 4, 'honors editedMin override');

  const recEst = estimateRecipeTime(state.recipes[0], state, profiles, 40);
  assert.equal(recEst.parts.length, 2);
  assert.equal(recEst.measuredSteps, 2);

  // Partial batch progress on 5-model job: st_1 done on all 5, st_3 done on 2 of 5 (3 remaining * 12 = 36)
  state.jobs[1].completedSteps = ['st_1'];
  state.jobs[1].batchMatrix = { st_1: [0, 1, 2, 3, 4], st_3: [0, 1] };
  const rem = estimateJobRemainingFromSteps(state.jobs[1], state, profiles, 40);
  assert.ok(rem && rem.hasMeasured);
  // Remaining: st_2 (5 * 10 default) + st_3 (3 * 12) + st_4 (5 * 10 default) = 50 + 36 + 50 = 136
  assert.equal(rem.remainingMin, 136);

  const bd = computeTimeBreakdown(state, profiles);
  assert.equal(bd.slowestSteps[0].stepKey, 'st_3');
  assert.equal(bd.slowestSteps[0].median, 12);
  assert.equal(bd.techniques[0].name, 'Edge Highlight');
  assert.equal(bd.paintTypes[0].name, 'Layer');
  assert.equal(median([2, 10, 4]), 4);
});
