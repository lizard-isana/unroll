import assert from 'node:assert/strict';
import test from 'node:test';
import { buildTimeline, evaluateTimeline, parseDuration, parseTransitionKeyframe, progressFromScroll } from '../src/timeline.js';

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

test('a transition can start during the preceding section and remain the only active interval', () => {
  const timeline = buildTimeline([
    section(1), { ...transition(0.5), keyframe: -0.25 }, section(1),
    { ...transition(0.25), keyframe: -0.25 }, section(1),
  ]);
  assert.equal(timeline.duration, 3.25);
  assert.deepEqual(timeline.intervals.map(({ start, end, activeEnd }) => [start, end, activeEnd]), [
    [0, 1, 0.75], [0.75, 1.25, 1.25], [1.25, 2.25, 2], [2, 2.25, 2.25], [2.25, 3.25, 3.25],
  ]);
  const cases = [
    [0.5, 0, [0.5, 0, 0, 0, 0], [0]],
    [0.75, 1, [0.75, 0, 0, 0, 0], [0, 2]],
    [0.875, 1, [0.875, 0.25, 0, 0, 0], [0, 2]],
    [1, 1, [1, 0.5, 0, 0, 0], [0, 2]],
    [1.25, 2, [1, 1, 0, 0, 0], [2]],
    [2.125, 3, [1, 1, 0.875, 0.5, 0], [2, 4]],
    [2.25, 4, [1, 1, 1, 1, 0], [4]],
  ];
  for (const [position, current, progress, visible] of [...cases, ...cases.toReversed()]) {
    const state = evaluateTimeline(timeline, position);
    assert.equal(state.current, current);
    assert.deepEqual(state.intervals.map(interval => interval.progress), progress);
    assert.deepEqual(state.intervals.flatMap((interval, index) => interval.visible ? [index] : []), visible);
    assert.deepEqual(state.intervals.flatMap((interval, index) => interval.active ? [index] : []), [current]);
  }
});

test('transition keyframes must leave room for the preceding section and reach its end', () => {
  assert.equal(parseTransitionKeyframe(null), 0);
  assert.equal(parseTransitionKeyframe(' -.25 '), -0.25);
  for (const text of ['', '0.25', 'NaN', '-Infinity', '-.2vh']) {
    assert.throws(() => parseTransitionKeyframe(text), RangeError);
  }
  for (const [length, keyframe] of [[0.5, -0.75], [2, -1], [2, -1.5], [0, -0.1], [1, -1e-20]]) {
    assert.throws(() => buildTimeline([section(1), { ...transition(length), keyframe }, section(1)]), RangeError);
  }
});

test('a closing transition overlaps the last section and arrives at the first frame', () => {
  const timeline = buildTimeline([section(1), section(1), { ...transition(0.75), keyframe: -0.25 }]);
  assert.equal(timeline.duration, 2.5);
  assert.equal(timeline.closing, 2);
  const cases = [
    [1.5, 1, [1, 0.5, 0], [1]],
    [1.75, 2, [0, 0.75, 0], [0, 1]],
    [1.875, 2, [0, 0.875, 1 / 6], [0, 1]],
    [2.125, 2, [0, 1, 0.5], [0, 1]],
    [2.5, 0, [0, 1, 1], [0]],
  ];
  for (const [position, current, progress, visible] of [...cases, ...cases.toReversed()]) {
    const state = evaluateTimeline(timeline, position);
    assert.equal(state.current, current);
    assert.deepEqual(state.intervals.map(interval => interval.progress), progress);
    assert.deepEqual(state.intervals.flatMap((interval, index) => interval.visible ? [index] : []), visible);
  }
  const middle = evaluateTimeline(timeline, 2.125);
  assert.deepEqual([middle.outgoing, middle.incoming], [1, 0]);
});

test('a closing transition accepts the default offset and zero duration', () => {
  const timeline = buildTimeline([section(1), section(1), transition(0.5)]);
  assert.equal(evaluateTimeline(timeline, 2).current, 2);
  assert.equal(evaluateTimeline(timeline, 2).intervals[1].progress, 1);
  assert.equal(evaluateTimeline(timeline, 2.5).current, 0);
  const instant = buildTimeline([section(1), section(1), transition(0)]);
  assert.equal(evaluateTimeline(instant, 1.999).current, 1);
  assert.equal(evaluateTimeline(instant, 2).current, 0);
  assert.equal(evaluateTimeline(instant, 2).intervals[2].progress, 1);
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
