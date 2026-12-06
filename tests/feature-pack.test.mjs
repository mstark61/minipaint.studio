// Unit tests for the new feature pack:
// - Photo Studio value & contrast analyzer (src/utils/image.js)
// - Paint Rack Coverage Map & Duplicate Detector (src/views/rackMap.js)
// - Recipe QR Code & URL Hash codec (src/utils/recipeShare.js)
// - Pile of Potential Backlog Analytics (src/views/statsView.js)
// Run: cd tests && node --test feature-pack.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { INDEX_HTML } from './load-engine.mjs';

function loadModules(names) {
  const html = readFileSync(INDEX_HTML, 'utf8');
  const modules = Object.create(null);
  // Provide minimal stubs for browser-only modules when running in Node
  modules['src/db/storage.js'] = { uid: p => `${p}_1` };
  modules['src/state/store.js'] = {
    store: { state: { paints: [], recipes: [], jobs: [], folders: [] }, getFolderName: () => '', getPaint: () => null, resolveStepInfo: () => ({ swatchHex: '#888', label: '' }) },
    STATUS_FLOW: ['unbuilt', 'primed', 'wip', 'based', 'done'],
    STATUS_LABELS: { unbuilt: 'Unbuilt', primed: 'Primed', wip: 'WIP', based: 'Based', done: 'Done' },
    STOCK_LABELS: { in_stock: 'In Stock', low: 'Low', out: 'Out / Need' },
    formatMinutes: m => `${m}m`,
    esc: s => String(s ?? ''),
    toast: () => {},
    showModal: () => {},
    closeModal: () => {}
  };
  modules['src/views/catalogView.js'] = { openFoldersModal: () => {} };
  modules['src/views/achievementsView.js'] = { renderAchievementsSummaryCard: () => '', openAchievementsModal: () => {} };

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
  'src/data/masterPaints.js',
  'src/utils/color.js',
  'src/utils/image.js',
  'src/views/rackMap.js',
  'src/utils/recipeShare.js',
  'src/views/statsView.js'
]);

const { analyzeRgbaValues } = mods['src/utils/image.js'];
const { buildRackCoverageMap, suggestGapPaints, findRackDuplicates } = mods['src/views/rackMap.js'];
const { encodeQrMatrix, generateQrSvg, encodeRecipeToHash, decodeRecipeFromHash } = mods['src/utils/recipeShare.js'];
const { computeBacklogAnalytics } = mods['src/views/statsView.js'];

test('analyzeRgbaValues distinguishes high-contrast vs. flat midtone images', () => {
  // 50% near-black, 50% near-white
  const highContrast = new Uint8ClampedArray(400);
  for (let i = 0; i < 400; i += 4) {
    const v = i < 200 ? 10 : 245;
    highContrast[i] = v; highContrast[i + 1] = v; highContrast[i + 2] = v; highContrast[i + 3] = 255;
  }
  const hi = analyzeRgbaValues(highContrast);
  assert.equal(hi.shadowPct, 50);
  assert.equal(hi.highlightPct, 50);
  assert.equal(hi.midtonePct, 0);
  assert.ok(hi.contrastScore >= 90, `expected high contrast score, got ${hi.contrastScore}`);
  assert.equal(hi.verdict, 'Strong contrast');

  // 100% flat mid-grey
  const flat = new Uint8ClampedArray(400);
  for (let i = 0; i < 400; i += 4) {
    flat[i] = 128; flat[i + 1] = 128; flat[i + 2] = 128; flat[i + 3] = 255;
  }
  const fl = analyzeRgbaValues(flat);
  assert.equal(fl.midtonePct, 100);
  assert.equal(fl.contrastScore, 0);
  assert.match(fl.verdict, /Flat/);
});

test('Rack Coverage Map buckets owned paints, excludes Out paints, and suggests catalog gap fills', () => {
  const rack = [
    { id: 'p1', brand: 'Citadel', name: 'Mephiston Red', paintType: 'Base', hex: '#991115', stock: 'in_stock' },
    { id: 'p2', brand: 'Pro Acryl', name: 'Bold Titanium White', paintType: 'Base', hex: '#FFFFFF', stock: 'in_stock' },
    { id: 'p3', brand: 'AK', name: 'Out Yellow', paintType: 'Layer', hex: '#FCEB92', stock: 'out' }
  ];
  const cov = buildRackCoverageMap(rack);
  assert.equal(cov.totalPaints, 2, 'excludes out-of-stock paint by default');
  assert.equal(cov.filledCells, 2);
  assert.equal(cov.filledCells + cov.gapCells, 39);

  // Suggest gap paints for Mid Green (row 1, col 5)
  const recs = suggestGapPaints(1, 5, { family: 'opaque', ownedPaints: rack, limit: 3 });
  assert.ok(recs.length > 0, 'returns catalog suggestions for an empty color zone');
  assert.ok(recs.every(r => r.paint && r.paint.name && r.paint.hex));
});

test('Duplicate Detector finds near-duplicate paints within same finish family only', () => {
  const rack = [
    { id: 'p1', brand: 'Citadel', name: 'Deep Blue A', paintType: 'Base', hex: '#143B7A', stock: 'in_stock' },
    { id: 'p2', brand: 'Vallejo', name: 'Deep Blue B', paintType: 'Layer', hex: '#163D7D', stock: 'in_stock' },
    { id: 'p3', brand: 'Citadel', name: 'Blue Wash', paintType: 'Shade', hex: '#143B7A', stock: 'in_stock' },
    { id: 'p4', brand: 'Citadel', name: 'Bright Red', paintType: 'Base', hex: '#C82020', stock: 'in_stock' }
  ];
  const dups = findRackDuplicates(rack, { maxDeltaE: 4.0 });
  assert.equal(dups.length, 1, 'matches Base+Layer opaque pair, does not flag Shade against Base');
  assert.equal(dups[0].a.id, 'p1');
  assert.equal(dups[0].b.id, 'p2');
  assert.ok(dups[0].deltaE < 2.0);
});

test('QR Code generator produces valid matrix with finder patterns and crisp SVG', () => {
  const url = 'https://minipaint.studio/#recipe=u.eyJ2IjoxLCJuIjoiVGVzdCJ9';
  const qr = encodeQrMatrix(url);
  assert.ok(qr, 'encodes recipe URL');
  assert.ok(qr.version >= 1 && qr.version <= 20);
  assert.equal(qr.size, qr.version * 4 + 17);
  // Top-left 7x7 finder outer border is dark
  for (let i = 0; i < 7; i++) {
    assert.equal(qr.modules[0][i], 1);
    assert.equal(qr.modules[6][i], 1);
    assert.equal(qr.modules[i][0], 1);
    assert.equal(qr.modules[i][6], 1);
  }
  const svg = generateQrSvg(url);
  assert.match(svg, /^<svg /);
  assert.match(svg, /<path d="M/);
});

test('Recipe URL hash codec round-trips recipes, ratios, and paints losslessly', async () => {
  const paints = [
    { id: 'p1', brand: 'Citadel / Warhammer', name: 'Macragge Blue', paintType: 'Base', hex: '#0D407F' },
    { id: 'p2', brand: 'Pro Acryl', name: 'Bold Titanium White', paintType: 'Base', hex: '#FFFFFF' }
  ];
  const recipe = {
    id: 'rec_1',
    name: 'Ultramarines Test Scheme',
    notes: 'Thin 2:1 with water',
    tags: ['40k', 'blue'],
    sections: [
      {
        partName: 'Armor',
        steps: [
          { paintId: 'p1', components: [{ paintId: 'p1', parts: 1 }], technique: 'Basecoat', medium: 'Water 2:1', note: '2 thin coats' },
          { paintId: 'p1', components: [{ paintId: 'p1', parts: 2 }, { paintId: 'p2', parts: 1 }], technique: 'Edge Highlight', medium: '', note: 'Crisp edges' }
        ]
      }
    ]
  };

  const token = await encodeRecipeToHash(recipe, paints);
  assert.ok(token.startsWith('z.') || token.startsWith('u.'), `unexpected prefix: ${token.slice(0, 4)}`);

  const decoded = await decodeRecipeFromHash(`#recipe=${token}`);
  assert.equal(decoded.recipe.name, recipe.name);
  assert.equal(decoded.recipe.notes, recipe.notes);
  assert.deepEqual(decoded.recipe.tags, recipe.tags);
  assert.equal(decoded.paints.length, 2);
  assert.equal(decoded.recipe.sections.length, 1);
  assert.equal(decoded.recipe.sections[0].steps.length, 2);
  assert.equal(decoded.recipe.sections[0].steps[1].components.length, 2);
  assert.equal(decoded.recipe.sections[0].steps[1].components[0].parts, 2);
  assert.equal(decoded.recipe.sections[0].steps[1].components[1].parts, 1);
});

test('computeBacklogAnalytics tallies 6-month Added vs. Painted and clearance forecast', () => {
  const now = new Date('2026-06-15T12:00:00Z');
  const jobs = [
    { id: 'j1', status: 'done', modelCount: 10, createdAt: '2026-02-10', completedAt: '2026-03-12' },
    { id: 'j2', status: 'done', modelCount: 8, createdAt: '2026-04-05', completedAt: '2026-05-20' },
    { id: 'j3', status: 'unbuilt', modelCount: 12, createdAt: '2026-06-01' }
  ];
  const stats = computeBacklogAnalytics(jobs, 30, now);
  assert.equal(stats.months.length, 6);
  assert.equal(stats.totalAdded6m, 30);
  assert.equal(stats.totalPainted6m, 18);
  assert.equal(stats.netDelta6m, 12);
  assert.equal(stats.remainingModels, 12);
  assert.equal(stats.estMinutesRemaining, 360);
  assert.equal(stats.modelsPerMonth, 3);
  assert.equal(stats.estMonthsToClear, 4);
});
