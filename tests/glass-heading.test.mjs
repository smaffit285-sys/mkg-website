import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { JSDOM } from 'jsdom';

const root = '.vercel/output/static/';
test('secondary headings have accessible text and complete tube artwork', () => {
  let count = 0;
  for (const page of readdirSync(root, {recursive:true})) {
    if (!page.endsWith('/index.html') || /^gift-cards\/(success|redeem)\//.test(page)) continue;
    const dom = new JSDOM(readFileSync(root + page, 'utf8'));
    const doc = dom.window.document;
    const heading = doc.querySelector('h1');
    assert.ok(heading?.querySelector('.sign-transcript')?.textContent.trim(), page);
    const ids = new Set();
    for (const sign of doc.querySelectorAll('.display-glass')) {
      assert.equal(sign.getAttribute('aria-hidden'), 'true');
      assert.ok(sign.querySelector('svg.tube-word'), page);
      for (const svg of sign.querySelectorAll('svg')) {
        const trace = svg.querySelector('defs g');
        assert.ok(trace.querySelector('path'), page);
        assert.ok(!ids.has(trace.id), page);
        ids.add(trace.id);
        for (const layer of svg.querySelectorAll('use')) assert.equal(layer.getAttribute('href'), '#' + trace.id);
      }
    }
    count++;
    dom.window.close();
  }
  assert.ok(count > 25);
  const home = readFileSync(root + 'index.html','utf8');
  assert.match(home, /class="mkg-glass"/);
  assert.doesNotMatch(home, /class="display-glass"/);
});
