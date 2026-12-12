// Unit tests for the session wizard planner (src/state/sessionPlanner.js):
// generateSessionPlan (by paint / by time / by job), previewPaletteUnlocks,
// rankPalettePaints and groupPaintRuns.
// Run: cd tests && node --test session-wizard.test.mjs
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
    new Function('__modules', html.slice(start, end))(modules);
  }
  return modules;
}

const mods = loadModules(['src/state/stepProfile.js', 'src/state/sessionPlanner.js']);
const { generateSessionPlan, previewPaletteUnlocks, rankPalettePaints, groupPaintRuns, SESSION_BUFFER_MIN } = mods['src/state/sessionPlanner.js'];

const step = (id, paintId, technique = 'Layer', dryMinutes = 0) => ({ id, paintId, components: [{ paintId, parts: 1 }], technique, dryMinutes });

function makeState() {
  return {
    paints: [
      { id: 'blue', name: 'Calgar Blue', paintType: 'Layer', hex: '#4272B8', stock: 'in_stock' },
      { id: 'white', name: 'Titanium White', paintType: 'Layer', hex: '#ffffff', stock: 'in_stock' },
      { id: 'gold', name: 'Retributor Armour', paintType: 'Metallic', hex: '#C39B4B', stock: 'in_stock' },
      { id: 'wash', name: 'Agrax Earthshade', paintType: 'Shade', hex: '#5a4632', stock: 'in_stock' },
      { id: 'yellow', name: 'Ice Yellow', paintType: 'Layer', hex: '#f5d547', stock: 'out' },
      { id: 'black', name: 'Abaddon Black', paintType: 'Base', hex: '#111111', stock: 'in_stock' }
    ],
    recipes: [
      { id: 'r_marine', name: 'Marine', sections: [
        { id: 'armour', partName: 'Armour', steps: [step('m1', 'blue', 'Basecoat'), step('m2', 'white', 'Edge Highlight'), step('m3', 'yellow', 'Lenses')] },
        { id: 'trim', partName: 'Trim', steps: [step('m4', 'gold', 'Basecoat'), step('m5', 'wash', 'Wash')] }
      ] },
      { id: 'r_captain', name: 'Captain', sections: [
        { id: 'body', partName: 'Body', steps: [step('c1', 'black', 'Basecoat'), step('c2', 'blue', 'Basecoat'), step('c3', 'gold', 'Trim')] }
      ] },
      { id: 'r_bug', name: 'Bug', sections: [
        { id: 'carapace', partName: 'Carapace', steps: [step('b1', 'black', 'Basecoat'), step('b2', 'wash', 'Wash')] }
      ] },
      { id: 'r_ork', name: 'Ork', sections: [
        { id: 'skin', partName: 'Skin', steps: [step('o1', 'gold', 'Basecoat')] }
      ] }
    ],
    jobs: [
      { id: 'j_marine', title: 'Intercessors', modelCount: 1, status: 'base', inQueue: true, queueOrder: 1, appliedRecipeIds: ['r_marine'], completedSteps: [], batchMatrix: {}, stepSamples: [] },
      { id: 'j_captain', title: 'Captain', modelCount: 1, status: 'primed', inQueue: true, queueOrder: 2, appliedRecipeIds: ['r_captain'], completedSteps: [], batchMatrix: {}, stepSamples: [] },
      { id: 'j_bug', title: 'Termagants', modelCount: 1, status: 'built', inQueue: true, queueOrder: 3, appliedRecipeIds: ['r_bug'], completedSteps: [], batchMatrix: {}, stepSamples: [] },
      { id: 'j_ork', title: 'Ork Boyz', modelCount: 1, status: 'highlights', inQueue: true, queueOrder: 4, appliedRecipeIds: ['r_ork'], completedSteps: [], batchMatrix: {}, stepSamples: [] },
      { id: 'j_shelf', title: 'Hive Tyrant', modelCount: 1, status: 'box', inQueue: false, queueOrder: 5, appliedRecipeIds: ['r_ork'], completedSteps: [], batchMatrix: {}, stepSamples: [] }
    ]
  };
}

// 45 min per model spread over the steps: every step is ~9 min for the marine (5 steps).
const OPTS = { velocityPerModel: 30 };

function assertRecipeOrder(state, plan) {
  const seen = new Map(); // jobId::section -> last index in recipe
  for (const it of plan.items) {
    const job = state.jobs.find(j => j.id === it.jobId);
    const rec = state.recipes.find(r => r.id === it.recipeId);
    const sec = rec.sections.find(s => s.id === it.sectionId);
    const idx = sec.steps.findIndex(s => s.id === it.stepKey);
    // every earlier step in this part is done or already in the plan
    for (const earlier of sec.steps.slice(0, idx)) {
      const planned = plan.items.slice(0, plan.items.indexOf(it)).some(x => x.jobId === it.jobId && x.stepKey === earlier.id);
      assert.ok((job.completedSteps || []).includes(earlier.id) || planned, `${it.stepKey} planned before ${earlier.id}`);
    }
    seen.set(`${it.jobId}::${it.sectionId}`, idx);
  }
}

test('by time: fits the window minus the 5-minute clean-up, at most 3 jobs, recipe order kept', () => {
  const state = makeState();
  for (const minutes of [15, 30, 45, 60]) {
    const plan = generateSessionPlan(state, { ...OPTS, mode: 'time', minutes });
    assert.equal(plan.bufferMin, SESSION_BUFFER_MIN);
    assert.equal(SESSION_BUFFER_MIN, 5);
    assert.ok(plan.items.length > 0, `plan for ${minutes} min`);
    assert.ok(plan.totalEstMin <= minutes - 5 + 0.01, `${plan.totalEstMin} > ${minutes - 5}`);
    assert.ok(plan.jobIds.length <= 3);
    assertRecipeOrder(state, plan);
  }
});

test('only queued jobs are available (the Queue toggle limits the wizard)', () => {
  const state = makeState();
  const plan = generateSessionPlan(state, { ...OPTS, mode: 'time', minutes: 'open' });
  assert.ok(!plan.availableJobIds.includes('j_shelf'));
  assert.ok(!plan.jobIds.includes('j_shelf'));
  assert.equal(plan.openEnded, true);
  assert.equal(plan.bufferMin, 0);
  assert.ok(plan.jobIds.length <= 3, 'open-ended still caps at 3 jobs');
});

test('out-of-stock steps are skipped and block later steps of the same part', () => {
  const state = makeState();
  const plan = generateSessionPlan(state, { ...OPTS, mode: 'job', jobIds: ['j_marine'], minutes: 'open' });
  const keys = plan.items.map(it => it.stepKey);
  assert.ok(!keys.includes('m3'), 'Ice Yellow is out');
  assert.ok(keys.includes('m1') && keys.includes('m2') && keys.includes('m4'));
});

test('by job: only the chosen jobs, in the chosen order', () => {
  const state = makeState();
  const plan = generateSessionPlan(state, { ...OPTS, mode: 'job', jobIds: ['j_bug', 'j_marine'], minutes: 'open' });
  assert.deepEqual([...new Set(plan.items.map(it => it.jobId))], ['j_bug', 'j_marine']);
  assert.equal(plan.items[0].jobId, 'j_bug');
  const capped = generateSessionPlan(state, { ...OPTS, mode: 'job', jobIds: ['j_bug', 'j_marine', 'j_captain', 'j_ork'], minutes: 'open' });
  assert.ok(!capped.jobIds.includes('j_ork'), 'a 4th job is ignored');
});

test('by paint: every step uses only palette paints, and recipe order is kept', () => {
  const state = makeState();
  const palette = ['blue', 'white', 'gold'];
  const plan = generateSessionPlan(state, { ...OPTS, mode: 'paint', paintIds: palette, minutes: 60 });
  assert.ok(plan.items.length > 0);
  for (const it of plan.items) assert.ok(it.paintIds.every(p => palette.includes(p)), `${it.stepKey} uses ${it.paintIds}`);
  // Captain's c2 (blue) needs c1 (black) first: black is not on the palette.
  assert.ok(!plan.items.some(it => it.stepKey === 'c2'));
  assertRecipeOrder(state, plan);
  // Same-paint steps sit next to each other: gold steps form one run.
  const goldRuns = plan.runs.filter(r => r.paintId === 'gold');
  assert.ok(goldRuns.length <= 1);
});

test('previewPaletteUnlocks counts the next runnable steps per job and names a missing paint', () => {
  const state = makeState();
  const res = previewPaletteUnlocks(state, ['blue', 'white', 'gold'], OPTS);
  const marine = res.jobs.find(j => j.jobId === 'j_marine');
  assert.deepEqual(marine.stepNums, [1, 2, 4]); // m3 needs Ice Yellow; m5 needs the wash
  const captain = res.jobs.find(j => j.jobId === 'j_captain');
  assert.equal(captain.stepCount, 0);
  assert.equal(captain.missingPaintId, 'black');
  assert.ok(!res.jobs.some(j => j.jobId === 'j_shelf'));
  assert.equal(res.totalSteps, res.jobs.reduce((n, j) => n + j.stepCount, 0));
});

test('rankPalettePaints puts paints shared by the most jobs first', () => {
  const state = makeState();
  const ranked = rankPalettePaints(state, OPTS);
  assert.equal(ranked[0].paintId, 'gold'); // marine, captain, ork
  assert.ok(ranked.find(r => r.paintId === 'gold').jobCount === 3);
});

test('a pinned job (started from its card) is always in the plan, first', () => {
  const state = makeState();
  const plan = generateSessionPlan(state, { ...OPTS, mode: 'time', minutes: 60, pinnedJobId: 'j_ork' });
  assert.equal(plan.items[0].jobId, 'j_ork');
});

test('groupPaintRuns joins consecutive steps that share a paint', () => {
  const paints = new Map(makeState().paints.map(p => [p.id, p]));
  const runs = groupPaintRuns([
    { paintIds: ['blue'], estMin: 5 }, { paintIds: ['blue', 'white'], estMin: 4 },
    { paintIds: ['gold'], estMin: 6 }, { paintIds: ['gold'], estMin: 3 }, { paintIds: ['blue'], estMin: 2 }
  ], paints);
  assert.deepEqual(runs.map(r => r.paintName), ['Calgar Blue', 'Retributor Armour', 'Calgar Blue']);
  assert.deepEqual(runs.map(r => r.itemIdxs), [[0, 1], [2, 3], [4]]);
  assert.equal(runs[1].estMin, 9);
});
