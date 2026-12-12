import assert from 'node:assert/strict';
import test from 'node:test';
import { evaluateEffect, parseEffect } from '../src/effects.js';

function check(definition, cases) {
  for (const [position, expected, type] of cases) {
    const actual = evaluateEffect(definition, position);
    assert.ok(Math.abs(actual.progress - expected) < 1e-12, `at ${position}: ${actual.progress}`);
    if (expected === 0 || expected === 1) assert.equal(actual.progress, expected);
    if (type) assert.equal(actual.type, type);
  }
}

test('§9.3 cases A and B use the same evaluation in both directions', () => {
  const a = [[0, 0], [0.2, 0], [0.25, 0.5], [0.3, 1], [0.5, 1], [0.7, 1], [0.75, 0.5], [0.8, 0], [1, 0]];
  const b = [[0, 1], [0.25, 1], [0.5, 1], [0.55, 0.75], [0.6, 0.5], [0.65, 0.25], [0.7, 0], [1, 0]];
  check(parseEffect('0.2 0.7', 'fade', '0.1'), [...a, ...a.toReversed()]);
  check(parseEffect('0 0.5', null, '0 0.2'), [...b, ...b.toReversed()]);
});

test('defaults, independent effects, touching intervals and instant endpoints', () => {
  check(parseEffect('0.2', null, null), [[0.25, 0.5, 'fade'], [0.3, 1]]);
  check(parseEffect('0.4 0.8', null, '0'), [[0.3999, 0], [0.4, 1], [0.7999, 1], [0.8, 0]]);
  check(parseEffect('1', null, '0'), [[0.9999, 0], [1, 1]]);
  check(parseEffect(' 0.2\t0.7 ', 'slide-up fade', '0.1 0.05'), [
    [0.25, 0.5, 'slide-up'], [0.725, 0.5, 'fade'], [0.75, 0],
  ]);
  check(parseEffect('0.2 0.8', 'none', null), [[0.1999, 0], [0.2, 1], [0.7999, 1], [0.8, 0]]);
  check(parseEffect('0.2 0.3', 'slide-left blur', '0.1 0.2'), [[0.3, 1, 'blur'], [0.5, 0]]);
  check(parseEffect('0.5 0.5', null, '0'), [[0.499, 0], [0.5, 0], [1, 0]]);
  assert.ok(evaluateEffect(parseEffect('0.25', null, '2e-16'), 0.25 + Number.EPSILON / 2).progress < 1);
  assert.equal(parseEffect(null, 'unknown', 'anything'), null);
});

test('keyframes and their ramps can extend into the visible parts of neighboring transitions', () => {
  const bounds = { min: -0.4, max: 1.2 };
  check(parseEffect('-0.3 1.05', null, '0.4 0.1', bounds), [
    [-0.35, 0], [-0.3, 0], [-0.2, 0.25], [-0.1, 0.5], [0.1, 1], [1, 1],
    [1.05, 1], [1.1, 0.5], [1.05 + 0.1, 0],
  ]);
  check(parseEffect('0.95', null, '0.1', bounds), [[1, 0.5], [1.05, 1]]);
  check(parseEffect('1.1', null, '0.1', bounds), [[1, 0], [1.15, 0.5], [1.2, 1]]);
  for (const [frame, duration] of [['-0.41', '0'], ['1.25', '0'], ['1.1', '0.2'], ['-0.2 -0.1', '0.2']]) {
    assert.throws(() => parseEffect(frame, null, duration, bounds), RangeError);
  }
});

test('invalid effect attributes are rejected', () => {
  for (const [frame, type, duration] of [
    ['', null, null], ['-0.1', null, null], ['0.9', null, '0.2'], ['0.2 0.25', null, '0.1'],
    ['0.7 0.2', null, '0'], ['0.2', null, '0.1 0.2'], ['0 0.5 1', null, null],
    ['0', 'unknown', null], ['0', 'none', 'Infinity'], ['0.2,0.5', null, null],
    ['0', '', null], ['0', null, ''], ['1', null, '1e-17'],
  ]) assert.throws(() => parseEffect(frame, type, duration), `${frame} | ${type} | ${duration}`);
});
