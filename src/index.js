import { UnrollViewElement } from './presentation.js';
import { UnrollSectionElement } from './section.js';
import { UnrollTransitionElement } from './transition.js';

export { UnrollViewElement, UnrollSectionElement, UnrollTransitionElement };

for (const [name, constructor] of [
  ['unroll-section', UnrollSectionElement],
  ['unroll-transition', UnrollTransitionElement],
  ['unroll-view', UnrollViewElement],
]) {
  if (!customElements.get(name)) customElements.define(name, constructor);
}
