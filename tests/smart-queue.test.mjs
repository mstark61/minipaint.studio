// Unit tests for Phase 4: Smart Queueing engine (src/state/smartQueue.js)
// Run: cd tests && node --test smart-queue.test.mjs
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
  'src/state/smartQueue.js'
]);
const {
  DEFAULT_DRY_MINUTES,
  percentile,
  learnDryTimeProfiles,
  resolveStepDryMinutes,
  rankNextSteps,
  findColorRunSteps,
  optimizeSessionOrder
} = mods['src/state/smartQueue.js'];

function makeSmartState() {
  return {
    paints: [
      { id: 'p_blue', name: 'Macragge Blue', paintType: 'Base', hex: '#0D407F', stock: 'in_stock' },
      { id: 'p_wash', name: 'Nuln Oil', paintType: 'Shade', hex: '#141414', stock: 'in_stock' },
      { id: 'p_ochre', name: 'Tau Light Ochre', paintType: 'Layer', hex: '#BC6B10', stock: 'in_stock' },
      { id: 'p_gold', name: 'Retributor Armour', paintType: 'Metallic', hex: '#C39B4B', stock: 'in_stock' }
    ],
    recipes: [
      {
        id: 'rec_1',
        name: 'Marine Scheme',
        sections: [
          {
            id: 'sec_a',
            partName: 'Armor',
            steps: [
              { id: 's1', paintId: 'p_blue', components: [{ paintId: 'p_blue', parts: 1 }], technique: 'Basecoat' },
              { id: 's2', paintId: 'p_wash', components: [{ paintId: 'p_wash', parts: 1 }], technique: 'All-Over Wash' },
              { id: 's3', paintId: 'p_ochre', components: [{ paintId: 'p_ochre', parts: 1 }], technique: 'Layer' }
            ]
          },
          {
            id: 'sec_b',
            partName: 'Trim',
            steps: [
              { id: 's4', paintId: 'p_gold', components: [{ paintId: 'p_gold', parts: 1 }], technique: 'Basecoat' },
              { id: 's5', paintId: 'p_ochre', components: [{ paintId: 'p_ochre', parts: 1 }], technique: 'Edge Highlight' }
            ]
          }
        ]
      }
    ],
    jobs: [
      {
        id: 'job_1', title: 'Blood Angels', modelCount: 1, status: 'base', queueOrder: 1,
        appliedRecipeIds: ['rec_1'], completedSteps: [], batchMatrix: {}, stepDoneAt: {}, batchDoneAt: {}, stepSamples: []
      },
      {
        id: 'job_2', title: 'Crisis Suits', modelCount: 1, status: 'base', queueOrder: 2,
        appliedRecipeIds: ['rec_1'], completedSteps: ['s1', 's2'], batchMatrix: {}, stepDoneAt: {}, batchDoneAt: {}, stepSamples: []
      },
      {
        id: 'job_3', title: 'Pathfinders', modelCount: 1, status: 'primed', queueOrder: 3,
        appliedRecipeIds: ['rec_1'], completedSteps: ['s1', 's2'], batchMatrix: {}, stepDoneAt: {}, batchDoneAt: {}, stepSamples: []
      }
    ]
  };
}

test('dry-time learning math: 25th percentile, 3-virtual-sample blending, and 0.5x-4x clamp', () => {
  assert.equal(percentile([10, 20, 30, 40, 50], 0.25), 20);

  const MIN = 60_000;
  const t0 = 1_000_000;
  const state = makeSmartState();
  // Create 5 jobs with observed Shade->next gaps: [2, 2, 2, 2, 2] min (very small -> tests 0.5x clamp: 0.5 * 15 = 7.5)
  state.jobs = Array.from({ length: 5 }, (_, i) => ({
    id: `j_fast_${i}`, title: `Fast ${i}`, modelCount: 1, status: 'base', queueOrder: i + 1,
    appliedRecipeIds: ['rec_1'], completedSteps: ['s1', 's2', 's3'], batchMatrix: {},
    stepDoneAt: { s1: t0, s2: t0 + 10 * MIN, s3: t0 + 12 * MIN }, // s2 (shade) -> s3 gap = 2m
    batchDoneAt: {}, stepSamples: []
  }));
  const fastLearned = learnDryTimeProfiles(state);
  const shadeFast = fastLearned.byCategory.get('shade');
  assert.ok(shadeFast);
  // Blended = (3*15 + 5*2)/(3+5) = 55/8 = 6.875 -> clamped to 0.5*15 = 7.5
  assert.equal(shadeFast.minutes, 7.5, 'clamps to 0.5x default');

  // Very long gaps (120m for Layer/Base where default = 3 -> blended > 4x = 12 -> clamped to 12)
  state.jobs = Array.from({ length: 6 }, (_, i) => ({
    id: `j_slow_${i}`, title: `Slow ${i}`, modelCount: 1, status: 'base', queueOrder: i + 1,
    appliedRecipeIds: ['rec_1'], completedSteps: ['s1', 's2'], batchMatrix: {},
    stepDoneAt: { s1: t0, s2: t0 + 120 * MIN }, // s1 (base, default 3m) -> s2 gap = 120m
    batchDoneAt: {}, stepSamples: []
  }));
  const slowLearned = learnDryTimeProfiles(state);
  const baseSlow = slowLearned.byCategory.get('base');
  assert.equal(baseSlow.minutes, 12, 'clamps to 4x default (4 * 3 = 12)');

  // Per-step dryMinutes override takes precedence over learned & default
  const ov = resolveStepDryMinutes({ technique: 'All-Over Wash', dryMinutes: 22 }, 'Shade', fastLearned);
  assert.equal(ov.minutes, 22);
  assert.equal(ov.source, 'override');
  assert.equal(DEFAULT_DRY_MINUTES.contrast, 20);
  assert.equal(DEFAULT_DRY_MINUTES.varnish, 120);
});

test('next-step ranking excludes drying parts and prioritizes dry-window fit, palette, and queue order', () => {
  const state = makeSmartState();
  const now = 5_000_000;
  // Blood Angels Armor (sec_a) is drying for 15m
  const dryTimers = [{ id: 'job_1::sec_a', jobId: 'job_1', sectionId: 'sec_a', endsAt: now + 15 * 60000 }];
  // p_ochre is on the active palette
  const ranked = rankNextSteps(state, ['job_1', 'job_2'], {
    now,
    dryTimers,
    activePalette: new Set(['p_ochre']),
    lastUsedPaintIds: ['p_ochre']
  });
  assert.ok(ranked.length > 0);
  // job_1::sec_a must NOT appear because it is drying
  assert.ok(!ranked.some(r => r.jobId === 'job_1' && r.sectionId === 'sec_a'), 'excludes drying part');
  // job_2::sec_a (s3 using p_ochre, on palette + continuity + fits dry window) should rank #1
  assert.equal(ranked[0].jobId, 'job_2');
  assert.equal(ranked[0].stepKey, 's3');
});

test('color-run detection respects recipe step order and prioritizes loaded jobs before queued jobs', () => {
  const state = makeSmartState();
  // On job_1, s3 (p_ochre) is blocked behind s1 and s2, and s5 (p_ochre) is blocked behind s4 -> job_1 must NOT match!
  // On job_2 (loaded) and job_3 (queued), s1 and s2 are done so s3 (p_ochre) IS next in recipe order!
  const run = findColorRunSteps(state, ['p_ochre'], ['job_1', 'job_2'], [], 1_000_000);
  assert.ok(run);
  assert.equal(run.paintId, 'p_ochre');
  assert.equal(run.loadedMatches.length, 1);
  assert.equal(run.loadedMatches[0].jobId, 'job_2');
  assert.equal(run.queuedMatches.length, 1);
  assert.equal(run.queuedMatches[0].jobId, 'job_3');
  assert.ok(!run.allMatches.some(m => m.jobId === 'job_1'), 'does not skip ahead in recipe order on job_1');
});

test('palette-change-minimizing optimizer never breaks within-part recipe order and runs < 50ms for 4 jobs (~40 steps)', () => {
  const state = makeSmartState();
  // Build 4 jobs × 2 parts × 5 steps = 40 steps
  const bigRecipe = {
    id: 'rec_big',
    name: '40-step bench',
    sections: [
      {
        id: 'sec_1', partName: 'Armor',
        steps: [
          { id: 'b1', paintId: 'p_blue', components: [{ paintId: 'p_blue', parts: 1 }], technique: 'Basecoat' },
          { id: 'b2', paintId: 'p_wash', components: [{ paintId: 'p_wash', parts: 1 }], technique: 'All-Over Wash' },
          { id: 'b3', paintId: 'p_ochre', components: [{ paintId: 'p_ochre', parts: 1 }], technique: 'Layer' },
          { id: 'b4', paintId: 'p_gold', components: [{ paintId: 'p_gold', parts: 1 }], technique: 'Layer' },
          { id: 'b5', paintId: 'p_blue', components: [{ paintId: 'p_blue', parts: 1 }], technique: 'Edge Highlight' }
        ]
      },
      {
        id: 'sec_2', partName: 'Trim',
        steps: [
          { id: 't1', paintId: 'p_gold', components: [{ paintId: 'p_gold', parts: 1 }], technique: 'Basecoat' },
          { id: 't2', paintId: 'p_wash', components: [{ paintId: 'p_wash', parts: 1 }], technique: 'Recess Shade' },
          { id: 't3', paintId: 'p_gold', components: [{ paintId: 'p_gold', parts: 1 }], technique: 'Layer' },
          { id: 't4', paintId: 'p_ochre', components: [{ paintId: 'p_ochre', parts: 1 }], technique: 'Edge Highlight' },
          { id: 't5', paintId: 'p_blue', components: [{ paintId: 'p_blue', parts: 1 }], technique: 'Glaze' }
        ]
      }
    ]
  };
  state.recipes = [bigRecipe];
  state.jobs = [1, 2, 3, 4].map(i => ({
    id: `j_${i}`, title: `Squad ${i}`, modelCount: 5, status: 'base', queueOrder: i,
    appliedRecipeIds: ['rec_big'], completedSteps: [], batchMatrix: {}, stepDoneAt: {}, batchDoneAt: {}, stepSamples: []
  }));

  const res = optimizeSessionOrder(state, ['j_1', 'j_2', 'j_3', 'j_4']);
  assert.equal(res.orderedSteps.length, 40);
  assert.ok(res.elapsedMs < 50, `expected < 50ms, took ${res.elapsedMs}ms`);
  assert.ok(res.optimizedChanges <= res.baselineChanges, `optimized (${res.optimizedChanges}) should be <= baseline (${res.baselineChanges})`);
  assert.ok(res.savedChanges > 0, `expected to save paint changes across 4 identical squads, saved ${res.savedChanges}`);

  // Verify hard constraint: within every (jobId, sectionId), stepIdx is strictly increasing!
  const lastIdxByPart = new Map();
  for (const node of res.orderedSteps) {
    const prev = lastIdxByPart.get(node.partKey);
    if (prev != null) {
      assert.ok(node.stepIdx > prev, `violated recipe order in ${node.partKey}: ${node.stepIdx} after ${prev}`);
    }
    lastIdxByPart.set(node.partKey, node.stepIdx);
  }
});
