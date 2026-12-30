import { test } from 'node:test';
import assert from 'node:assert/strict';
import { duration, motionBetween, particles, dimensions, travel } from '../src/components/floral/motion.js';

test('only moves between different top-level destinations get the full cascade', () => {
  const main = ['/', '/services', '/store', '/projects', '/about', '/account'];
  for (const from of main)
    for (const to of main) assert.equal(motionBetween(from, to), from === to ? null : 'cascade');
  assert.equal(motionBetween('/store', '/store/'), null);
  assert.equal(motionBetween('/services/', '/store/'), 'cascade');
});
test('catalog drills and secondary pages use a short breeze, and sensitive flows remain immediate', () => {
  for (const [a, b] of [
    ['/store', '/store/rose'],
    ['/store/rose', '/store/iris'],
    ['/store/iris', '/store'],
    ['/about', '/certification'],
    ['/services', '/request-quote'],
  ]) {
    assert.equal(motionBetween(a, b), 'breeze');
  }
  for (const route of [
    '/admin',
    '/portal',
    '/checkout',
    '/signup',
    '/account/reset-password',
    '/cod/confirm/code',
    '/organization-invite/token',
    '/account/settings',
  ]) {
    assert.equal(motionBetween('/store', route), null);
    assert.equal(motionBetween(route, '/store'), null);
  }
});
test('motion fits the budgets on compact screens and wide monitors', () => {
  assert.ok(duration.cascade >= 950 && duration.cascade <= 1100);
  assert.ok(duration.breeze >= 250 && duration.breeze <= 400);
  for (const [width, height] of [
    [320, 568],
    [390, 844],
    [1280, 720],
    [3840, 2160],
    [844, 390],
    [768, 1024],
  ]) {
    const { height: band, scale, rim, core } = dimensions(width, height);
    assert.ok(scale * scale * width * band <= 2600001);
    for (let i = 1; i <= 100; i++) {
      assert.ok(travel(i / 100) > travel((i - 1) / 100));
    }
    for (const t of [0.45, 0.5, 0.55]) {
      const y = (height + band) * travel(t) - band;
      assert.ok(y + rim < 0 && y + rim + core > height);
    }
    const breeze = particles(width, height);
    assert.ok(breeze.length <= 12 && breeze.every((p) => p.id >= 4));
  }
});
