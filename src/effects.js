import { clamp01, parseNumber } from './timeline.js';
import { effectStyles } from './effect-styles.js';

const tolerance = 4 * Number.EPSILON;

function tokens(text, max, name) {
  const values = text.trim().split(/\s+/);
  if (!values[0] || values.length > max) throw new TypeError(`Invalid ${name}: ${JSON.stringify(text)}`);
  return values;
}

function unitInterval(value) {
  const number = parseNumber(value);
  if (!(number >= 0 && number <= 1)) throw new RangeError(`Invalid effect number: ${JSON.stringify(value)}`);
  return number;
}

export function parseEffect(keyframe, transition, duration, { min = 0, max = 1 } = {}) {
  if (keyframe === null) return null;

  const frames = tokens(keyframe, 2, 'data-unroll-keyframe').map(value => {
    const frame = parseNumber(value);
    const lowerTolerance = tolerance * Math.abs(min);
    const upperTolerance = max === 1 ? 0 : tolerance * max;
    if (!Number.isFinite(frame) || min - frame > lowerTolerance || frame - max > upperTolerance) {
      throw new RangeError(`Element keyframe ${JSON.stringify(value)} is outside the visible range [${min}, ${max}]`);
    }
    return Math.max(min, Math.min(max, frame));
  });
  const types = tokens(transition ?? 'fade', frames.length, 'data-unroll-transition');
  const lengths = tokens(duration ?? '0.1', frames.length, 'data-unroll-duration').map(unitInterval);

  return frames.map((start, index) => {
    const type = types[index] ?? types[0];
    if (type !== 'none' && !effectStyles.has(type)) throw new TypeError(`Unknown element effect: ${JSON.stringify(type)}`);

    const length = type === 'none' ? 0 : (lengths[index] ?? lengths[0]);
    const limit = frames[index + 1] ?? max;
    if (start > limit || (start === limit && length > 0) ||
        start + length - limit > tolerance * Math.max(1, Math.abs(limit))) {
      throw new RangeError('Element effect intervals cannot overlap or extend past the visible range');
    }
    // Clamp only an arithmetic overshoot so touching intervals share one boundary.
    return { start, end: Math.min(start + length, limit), length, type };
  });
}

function ramp(progress, { start, end, length }) {
  if (progress < start) return 0;
  if (length === 0) return 1;
  if (progress === start) return 0;
  if (progress >= end) return 1;
  const fraction = (progress - start) / length;
  return fraction >= 1 - tolerance ? 1 : clamp01(fraction);
}

export function evaluateEffect([enter, exit], progress) {
  if (exit && progress >= exit.start) {
    return { type: exit.type, progress: 1 - ramp(progress, exit) };
  }
  return { type: enter.type, progress: ramp(progress, enter) };
}

export function collectEffects(section, bounds) {
  return Array.from(section.querySelectorAll('[data-unroll-keyframe]'))
    .filter(element => element instanceof HTMLElement)
    .map(element => {
      const definition = parseEffect(
        element.getAttribute('data-unroll-keyframe'),
        element.getAttribute('data-unroll-transition'),
        element.getAttribute('data-unroll-duration'),
        bounds,
      );
      return { element, definition, ownedStyles: new Map(), ownsInert: false };
    });
}

function restoreStyle(element, name, { value, priority }) {
  if (value) element.style.setProperty(name, value, priority);
  else element.style.removeProperty(name);
}

function applyEffectStyles(effect, styles, hidden) {
  const { element, ownedStyles } = effect;
  for (const [name, original] of ownedStyles) {
    if (!Object.hasOwn(styles, name)) {
      restoreStyle(element, name, original);
      ownedStyles.delete(name);
    }
  }
  for (const [name, value] of Object.entries(styles)) {
    if (!ownedStyles.has(name)) {
      ownedStyles.set(name, {
        value: element.style.getPropertyValue(name),
        priority: element.style.getPropertyPriority(name),
      });
    }
    element.style.setProperty(name, value);
  }
  if (hidden && !element.inert) {
    element.inert = true;
    effect.ownsInert = true;
  } else if (!hidden && effect.ownsInert) {
    element.inert = false;
    effect.ownsInert = false;
  }
}

export function showEffect(effect, sectionProgress, effectPosition) {
  const { definition } = effect;
  if ((effectPosition < 0 && definition[0].start < 0) ||
      (effectPosition > 1 && definition.at(-1).end > 1)) sectionProgress = effectPosition;
  if (effect.lastProgress === sectionProgress) return effect.hidden;
  const { type, progress } = evaluateEffect(definition, sectionProgress);
  const hidden = progress === 0;
  // Opacity also hides descendants that set their own visibility.
  const styles = progress === 1 || type === 'none' ? {} : effectStyles.get(type)(progress);
  if (hidden) Object.assign(styles, { visibility: 'hidden', opacity: 0 });
  applyEffectStyles(effect, styles, hidden);
  effect.lastProgress = sectionProgress;
  effect.hidden = hidden;
  return hidden;
}

export function releaseEffect(effect) {
  applyEffectStyles(effect, {}, false);
  effect.lastProgress = undefined;
}
