import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {Script} from 'node:vm';
const root=new URL('../integrations/smart-office/',import.meta.url);
const js=readFileSync(new URL('assets/office-v26.js',root),'utf8');
const css=readFileSync(new URL('assets/office-v26.css',root),'utf8');
const html=readFileSync(new URL('index.html',root),'utf8');
test('executive module parses and preserves original navigation hooks',()=>{
 new Script(js.replace(/^import[^\n]*\n/m,''));
 for(const id of ['nav','side','menu','page','mobileAdd','quickAdd','authGate'])assert.ok(html.includes('id="'+id+'"'),id);
 assert.match(js,/balqees-executive-sidebar/);
 assert.match(js,/aria-current/);
});
test('responsive executive styles and print isolation exist',()=>{
 assert.match(css,/body\.executive-collapsed \.app/);
 assert.match(css,/safe-area-inset-bottom/);
 assert.match(css,/prefers-reduced-motion/);
 assert.match(css,/@media screen/);
 assert.match(html,/contract-studio\.js/);
});
