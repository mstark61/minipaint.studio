// Unit tests for the Recipe-from-Photo palette engine (src/utils/photoPalette.js),
// loaded straight out of index.html like the sync engine tests.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { INDEX_HTML } from './load-engine.mjs';

function slice(html, from, to) {
  const a = html.indexOf(`// --- Module: ${from} ---`);
  const b = html.indexOf(`// --- Module: ${to} ---`);
  if (a < 0 || b < 0) throw new Error(`Module ${from} not found`);
  return html.slice(a, b);
}

function loadPalette() {
  const html = readFileSync(INDEX_HTML, 'utf8');
  const code = slice(html, 'src/utils/color.js', 'src/utils/image.js') +
    slice(html, 'src/utils/photoPalette.js', 'src/sync/engine.js');
  const modules = Object.create(null);
  new Function('__modules', code)(modules);
  return { PP: modules['src/utils/photoPalette.js'], C: modules['src/utils/color.js'] };
}

const { PP, C } = loadPalette();

// Synthetic 120x90 photo: grey background, a shaded red disc (left) and a
// shaded gold disc with a white specular dot (right), under a warm color cast.
function makePhoto({ cast = [1, 1, 1] } = {}) {
  const w = 120, h = 90;
  const rgba = new Uint8ClampedArray(w * h * 4);
  const put = (x, y, r, g, b) => {
    const i = (y * w + x) * 4;
    rgba[i] = Math.min(255, r * cast[0]); rgba[i + 1] = Math.min(255, g * cast[1]); rgba[i + 2] = Math.min(255, b * cast[2]); rgba[i + 3] = 255;
  };
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const dr = Math.hypot(x - 35, y - 45), dg = Math.hypot(x - 88, y - 45);
    if (dr < 25) {
      const t = (y - 20) / 50; // lit from the top: light -> dark
      put(x, y, 200 - 120 * t, 30 - 15 * t, 30 - 15 * t);
    } else if (dg < 22) {
      if (Math.hypot(x - 82, y - 38) < 3) put(x, y, 255, 255, 255);
      else { const t = (y - 23) / 44; put(x, y, 225 - 140 * t, 170 - 110 * t, 60 - 40 * t); }
    } else {
      put(x, y, 128, 128, 128);
    }
  }
  return { rgba, w, h };
}

test('grow region from a tap stays inside the shaded red part', () => {
  const { rgba, w, h } = makePhoto();
  const buf = PP.buildLabBuffer(rgba, w, h);
  const { mask, count } = PP.growRegion(buf, 35, 45);
  const discArea = Math.PI * 25 * 25;
  assert.ok(count > discArea * 0.8, `region too small: ${count}`);
  assert.ok(count < discArea * 1.1, `region leaked: ${count}`);
  assert.equal(mask[45 * w + 88], 0, 'leaked into the gold part');
  assert.equal(mask[5 * w + 5], 0, 'leaked into the background');
});

test('tones are read from the photo: shadow darker than midtone darker than highlight', () => {
  const { rgba, w, h } = makePhoto();
  const buf = PP.buildLabBuffer(rgba, w, h);
  const { mask } = PP.growRegion(buf, 35, 45);
  const t = PP.regionTones(buf, mask);
  assert.ok(t.shadow.lab.L < t.mid.lab.L && t.mid.lab.L < t.light.lab.L && t.light.lab.L < t.highlight.lab.L);
  assert.ok(t.mid.lab.a > 30, 'midtone should be clearly red');
  assert.ok(t.spreadL > 10);
  assert.equal(t.metallicHint, false);
});

test('specular glare is kept in the part but excluded from its tones', () => {
  const { rgba, w, h } = makePhoto();
  const buf = PP.buildLabBuffer(rgba, w, h);
  const { mask } = PP.growRegion(buf, 88, 55);
  const t = PP.regionTones(buf, mask);
  assert.ok(t, 'gold region found');
  assert.ok(t.highlight.lab.L < 95, 'highlight should not be the white glare dot');
  assert.ok(t.glareFrac > 0, 'glare pixels are counted');
  assert.equal(mask[38 * w + 82], 1, 'glare dot belongs to the part');
});

test('white balance from a neutral tap removes a warm cast', () => {
  const cast = [1.25, 1.0, 0.75];
  const { rgba, w, h } = makePhoto({ cast });
  const gains = PP.whiteBalanceFromPatch(rgba, w, h, 5, 5, 3);
  const buf = PP.buildLabBuffer(rgba, w, h, gains);
  const p = 5 * w + 5;
  assert.ok(Math.hypot(buf.A[p], buf.B[p]) < 1.5, 'background should read neutral after the fix');
  const raw = PP.buildLabBuffer(rgba, w, h);
  assert.ok(Math.hypot(raw.A[p], raw.B[p]) > 8, 'cast should be visible before the fix');
});

test('k-means finds the main colors and marks the grey frame as background', () => {
  const { rgba, w, h } = makePhoto();
  const buf = PP.buildLabBuffer(rgba, w, h);
  const { clusters, labels } = PP.kmeansPalette(buf, { k: 5 });
  assert.ok(clusters.length >= 3);
  const bg = clusters.find(c => c.background);
  assert.ok(bg, 'a background cluster exists');
  assert.ok(Math.hypot(bg.lab.a, bg.lab.b) < 5, 'background cluster is the grey');
  const red = clusters.find(c => !c.background && c.lab.a > 30 && c.lab.b < 40);
  assert.ok(red, 'a red cluster exists');
  const mask = PP.maskFromLabel(labels, buf, red.index);
  assert.equal(mask[45 * w + 35], 1);
  // deterministic
  const again = PP.kmeansPalette(buf, { k: 5 });
  assert.deepEqual(again.clusters.map(c => c.hex), clusters.map(c => c.hex));
});

test('Lab math matches utils/color.js', () => {
  const lab = C.hexToLab('#B4202A');
  const lin = c => { const v = c / 255; return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); };
  const [L, a, b] = PP.linToLab(lin(0xB4), lin(0x20), lin(0x2A));
  assert.ok(Math.abs(L - lab.L) < 1e-6 && Math.abs(a - lab.a) < 1e-6 && Math.abs(b - lab.b) < 1e-6);
});

test('a white product-shot background is not swallowed through specular pixels', () => {
  const w = 80, h = 80;
  const rgba = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = (y * w + x) * 4;
    const inDisc = Math.hypot(x - 40, y - 40) < 20;
    const v = inDisc ? [40, 60, 170 - (y - 20) * 2] : [250, 250, 250];
    rgba[i] = v[0]; rgba[i + 1] = v[1]; rgba[i + 2] = v[2]; rgba[i + 3] = 255;
  }
  const buf = PP.buildLabBuffer(rgba, w, h);
  const { mask, count } = PP.growRegion(buf, 40, 40);
  assert.equal(mask[2 * w + 2], 0, 'background corner must not be in the part');
  assert.ok(count < Math.PI * 20 * 20 * 1.1, `region leaked: ${count}`);
});

// A blue part split in two by a gold band, on grey: the classic "it only took half" case
function splitPart() {
  const w = 100, h = 100;
  const rgba = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = (y * w + x) * 4;
    let v = [120, 120, 120];
    if (Math.hypot(x - 50, y - 50) < 35) v = [30, 70 - (y - 15) * 0.4, 170 - (y - 15) * 1.4];
    if (Math.abs(y - 50) <= 3 && Math.hypot(x - 50, y - 50) < 35) v = [210, 160, 50];
    rgba[i] = v[0]; rgba[i + 1] = v[1]; rgba[i + 2] = v[2]; rgba[i + 3] = 255;
  }
  return { rgba, w, h };
}
const area = m => m.reduce((a, b) => a + b, 0);

test('Add area joins a second tap to the same part, Erase removes, Size grows and shrinks', () => {
  const { rgba, w, h } = splitPart();
  const buf = PP.buildLabBuffer(rgba, w, h);
  const sel = PP.prepareSelection(buf);
  const tap = (x, y) => { const geo = PP.geodesicFrom(buf, sel, x, y); return { x, y, geo, T: PP.autoThreshold(geo, buf, sel) }; };
  const upper = tap(50, 30), lower = tap(50, 70);
  const one = PP.buildPartMask(buf, { seeds: [upper], erases: [], size: 0, similar: false });
  const both = PP.buildPartMask(buf, { seeds: [upper, lower], erases: [], size: 0, similar: false });
  assert.equal(one[70 * w + 50], 0, 'one tap stays above the band');
  assert.equal(both[70 * w + 50], 1, 'second tap adds the lower half');
  assert.ok(area(both) > area(one) * 1.6);
  assert.equal(both[50 * w + 50], 0, 'the gold band is not part of the blue part');
  assert.equal(both[5 * w + 5], 0, 'background stays out');

  const erased = PP.buildPartMask(buf, { seeds: [upper, lower], erases: [tap(50, 72)], size: 0, similar: false });
  assert.equal(erased[70 * w + 50], 0, 'erase removes the lower half again');
  assert.equal(erased[30 * w + 50], 1, 'and keeps the upper half');

  const small = PP.buildPartMask(buf, { seeds: [upper], erases: [], size: -1, similar: false });
  const big = PP.buildPartMask(buf, { seeds: [upper], erases: [], size: 1, similar: false });
  assert.ok(area(small) <= area(one) && area(one) <= area(big), 'size slider is monotonic');
});
test('Same color elsewhere picks up the other piece of the same paint, not the trim or backdrop', () => {
  const { rgba, w, h } = splitPart();
  const buf = PP.buildLabBuffer(rgba, w, h);
  const sel = PP.prepareSelection(buf);
  const geo = PP.geodesicFrom(buf, sel, 50, 40);
  const seed = { x: 50, y: 40, geo, T: PP.autoThreshold(geo, buf, sel) };
  const alone = PP.buildPartMask(buf, { seeds: [seed], erases: [], size: 0, similar: false }, sel);
  const spread = PP.buildPartMask(buf, { seeds: [seed], erases: [], size: 0 }, sel);
  assert.equal(alone[56 * w + 50], 0, 'on its own the tap stops at the gold band');
  assert.equal(spread[56 * w + 50], 1, 'the blue just below the band joins');
  assert.equal(spread[50 * w + 50], 0, 'the gold band stays out');
  assert.equal(spread[5 * w + 5], 0, 'the backdrop stays out');
});

test('a phone screenshot is cropped to the photo between the app bars', () => {
  const W = 100, H = 220;
  const d = new Uint8ClampedArray(W * H * 4);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = (y * W + x) * 4;
    let v = [0, 0, 0];
    if (y >= 50 && y < 150) v = [100 + (x * 7 + y * 3) % 40, 90 + (x * 5) % 30, 80 + (y * 11) % 35]; // the photo
    else if ((y === 170 || y === 171) && x > 10 && x < 40) v = [255, 255, 255]; // caption text
    d[i] = v[0]; d[i + 1] = v[1]; d[i + 2] = v[2]; d[i + 3] = 255;
  }
  const c = PP.cropFromRgba(d, W, H);
  assert.ok(c, 'found a crop');
  assert.equal(c.y, 50); assert.equal(c.h, 100); assert.equal(c.w, 100);
  // A normal photo (busy edges) is left alone
  const busy = new Uint8ClampedArray(W * H * 4).map((_, i) => (i * 37) % 251);
  assert.equal(PP.cropFromRgba(busy, W, H), null);
});

