import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { INDEX_HTML } from './load-engine.mjs';

function loadModules() {
  const html = readFileSync(INDEX_HTML, 'utf8');
  const modules = Object.create(null);

  const loadSlice = (startMarker, endMarker) => {
    const start = html.indexOf(startMarker);
    const end = endMarker ? html.indexOf(endMarker) : html.indexOf('// --- Module:', start + startMarker.length);
    if (start < 0 || end < 0) throw new Error(`Missing slice ${startMarker} -> ${endMarker || 'next module'}`);
    new Function('__modules', html.slice(start, end))(modules);
  };

  loadSlice('// --- Module: src/data/masterPaints.js ---', '// --- Module: src/data/presetRecipes.js ---');
  loadSlice('// --- Module: src/utils/recipeParser.js ---');
  return {
    MASTER_PAINTS: modules['src/data/masterPaints.js'].MASTER_PAINTS,
    ...modules['src/utils/recipeParser.js']
  };
}

const { MASTER_PAINTS, SAMPLE_TEXT_RECIPE, inferTechniqueFromPaint, matchPaintName, parsePlainTextRecipe } = loadModules();

const SAMPLE_RACK = [
  { id: 'p1', brand: 'Citadel / Warhammer', name: 'Macragge Blue', paintType: 'Base', hex: '#0d407f', stock: 'in_stock' },
  { id: 'p2', brand: 'Citadel / Warhammer', name: 'Nuln Oil', paintType: 'Shade', hex: '#14100e', stock: 'in_stock' },
  { id: 'p3', brand: 'Citadel / Warhammer', name: 'Calgar Blue', paintType: 'Layer', hex: '#3d70b2', stock: 'in_stock' },
  { id: 'p4', brand: 'Citadel / Warhammer', name: 'Retributor Armour', paintType: 'Metallic', hex: '#c39e45', stock: 'in_stock' }
];

test('inferTechniqueFromPaint uses explicit hints first, then paintType, then position', () => {
  assert.equal(inferTechniqueFromPaint({ paintType: 'Base' }, 0, ''), 'Basecoat');
  assert.equal(inferTechniqueFromPaint({ paintType: 'Layer' }, 1, ''), 'Layer');
  assert.equal(inferTechniqueFromPaint({ paintType: 'Shade' }, 1, ''), 'All-Over Wash');
  assert.equal(inferTechniqueFromPaint({ paintType: 'Contrast' }, 0, ''), 'Contrast / Speedpaint');
  assert.equal(inferTechniqueFromPaint({ paintType: 'Dry' }, 2, ''), 'Drybrush');
  assert.equal(inferTechniqueFromPaint({ paintType: 'Layer' }, 2, 'edge highlight'), 'Edge Highlight');
  assert.equal(inferTechniqueFromPaint({ paintType: 'Shade' }, 1, 'recess shade'), 'Recess Shade');
});

test('matchPaintName prefers owned Rack paints and falls back to Master Catalog', () => {
  const rackHit = matchPaintName('Citadel Macragge Blue', SAMPLE_RACK, MASTER_PAINTS);
  assert.equal(rackHit.source, 'rack');
  assert.equal(rackHit.paint.id, 'p1');

  const masterHit = matchPaintName('Fenrisian Grey', SAMPLE_RACK, MASTER_PAINTS);
  assert.equal(masterHit.source, 'master');
  assert.equal(masterHit.masterPaint.name, 'Fenrisian Grey');

  const miss = matchPaintName('Nonexistent Quantum Purple 999', SAMPLE_RACK, MASTER_PAINTS);
  assert.equal(miss.source, 'none');
});

test('parsePlainTextRecipe parses sections, arrows, techniques, mixes, mediums, and notes', () => {
  const parsed = parsePlainTextRecipe(SAMPLE_TEXT_RECIPE, SAMPLE_RACK, MASTER_PAINTS);
  assert.equal(parsed.sections.length, 3);
  assert.equal(parsed.sections[0].partName, 'Armor');
  assert.equal(parsed.sections[0].steps.length, 4);
  assert.equal(parsed.sections[0].steps[0].technique, 'Basecoat');
  assert.equal(parsed.sections[0].steps[0].components[0].match.source, 'rack');
  assert.equal(parsed.sections[0].steps[1].technique, 'All-Over Wash');
  assert.equal(parsed.sections[0].steps[3].technique, 'Edge Highlight');
  assert.equal(parsed.sections[0].steps[3].components[0].match.source, 'master');

  // Gold Trim mix step: 1:1 Liberator Gold + Stormhost Silver
  const goldSec = parsed.sections[1];
  assert.equal(goldSec.partName, 'Gold Trim');
  assert.equal(goldSec.steps[1].technique, 'Recess Shade');
  const mixStep = goldSec.steps[2];
  assert.equal(mixStep.components.length, 2);
  assert.equal(mixStep.components[0].parts, 1);
  assert.equal(mixStep.components[1].parts, 1);

  // Leather note in parentheses
  const leatherSec = parsed.sections[2];
  assert.equal(leatherSec.steps[1].technique, 'Drybrush');
  assert.equal(leatherSec.steps[1].note, 'light pass');
});

test('parsePlainTextRecipe handles markdown headings, bullet lists, 2:1 mixes, and thinning notes', () => {
  const text = `
## Cloak
- Basecoat Macragge Blue
- 2:1 Macragge Blue + Calgar Blue (thin 1:1 with Lahmian Medium)
- Glaze Nuln Oil (shadows only)
`;
  const parsed = parsePlainTextRecipe(text, SAMPLE_RACK, MASTER_PAINTS);
  assert.equal(parsed.sections.length, 1);
  assert.equal(parsed.sections[0].partName, 'Cloak');
  assert.equal(parsed.sections[0].steps.length, 3);

  const mix = parsed.sections[0].steps[1];
  assert.equal(mix.components.length, 2);
  assert.equal(mix.components[0].parts, 2);
  assert.equal(mix.components[1].parts, 1);
  assert.equal(mix.medium, 'thin 1:1 with Lahmian Medium');

  const glaze = parsed.sections[0].steps[2];
  assert.equal(glaze.technique, 'Glaze');
  assert.equal(glaze.note, 'shadows only');
});
