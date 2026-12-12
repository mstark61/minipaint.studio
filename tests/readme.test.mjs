// Unit tests for Tools › Read me (src/views/readMe.js): the small Markdown
// renderer and heading anchors, checked against the real FEATURES.md.
// Run: cd tests && node --test readme.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { INDEX_HTML } from './load-engine.mjs';

const html = readFileSync(INDEX_HTML, 'utf8');
const marker = '// --- Module: src/views/readMe.js ---';
const start = html.indexOf(marker);
const end = html.indexOf('// --- Module: ', start + marker.length);
const esc = s => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
const modules = { 'src/state/store.js': { esc, showModal() {}, toast() {} } };
new Function('__modules', html.slice(start, end))(modules);
const { markdownToHtml, slugify } = modules['src/views/readMe.js'];
const FEATURES = readFileSync(join(dirname(fileURLToPath(import.meta.url)), '..', 'FEATURES.md'), 'utf8');

test('slugify matches GitHub anchors', () => {
  assert.equal(slugify('1. Platform, storage & install'), '1-platform-storage--install');
  assert.equal(slugify('14. Session Prep ("Pull Paints")'), '14-session-prep-pull-paints');
  assert.equal(slugify('7. "At the Desk" Focus Mode'), '7-at-the-desk-focus-mode');
  assert.equal(slugify('Start session wizard'), 'start-session-wizard');
});

test('renders headings, nested lists, tables, inline marks and escapes HTML', () => {
  const out = markdownToHtml([
    '# Title', '', 'Some **bold**, *soft* and `<code>`.', '',
    '- one', '  - nested [link](#title)', '- two', '',
    '1. first', '2. second', '',
    '| Key | Action |', '|---|---|', '| `Esc` | Close <b>x</b> |', '', '---', '<script>alert(1)</script>'
  ].join('\n')).replace(/\n/g, '');
  assert.match(out, /<h1 id="title">Title<\/h1>/);
  assert.match(out, /<strong>bold<\/strong>, <em>soft<\/em> and <code>&lt;code&gt;<\/code>/);
  assert.match(out, /<ul><li>one<ul><li>nested <a href="#title">link<\/a><\/li><\/ul><\/li><li>two/);
  assert.match(out, /<ol><li>first<\/li><li>second/);
  assert.match(out, /<th>Key<\/th><th>Action<\/th>/);
  assert.match(out, /<td><code>Esc<\/code><\/td><td>Close &lt;b&gt;x&lt;\/b&gt;<\/td>/);
  assert.match(out, /<hr>/);
  assert.ok(!out.includes('<script>'), 'raw HTML is escaped');
  assert.ok(!markdownToHtml('[x](javascript:alert(1))').includes('javascript:'), 'unsafe links are dropped');
});

test('FEATURES.md renders with balanced lists and every Contents link has a target', () => {
  const out = markdownToHtml(FEATURES);
  for (const tag of ['ul', 'ol', 'li', 'table']) {
    const open = (out.match(new RegExp(`<${tag}[ >]`, 'g')) || []).length;
    const close = (out.match(new RegExp(`</${tag}>`, 'g')) || []).length;
    assert.equal(open, close, `<${tag}> balanced`);
  }
  const ids = new Set([...out.matchAll(/ id="([^"]+)"/g)].map(m => m[1]));
  const links = [...out.matchAll(/href="#([^"]+)"/g)].map(m => m[1]);
  assert.ok(links.length >= 20, 'Contents has links');
  for (const l of links) assert.ok(ids.has(l), `anchor #${l} exists`);
});
