import { buildTimeline, clamp01, currentInterval, evaluateTimeline, parseDuration, parseNumber, parseTransitionKeyframe, progressFromScroll } from './timeline.js';
import { releaseSection, setIntervalState, showSection, UnrollSectionElement } from './section.js';
import { readTransitionType, transitionLayers, UnrollTransitionElement } from './transition.js';
import { collectEffects, releaseEffect, showEffect } from './effects.js';

const scrollKeys = new Set(['ArrowUp', 'ArrowDown', 'PageUp', 'PageDown', 'Home', 'End', ' ']);
const emptyPosition = { position: 0, progress: 0, duration: 0, current: null };
const progressAttribute = 'data-progress';

function sectionSeekPositions(timeline, index, maxTop = 0) {
  const { duration } = timeline;
  const { start, activeEnd, duration: length } = timeline.intervals[index];
  const pixel = maxTop ? duration / maxTop : 0;
  const inset = Math.min((activeEnd - start) / 2, Math.max(length * 0.005, pixel));
  return [start === 0 ? 0 : (start + inset) / duration, start / duration, activeEnd / duration];
}

function pendingReady() {
  // Promise.withResolvers is avoided to keep Safari releases before 17.4 working.
  const deferred = { status: 'pending' };
  deferred.promise = new Promise((resolve, reject) => Object.assign(deferred, { resolve, reject }));
  // Invalid markup is also reported to the console when no caller awaits ready.
  deferred.promise.catch(() => {});
  return deferred;
}

function readEntries(view) {
  if (view.parentElement?.closest('unroll-view') || view.querySelector('unroll-view')) {
    throw new TypeError('An unroll-view cannot be nested in another unroll-view');
  }
  if (Array.from(view.childNodes).some(node => node.nodeType === Node.TEXT_NODE && node.textContent.trim())) {
    throw new TypeError('Place text content inside an unroll-section');
  }
  return Array.from(view.children, element => {
    if (element instanceof UnrollSectionElement) {
      return {
        element, kind: 'section', duration: parseDuration(element.getAttribute('duration'), 'section'),
      };
    }
    if (element instanceof UnrollTransitionElement) {
      return {
        element, kind: 'transition', duration: parseDuration(element.getAttribute('duration'), 'transition'),
        keyframe: parseTransitionKeyframe(element.getAttribute('keyframe')), type: readTransitionType(element),
      };
    }
    throw new TypeError(`Unexpected child of unroll-view: <${element.localName}>`);
  });
}

export class UnrollViewElement extends HTMLElement {
  static observedAttributes = [progressAttribute];

  #layoutStyle;
  #track;
  #stage;
  #entries = [];
  #timeline;
  #linearTimeline;
  #loopTimeline;
  #ready = pendingReady();
  #connection;
  #maxTop = 0;
  #lastTop = 0;
  #savedProgress;
  #attributeProgress;
  #position = emptyPosition;
  #updating = false;
  #queue = [];

  #playing = false;
  #rate = 1;
  #loop = false;
  #playPosition = 0;
  #lastFrame;
  #frame = null;

  constructor() {
    super();
    const shadow = this.attachShadow({ mode: 'open' });
    shadow.innerHTML = `
      <style>
        :host { --progress: 0; }
        :host(:not([hidden])) { display: block; }
        ::slotted(unroll-transition) { display: none !important; }
      </style>
      <style id="layout" media="not all">
        :host {
          height: 100dvh;
          overflow-y: auto;
          overflow-x: hidden;
          overflow-anchor: none;
        }
        :host([data-progress]) { overflow-y: hidden; }
        .stage {
          position: sticky;
          top: 0;
          isolation: isolate;
          overflow: clip;
        }
        ::slotted(unroll-section) { position: absolute; inset: 0; pointer-events: none; }
      </style>
      <div class="track"><div class="stage"><slot></slot></div></div>
    `;
    this.#layoutStyle = shadow.querySelector('#layout');
    this.#track = shadow.querySelector('.track');
    this.#stage = shadow.querySelector('.stage');
  }

  get ready() { return this.#ready.promise; }
  get duration() { return this.#position.duration; }
  get position() { return this.#position.position; }
  get progress() { return this.#position.progress; }
  get current() { return this.#position.current; }
  get playing() { return this.#playing; }
  get playbackRate() { return this.#rate; }
  set playbackRate(rate) {
    if (typeof rate !== 'number') throw new TypeError('playbackRate must be a number');
    if (!Number.isFinite(rate) || rate <= 0) throw new RangeError('playbackRate must be finite and positive');
    this.#rate = rate;
  }
  get loop() { return this.#loop; }
  set loop(loop) {
    const enabled = Boolean(loop);
    if (enabled === this.#loop) return;
    this.#loop = enabled;
    if (!this.#loopTimeline) return;
    this.#run(() => {
      if (this.#playing) this.#switchTimeline(enabled ? this.#loopTimeline : this.#linearTimeline);
    });
  }

  attributeChangedCallback(name, previous, value) {
    if (previous !== value) this.#run(() => this.#updateProgressAttribute(value));
  }

  #updateProgressAttribute(value) {
    const previous = this.#attributeProgress;
    if (value === null) {
      this.#attributeProgress = undefined;
      if (this.#timeline) {
        this.#savedProgress = previous;
        this.#measure();
      }
      return;
    }

    const requested = parseNumber(value.trim());
    const current = this.#timeline === this.#linearTimeline
      ? this.progress : clamp01(this.position / this.#linearTimeline.duration);
    this.#attributeProgress = Number.isFinite(requested)
      ? clamp01(requested)
      : previous ?? this.#savedProgress ?? current;
    if (!this.#timeline) return;

    if (previous !== undefined) {
      if (this.current) this.#commitProgress(this.#attributeProgress);
      return;
    }
    const connection = this.#connection;
    const paused = this.#stopPlayback();
    this.#timeline = this.#linearTimeline;
    this.#measure();
    if (paused && this.#connection === connection) this.dispatchEvent(new Event('pause'));
  }

  connectedCallback() {
    if (!this.isConnected || this.#connection) return;
    const connection = { listeners: new AbortController(), document: this.ownerDocument };
    this.#connection = connection;

    const initialize = () => {
      if (this.#connection === connection) this.#run(() => this.#initialize(connection));
    };
    if (connection.document.readyState === 'loading') {
      // A parser-inserted root connects before its children are parsed.
      connection.document.addEventListener('DOMContentLoaded', initialize, {
        once: true, signal: connection.listeners.signal,
      });
    } else {
      // Defer validation until the registered children have had a chance to upgrade.
      queueMicrotask(initialize);
    }
  }

  disconnectedCallback() {
    const connection = this.#connection;
    if (!connection) return;
    this.#connection = undefined;
    connection.listeners.abort();
    connection.observer?.disconnect();
    this.#queue.length = 0;
    this.#savedProgress = undefined;
    const paused = this.#stopPlayback();
    if (this.#ready.status !== 'pending') this.#ready = pendingReady();
    const reset = this.#resetPosition();
    this.#entries = [];
    this.#timeline = undefined;
    this.#linearTimeline = undefined;
    this.#loopTimeline = undefined;
    this.#notifyProgress(undefined, ...reset);
    if (paused && !this.#connection) this.dispatchEvent(new Event('pause'));
  }

  #initialize(connection) {
    try {
      const entries = readEntries(this);
      const timeline = buildTimeline(entries);
      const closing = timeline.intervals[timeline.closing];
      for (const [index, entry] of entries.entries()) {
        if (entry.kind !== 'section') continue;
        const { start, end, duration } = timeline.intervals[index];
        const before = timeline.intervals[index - 1];
        const after = timeline.intervals[index + 1];
        entry.effects = collectEffects(entry.element, {
          min: index === 0 && closing ? (closing.start - closing.end) / duration
            : before?.kind === 'transition' ? (before.start - start) / duration : 0,
          max: after?.kind === 'transition' ? 1 + (after.end - end) / duration : 1,
        });
      }
      this.#loopTimeline = closing ? timeline : undefined;
      this.#linearTimeline = closing ? buildTimeline(entries.slice(0, -1)) : timeline;
      this.#timeline = this.#linearTimeline;
      this.#entries = entries;
    } catch (error) {
      this.#ready.status = 'rejected';
      this.#ready.reject(error);
      console.error('Unroll initialization failed', this, error);
      return;
    }

    if (!this.hasAttribute('tabindex')) this.tabIndex = 0;
    const { signal } = connection.listeners;
    this.addEventListener('scroll', event => {
      if (event.target === this) this.#run(() => this.#updateFromNativeScroll());
    }, { passive: true, signal });
    for (const name of ['wheel', 'touchmove']) {
      this.addEventListener(name, () => this.pause(), { passive: true, capture: true, signal });
    }
    this.addEventListener('keydown', event => {
      if (event.defaultPrevented || !scrollKeys.has(event.key)) return;
      const target = event.composedPath()[0];
      if (target.isContentEditable || target.closest?.('input, textarea, select, [role="textbox"]')) return;
      if (event.key === ' ' && target.closest?.('button, summary, [role="button"]')) return;
      this.pause();
    }, { signal });

    connection.document.addEventListener('visibilitychange', () => {
      this.#cancelFrame();
      this.#scheduleFrame();
    }, { signal });

    connection.observer = new ResizeObserver(() => {
      if (this.#connection === connection) this.#run(() => this.#measure());
    });
    connection.observer.observe(this);
    this.#measure();
  }

  #switchTimeline(timeline, position = this.position) {
    if (timeline === this.#timeline) return false;
    this.#timeline = timeline;
    this.#lastFrame = undefined;
    this.#measure(clamp01(position / timeline.duration));
    return true;
  }

  #measure(restoreProgress) {
    // Measure with the fixed layout enabled. A failed measurement restores document flow.
    this.#layoutStyle.removeAttribute('media');
    const height = this.clientHeight;
    if (!height) {
      this.#waitForLayout();
      return;
    }

    this.#stage.style.height = `${height}px`;
    if (this.#attributeProgress !== undefined) {
      this.#track.style.removeProperty('height');
      if (this.scrollTop) this.#scrollInstantly(0);
      this.#maxTop = 0;
      this.#savedProgress = undefined;
      this.#commitProgress(this.#attributeProgress);
      return;
    }

    const savedProgress = restoreProgress ?? (this.#maxTop ? this.progress : this.#savedProgress);
    const trackHeight = Math.min(Number.MAX_VALUE, height * (this.#timeline.duration + 1));
    this.#track.style.height = `${trackHeight}px`;
    const savedTop = this.scrollTop;
    this.#scrollInstantly(this.scrollHeight);
    const maxTop = this.scrollTop;
    if (!(maxTop > 0)) {
      this.#waitForLayout();
      return;
    }

    this.#maxTop = maxTop;
    this.#savedProgress = undefined;
    this.#scrollInstantly(savedProgress === undefined ? savedTop : savedProgress * maxTop);
    this.#commitScroll();
  }

  #waitForLayout() {
    if (!this.current) {
      this.#releaseLayout();
      return;
    }
    this.#savedProgress = this.duration === this.#linearTimeline.duration
      ? this.progress : clamp01(this.position / this.#linearTimeline.duration);
    const paused = this.#stopPlayback();
    this.#timeline = this.#linearTimeline;
    this.#ready = pendingReady();
    const connection = this.#connection;
    this.#notifyProgress(connection, ...this.#resetPosition());
    if (paused && this.#connection === connection) this.dispatchEvent(new Event('pause'));
  }

  #resetPosition() {
    const rootChanged = this.current !== null;
    this.#maxTop = 0;
    this.#position = emptyPosition;
    this.style.removeProperty('--progress');
    this.#releaseLayout();
    const changed = [];
    for (const { element, kind, effects } of this.#entries) {
      const state = { progress: 0, active: false };
      if (kind === 'section') {
        state.visible = false;
        releaseSection(element);
        for (const effect of effects) releaseEffect(effect);
      }
      if (setIntervalState(element, 0, state)) changed.push([element, state]);
    }
    return [changed, rootChanged ? emptyPosition : null];
  }

  #releaseLayout() {
    this.#layoutStyle.media = 'not all';
    this.#track.style.removeProperty('height');
    this.#stage.style.removeProperty('height');
  }

  #assertReady() {
    if (this.#ready.status !== 'resolved' || !this.isConnected) {
      throw new DOMException('Unroll is not ready', 'InvalidStateError');
    }
  }

  seek(progress) {
    this.#assertReady();
    if (!Number.isFinite(progress)) throw new TypeError('seek requires a finite number');
    const target = clamp01(progress);
    if (this.hasAttribute(progressAttribute)) {
      // Reflect now so the attribute callback takes its place in the update queue.
      this.setAttribute(progressAttribute, String(target));
      return;
    }
    this.#run(() => {
      this.#assertReady();
      this.#scrollInstantly(target * this.#maxTop);
      this.#commitScroll();
      this.#lastFrame = undefined;
    });
  }

  seekSection(section) {
    this.#assertReady();
    const index = this.#entries.findIndex(entry => entry.kind === 'section' && entry.element === section);
    if (index < 0) throw new TypeError('seekSection requires an unroll-section in this view');
    if (this.hasAttribute(progressAttribute)) {
      const timeline = this.#linearTimeline;
      const progress = sectionSeekPositions(timeline, index)
        .find(value => currentInterval(timeline, value * timeline.duration) === index);
      if (progress === undefined) throw new RangeError('No reachable position in the requested section');
      this.seek(progress);
      return;
    }
    this.#run(() => {
      this.#assertReady();
      const timeline = this.#timeline;
      const savedTop = this.scrollTop;
      const [target] = sectionSeekPositions(timeline, index, this.#maxTop);
      const desiredTop = target * this.#maxTop;
      // Browsers may round the preferred position to either side of a very short section.
      for (const top of new Set([desiredTop, Math.floor(desiredTop), Math.ceil(desiredTop)])) {
        this.#scrollInstantly(top);
        const position = progressFromScroll(this.scrollTop, this.#maxTop) * timeline.duration;
        if (currentInterval(timeline, position) !== index) continue;
        this.#commitScroll();
        this.#lastFrame = undefined;
        return;
      }
      this.#scrollInstantly(savedTop);
      throw new RangeError('No reachable position in the requested section');
    });
  }

  #scrollInstantly(top) {
    this.scrollTo({ top, behavior: 'instant' });
  }

  #updateFromNativeScroll() {
    if (!this.#maxTop || this.scrollTop === this.#lastTop) return;
    // Hiding the root can reset scrollTop before ResizeObserver reports it.
    if (this.scrollTop === 0 && !this.clientHeight) {
      this.#waitForLayout();
      return;
    }
    const paused = this.#stopPlayback();
    const position = progressFromScroll(this.scrollTop, this.#maxTop) * this.#timeline.duration;
    if (!this.#switchTimeline(this.#linearTimeline, position)) this.#commitScroll();
    if (paused && this.#maxTop) this.dispatchEvent(new Event('pause'));
  }

  #commitScroll(options) {
    this.#lastTop = this.scrollTop;
    this.#commitProgress(progressFromScroll(this.#lastTop, this.#maxTop), options);
  }

  #commitProgress(progress, { preservePlayPosition = false } = {}) {
    const connection = this.#connection;
    const ready = this.#ready;
    const timeline = this.#timeline;
    const { duration, closing } = timeline;
    const position = progress * duration;
    if (!preservePlayPosition) this.#playPosition = position;
    const { current, outgoing, incoming, intervals } = evaluateTimeline(timeline, position);
    const detail = { progress, position, duration, current: this.#entries[current].element };
    const rootChanged = progress !== this.progress || position !== this.position ||
      duration !== this.duration || detail.current !== this.current;
    if (!rootChanged) return;
    this.#position = detail;
    this.style.setProperty('--progress', progress);

    const currentEntry = this.#entries[current];
    const [outgoingLayer, incomingLayer] = currentEntry.kind === 'transition'
      ? transitionLayers(currentEntry.type, intervals[current].progress) : [];
    const focused = this.getRootNode().activeElement;
    let moveFocus = false;
    const changed = [];
    for (const [index, entry] of this.#entries.entries()) {
      const state = intervals[index] ?? { progress: 0, active: false };
      if (setIntervalState(entry.element, entry.duration, state)) changed.push([entry.element, state]);
      if (entry.kind === 'section') {
        if (!state.active && entry.element.contains(focused)) moveFocus = true;
        const layer = index === outgoing ? outgoingLayer : index === incoming ? incomingLayer : undefined;
        showSection(entry.element, { ...state, ...layer });
        const interval = timeline.intervals[index];
        const wrapped = index === 0 && closing !== undefined && (incoming === 0 || position === duration);
        const renderPosition = wrapped ? position - duration : position;
        let effectPosition = state.progress;
        if (state.visible && renderPosition < interval.start) {
          effectPosition = (renderPosition - interval.start) / interval.duration;
        } else if (state.visible && renderPosition > interval.end) {
          effectPosition = 1 + (renderPosition - interval.end) / interval.duration;
        }
        for (const effect of entry.effects) {
          if (showEffect(effect, state.progress, effectPosition) && effect.element.contains(focused)) moveFocus = true;
        }
      }
    }

    if (ready.status === 'pending' && this.#connection === connection) {
      ready.status = 'resolved';
      ready.resolve();
    }
    if (moveFocus && this.#connection === connection) this.focus({ preventScroll: true });
    this.#notifyProgress(connection, changed, detail);
  }

  #notifyProgress(connection, changed, detail) {
    for (const [element, state] of changed) {
      if (this.#connection !== connection) return;
      element.dispatchEvent(new CustomEvent('progresschange', { detail: state }));
    }
    if (detail && this.#connection === connection) {
      this.dispatchEvent(new CustomEvent('progresschange', { detail: { ...detail } }));
    }
  }

  #run(operation) {
    if (this.#updating) {
      this.#queue.push(operation);
      return;
    }
    this.#updating = true;
    const errors = [];
    // Run every queued call even if one throws, so none is left for an unrelated later update.
    for (let next = operation; next; next = this.#queue.shift()) {
      try {
        next();
      } catch (error) {
        errors.push(error);
      }
    }
    this.#updating = false;
    // The caller receives the first error; later ones are reported as uncaught.
    for (const error of errors.slice(1)) queueMicrotask(() => { throw error; });
    if (errors.length) throw errors[0];
  }

  play() {
    this.#assertReady();
    if (this.hasAttribute(progressAttribute)) {
      throw new DOMException('Unroll progress is controlled by data-progress', 'InvalidStateError');
    }
    this.#run(() => {
      this.#assertReady();
      if (this.#playing) return;
      const connection = this.#connection;
      if (this.progress === 1) {
        this.#scrollInstantly(0);
        this.#commitScroll();
      }
      if (this.#connection !== connection) return;
      this.#playing = true;
      if (this.#loop && this.#loopTimeline) this.#switchTimeline(this.#loopTimeline);
      if (this.#connection !== connection || !this.#playing) return;
      this.#playPosition = this.position;
      this.#scheduleFrame();
      this.dispatchEvent(new Event('play'));
    });
  }

  pause() {
    // Decide when queued: a play() queued by the same notification must also be stopped.
    this.#run(() => {
      const connection = this.#connection;
      if (!this.#stopPlayback()) return;
      this.#switchTimeline(this.#linearTimeline);
      if (this.#connection === connection) this.dispatchEvent(new Event('pause'));
    });
  }

  #stopPlayback() {
    const wasPlaying = this.#playing;
    this.#playing = false;
    this.#cancelFrame();
    return wasPlaying;
  }

  #cancelFrame() {
    if (this.#frame !== null) cancelAnimationFrame(this.#frame);
    this.#frame = null;
    this.#lastFrame = undefined;
  }

  #scheduleFrame() {
    const connection = this.#connection;
    if (this.#frame !== null || !this.#playing || connection.document.hidden) return;
    this.#frame = requestAnimationFrame(timestamp => {
      if (this.#connection !== connection || !this.#playing) return;
      this.#frame = null;
      this.#run(() => this.#tick(timestamp, connection));
    });
  }

  #tick(timestamp, connection) {
    if (connection.document.hidden) {
      this.#lastFrame = undefined;
      return;
    }
    if (this.scrollTop !== this.#lastTop) {
      this.#updateFromNativeScroll();
      return;
    }
    if (this.scrollTop === 0 && !this.clientHeight) {
      this.#waitForLayout();
      return;
    }
    const elapsed = this.#lastFrame === undefined ? 0 : (timestamp - this.#lastFrame) / 1000;
    this.#lastFrame = timestamp;
    const duration = this.duration;
    const remaining = duration - this.#playPosition;
    const looping = this.#loop;
    let advance = elapsed * this.#rate;
    if (looping) {
      // Reduce elapsed time first if the requested advance exceeds the number range.
      if (!Number.isFinite(advance)) advance = (elapsed % (duration / this.#rate)) * this.#rate;
      advance %= duration;
    }
    const target = advance < remaining ? this.#playPosition + advance
      : looping ? advance - remaining : duration;
    this.#playPosition = target;
    this.#scrollInstantly((target / duration) * this.#maxTop);
    this.#commitScroll({ preservePlayPosition: true });
    if (this.#connection !== connection) return;

    if (!looping && this.progress === 1) {
      this.#stopPlayback();
      this.dispatchEvent(new Event('pause'));
      if (this.#connection === connection) this.dispatchEvent(new Event('ended'));
    } else {
      this.#scheduleFrame();
    }
  }
}
