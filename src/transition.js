import { UnrollIntervalElement } from './section.js';
import { effectStyles } from './effect-styles.js';

export class UnrollTransitionElement extends UnrollIntervalElement {}

export function readTransitionType(element) {
  const type = element.getAttribute('type') ?? 'fade';
  if (type !== 'slide' && !effectStyles.has(type)) {
    throw new TypeError(`Unknown unroll-transition type: ${JSON.stringify(type)}`);
  }
  return type;
}

export function transitionLayers(type, progress) {
  if (type === 'slide') {
    return [
      { transform: progress === 0 ? '' : `translateY(${-100 * progress}%)` },
      { transform: progress === 1 ? '' : `translateY(${100 * (1 - progress)}%)`, above: true },
    ];
  }
  return [{}, { ...effectStyles.get(type)(progress, 100, '%'), above: true }];
}
