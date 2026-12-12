/*!
MIT License

Copyright (c) 2026 Isana Kashiwai

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
*/
(() => {
  // src/timeline.js
  var clamp01 = (value) => Math.max(0, Math.min(1, value));
  var decimal = /^[+-]?(?:[0-9]+(?:\.[0-9]*)?|\.[0-9]+)(?:e[+-]?[0-9]+)?$/i;
  function parseNumber(text) {
    return decimal.test(text) ? Number(text) : NaN;
  }
  function validDuration(value, kind) {
    return Number.isFinite(value) && (kind === "section" ? value > 0 : value >= 0);
  }
  function parseDuration(attribute, kind) {
    const duration = attribute === null ? 1 : parseNumber(attribute.trim());
    if (!validDuration(duration, kind)) {
      throw new RangeError(`Invalid ${kind} duration: ${JSON.stringify(attribute)}`);
    }
    return duration;
  }
  function parseTransitionKeyframe(attribute) {
    const keyframe = attribute === null ? 0 : parseNumber(attribute.trim());
    if (!Number.isFinite(keyframe) || keyframe > 0) {
      throw new RangeError(`Invalid transition keyframe: ${JSON.stringify(attribute)}`);
    }
    return keyframe;
  }
  function buildTimeline(entries) {
    if (entries[0]?.kind !== "section") {
      throw new TypeError("An unroll-view must begin with an unroll-section");
    }
    const closing = entries.at(-1).kind === "transition" ? entries.length - 1 : void 0;
    if (closing === 1) throw new TypeError("A closing unroll-transition requires two sections");
    let duration = 0;
    const intervals = [];
    for (const [index, { kind, duration: length, keyframe = 0 }] of entries.entries()) {
      if (kind !== "section" && kind !== "transition" || !validDuration(length, kind)) {
        throw new RangeError(`Invalid timeline interval at index ${index}`);
      }
      let start = duration;
      let added = length;
      if (kind === "transition") {
        const previous = intervals.at(-1);
        if (previous.kind !== "section") {
          throw new TypeError("Each unroll-transition must be between two sections");
        }
        start += keyframe;
        added += keyframe;
        if (!Number.isFinite(keyframe) || keyframe > 0 || keyframe < -length || keyframe <= -previous.duration || start <= previous.start || keyframe < 0 && start === duration) {
          throw new RangeError(`Transition keyframe at index ${index} must end at or after the preceding section and leave part of that section active`);
        }
        previous.activeEnd = start;
      }
      const end = duration + added;
      if (!Number.isFinite(end) || added > 0 && end === duration) {
        throw new RangeError(`Timeline interval at index ${index} exceeds numeric precision`);
      }
      intervals.push({ kind, duration: length, start, end, activeEnd: end });
      duration = end;
    }
    return { duration, intervals, closing };
  }
  function progressFromScroll(scrollTop, maxTop) {
    return clamp01(scrollTop / maxTop);
  }
  function currentInterval(timeline, position) {
    const { duration, intervals, closing } = timeline;
    if (position >= duration) return closing === void 0 ? intervals.length - 1 : 0;
    return intervals.findIndex(({ activeEnd }) => position < activeEnd);
  }
  function evaluateTimeline(timeline, position) {
    const { duration, intervals, closing } = timeline;
    position = Math.max(0, Math.min(duration, position));
    const current = currentInterval(timeline, position);
    const inTransition = intervals[current].kind === "transition";
    const outgoing = inTransition ? current - 1 : void 0;
    const incoming = inTransition ? current === closing ? 0 : current + 1 : void 0;
    const enteringFirst = closing !== void 0 && (current === closing || position === duration);
    return {
      current,
      outgoing,
      incoming,
      intervals: intervals.map((interval, index) => {
        const active = index === current;
        const progress = index === 0 && enteringFirst || position < interval.start ? 0 : position >= interval.end ? 1 : clamp01((position - interval.start) / interval.duration);
        if (interval.kind === "transition") return { progress, active };
        return { progress, active, visible: active || index === outgoing || index === incoming };
      })
    };
  }

  // src/section.js
  var states = /* @__PURE__ */ new WeakMap();
  var UnrollIntervalElement = class extends HTMLElement {
    get duration() {
      return states.get(this)?.duration ?? 0;
    }
    get progress() {
      return states.get(this)?.progress ?? 0;
    }
    get active() {
      return states.get(this)?.active ?? false;
    }
  };
  function setIntervalState(element, duration, state) {
    const previous = states.get(element);
    const changed = Object.keys(state).some((key) => {
      const initial = key === "progress" ? 0 : false;
      return (previous?.[key] ?? initial) !== state[key];
    });
    if (!changed && previous?.duration === duration) return false;
    states.set(element, { duration, ...state });
    if (!previous || previous.progress !== state.progress) {
      element.style.setProperty("--progress", state.progress);
    }
    return changed;
  }
  var layers = /* @__PURE__ */ new WeakMap();
  var UnrollSectionElement = class extends UnrollIntervalElement {
    get visible() {
      return states.get(this)?.visible ?? false;
    }
    constructor() {
      super();
      const shadow = this.attachShadow({ mode: "open" });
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
      layers.set(this, shadow.querySelector(".layer"));
    }
  };
  function showSection(section, {
    visible,
    active,
    opacity = 1,
    transform = "",
    filter = "",
    "transform-origin": transformOrigin = "",
    above = false
  }) {
    const layer = layers.get(section);
    layer.classList.add("staged");
    layer.style.visibility = visible ? "" : "hidden";
    layer.style.opacity = visible ? opacity : 0;
    layer.style.transform = transform;
    layer.style.transformOrigin = transformOrigin;
    layer.style.filter = filter;
    layer.style.willChange = filter ? "filter" : "";
    layer.style.zIndex = above ? "1" : "";
    layer.inert = !active;
  }
  function releaseSection(section) {
    const layer = layers.get(section);
    layer.classList.remove("staged");
    layer.removeAttribute("style");
    layer.inert = false;
  }

  // src/effect-styles.js
  function slide(axis, direction) {
    return (progress, distance = 40, unit = "px") => ({
      opacity: progress,
      transform: `translate${axis}(${direction * distance * (1 - progress)}${unit})`
    });
  }
  var effectStyles = /* @__PURE__ */ new Map([
    ["fade", (progress) => ({ opacity: progress })],
    ["slide-up", slide("Y", 1)],
    ["slide-down", slide("Y", -1)],
    ["slide-left", slide("X", 1)],
    ["slide-right", slide("X", -1)],
    ["scale-in", (progress) => ({ opacity: progress, transform: `scale(${1 - 0.2 * (1 - progress)})`, "transform-origin": "center" })],
    ["scale-out", (progress) => ({ opacity: progress, transform: `scale(${1 + 0.2 * (1 - progress)})`, "transform-origin": "center" })],
    ["blur", (progress) => ({ opacity: progress, filter: `blur(${8 * (1 - progress)}px)` })]
  ]);

  // src/transition.js
  var UnrollTransitionElement = class extends UnrollIntervalElement {
  };
  function readTransitionType(element) {
    const type = element.getAttribute("type") ?? "fade";
    if (type !== "slide" && !effectStyles.has(type)) {
      throw new TypeError(`Unknown unroll-transition type: ${JSON.stringify(type)}`);
    }
    return type;
  }
  function transitionLayers(type, progress) {
    if (type === "slide") {
      return [
        { transform: progress === 0 ? "" : `translateY(${-100 * progress}%)` },
        { transform: progress === 1 ? "" : `translateY(${100 * (1 - progress)}%)`, above: true }
      ];
    }
    return [{}, { ...effectStyles.get(type)(progress, 100, "%"), above: true }];
  }

  // src/effects.js
  var tolerance = 4 * Number.EPSILON;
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
  function parseEffect(keyframe, transition, duration, { min = 0, max = 1 } = {}) {
    if (keyframe === null) return null;
    const frames = tokens(keyframe, 2, "data-unroll-keyframe").map((value) => {
      const frame = parseNumber(value);
      const lowerTolerance = tolerance * Math.abs(min);
      const upperTolerance = max === 1 ? 0 : tolerance * max;
      if (!Number.isFinite(frame) || min - frame > lowerTolerance || frame - max > upperTolerance) {
        throw new RangeError(`Element keyframe ${JSON.stringify(value)} is outside the visible range [${min}, ${max}]`);
      }
      return Math.max(min, Math.min(max, frame));
    });
    const types = tokens(transition ?? "fade", frames.length, "data-unroll-transition");
    const lengths = tokens(duration ?? "0.1", frames.length, "data-unroll-duration").map(unitInterval);
    return frames.map((start, index) => {
      const type = types[index] ?? types[0];
      if (type !== "none" && !effectStyles.has(type)) throw new TypeError(`Unknown element effect: ${JSON.stringify(type)}`);
      const length = type === "none" ? 0 : lengths[index] ?? lengths[0];
      const limit = frames[index + 1] ?? max;
      if (start > limit || start === limit && length > 0 || start + length - limit > tolerance * Math.max(1, Math.abs(limit))) {
        throw new RangeError("Element effect intervals cannot overlap or extend past the visible range");
      }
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
  function evaluateEffect([enter, exit], progress) {
    if (exit && progress >= exit.start) {
      return { type: exit.type, progress: 1 - ramp(progress, exit) };
    }
    return { type: enter.type, progress: ramp(progress, enter) };
  }
  function collectEffects(section, bounds) {
    return Array.from(section.querySelectorAll("[data-unroll-keyframe]")).filter((element) => element instanceof HTMLElement).map((element) => {
      const definition = parseEffect(
        element.getAttribute("data-unroll-keyframe"),
        element.getAttribute("data-unroll-transition"),
        element.getAttribute("data-unroll-duration"),
        bounds
      );
      return { element, definition, ownedStyles: /* @__PURE__ */ new Map(), ownsInert: false };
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
          priority: element.style.getPropertyPriority(name)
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
  function showEffect(effect, sectionProgress, effectPosition) {
    const { definition } = effect;
    if (effectPosition < 0 && definition[0].start < 0 || effectPosition > 1 && definition.at(-1).end > 1) sectionProgress = effectPosition;
    if (effect.lastProgress === sectionProgress) return effect.hidden;
    const { type, progress } = evaluateEffect(definition, sectionProgress);
    const hidden = progress === 0;
    const styles = progress === 1 || type === "none" ? {} : effectStyles.get(type)(progress);
    if (hidden) Object.assign(styles, { visibility: "hidden", opacity: 0 });
    applyEffectStyles(effect, styles, hidden);
    effect.lastProgress = sectionProgress;
    effect.hidden = hidden;
    return hidden;
  }
  function releaseEffect(effect) {
    applyEffectStyles(effect, {}, false);
    effect.lastProgress = void 0;
  }

  // src/presentation.js
  var scrollKeys = /* @__PURE__ */ new Set(["ArrowUp", "ArrowDown", "PageUp", "PageDown", "Home", "End", " "]);
  var emptyPosition = { position: 0, progress: 0, duration: 0, current: null };
  var progressAttribute = "data-progress";
  function sectionSeekPositions(timeline, index, maxTop = 0) {
    const { duration } = timeline;
    const { start, activeEnd, duration: length } = timeline.intervals[index];
    const pixel = maxTop ? duration / maxTop : 0;
    const inset = Math.min((activeEnd - start) / 2, Math.max(length * 5e-3, pixel));
    return [start === 0 ? 0 : (start + inset) / duration, start / duration, activeEnd / duration];
  }
  function pendingReady() {
    const deferred = { status: "pending" };
    deferred.promise = new Promise((resolve, reject) => Object.assign(deferred, { resolve, reject }));
    deferred.promise.catch(() => {
    });
    return deferred;
  }
  function readEntries(view) {
    if (view.parentElement?.closest("unroll-view") || view.querySelector("unroll-view")) {
      throw new TypeError("An unroll-view cannot be nested in another unroll-view");
    }
    if (Array.from(view.childNodes).some((node) => node.nodeType === Node.TEXT_NODE && node.textContent.trim())) {
      throw new TypeError("Place text content inside an unroll-section");
    }
    return Array.from(view.children, (element) => {
      if (element instanceof UnrollSectionElement) {
        return {
          element,
          kind: "section",
          duration: parseDuration(element.getAttribute("duration"), "section")
        };
      }
      if (element instanceof UnrollTransitionElement) {
        return {
          element,
          kind: "transition",
          duration: parseDuration(element.getAttribute("duration"), "transition"),
          keyframe: parseTransitionKeyframe(element.getAttribute("keyframe")),
          type: readTransitionType(element)
        };
      }
      throw new TypeError(`Unexpected child of unroll-view: <${element.localName}>`);
    });
  }
  var UnrollViewElement = class extends HTMLElement {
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
      const shadow = this.attachShadow({ mode: "open" });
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
      this.#layoutStyle = shadow.querySelector("#layout");
      this.#track = shadow.querySelector(".track");
      this.#stage = shadow.querySelector(".stage");
    }
    get ready() {
      return this.#ready.promise;
    }
    get duration() {
      return this.#position.duration;
    }
    get position() {
      return this.#position.position;
    }
    get progress() {
      return this.#position.progress;
    }
    get current() {
      return this.#position.current;
    }
    get playing() {
      return this.#playing;
    }
    get playbackRate() {
      return this.#rate;
    }
    set playbackRate(rate) {
      if (typeof rate !== "number") throw new TypeError("playbackRate must be a number");
      if (!Number.isFinite(rate) || rate <= 0) throw new RangeError("playbackRate must be finite and positive");
      this.#rate = rate;
    }
    get loop() {
      return this.#loop;
    }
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
        this.#attributeProgress = void 0;
        if (this.#timeline) {
          this.#savedProgress = previous;
          this.#measure();
        }
        return;
      }
      const requested = parseNumber(value.trim());
      const current = this.#timeline === this.#linearTimeline ? this.progress : clamp01(this.position / this.#linearTimeline.duration);
      this.#attributeProgress = Number.isFinite(requested) ? clamp01(requested) : previous ?? this.#savedProgress ?? current;
      if (!this.#timeline) return;
      if (previous !== void 0) {
        if (this.current) this.#commitProgress(this.#attributeProgress);
        return;
      }
      const connection = this.#connection;
      const paused = this.#stopPlayback();
      this.#timeline = this.#linearTimeline;
      this.#measure();
      if (paused && this.#connection === connection) this.dispatchEvent(new Event("pause"));
    }
    connectedCallback() {
      if (!this.isConnected || this.#connection) return;
      const connection = { listeners: new AbortController(), document: this.ownerDocument };
      this.#connection = connection;
      const initialize = () => {
        if (this.#connection === connection) this.#run(() => this.#initialize(connection));
      };
      if (connection.document.readyState === "loading") {
        connection.document.addEventListener("DOMContentLoaded", initialize, {
          once: true,
          signal: connection.listeners.signal
        });
      } else {
        queueMicrotask(initialize);
      }
    }
    disconnectedCallback() {
      const connection = this.#connection;
      if (!connection) return;
      this.#connection = void 0;
      connection.listeners.abort();
      connection.observer?.disconnect();
      this.#queue.length = 0;
      this.#savedProgress = void 0;
      const paused = this.#stopPlayback();
      if (this.#ready.status !== "pending") this.#ready = pendingReady();
      const reset = this.#resetPosition();
      this.#entries = [];
      this.#timeline = void 0;
      this.#linearTimeline = void 0;
      this.#loopTimeline = void 0;
      this.#notifyProgress(void 0, ...reset);
      if (paused && !this.#connection) this.dispatchEvent(new Event("pause"));
    }
    #initialize(connection) {
      try {
        const entries = readEntries(this);
        const timeline = buildTimeline(entries);
        const closing = timeline.intervals[timeline.closing];
        for (const [index, entry] of entries.entries()) {
          if (entry.kind !== "section") continue;
          const { start, end, duration } = timeline.intervals[index];
          const before = timeline.intervals[index - 1];
          const after = timeline.intervals[index + 1];
          entry.effects = collectEffects(entry.element, {
            min: index === 0 && closing ? (closing.start - closing.end) / duration : before?.kind === "transition" ? (before.start - start) / duration : 0,
            max: after?.kind === "transition" ? 1 + (after.end - end) / duration : 1
          });
        }
        this.#loopTimeline = closing ? timeline : void 0;
        this.#linearTimeline = closing ? buildTimeline(entries.slice(0, -1)) : timeline;
        this.#timeline = this.#linearTimeline;
        this.#entries = entries;
      } catch (error) {
        this.#ready.status = "rejected";
        this.#ready.reject(error);
        console.error("Unroll initialization failed", this, error);
        return;
      }
      if (!this.hasAttribute("tabindex")) this.tabIndex = 0;
      const { signal } = connection.listeners;
      this.addEventListener("scroll", (event) => {
        if (event.target === this) this.#run(() => this.#updateFromNativeScroll());
      }, { passive: true, signal });
      for (const name of ["wheel", "touchmove"]) {
        this.addEventListener(name, () => this.pause(), { passive: true, capture: true, signal });
      }
      this.addEventListener("keydown", (event) => {
        if (event.defaultPrevented || !scrollKeys.has(event.key)) return;
        const target = event.composedPath()[0];
        if (target.isContentEditable || target.closest?.('input, textarea, select, [role="textbox"]')) return;
        if (event.key === " " && target.closest?.('button, summary, [role="button"]')) return;
        this.pause();
      }, { signal });
      connection.document.addEventListener("visibilitychange", () => {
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
      this.#lastFrame = void 0;
      this.#measure(clamp01(position / timeline.duration));
      return true;
    }
    #measure(restoreProgress) {
      this.#layoutStyle.removeAttribute("media");
      const height = this.clientHeight;
      if (!height) {
        this.#waitForLayout();
        return;
      }
      this.#stage.style.height = `${height}px`;
      if (this.#attributeProgress !== void 0) {
        this.#track.style.removeProperty("height");
        if (this.scrollTop) this.#scrollInstantly(0);
        this.#maxTop = 0;
        this.#savedProgress = void 0;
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
      this.#savedProgress = void 0;
      this.#scrollInstantly(savedProgress === void 0 ? savedTop : savedProgress * maxTop);
      this.#commitScroll();
    }
    #waitForLayout() {
      if (!this.current) {
        this.#releaseLayout();
        return;
      }
      this.#savedProgress = this.duration === this.#linearTimeline.duration ? this.progress : clamp01(this.position / this.#linearTimeline.duration);
      const paused = this.#stopPlayback();
      this.#timeline = this.#linearTimeline;
      this.#ready = pendingReady();
      const connection = this.#connection;
      this.#notifyProgress(connection, ...this.#resetPosition());
      if (paused && this.#connection === connection) this.dispatchEvent(new Event("pause"));
    }
    #resetPosition() {
      const rootChanged = this.current !== null;
      this.#maxTop = 0;
      this.#position = emptyPosition;
      this.style.removeProperty("--progress");
      this.#releaseLayout();
      const changed = [];
      for (const { element, kind, effects } of this.#entries) {
        const state = { progress: 0, active: false };
        if (kind === "section") {
          state.visible = false;
          releaseSection(element);
          for (const effect of effects) releaseEffect(effect);
        }
        if (setIntervalState(element, 0, state)) changed.push([element, state]);
      }
      return [changed, rootChanged ? emptyPosition : null];
    }
    #releaseLayout() {
      this.#layoutStyle.media = "not all";
      this.#track.style.removeProperty("height");
      this.#stage.style.removeProperty("height");
    }
    #assertReady() {
      if (this.#ready.status !== "resolved" || !this.isConnected) {
        throw new DOMException("Unroll is not ready", "InvalidStateError");
      }
    }
    seek(progress) {
      this.#assertReady();
      if (!Number.isFinite(progress)) throw new TypeError("seek requires a finite number");
      const target = clamp01(progress);
      if (this.hasAttribute(progressAttribute)) {
        this.setAttribute(progressAttribute, String(target));
        return;
      }
      this.#run(() => {
        this.#assertReady();
        this.#scrollInstantly(target * this.#maxTop);
        this.#commitScroll();
        this.#lastFrame = void 0;
      });
    }
    seekSection(section) {
      this.#assertReady();
      const index = this.#entries.findIndex((entry) => entry.kind === "section" && entry.element === section);
      if (index < 0) throw new TypeError("seekSection requires an unroll-section in this view");
      if (this.hasAttribute(progressAttribute)) {
        const timeline = this.#linearTimeline;
        const progress = sectionSeekPositions(timeline, index).find((value) => currentInterval(timeline, value * timeline.duration) === index);
        if (progress === void 0) throw new RangeError("No reachable position in the requested section");
        this.seek(progress);
        return;
      }
      this.#run(() => {
        this.#assertReady();
        const timeline = this.#timeline;
        const savedTop = this.scrollTop;
        const [target] = sectionSeekPositions(timeline, index, this.#maxTop);
        const desiredTop = target * this.#maxTop;
        for (const top of /* @__PURE__ */ new Set([desiredTop, Math.floor(desiredTop), Math.ceil(desiredTop)])) {
          this.#scrollInstantly(top);
          const position = progressFromScroll(this.scrollTop, this.#maxTop) * timeline.duration;
          if (currentInterval(timeline, position) !== index) continue;
          this.#commitScroll();
          this.#lastFrame = void 0;
          return;
        }
        this.#scrollInstantly(savedTop);
        throw new RangeError("No reachable position in the requested section");
      });
    }
    #scrollInstantly(top) {
      this.scrollTo({ top, behavior: "instant" });
    }
    #updateFromNativeScroll() {
      if (!this.#maxTop || this.scrollTop === this.#lastTop) return;
      if (this.scrollTop === 0 && !this.clientHeight) {
        this.#waitForLayout();
        return;
      }
      const paused = this.#stopPlayback();
      const position = progressFromScroll(this.scrollTop, this.#maxTop) * this.#timeline.duration;
      if (!this.#switchTimeline(this.#linearTimeline, position)) this.#commitScroll();
      if (paused && this.#maxTop) this.dispatchEvent(new Event("pause"));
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
      const rootChanged = progress !== this.progress || position !== this.position || duration !== this.duration || detail.current !== this.current;
      if (!rootChanged) return;
      this.#position = detail;
      this.style.setProperty("--progress", progress);
      const currentEntry = this.#entries[current];
      const [outgoingLayer, incomingLayer] = currentEntry.kind === "transition" ? transitionLayers(currentEntry.type, intervals[current].progress) : [];
      const focused = this.getRootNode().activeElement;
      let moveFocus = false;
      const changed = [];
      for (const [index, entry] of this.#entries.entries()) {
        const state = intervals[index] ?? { progress: 0, active: false };
        if (setIntervalState(entry.element, entry.duration, state)) changed.push([entry.element, state]);
        if (entry.kind === "section") {
          if (!state.active && entry.element.contains(focused)) moveFocus = true;
          const layer = index === outgoing ? outgoingLayer : index === incoming ? incomingLayer : void 0;
          showSection(entry.element, { ...state, ...layer });
          const interval = timeline.intervals[index];
          const wrapped = index === 0 && closing !== void 0 && (incoming === 0 || position === duration);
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
      if (ready.status === "pending" && this.#connection === connection) {
        ready.status = "resolved";
        ready.resolve();
      }
      if (moveFocus && this.#connection === connection) this.focus({ preventScroll: true });
      this.#notifyProgress(connection, changed, detail);
    }
    #notifyProgress(connection, changed, detail) {
      for (const [element, state] of changed) {
        if (this.#connection !== connection) return;
        element.dispatchEvent(new CustomEvent("progresschange", { detail: state }));
      }
      if (detail && this.#connection === connection) {
        this.dispatchEvent(new CustomEvent("progresschange", { detail: { ...detail } }));
      }
    }
    #run(operation) {
      if (this.#updating) {
        this.#queue.push(operation);
        return;
      }
      this.#updating = true;
      const errors = [];
      for (let next = operation; next; next = this.#queue.shift()) {
        try {
          next();
        } catch (error) {
          errors.push(error);
        }
      }
      this.#updating = false;
      for (const error of errors.slice(1)) queueMicrotask(() => {
        throw error;
      });
      if (errors.length) throw errors[0];
    }
    play() {
      this.#assertReady();
      if (this.hasAttribute(progressAttribute)) {
        throw new DOMException("Unroll progress is controlled by data-progress", "InvalidStateError");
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
        this.dispatchEvent(new Event("play"));
      });
    }
    pause() {
      this.#run(() => {
        const connection = this.#connection;
        if (!this.#stopPlayback()) return;
        this.#switchTimeline(this.#linearTimeline);
        if (this.#connection === connection) this.dispatchEvent(new Event("pause"));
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
      this.#lastFrame = void 0;
    }
    #scheduleFrame() {
      const connection = this.#connection;
      if (this.#frame !== null || !this.#playing || connection.document.hidden) return;
      this.#frame = requestAnimationFrame((timestamp) => {
        if (this.#connection !== connection || !this.#playing) return;
        this.#frame = null;
        this.#run(() => this.#tick(timestamp, connection));
      });
    }
    #tick(timestamp, connection) {
      if (connection.document.hidden) {
        this.#lastFrame = void 0;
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
      const elapsed = this.#lastFrame === void 0 ? 0 : (timestamp - this.#lastFrame) / 1e3;
      this.#lastFrame = timestamp;
      const duration = this.duration;
      const remaining = duration - this.#playPosition;
      const looping = this.#loop;
      let advance = elapsed * this.#rate;
      if (looping) {
        if (!Number.isFinite(advance)) advance = elapsed % (duration / this.#rate) * this.#rate;
        advance %= duration;
      }
      const target = advance < remaining ? this.#playPosition + advance : looping ? advance - remaining : duration;
      this.#playPosition = target;
      this.#scrollInstantly(target / duration * this.#maxTop);
      this.#commitScroll({ preservePlayPosition: true });
      if (this.#connection !== connection) return;
      if (!looping && this.progress === 1) {
        this.#stopPlayback();
        this.dispatchEvent(new Event("pause"));
        if (this.#connection === connection) this.dispatchEvent(new Event("ended"));
      } else {
        this.#scheduleFrame();
      }
    }
  };

  // src/index.js
  for (const [name, constructor] of [
    ["unroll-section", UnrollSectionElement],
    ["unroll-transition", UnrollTransitionElement],
    ["unroll-view", UnrollViewElement]
  ]) {
    if (!customElements.get(name)) customElements.define(name, constructor);
  }
})();
