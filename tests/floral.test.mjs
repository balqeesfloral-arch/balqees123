import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  duration,
  motionBetween,
  particles,
} from '../src/components/floral/motion.js';

test('only moves between different top-level destinations get the full cascade', () => {
  const main = ['/', '/services', '/store', '/projects', '/about', '/account'];
  for (const from of main)
    for (const to of main)
      assert.equal(motionBetween(from, to), from === to ? null : 'cascade');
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
  assert.ok(duration.cascade >= 600 && duration.cascade <= 850);
  assert.ok(duration.breeze >= 250 && duration.breeze <= 400);
  for (const [width, height] of [
    [320, 568],
    [390, 844],
    [1280, 720],
    [3840, 2160],
  ]) {
    const cascade = particles(width, height, true),
      breeze = particles(width, height, false);
    assert.ok(cascade.length <= 150 && cascade.some((p) => p.id < 4));
    assert.ok(breeze.length <= 12 && breeze.every((p) => p.id >= 4));
    assert.ok(cascade.every((p) => p.size > 0 && p.size < 225));
  }
});
