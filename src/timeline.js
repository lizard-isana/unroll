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

export function parseTransitionKeyframe(attribute) {
  const keyframe = attribute === null ? 0 : parseNumber(attribute.trim());
  if (!Number.isFinite(keyframe) || keyframe > 0) {
    throw new RangeError(`Invalid transition keyframe: ${JSON.stringify(attribute)}`);
  }
  return keyframe;
}

export function buildTimeline(entries) {
  if (entries[0]?.kind !== 'section') {
    throw new TypeError('An unroll-view must begin with an unroll-section');
  }
  const closing = entries.at(-1).kind === 'transition' ? entries.length - 1 : undefined;
  if (closing === 1) throw new TypeError('A closing unroll-transition requires two sections');
  let duration = 0;
  const intervals = [];
  for (const [index, { kind, duration: length, keyframe = 0 }] of entries.entries()) {
    if ((kind !== 'section' && kind !== 'transition') || !validDuration(length, kind)) {
      throw new RangeError(`Invalid timeline interval at index ${index}`);
    }
    let start = duration;
    let added = length;
    if (kind === 'transition') {
      const previous = intervals.at(-1);
      if (previous.kind !== 'section') {
        throw new TypeError('Each unroll-transition must be between two sections');
      }
      start += keyframe;
      added += keyframe;
      if (!Number.isFinite(keyframe) || keyframe > 0 || keyframe < -length || keyframe <= -previous.duration ||
          start <= previous.start || (keyframe < 0 && start === duration)) {
        throw new RangeError(`Transition keyframe at index ${index} must end at or after the preceding section and leave part of that section active`);
      }
      previous.activeEnd = start;
    }
    const end = duration + added;
    if (!Number.isFinite(end) || (added > 0 && end === duration)) {
      throw new RangeError(`Timeline interval at index ${index} exceeds numeric precision`);
    }
    intervals.push({ kind, duration: length, start, end, activeEnd: end });
    duration = end;
  }
  return { duration, intervals, closing };
}

export function progressFromScroll(scrollTop, maxTop) {
  return clamp01(scrollTop / maxTop);
}

export function currentInterval(timeline, position) {
  const { duration, intervals, closing } = timeline;
  if (position >= duration) return closing === undefined ? intervals.length - 1 : 0;
  return intervals.findIndex(({ activeEnd }) => position < activeEnd);
}

export function evaluateTimeline(timeline, position) {
  const { duration, intervals, closing } = timeline;
  position = Math.max(0, Math.min(duration, position));
  const current = currentInterval(timeline, position);
  const inTransition = intervals[current].kind === 'transition';
  const outgoing = inTransition ? current - 1 : undefined;
  const incoming = inTransition ? (current === closing ? 0 : current + 1) : undefined;
  const enteringFirst = closing !== undefined && (current === closing || position === duration);

  return {
    current,
    outgoing,
    incoming,
    intervals: intervals.map((interval, index) => {
      const active = index === current;
      const progress = (index === 0 && enteringFirst) || position < interval.start ? 0
        : position >= interval.end ? 1
        : clamp01((position - interval.start) / interval.duration);
      if (interval.kind === 'transition') return { progress, active };
      return { progress, active, visible: active || index === outgoing || index === incoming };
    }),
  };
}
