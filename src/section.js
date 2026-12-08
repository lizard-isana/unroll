const states = new WeakMap();

export class UnrollIntervalElement extends HTMLElement {
  get duration() { return states.get(this)?.duration ?? 0; }
  get progress() { return states.get(this)?.progress ?? 0; }
  get active() { return states.get(this)?.active ?? false; }
}

export function setIntervalState(element, duration, state) {
  const previous = states.get(element);
  const changed = Object.keys(state).some(key => {
    const initial = key === 'progress' ? 0 : false;
    return (previous?.[key] ?? initial) !== state[key];
  });
  if (!changed && previous?.duration === duration) return false;
  states.set(element, { duration, ...state });
  if (!previous || previous.progress !== state.progress) {
    element.style.setProperty('--progress', state.progress);
  }
  return changed;
}

const layers = new WeakMap();

export class UnrollSectionElement extends UnrollIntervalElement {
  get visible() { return states.get(this)?.visible ?? false; }

  constructor() {
    super();
    const shadow = this.attachShadow({ mode: 'open' });
    shadow.innerHTML = `
      <style>
        :host { display: block; }
        .layer { display: flow-root; }
        .layer.staged {
          position: absolute;
          inset: 0;
          isolation: var(--unroll-isolation, isolate);
          overflow: clip;
          background: var(--unroll-background, #fff);
        }
        .layer.staged:not([inert]) { pointer-events: auto; }
      </style>
      <div class="layer"><slot></slot></div>
    `;
    layers.set(this, shadow.querySelector('.layer'));
  }
}

export function showSection(section, {
  visible, active, opacity = 1, transform = '', filter = '', 'transform-origin': transformOrigin = '', above = false,
}) {
  const layer = layers.get(section);
  layer.classList.add('staged');
  layer.style.visibility = visible ? '' : 'hidden';
  layer.style.opacity = visible ? opacity : 0;
  layer.style.transform = transform;
  layer.style.transformOrigin = transformOrigin;
  layer.style.filter = filter;
  // Let the browser prepare the layer for repeated full-size blur updates.
  layer.style.willChange = filter ? 'filter' : '';
  layer.style.zIndex = above ? '1' : '';
  layer.inert = !active;
}

export function releaseSection(section) {
  const layer = layers.get(section);
  layer.classList.remove('staged');
  layer.removeAttribute('style');
  layer.inert = false;
}
