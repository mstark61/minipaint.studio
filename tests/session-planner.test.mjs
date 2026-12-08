// Unit tests for Phase 2: "I have X minutes" mini-session planner (src/state/sessionPlanner.js)
// Run: cd tests && node --test session-planner.test.mjs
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

const mods = loadModules([
  'src/state/stepProfile.js',
  'src/state/sessionPlanner.js'
]);
const { parseSpokenMinutes, getStepDryMinutes, generateRankedPlans } = mods['src/state/sessionPlanner.js'];

function makePlannerState() {
  return {
    paints: [
      { id: 'p_blue', name: 'Macragge Blue', paintType: 'Base', hex: '#0D407F', stock: 'in_stock' },
      { id: 'p_wash', name: 'Nuln Oil', paintType: 'Shade', hex: '#141414', stock: 'in_stock' },
      { id: 'p_gold', name: 'Retributor Armour', paintType: 'Metallic', hex: '#C39B4B', stock: 'in_stock' },
      { id: 'p_red', name: 'Mephiston Red', paintType: 'Base', hex: '#991115', stock: 'in_stock' },
      { id: 'p_edge', name: 'Calgar Blue', paintType: 'Layer', hex: '#4272B8', stock: 'in_stock' }
    ],
    recipes: [
      {
        id: 'rec_a',
        name: 'Armor Scheme',
        sections: [
          {
            id: 'sec_armor',
            partName: 'Armor',
            steps: [
              { id: 'st_1', paintId: 'p_blue', components: [{ paintId: 'p_blue', parts: 1 }], technique: 'Basecoat' },
              { id: 'st_2', paintId: 'p_wash', components: [{ paintId: 'p_wash', parts: 1 }], technique: 'All-Over Wash' },
              { id: 'st_3', paintId: 'p_edge', components: [{ paintId: 'p_edge', parts: 1 }], technique: 'Edge Highlight' }
            ]
          },
          {
            id: 'sec_trim',
            partName: 'Trim',
            steps: [
              { id: 'st_4', paintId: 'p_gold', components: [{ paintId: 'p_gold', parts: 1 }], technique: 'Basecoat' },
              { id: 'st_5', paintId: 'p_red', components: [{ paintId: 'p_red', parts: 1 }], technique: 'Layer' }
            ]
          }
        ]
      }
    ],
    jobs: [
      {
        id: 'job_1',
        title: 'Captain',
        modelCount: 1,
        status: 'base',
        queueOrder: 1,
        appliedRecipeIds: ['rec_a'],
        completedSteps: [],
        batchMatrix: {},
        stepSamples: [
          { id: 's1', stepKey: 'st_1', recipeId: 'rec_a', technique: 'Basecoat', paintType: 'Base', totalMin: 6, modelCount: 1, perModelMin: 6, excluded: false },
          { id: 's2', stepKey: 'st_1', recipeId: 'rec_a', technique: 'Basecoat', paintType: 'Base', totalMin: 6, modelCount: 1, perModelMin: 6, excluded: false },
          { id: 's3', stepKey: 'st_1', recipeId: 'rec_a', technique: 'Basecoat', paintType: 'Base', totalMin: 6, modelCount: 1, perModelMin: 6, excluded: false },
          { id: 's4', stepKey: 'st_2', recipeId: 'rec_a', technique: 'All-Over Wash', paintType: 'Shade', totalMin: 5, modelCount: 1, perModelMin: 5, excluded: false },
          { id: 's5', stepKey: 'st_4', recipeId: 'rec_a', technique: 'Basecoat', paintType: 'Metallic', totalMin: 5, modelCount: 1, perModelMin: 5, excluded: false },
          { id: 's6', stepKey: 'st_5', recipeId: 'rec_a', technique: 'Layer', paintType: 'Base', totalMin: 4, modelCount: 1, perModelMin: 4, excluded: false }
        ]
      },
      {
        id: 'job_2',
        title: 'Lieutenant',
        modelCount: 1,
        status: 'primed',
        queueOrder: 2,
        appliedRecipeIds: ['rec_a'],
        completedSteps: ['st_1', 'st_2', 'st_3', 'st_4'],
        batchMatrix: {},
        stepSamples: []
      }
    ]
  };
}

test('parseSpokenMinutes parses digits, spoken words, and hour phrases', () => {
  assert.equal(parseSpokenMinutes('I have twenty minutes'), 20);
  assert.equal(parseSpokenMinutes('I have forty five minutes'), 45);
  assert.equal(parseSpokenMinutes('I have 30 mins'), 30);
  assert.equal(parseSpokenMinutes('I have an hour'), 60);
  assert.equal(parseSpokenMinutes('I have half an hour'), 30);
  assert.equal(parseSpokenMinutes('next step'), null);
});

test('every generated plan fits within targetMinutes minus 3-minute cleanup buffer', () => {
  const state = makePlannerState();
  for (const mins of [10, 15, 20, 30, 45, 60]) {
    const res = generateRankedPlans(state, mins, { pulledPaintIds: ['p_blue'] });
    assert.equal(res.bufferMin, 3);
    assert.ok(res.plans.length > 0, `expected at least 1 plan for ${mins}m`);
    for (const p of res.plans) {
      assert.ok(p.totalEstMin <= mins - 3 + 0.01, `plan (${p.totalEstMin}m) exceeded usable window (${mins - 3}m)`);
      assert.ok(p.items.length > 0);
      // Verify monotonic start offsets
      for (let i = 1; i < p.items.length; i++) {
        assert.ok(p.items[i].startOffsetMin >= p.items[i - 1].startOffsetMin);
      }
    }
  }
});

test('reroll produces at least 5 distinct ranked plans when candidates allow', () => {
  const state = makePlannerState();
  const res = generateRankedPlans(state, 20);
  assert.ok(res.plans.length >= 5, `expected >= 5 ranked plans, got ${res.plans.length}`);
  const sigs = new Set(res.plans.map(p => p.items.map(i => `${i.jobId}:${i.stepKey}:${i.modelsCount}`).join('|')));
  assert.equal(sigs.size, res.plans.length, 'all ranked plans are distinct');
  // Sorted by descending score
  for (let i = 1; i < res.plans.length; i++) {
    assert.ok(res.plans[i - 1].score >= res.plans[i].score);
  }
});

test('dry-time hook assigns longer dry time to washes/shades than opaque basecoats', () => {
  assert.ok(getStepDryMinutes({ technique: 'All-Over Wash' }, 'Shade') >= 10);
  assert.ok(getStepDryMinutes({ technique: 'Basecoat' }, 'Base') <= 3);
});

test('low-confidence steps are flagged when sample count < 3 or default', () => {
  const state = makePlannerState();
  const res = generateRankedPlans(state, 45);
  const allItems = res.plans.flatMap(p => p.items);
  const st1Item = allItems.find(i => i.stepKey === 'st_1');
  const st3Item = allItems.find(i => i.stepKey === 'st_3');
  assert.ok(st1Item && st1Item.lowConfidence === false, 'st_1 has 3 samples -> high confidence');
  assert.ok(st3Item && st3Item.lowConfidence === true, 'st_3 has 0 samples -> low confidence');
});
