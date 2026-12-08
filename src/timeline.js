export const clamp01 = value => Math.max(0, Math.min(1, value));

const decimal = /^[+-]?(?:[0-9]+(?:\.[0-9]*)?|\.[0-9]+)(?:e[+-]?[0-9]+)?$/i;

export function parseNumber(text) {
  return decimal.test(text) ? Number(text) : NaN;
}

function validDuration(value, kind) {
  return Number.isFinite(value) && (kind === 'section' ? value > 0 : value >= 0);
}

export function parseDuration(attribute, kind) {
  const duration = attribute === null ? 1 : parseNumber(attribute.trim());
  if (!validDuration(duration, kind)) {
    throw new RangeError(`Invalid ${kind} duration: ${JSON.stringify(attribute)}`);
  }
  return duration;
}

export function buildTimeline(entries) {
  if (entries[0]?.kind !== 'section' || entries.at(-1)?.kind !== 'section') {
    throw new TypeError('An unroll-view must begin and end with an unroll-section');
  }
  let duration = 0;
  const intervals = entries.map(({ kind, duration: length }, index) => {
    if ((kind !== 'section' && kind !== 'transition') || !validDuration(length, kind)) {
      throw new RangeError(`Invalid timeline interval at index ${index}`);
    }
    if (kind === 'transition' && entries[index - 1].kind !== 'section') {
      throw new TypeError('Each unroll-transition must be between two sections');
    }
    const start = duration;
    duration += length;
    if (!Number.isFinite(duration) || (length > 0 && duration === start)) {
      throw new RangeError(`Timeline interval at index ${index} exceeds numeric precision`);
    }
    return { kind, duration: length, start, end: duration };
  });
  return { duration, intervals };
}

export function progressFromScroll(scrollTop, maxTop) {
  return clamp01(scrollTop / maxTop);
}

export function evaluateTimeline(timeline, position) {
  const { duration, intervals } = timeline;
  position = Math.max(0, Math.min(duration, position));
  const current = position === duration ? intervals.length - 1
    : intervals.findIndex(({ end }) => position < end);
  const inTransition = intervals[current].kind === 'transition';

  return {
    current,
    intervals: intervals.map((interval, index) => {
      const active = index === current;
      const progress = position < interval.start ? 0
        : position >= interval.end ? 1
        : clamp01((position - interval.start) / interval.duration);
      if (interval.kind === 'transition') return { progress, active };
      return { progress, active, visible: inTransition ? Math.abs(index - current) === 1 : active };
    }),
  };
}
