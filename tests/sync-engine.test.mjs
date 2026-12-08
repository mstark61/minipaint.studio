// Unit tests for the multi-device Smart Merge engine.
// Run: node --test tests/sync-engine.test.mjs   (no dependencies needed)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadEngine } from './load-engine.mjs';

const { createTracker, mergeSyncStates, deepEqual } = loadEngine();

// ---------------------------------------------------------------------------
// Helpers: a "device" holds a state plus the tracker that stamps its edits.
// ---------------------------------------------------------------------------

function baseState() {
  return {
    schemaVersion: 2,
    folders: [{ id: 'fld_1', name: 'Space Marines', targetPoints: 1000 }],
    paints: [
      { id: 'pnt_1', brand: 'Citadel', name: 'Macragge Blue', productNumber: '21-07', setName: 'Base', paintType: 'Base', hex: '#0D407F', stock: 'in_stock' },
      { id: 'pnt_2', brand: 'Citadel', name: 'Nuln Oil', productNumber: '24-14', setName: 'Shade', paintType: 'Shade', hex: '#141414', stock: 'low' }
    ],
    recipes: [{
      id: 'rec_1', name: 'Ultramarine Armour', folderId: 'fld_1', tags: [], notes: '',
      sections: [{ id: 'sec_1', partName: 'Armour', steps: [
        { id: 'st_1', paintId: 'pnt_1', components: [{ paintId: 'pnt_1', parts: 1 }], technique: 'Basecoat', medium: '', note: '' },
        { id: 'st_2', paintId: 'pnt_2', components: [{ paintId: 'pnt_2', parts: 1 }], technique: 'Recess Shade', medium: '', note: '' },
        { id: 'st_3', paintId: 'pnt_1', components: [{ paintId: 'pnt_1', parts: 1 }], technique: 'Layer', medium: '', note: '' }
      ] }]
    }],
    jobs: [
      {
        id: 'job_1', title: 'Intercessors', jobType: 'unit', modelCount: 5, points: 80, folderId: 'fld_1',
        tags: ['infantry'], status: 'wip', queueOrder: 1, paintIds: ['pnt_1', 'pnt_2'], appliedRecipeIds: ['rec_1'],
        completedSteps: ['st_1'], batchMatrix: { st_1: [0, 1, 2, 3, 4] },
        stepDoneAt: { st_1: 1000 }, batchDoneAt: { 'st_1:0': 900, 'st_1:1': 950 }, stepSamples: [],
        subAssemblies: [],
        timeLogs: [{ id: 'tl_1', minutes: 30, date: '2026-12-01', source: 'timer', note: '' }],
        photos: [], notes: 'Base coat done', createdAt: 1, updatedAt: 1
      },
      {
        id: 'job_2', title: 'Captain', jobType: 'single', modelCount: 1, points: 95, folderId: 'fld_1',
        tags: [], status: 'primed', queueOrder: 2, paintIds: [], appliedRecipeIds: [],
        completedSteps: [], batchMatrix: {}, stepDoneAt: {}, batchDoneAt: {}, stepSamples: [],
        subAssemblies: [], timeLogs: [], photos: [],
        notes: '', createdAt: 1, updatedAt: 1
      }
    ],
    shoppingExtras: [],
    palettes: [
      { id: 'pal_1', name: 'Ultramarine Triad', source: 'generator', harmony: 'triadic', notes: '', colors: [{ id: 'c1', hex: '#0D407F', role: 'primary', share: 60, locked: false, paintId: 'pnt_1', matchStatus: 'Owned' }], sourceMeta: {}, createdAt: 1, updatedAt: 1 }
    ],
    activeTimer: null,
    updatedAt: 1
  };
}

let clock = 1_000_000;
const tick = () => (clock += 1000);

class Device {
  constructor(name, state) {
    this.name = name;
    this.tracker = createTracker();
    this.state = structuredClone(state);
    this.tracker.track(this.state);
  }
  edit(fn) {
    fn(this.state);
    this.tracker.stamp(this.state, tick());
    return this;
  }
  // Pull another device's exported file into this one (what Smart Merge does)
  pull(other) {
    const result = mergeSyncStates(this.state, structuredClone(other.state), { now: tick() });
    this.state = result.merged;
    this.tracker.track(this.state);
    return result;
  }
  job(id) { return this.state.jobs.find(j => j.id === id); }
  paint(id) { return this.state.paints.find(p => p.id === id); }
}

// Two devices that are already in sync with each other
function pair() {
  const a = new Device('desktop', baseState());
  const b = new Device('phone', baseState());
  return { a, b };
}

// Content equality ignoring array order of entities and sync bookkeeping
function canonical(state) {
  const s = structuredClone(state);
  delete s.syncMeta;
  delete s.updatedAt;
  for (const coll of ['folders', 'paints', 'recipes', 'jobs', 'shoppingExtras', 'palettes']) {
    s[coll] = (s[coll] || []).slice().sort((x, y) => String(x.id).localeCompare(String(y.id)));
  }
  for (const j of s.jobs) {
    delete j.updatedAt;
    delete j.queueOrder;
    for (const k of ['tags', 'paintIds', 'appliedRecipeIds', 'completedSteps']) j[k] = [...j[k]].map(String).sort();
    for (const k of ['timeLogs', 'photos', 'subAssemblies', 'stepSamples']) j[k] = [...(j[k] || [])].sort((x, y) => x.id.localeCompare(y.id));
    for (const k of Object.keys(j.batchMatrix)) j.batchMatrix[k] = [...j.batchMatrix[k]].sort();
  }
  for (const pal of s.palettes) delete pal.updatedAt;
  return s;
}

// ---------------------------------------------------------------------------
// Bugs in the old merge that this engine fixes
// ---------------------------------------------------------------------------

test('a job deleted on one device stays deleted after merging', () => {
  const { a, b } = pair();
  a.edit(s => { s.jobs = s.jobs.filter(j => j.id !== 'job_2'); });
  const r = b.pull(a);
  assert.equal(b.job('job_2'), undefined);
  assert.equal(r.changes.filter(c => c.type === 'removed').length, 1);
  assert.equal(r.changes[0].label, 'Captain');

  // ...and merging back the other way does not resurrect it
  a.pull(b);
  assert.equal(a.job('job_2'), undefined);
});

test('an unchecked step stays unchecked after merging', () => {
  const { a, b } = pair();
  a.edit(s => {
    const j = s.jobs[0];
    j.completedSteps = [];
    j.batchMatrix.st_1 = [];
  });
  b.pull(a);
  assert.deepEqual(b.job('job_1').completedSteps, []);
  assert.deepEqual(b.job('job_1').batchMatrix.st_1, []);
});

test('the newest stock change wins in both directions', () => {
  const { a, b } = pair();
  a.edit(s => { s.paints[0].stock = 'out'; });
  b.edit(s => { s.paints[0].stock = 'low'; }); // later edit
  a.pull(b);
  b.pull(a);
  assert.equal(a.paint('pnt_1').stock, 'low');
  assert.equal(b.paint('pnt_1').stock, 'low');
});

test('an older incoming stock value no longer overwrites a newer local one', () => {
  const { a, b } = pair();
  b.edit(s => { s.paints[1].stock = 'in_stock'; }); // bought more Nuln Oil on the phone
  a.edit(s => { s.paints[1].notesTouched = true; }); // unrelated later edit on desktop
  a.pull(b);
  assert.equal(a.paint('pnt_2').stock, 'in_stock');
  // Pulling an old copy of A (from before the stock change) must not revert it
  const stale = new Device('stale', baseState());
  a.pull(stale);
  assert.equal(a.paint('pnt_2').stock, 'in_stock');
});

test('a recipe edited to have fewer steps keeps the edit', () => {
  const { a, b } = pair();
  a.edit(s => { s.recipes[0].sections[0].steps.pop(); });
  b.pull(a);
  assert.equal(b.state.recipes[0].sections[0].steps.length, 2);
});

// ---------------------------------------------------------------------------
// Concurrent work on two devices is combined, not lost
// ---------------------------------------------------------------------------

test('different steps checked off on each device are both kept', () => {
  const { a, b } = pair();
  a.edit(s => { s.jobs[0].completedSteps.push('st_2'); });
  b.edit(s => { s.jobs[0].completedSteps.push('st_3'); });
  a.pull(b);
  b.pull(a);
  assert.deepEqual([...a.job('job_1').completedSteps].sort(), ['st_1', 'st_2', 'st_3']);
  assert.deepEqual(canonical(a.state), canonical(b.state));
});

test('time logged on both devices is added together', () => {
  const { a, b } = pair();
  a.edit(s => { s.jobs[0].timeLogs.push({ id: 'tl_a', minutes: 45, date: '2026-12-04', source: 'timer', note: '' }); });
  b.edit(s => { s.jobs[0].timeLogs.push({ id: 'tl_b', minutes: 20, date: '2026-12-04', source: 'manual', note: '' }); });
  b.pull(a);
  const total = b.job('job_1').timeLogs.reduce((m, t) => m + t.minutes, 0);
  assert.equal(total, 95);
});

test('a deleted time log stays deleted', () => {
  const { a, b } = pair();
  a.edit(s => { s.jobs[0].timeLogs = []; });
  b.pull(a);
  assert.equal(b.job('job_1').timeLogs.length, 0);
});

test('editing a job on one device after it was deleted on the other keeps it', () => {
  const { a, b } = pair();
  a.edit(s => { s.jobs = s.jobs.filter(j => j.id !== 'job_2'); });
  b.edit(s => { s.jobs[1].status = 'wip'; }); // later edit wins over the earlier delete
  a.pull(b);
  assert.equal(a.job('job_2').status, 'wip');
});

test('different fields edited on the same job are both kept', () => {
  const { a, b } = pair();
  a.edit(s => { s.jobs[0].notes = 'Edge highlights next'; });
  b.edit(s => { s.jobs[0].status = 'based'; });
  a.pull(b);
  b.pull(a);
  for (const d of [a, b]) {
    assert.equal(d.job('job_1').notes, 'Edge highlights next');
    assert.equal(d.job('job_1').status, 'based');
  }
});

test('new items on both devices all arrive', () => {
  const { a, b } = pair();
  a.edit(s => { s.jobs.push({ ...structuredClone(s.jobs[1]), id: 'job_a', title: 'Dreadnought', queueOrder: 3 }); });
  b.edit(s => { s.jobs.push({ ...structuredClone(s.jobs[1]), id: 'job_b', title: 'Lieutenant', queueOrder: 3 }); });
  a.pull(b);
  assert.ok(a.job('job_a') && a.job('job_b'));
  const orders = a.state.jobs.map(j => j.queueOrder);
  assert.equal(new Set(orders).size, orders.length, 'queue positions stay unique');
});

// ---------------------------------------------------------------------------
// Safety properties
// ---------------------------------------------------------------------------

test('merging the same file twice changes nothing the second time', () => {
  const { a, b } = pair();
  a.edit(s => { s.jobs[0].status = 'done'; s.paints[0].stock = 'out'; });
  const first = b.pull(a);
  assert.ok(first.changes.length > 0);
  const second = b.pull(a);
  assert.equal(second.changes.length, 0);
});

test('merging an older copy of yourself changes nothing', () => {
  const a = new Device('desktop', baseState());
  const old = structuredClone(a.state);
  a.edit(s => { s.jobs[0].status = 'done'; s.jobs = s.jobs.filter(j => j.id !== 'job_2'); });
  const r = mergeSyncStates(a.state, old);
  assert.equal(r.changes.length, 0);
  assert.equal(r.merged.jobs.length, 1);
  assert.equal(r.merged.jobs[0].status, 'done');
});

test('data saved before the upgrade merges as a union, losing nothing', () => {
  const local = baseState();
  const remote = baseState();
  remote.jobs.push({ ...structuredClone(remote.jobs[1]), id: 'job_r', title: 'From phone' });
  remote.jobs[0].completedSteps.push('st_2');
  remote.jobs[0].timeLogs.push({ id: 'tl_r', minutes: 10, date: '2026-12-02', source: 'timer', note: '' });
  local.jobs = local.jobs.filter(j => j.id !== 'job_2'); // no tombstone: old data can't express deletes
  const { merged } = mergeSyncStates(local, remote);
  const j1 = merged.jobs.find(j => j.id === 'job_1');
  assert.ok(merged.jobs.find(j => j.id === 'job_r'));
  assert.ok(merged.jobs.find(j => j.id === 'job_2'), 'legacy union keeps it');
  assert.deepEqual([...j1.completedSteps].sort(), ['st_1', 'st_2']);
  assert.equal(j1.timeLogs.length, 2);
});

test('the same paint added on both devices is merged into one and references follow', () => {
  const { a, b } = pair();
  const newPaint = (id) => ({ id, brand: 'Pro Acryl', name: 'Bold Titanium White', productNumber: 'MPA-001', setName: 'Core', paintType: 'Base', hex: '#FFFFFF', stock: 'in_stock' });
  a.edit(s => { s.paints.push(newPaint('pnt_a')); });
  b.edit(s => { s.paints.push(newPaint('pnt_b')); s.jobs[1].paintIds.push('pnt_b'); });
  a.pull(b);
  const whites = a.state.paints.filter(p => p.name === 'Bold Titanium White');
  assert.equal(whites.length, 1);
  assert.deepEqual(a.job('job_2').paintIds, ['pnt_a']);
});

test('the change list names what will be added, updated and removed', () => {
  const { a, b } = pair();
  a.edit(s => {
    s.jobs[0].status = 'done';
    s.paints = s.paints.filter(p => p.id !== 'pnt_2');
    s.folders.push({ id: 'fld_2', name: 'Tyranids', targetPoints: 500 });
  });
  const { changes } = b.pull(a);
  const by = t => changes.filter(c => c.type === t).map(c => c.label);
  assert.deepEqual(by('added'), ['Tyranids']);
  assert.deepEqual(by('removed'), ['Citadel Nuln Oil']);
  assert.deepEqual(by('updated'), ['Intercessors']);
  assert.ok(changes.find(c => c.type === 'updated').fields.includes('status'));
});

test('stamping only records what actually changed', () => {
  const tracker = createTracker();
  const s = baseState();
  tracker.track(s);
  assert.equal(tracker.stamp(s, 5), 0);
  s.jobs[0].notes = 'x';
  s.jobs[0].completedSteps.push('st_2');
  assert.equal(tracker.stamp(s, 6), 2);
  assert.equal(s.syncMeta.t['jobs/job_1.notes'], 6);
  assert.equal(s.syncMeta.t['jobs/job_1.completedSteps["st_2"]'], 6);
});

test('step timestamps (stepDoneAt, batchDoneAt) and stepSamples merge across two devices', () => {
  const { a, b } = pair();
  // Device A ticks st_2 and adds a sample; Device B ticks st_3, adds a batch timestamp, and removes st_1:0
  a.edit(s => {
    const j = s.jobs[0];
    j.completedSteps.push('st_2');
    j.stepDoneAt.st_2 = 2000;
    j.stepSamples.push({ id: 'ss_a1', stepKey: 'st_2', recipeId: 'rec_1', technique: 'Recess Shade', paintType: 'Shade', totalMin: 6, modelCount: 5, perModelMin: 1.2, excluded: false, editedMin: null });
  });
  b.edit(s => {
    const j = s.jobs[0];
    j.completedSteps.push('st_3');
    j.stepDoneAt.st_3 = 3000;
    j.batchDoneAt['st_2:0'] = 2500;
    delete j.batchDoneAt['st_1:0'];
    j.stepSamples.push({ id: 'ss_b1', stepKey: 'st_3', recipeId: 'rec_1', technique: 'Layer', paintType: 'Base', totalMin: 15, modelCount: 5, perModelMin: 3, excluded: false, editedMin: null });
  });

  a.pull(b);
  b.pull(a);

  assert.equal(a.job('job_1').stepDoneAt.st_2, 2000);
  assert.equal(a.job('job_1').stepDoneAt.st_3, 3000);
  assert.equal(a.job('job_1').batchDoneAt['st_2:0'], 2500);
  assert.equal(a.job('job_1').batchDoneAt['st_1:0'], undefined, 'deleted batch timestamp stays deleted');
  assert.equal(a.job('job_1').stepSamples.length, 2);

  // Device B excludes ss_a1 -> propagates to Device A
  b.edit(s => {
    const samp = s.jobs[0].stepSamples.find(x => x.id === 'ss_a1');
    samp.excluded = true;
  });
  a.pull(b);
  assert.equal(a.job('job_1').stepSamples.find(x => x.id === 'ss_a1').excluded, true);
  assert.ok(deepEqual(canonical(a.state), canonical(b.state)));
});

test('palettes sync across two devices with per-field edits and deletion tombstones', () => {
  const { a, b } = pair();
  a.edit(s => {
    s.palettes.push({ id: 'pal_a', name: 'Crimson Gold', source: 'photo', harmony: 'complementary', notes: '', colors: [{ id: 'ca1', hex: '#B91C1C', role: 'primary', share: 60, locked: false, paintId: '', matchStatus: 'Buy?' }], sourceMeta: {}, createdAt: 10, updatedAt: 10 });
  });
  b.edit(s => {
    s.palettes[0].name = 'Ultramarine Updated';
  });
  a.pull(b);
  b.pull(a);
  assert.equal(a.state.palettes.length, 2);
  assert.equal(a.state.palettes.find(p => p.id === 'pal_1').name, 'Ultramarine Updated');
  assert.ok(b.state.palettes.some(p => p.id === 'pal_a'));

  // Delete pal_a on device B -> stays deleted on device A
  b.edit(s => { s.palettes = s.palettes.filter(p => p.id !== 'pal_a'); });
  a.pull(b);
  assert.equal(a.state.palettes.find(p => p.id === 'pal_a'), undefined);
  assert.ok(deepEqual(canonical(a.state), canonical(b.state)));
});

// ---------------------------------------------------------------------------
// Randomized check: devices converge whatever order they sync in
// ---------------------------------------------------------------------------

function rng(seed) {
  let x = seed >>> 0 || 1;
  return () => ((x ^= x << 13, x ^= x >>> 17, x ^= x << 5) >>> 0) / 4294967296;
}

function randomEdit(d, r, n) {
  const pick = arr => arr[Math.floor(r() * arr.length)];
  const ops = [
    s => { const j = pick(s.jobs); if (j) j.status = pick(['unbuilt', 'built', 'primed', 'base', 'shade', 'highlight', 'details', 'edge_highlight', 'basing', 'varnished', 'done']); },
    s => { const j = pick(s.jobs); if (j) j.notes = `note ${n}`; },
    s => { const j = pick(s.jobs); if (!j) return; const st = pick(['st_1', 'st_2', 'st_3']);
      const removing = j.completedSteps.includes(st);
      j.completedSteps = removing ? j.completedSteps.filter(x => x !== st) : [...j.completedSteps, st];
      j.stepDoneAt = j.stepDoneAt || {};
      if (removing) delete j.stepDoneAt[st]; else j.stepDoneAt[st] = 10000 + n; },
    s => { const j = pick(s.jobs); if (!j) return; const bk = `${pick(['st_1', 'st_2'])}:${Math.floor(r() * 3)}`;
      j.batchDoneAt = j.batchDoneAt || {};
      if (bk in j.batchDoneAt) delete j.batchDoneAt[bk]; else j.batchDoneAt[bk] = 20000 + n; },
    s => { const j = pick(s.jobs); if (!j) return; j.stepSamples = j.stepSamples || [];
      j.stepSamples.push({ id: `ss_${d.name}_${n}`, stepKey: pick(['st_1', 'st_2']), recipeId: 'rec_1', technique: 'Layer', paintType: 'Base', totalMin: 5 + (n % 7), modelCount: 1, perModelMin: 5 + (n % 7), excluded: false, editedMin: null }); },
    s => { const j = pick(s.jobs); if (j && j.stepSamples && j.stepSamples.length) { const samp = pick(j.stepSamples); samp.excluded = !samp.excluded; } },
    s => { const j = pick(s.jobs); if (j) j.timeLogs.push({ id: `tl_${d.name}_${n}`, minutes: 5, date: '2026-12-05', source: 'timer', note: '' }); },
    s => { const j = pick(s.jobs); if (j && j.timeLogs.length) j.timeLogs.splice(Math.floor(r() * j.timeLogs.length), 1); },
    s => { const p = pick(s.paints); if (p) p.stock = pick(['in_stock', 'low', 'out']); },
    s => { s.jobs.push({ ...structuredClone(baseState().jobs[1]), id: `job_${d.name}_${n}`, title: `New ${n}`, queueOrder: 100 + n }); },
    s => { if (s.jobs.length > 1) s.jobs.splice(Math.floor(r() * s.jobs.length), 1); },
    s => { const p = pick(s.paints); if (p) p.hex = '#' + Math.floor(r() * 0xffffff).toString(16).padStart(6, '0'); },
    s => { s.palettes = s.palettes || []; s.palettes.push({ id: `pal_${d.name}_${n}`, name: `Pal ${n}`, source: 'generator', harmony: pick(['complementary', 'triadic', 'analogous']), notes: '', colors: [{ id: `c_${n}`, hex: '#2563EB', role: 'primary', share: 60, locked: false, paintId: '', matchStatus: 'Owned' }], sourceMeta: {}, createdAt: n, updatedAt: n }); },
    s => { const pal = pick(s.palettes || []); if (pal) pal.name = `Renamed ${n}`; },
    s => { if (s.palettes && s.palettes.length > 1) s.palettes.splice(Math.floor(r() * s.palettes.length), 1); }
  ];
  d.edit(pick(ops));
}

test('devices always converge to the same data (randomized, 300 runs)', () => {
  for (let seed = 1; seed <= 300; seed++) {
    const r = rng(seed);
    const devices = [new Device('a', baseState()), new Device('b', baseState()), new Device('c', baseState())];
    let n = 0;
    for (let round = 0; round < 6; round++) {
      for (const d of devices) {
        const edits = Math.floor(r() * 3);
        for (let k = 0; k < edits; k++) randomEdit(d, r, n++);
      }
      // random partial syncs
      const x = devices[Math.floor(r() * 3)];
      const y = devices[Math.floor(r() * 3)];
      if (x !== y) x.pull(y);
    }
    // full sync: everyone pulls everyone twice
    for (let pass = 0; pass < 2; pass++) {
      for (const x of devices) for (const y of devices) if (x !== y) x.pull(y);
    }
    const [c0, c1, c2] = devices.map(d => canonical(d.state));
    assert.ok(deepEqual(c0, c1) && deepEqual(c1, c2), `devices diverged for seed ${seed}`);
  }
});
