// Unit tests for Phase 5 Color Tools:
// 5a Photo viewport zoom/pan/crop coordinate math & pre-analysis crop
// 5b Palette from Photo harmony classification, 60-30-10 roles, L* value check
// 5c Random palette generator (locks, variations) & #palette= link/QR codec
// Run: node --test tests/palette-tools.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');

function extractModule(name) {
  const marker = `// --- Module: ${name} ---`;
  const start = html.indexOf(marker);
  assert.notEqual(start, -1, `Module marker not found: ${name}`);
  const nextMod = html.indexOf('// --- Module:', start + marker.length);
  const end = nextMod !== -1 ? nextMod : html.indexOf('</script>', start);
  return html.slice(start, end);
}

const sandbox = {
  __modules: {},
  console, Math, Date, JSON, Number, String, Array, Object, Set, Map, RegExp,
  Uint8Array, Uint8ClampedArray, Int32Array, Float32Array, TextEncoder, TextDecoder,
  CompressionStream, DecompressionStream, Response, ReadableStream, btoa, atob,
  structuredClone
};
sandbox.__modules['src/db/storage.js'] = { uid: (p = 'id') => `${p}_test` };
sandbox.__modules['src/state/store.js'] = { store: {}, esc: s => String(s), toast: () => {}, showModal: () => {}, closeModal: () => {} };

vm.runInNewContext(extractModule('src/utils/color.js'), sandbox);
vm.runInNewContext(extractModule('src/utils/paletteEngine.js'), sandbox);
vm.runInNewContext(extractModule('src/utils/recipeShare.js'), sandbox);

const PE = sandbox.__modules['src/utils/paletteEngine.js'];
const Share = sandbox.__modules['src/utils/recipeShare.js'];

test('5a: clientToImageNorm and imageNormToStage invert accurately at any zoom and pan', () => {
  const rect = { left: 100, top: 50, width: 600, height: 400 };
  const imgW = 800, imgH = 400; // 2:1 image inside 3:2 stage -> letterboxed vertically
  const tf = PE.zoomAroundPoint({
    zoom: 1, nextZoom: 3.2, panX: 0, panY: 0,
    stageX: 420, stageY: 210, stageW: rect.width, stageH: rect.height, imgW, imgH
  });

  for (const [nx, ny] of [[0.15, 0.2], [0.5, 0.5], [0.82, 0.77]]) {
    const pt = PE.imageNormToStage({ nx, ny, zoom: tf.zoom, panX: tf.panX, panY: tf.panY, stageW: rect.width, stageH: rect.height, imgW, imgH });
    const back = PE.clientToImageNorm({
      clientX: rect.left + pt.x, clientY: rect.top + pt.y, rect,
      zoom: tf.zoom, panX: tf.panX, panY: tf.panY, stageW: rect.width, stageH: rect.height, imgW, imgH
    });
    assert.ok(back.inside);
    assert.ok(Math.abs(back.nx - nx) < 1e-4, `nx mismatch: ${back.nx} vs ${nx}`);
    assert.ok(Math.abs(back.ny - ny) < 1e-4, `ny mismatch: ${back.ny} vs ${ny}`);
  }
});

test('5a: clampCropRect enforces Free, 1:1, 4:5, 3:4 presets and cropImageRgba slices pre-analysis pixels', () => {
  const c11 = PE.clampCropRect({ x: 0.1, y: 0.1, w: 0.5, h: 0.8 }, '1:1', 1000, 500);
  const ratio11 = (c11.w * 1000) / (c11.h * 500);
  assert.ok(Math.abs(ratio11 - 1) < 0.02, `expected 1:1 ratio, got ${ratio11}`);

  const c45 = PE.clampCropRect({ x: 0.2, y: 0.1, w: 0.6, h: 0.8 }, '4:5', 800, 800);
  const ratio45 = (c45.w * 800) / (c45.h * 800);
  assert.ok(Math.abs(ratio45 - 0.8) < 0.02, `expected 4:5 ratio, got ${ratio45}`);

  // 20x20 image with red right half, blue left half -> crop right half -> all red!
  const rgba = new Uint8ClampedArray(20 * 20 * 4);
  for (let y = 0; y < 20; y++) {
    for (let x = 0; x < 20; x++) {
      const i = (y * 20 + x) * 4;
      rgba[i] = x >= 10 ? 220 : 20;
      rgba[i + 1] = 30;
      rgba[i + 2] = x >= 10 ? 20 : 220;
      rgba[i + 3] = 255;
    }
  }
  const cropped = PE.cropImageRgba(rgba, 20, 20, { x: 0.5, y: 0, w: 0.5, h: 1 });
  assert.equal(cropped.w, 10);
  assert.equal(cropped.h, 20);
  assert.equal(cropped.rgba[0], 220);
  assert.equal(cropped.rgba[2], 20);
});

test('5b: classifyHarmony identifies Complementary, Split-Complementary, Analogous, and Triadic palettes', () => {
  const mk = (aHue, L = 52, C = 58) => PE.lchToHex(L, C, PE.artistToLabHue(aHue));
  assert.equal(PE.classifyHarmony([mk(10), mk(190)]), 'complementary');
  assert.equal(PE.classifyHarmony([mk(0), mk(150), mk(210)]), 'split-complementary');
  assert.equal(PE.classifyHarmony([mk(20), mk(45), mk(65)]), 'analogous');
  assert.equal(PE.classifyHarmony([mk(0), mk(120), mk(240)]), 'triadic');
});

test('5b: assign603010Roles and checkPaletteValueContrast flag flat palettes and approve high-contrast ones', () => {
  const roles = PE.assign603010Roles([
    { hex: '#1E3A8A', share: 0.55 },
    { hex: '#B45309', share: 0.30 },
    { hex: '#FDE047', share: 0.15 }
  ]);
  assert.equal(roles[0].role, 'primary');
  assert.equal(roles[1].role, 'secondary');
  assert.equal(roles[2].role, 'accent');

  const flatCheck = PE.checkPaletteValueContrast(['#6B7280', '#71717A', '#64748B']);
  assert.equal(flatCheck.flat, true);
  assert.match(flatCheck.verdict, /flat/i);

  const goodCheck = PE.checkPaletteValueContrast(['#111827', '#2563EB', '#FDE047']);
  assert.equal(goodCheck.flat, false);
  assert.ok(goodCheck.spreadL >= 60);
});

test('5c: generatePalette preserves locked slots and variations shift unlocked colors appropriately', () => {
  let seed = 42;
  const rng = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };

  const lockedHex = '#1D4ED8';
  const gen1 = PE.generatePalette({
    count: 4,
    harmony: 'triadic',
    existing: [
      { id: 'c0', hex: lockedHex, locked: true },
      { id: 'c1', hex: '#AAAAAA', locked: false },
      { id: 'c2', hex: '#BBBBBB', locked: false },
      { id: 'c3', hex: '#CCCCCC', locked: false }
    ],
    rng
  });
  assert.equal(gen1.colors.length, 4);
  assert.equal(gen1.colors[0].hex, lockedHex, 'locked slot must remain unchanged');
  assert.equal(gen1.colors[0].locked, true);

  const grim = PE.applyPaletteVariation(gen1.colors, 'grimdark');
  assert.equal(grim[0].hex, lockedHex, 'variation must preserve locked slot');
  assert.ok(PE.hexToLch(grim[1].hex).L <= PE.hexToLch(gen1.colors[1].hex).L, 'grimdark darkens unlocked swatches');

  const bright = PE.applyPaletteVariation(gen1.colors, 'brighter');
  assert.ok(PE.hexToLch(bright[1].hex).L >= PE.hexToLch(gen1.colors[1].hex).L, 'brighter lifts lightness');
});

test('5c: #palette= URL hash and QR code round-trip cleanly', async () => {
  const pal = {
    name: 'Emerald & Brass',
    harmony: 'complementary',
    notes: 'Test scheme',
    colors: [
      { hex: '#065F46', role: 'primary', share: 60 },
      { hex: '#B45309', role: 'secondary', share: 30 },
      { hex: '#FDE047', role: 'accent', share: 10 }
    ]
  };
  const token = await Share.encodePaletteToHash(pal);
  assert.ok(token.startsWith('z.') || token.startsWith('u.'));
  const decoded = await Share.decodePaletteFromHash(`#palette=${token}`);
  assert.equal(decoded.name, 'Emerald & Brass');
  assert.equal(decoded.harmony, 'complementary');
  assert.deepEqual(decoded.colors.map(c => c.hex), ['#065F46', '#B45309', '#FDE047']);

  const svg = Share.generateQrSvg(`https://minipaint.studio/#palette=${token}`);
  assert.ok(svg && svg.startsWith('<svg'), 'QR SVG should generate for palette link');
});
