import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Script } from 'node:vm';
const root = new URL('../integrations/smart-office/', import.meta.url);
const js = readFileSync(new URL('assets/office-v26.js', root), 'utf8');
const home = readFileSync(new URL('assets/office-home.js', root), 'utf8');
const css = ['office-v26.css', 'office-home.css']
  .map((file) => readFileSync(new URL('assets/' + file, root), 'utf8'))
  .join('\n');
const html = readFileSync(new URL('index.html', root), 'utf8');
test('executive module parses and preserves original navigation hooks', () => {
  for (const source of [js, home]) new Script(source.replace(/^import[^\n]*\n/gm, '').replace(/^export /gm, ''));
  assert.match(js, /installOfficeHome\(\)/);
  for (const id of ['nav', 'side', 'menu', 'page', 'mobileAdd', 'quickAdd', 'authGate'])
    assert.ok(html.includes('id="' + id + '"'), id);
  assert.match(home, /balqees-executive-sidebar/);
  assert.match(home, /aria-current/);
});
test('responsive executive styles and print isolation exist', () => {
  assert.match(css, /body\.executive-collapsed \.app/);
  assert.match(css, /safe-area-inset-bottom/);
  assert.match(css, /prefers-reduced-motion/);
  assert.match(css, /@media screen/);
  assert.match(html, /contract-studio\.js/);
});
