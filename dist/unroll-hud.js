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
  // src/hud.js
  var controlAttribute = "data-unroll-control";
  var controlSelector = `[${controlAttribute}]`;
  var controlTypes = /* @__PURE__ */ new Map([
    ["play", "button"],
    ["seek", 'input[type="range"]'],
    ["progress", "output"],
    ["section-progress", "output"],
    ["rate", "select"],
    ["loop", 'button, input[type="checkbox"]']
  ]);
  var UnrollHudElement = class extends HTMLElement {
    static observedAttributes = ["for"];
    #slot;
    #defaultToolbar;
    #sectionLabel;
    #chapterNav;
    #chapters = [];
    #controls = [];
    #deck;
    #deckListeners;
    #slotChange = () => this.#readControls();
    #treeObserver = new MutationObserver(() => {
      const deck = this.#deck;
      if (!deck || deck.getRootNode() !== this.getRootNode() || deck.id !== this.getAttribute("for")) this.#bind();
    });
    constructor() {
      super();
      const shadow = this.attachShadow({ mode: "open" });
      shadow.innerHTML = `
      <style>
        :host(:not([hidden])) { display: block; }
        .toolbar-frame {
          container: hud / inline-size;
          contain-intrinsic-inline-size: 18rem;
        }
        [part="toolbar"]:not([hidden]) {
          --hud-accent: var(--unroll-hud-accent, #757575);
          display: grid;
          grid-template-columns: minmax(0, 1fr) minmax(0, 30%) minmax(0, 1fr);
          grid-template-areas:
            "seek seek seek"
            "readouts chapters transport";
          align-items: center;
          gap: var(--unroll-hud-gap, .25rem .75rem);
          padding: .25rem .5rem .5rem;
          border-radius: .5rem;
          background: var(--unroll-hud-background, transparent);
          color: var(--unroll-hud-color, inherit);
          font-size: .9rem;
        }
        svg { width: 1em; height: 1em; flex: none; pointer-events: none; }
        button, input, select { font: inherit; color: inherit; }
        button, select {
          min-height: 2.25rem;
          border: 1px solid currentColor;
          border-radius: 2rem;
          background: transparent;
          cursor: pointer;
        }
        button { display: inline-grid; place-items: center; min-width: 2.25rem; padding: 0; }
        button:enabled:hover, select:enabled:hover { color: var(--hud-accent); }
        button:disabled, select:disabled { opacity: .4; cursor: default; }
        :focus-visible { outline: 2px solid var(--hud-accent); outline-offset: 2px; }
        [part="seek-field"] { grid-area: seek; display: flex; min-width: 0; }
        [part="seek"] { flex: 1; min-width: 0; margin: 0; accent-color: var(--hud-accent); }
        [part="readouts"], [part="transport"], [part="chapters"] { display: flex; align-items: center; gap: .4rem; }
        [part="readouts"] { grid-area: readouts; gap: .65rem; font-size: .8rem; }
        [part="readouts"] > span { display: flex; align-items: baseline; gap: .3rem; white-space: nowrap; }
        output {
          font-family: ui-monospace, monospace;
          font-variant-numeric: tabular-nums;
        }
        [part="chapters"] { grid-area: chapters; justify-content: center; flex-wrap: wrap; gap: 0; }
        [part="chapters"]:empty { display: none; }
        [part="chapter"] { min-width: 1.75rem; border: 0; }
        [part="chapter"]::before {
          content: '';
          width: .5rem;
          height: .5rem;
          box-sizing: border-box;
          border: 1px solid currentColor;
          border-radius: 50%;
        }
        [part="chapter"][aria-current] { color: var(--hud-accent); }
        [part="chapter"][aria-current]::before { background: currentColor; scale: 1.35; }
        [part="chapter"][data-incoming]::before { scale: 1.35; }
        [part="transport"] { grid-area: transport; justify-self: end; }
        [part="play"] .pause, [part="play"][data-playing] .play { display: none; }
        [part="play"][data-playing] .pause { display: block; }
        [part="rate"] {
          -webkit-appearance: none;
          appearance: none;
          padding-inline: .5rem;
          text-align: center;
        }
        [part="loop"][aria-pressed="true"] {
          color: var(--hud-accent);
          border-width: 2px;
        }
        @container hud (max-width: 42rem) {
          [part="toolbar"]:not([hidden]) {
            grid-template-columns: minmax(0, 1fr) auto;
            grid-template-areas:
              "chapters chapters"
              "readouts transport";
          }
          [part="seek-field"] { display: none; }
          [part="readouts"] { display: grid; gap: 0; }
          [part="transport"] { gap: .25rem; font-size: .85rem; }
          [part="transport"] :is(button, select) { min-height: 2rem; }
          [part="transport"] button { min-width: 2rem; }
          [part="rate"] { padding-inline: .35rem; }
        }
        @container hud (max-width: 16rem) {
          [part="toolbar"]:not([hidden]) {
            grid-template-columns: minmax(0, 1fr);
            grid-template-areas:
              "chapters"
              "readouts"
              "transport";
          }
        }
      </style>
      <slot name="controls">
        <div class="toolbar-frame">
          <div part="toolbar" role="group" lang="en" aria-label="Playback">
            <div part="seek-field">
              <input type="range" part="seek" data-unroll-control="seek" aria-label="Seek" min="0" max="1" step="0.001" value="0" disabled>
            </div>
            <div part="readouts">
              <span>
                <span class="section-label" lang="en" aria-hidden="true">Section</span>:
                <output part="section-progress" data-unroll-control="section-progress" aria-label="Section" aria-live="off">0.00</output>
              </span>
              <span>
                <span lang="en" aria-hidden="true">Total</span>:
                <output part="progress" data-unroll-control="progress" aria-label="Total" aria-live="off">0.00</output>
              </span>
            </div>
            <nav part="chapters" aria-label="Chapters"></nav>
            <div part="transport">
              <button type="button" part="play" data-unroll-control="play" aria-label="Play" title="Play" disabled>
                <svg class="play" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true"><path d="m6 3 11 7-11 7z"/></svg>
                <svg class="pause" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true"><path d="M5 3h3v14H5zm7 0h3v14h-3z"/></svg>
              </button>
              <select part="rate" data-unroll-control="rate" aria-label="Speed" title="Speed" disabled>
                <option value="0.25">0.25×</option>
                <option value="0.5">0.5×</option>
                <option value="1" selected>1×</option>
                <option value="2">2×</option>
              </select>
              <button type="button" part="loop" data-unroll-control="loop" aria-pressed="false" aria-label="Loop" title="Loop" disabled>
                <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true">
                  <path d="M3 9V7a2 2 0 0 1 2-2h11m-3-3 3 3-3 3m4 3v2a2 2 0 0 1-2 2H4m3-3-3 3 3 3"/>
                </svg>
              </button>
            </div>
          </div>
        </div>
      </slot>
    `;
      this.#slot = shadow.querySelector("slot");
      this.#defaultToolbar = shadow.querySelector('[part="toolbar"]');
      this.#sectionLabel = shadow.querySelector(".section-label");
      this.#chapterNav = shadow.querySelector('[part="chapters"]');
      for (const type of ["click", "input", "change"]) {
        this.#slot.addEventListener(type, (event) => this.#handleControl(event));
      }
    }
    connectedCallback() {
      this.#slot.addEventListener("slotchange", this.#slotChange);
      this.#readControls();
      this.#treeObserver.observe(this.getRootNode(), {
        childList: true,
        subtree: true,
        attributes: true,
        attributeFilter: ["id"]
      });
      this.#bind();
    }
    disconnectedCallback() {
      this.#slot.removeEventListener("slotchange", this.#slotChange);
      this.#treeObserver.disconnect();
      this.#deckListeners?.abort();
      this.#deck = void 0;
      this.#render();
    }
    attributeChangedCallback(name, previous, value) {
      if (previous !== value) this.#bind();
    }
    #bind() {
      if (!this.isConnected) return;
      const id = this.getAttribute("for");
      const target = id ? this.getRootNode().getElementById(id) : null;
      const deck = target?.localName === "unroll-view" ? target : void 0;
      if (this.#deck === deck) return;
      this.#deckListeners?.abort();
      this.#deck = deck;
      if (deck) {
        this.#deckListeners = new AbortController();
        const { signal } = this.#deckListeners;
        for (const type of ["progresschange", "play", "pause"]) {
          deck.addEventListener(type, () => this.#render(), { signal });
        }
        const modeObserver = new MutationObserver(() => this.#render());
        modeObserver.observe(deck, { attributeFilter: ["data-progress"] });
        signal.addEventListener("abort", () => modeObserver.disconnect(), { once: true });
      }
      this.#render();
    }
    #readControls() {
      const assigned = this.#slot.assignedElements();
      this.#defaultToolbar.hidden = assigned.length > 0;
      const roots = assigned.length ? assigned : [this.#slot];
      const controls = roots.flatMap((root) => [
        ...root.hasAttribute(controlAttribute) ? [root] : [],
        ...root.querySelectorAll(controlSelector)
      ]);
      this.#controls = controls.filter((control) => {
        const selector = controlTypes.get(control.getAttribute(controlAttribute));
        return selector && control.matches(selector);
      });
      this.#render();
    }
    #handleControl(event) {
      const control = event.target.closest?.(controlSelector);
      const deck = this.#deck;
      if (!deck?.isConnected || !deck.current || !this.#controls.includes(control) || control.disabled) return;
      const kind = control.getAttribute(controlAttribute);
      if (event.type === "click" && kind === "play" && !deck.hasAttribute("data-progress")) {
        deck.playing ? deck.pause() : deck.play();
      } else if (event.type === "input" && kind === "seek") {
        deck.seek(control.valueAsNumber);
      } else if (event.type === "change" && kind === "rate") {
        const rate = Number(control.value);
        if (Number.isFinite(rate) && rate > 0) deck.playbackRate = rate;
      } else if (event.type === "click" && kind === "loop" && control.localName === "button") {
        deck.loop = !deck.loop;
      } else if (event.type === "change" && kind === "loop" && control.localName === "input") {
        deck.loop = control.checked;
      } else {
        return;
      }
      this.#render();
    }
    #renderChapters(deck, current, transition) {
      if (!current || this.#defaultToolbar.hidden) {
        if (this.#chapters.length) this.#chapterNav.replaceChildren();
        this.#chapters = [];
        return;
      }
      if (this.#chapters[0]?.section.parentElement !== deck) {
        this.#chapters = [];
        let start = 0;
        for (const interval of deck.children) {
          if (interval.localName === "unroll-section") {
            const button = this.ownerDocument.createElement("button");
            const number = this.#chapters.length + 1;
            const title = interval.dataset.title || interval.getAttribute("aria-label") || interval.querySelector("h1,h2,h3,h4,h5,h6")?.textContent.trim();
            button.type = "button";
            button.setAttribute("part", "chapter");
            button.setAttribute("aria-label", title ? `${number}. ${title}` : `Chapter ${number}`);
            button.title = title || `Chapter ${number}`;
            const chapterStart = start;
            button.addEventListener("click", () => {
              if (this.#deck !== deck || !deck.isConnected || !deck.current) return;
              deck.pause();
              const inset = Math.min(interval.duration / 2, Math.max(interval.duration * 5e-3, 1 / deck.clientHeight));
              deck.seek(chapterStart === 0 ? 0 : (chapterStart + inset) / deck.duration);
            });
            this.#chapters.push({ section: interval, button });
          }
          start += interval.duration;
        }
        this.#chapterNav.replaceChildren(...this.#chapters.map(({ button }) => button));
      }
      const active = transition ? current.previousElementSibling : current;
      const incoming = transition ? current.nextElementSibling : null;
      const activeIndex = this.#chapters.findIndex(({ section }) => section === active);
      for (const [index, { section, button }] of this.#chapters.entries()) {
        if (index === activeIndex && !button.hasAttribute("aria-current")) button.setAttribute("aria-current", "step");
        if (index !== activeIndex) button.removeAttribute("aria-current");
        button.toggleAttribute("data-incoming", section === incoming);
      }
      return activeIndex + 1;
    }
    #render() {
      const deck = this.#deck;
      const current = deck?.isConnected ? deck.current : null;
      const ready = Boolean(current);
      const progress = ready ? deck.progress : 0;
      const playing = ready && deck.playing;
      const canPlay = ready && !deck.hasAttribute("data-progress");
      const transition = current?.localName === "unroll-transition";
      this.style.setProperty("--unroll-hud-progress", progress);
      const sectionNumber = this.#renderChapters(deck, current, transition);
      let sectionLabel = "Section";
      if (sectionNumber) {
        sectionLabel = transition ? `Transition ${sectionNumber}→${sectionNumber + 1}` : `Section ${sectionNumber}`;
      }
      if (this.#sectionLabel.textContent !== sectionLabel) this.#sectionLabel.textContent = sectionLabel;
      for (const control of this.#controls) {
        const kind = control.getAttribute(controlAttribute);
        if (control.localName !== "output") control.disabled = kind === "seek" ? !ready : !canPlay;
        if (kind === "play") {
          const label = playing ? control.dataset.pauseLabel ?? "Pause" : control.dataset.playLabel ?? "Play";
          control.toggleAttribute("data-playing", playing);
          if (control.getAttribute("aria-label") !== label) control.setAttribute("aria-label", label);
          if (this.#defaultToolbar.contains(control) && control.title !== label) control.title = label;
        } else if (kind === "seek") {
          control.value = progress;
        } else if (control.localName === "output") {
          const local = kind === "section-progress";
          const value = local ? current?.progress ?? 0 : progress;
          const standard = this.#defaultToolbar.contains(control);
          const display = standard ? value.toFixed(2) : String(value);
          if (control.value !== display) control.value = display;
          if (standard) {
            const label = local ? sectionLabel : "Total";
            const title = local && transition ? `${current.getAttribute("type") || "fade"} · ${value}` : `${label} · ${value}`;
            if (control.getAttribute("aria-label") !== label) control.setAttribute("aria-label", label);
            if (control.title !== title) control.title = title;
          }
        } else if (kind === "rate" && ready && Number(control.value) !== deck.playbackRate) {
          const option = Array.from(control.options).findIndex((option2) => Number(option2.value) === deck.playbackRate);
          if (control.selectedIndex !== option) control.selectedIndex = option;
        } else if (kind === "loop") {
          const loop = ready && deck.loop;
          if (control.localName === "input") control.checked = loop;
          else if (control.getAttribute("aria-pressed") !== String(loop)) control.setAttribute("aria-pressed", loop);
        }
      }
    }
  };
  if (!customElements.get("unroll-hud")) customElements.define("unroll-hud", UnrollHudElement);
})();
