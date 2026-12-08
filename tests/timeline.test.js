import assert from 'node:assert/strict';
import test from 'node:test';
import { buildTimeline, evaluateTimeline, parseDuration, progressFromScroll } from '../src/timeline.js';

const section = duration => ({ kind: 'section', duration });
const transition = duration => ({ kind: 'transition', duration });

const timeline = buildTimeline([section(1), transition(0.5), section(3), transition(1), section(1)]);
const expected = [
  [0, 0, [0, 0, 0], 0, [0]],
  [0.5, 0, [0.5, 0, 0], 0.5, [0]],
  [1, 1, [1, 0, 0], 0, [0, 2]],
  [1.25, 1, [1, 0, 0], 0.5, [0, 2]],
  [1.5, 2, [1, 0, 0], 0, [2]],
  [3, 2, [1, 0.5, 0], 0.5, [2]],
  [4.5, 3, [1, 1, 0], 0, [2, 4]],
  [5, 3, [1, 1, 0], 0.5, [2, 4]],
  [5.5, 4, [1, 1, 0], 0, [4]],
  [6.5, 4, [1, 1, 1], 1, [4]],
];

test('§9.1 timeline states are independent of evaluation order', () => {
  assert.equal(timeline.duration, 6.5);
  for (const [position, current, sections, local, visible] of [...expected, ...expected.toReversed()]) {
    const state = evaluateTimeline(timeline, position);
    assert.equal(state.current, current);
    assert.deepEqual(state.intervals.filter((_, index) => index % 2 === 0).map(item => item.progress), sections);
    assert.equal(state.intervals[current].progress, local);
    assert.deepEqual(state.intervals.flatMap((item, index) => item.active ? [index] : []), [current]);
    assert.deepEqual(state.intervals.flatMap((item, index) => item.visible ? [index] : []), visible);
  }
});

test('zero-length transitions, adjacent sections, fractional durations and clamping', () => {
  const timeline = buildTimeline([section(0.1), transition(0), section(0.2), section(0.7)]);
  assert.equal(evaluateTimeline(timeline, 0.099).intervals[1].progress, 0);
  assert.equal(evaluateTimeline(timeline, 0.1).intervals[1].progress, 1);
  assert.equal(evaluateTimeline(timeline, 0.1).current, 2);
  assert.equal(evaluateTimeline(timeline, timeline.intervals[3].start).current, 3);
  assert.equal(evaluateTimeline(timeline, -1).current, 0);
  assert.equal(evaluateTimeline(timeline, 2).intervals[3].progress, 1);
  assert.equal(evaluateTimeline(buildTimeline([section(0.125)]), 0.125).intervals[0].progress, 1);
});

test('duration defaults and invalid values or structure', () => {
  assert.equal(parseDuration(null, 'section'), 1);
  assert.equal(parseDuration(null, 'transition'), 1);
  assert.equal(parseDuration('0', 'transition'), 0);
  assert.equal(parseDuration('  .25 ', 'section'), 0.25);
  for (const value of ['', ' ', '0', '-1', '3vh', 'NaN', 'Infinity', '0x10']) {
    assert.throws(() => parseDuration(value, 'section'));
  }
  for (const entries of [[], [transition(1), section(1)], [section(1), transition(1)], [section(1), transition(1), transition(1), section(1)], [section(Infinity)], [section(Number.MAX_VALUE), section(Number.MAX_VALUE)]]) {
    assert.throws(() => buildTimeline(entries));
  }
});

test('native endpoints are exact without swallowing a short-range middle position', () => {
  assert.equal(progressFromScroll(-0.25, 999.5), 0);
  assert.equal(progressFromScroll(999.5, 999.5), 1);
  assert.equal(progressFromScroll(1, 2), 0.5);
  assert.equal(progressFromScroll(1001, 999.5), 1);
});
