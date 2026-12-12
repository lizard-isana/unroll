import assert from 'node:assert/strict';
import { copyFile, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, describe, test } from 'node:test';
import { pathToFileURL } from 'node:url';
import { chromium, firefox, webkit } from 'playwright';

const root = new URL('../../', import.meta.url);
const fixture = '/tests/browser/fixture.html';
const server = createServer(async (request, response) => {
  try {
    const file = new URL(request.url.slice(1), root);
    if (!file.href.startsWith(root.href)) throw new Error('Outside test directory');
    const data = await readFile(file);
    const mime = { js: 'text/javascript', css: 'text/css', webp: 'image/webp', html: 'text/html' };
    response.setHeader('Content-Type', mime[file.pathname.split('.').at(-1)] ?? 'application/octet-stream');
    response.end(data);
  } catch {
    response.writeHead(404).end();
  }
});
let base;

before(async () => {
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  base = `http://127.0.0.1:${server.address().port}`;
});
after(() => { if (server.listening) server.close(); });

const deck = (contents, height = 400) =>
  `<unroll-view id="deck" style="height:${height}px">${contents}</unroll-view>`;

for (const [name, engine] of Object.entries({ chromium, firefox, webkit })) {
  describe(name, { timeout: 45_000 }, () => {
    let browser;
    before(async () => { browser = await engine.launch(); });
    after(async () => { await browser?.close(); });

    async function inPage(callback) {
      const page = await browser.newPage();
      try {
        await page.goto(base + fixture);
        await page.evaluate(() => customElements.whenDefined('unroll-view'));
        await callback(page);
      } finally {
        await page.close();
      }
    }

    test('the crossfade example animates both chapters and seeks through the overlap reversibly', () => inPage(async page => {
      await page.goto(base + '/examples/crossfade.html');
      const view = page.locator('#crossfade');
      const { duration, forward, backward } = await view.evaluate(async deck => {
        await deck.ready;
        deck.setAttribute('data-progress', '0');
        const [outgoing, transition, incoming] = deck.children;
        const moon = incoming.querySelector('.moon');
        const seek = position => {
          deck.seek(position / deck.duration);
          const moonStyle = getComputedStyle(moon);
          return {
            current: deck.current.id || deck.current.localName,
            progress: [outgoing.progress, transition.progress, incoming.progress],
            visible: [outgoing.visible, incoming.visible],
            inert: [outgoing, incoming].map(section => section.shadowRoot.querySelector('.layer').inert),
            layerOpacity: Number(incoming.shadowRoot.querySelector('.layer').style.opacity),
            orbit: getComputedStyle(outgoing.querySelector('.orbit')).transform,
            exit: Number(getComputedStyle(outgoing.querySelector('#afterglow')).opacity),
            enter: Number(getComputedStyle(incoming.querySelector('#first-light')).opacity),
            moon: [Number(moonStyle.opacity), new DOMMatrix(moonStyle.transform).m42],
          };
        };
        const positions = [0.375, 0.875, 1, 1.25, 1.46875, 1.625];
        return { duration: deck.duration, forward: positions.map(seek), backward: positions.toReversed().map(seek) };
      });
      assert.equal(duration, 2.5);
      assert.deepEqual(forward, backward.toReversed());
      assert.deepEqual(forward.map(state => state.current), [
        'sunset', 'unroll-transition', 'unroll-transition', 'unroll-transition', 'unroll-transition', 'night',
      ]);
      assert.deepEqual(forward[1].progress, [0.875, 0.375, 0]);
      assert.deepEqual(forward[1].visible, [true, true]);
      assert.deepEqual(forward[1].inert, [true, true]);
      assert.equal(forward[1].layerOpacity, 0.375);
      assert.notEqual(forward[1].orbit, forward[2].orbit);
      assert.deepEqual(forward.slice(2, 5).map(state => state.progress[0]), [1, 1, 1]);
      assert.equal(new Set(forward.slice(2, 5).map(state => state.orbit)).size, 3);
      assert.equal(forward[4].visible[0], true);
      assert.equal(forward[5].visible[0], false);
      assert.ok(Math.abs(forward[1].enter - 1 / 7) < 1e-6);
      assert.equal(forward[3].exit, 0.5);
      assert.equal(forward[5].enter, 1);
      assert.equal(forward[0].visible[1], false);
      assert.deepEqual(forward.slice(1).map(state => state.moon), [[0, 40], [0.2, 32], [0.6, 16], [0.95, 2], [1, 0]]);

      await page.emulateMedia({ reducedMotion: 'reduce' });
      assert.deepEqual(await view.evaluate(deck => {
        deck.seek(1.25 / deck.duration);
        const style = getComputedStyle(deck.querySelector('.moon'));
        return [Number(style.opacity), style.transform, getComputedStyle(deck.querySelector('.orbit')).transform];
      }), [0.6, 'none', 'none']);
      await page.emulateMedia({ reducedMotion: 'no-preference' });

      const chapters = page.getByRole('navigation', { name: 'Chapters' });
      const night = chapters.getByRole('button', { name: '2. 夜のはじまり' });
      const sunset = chapters.getByRole('button', { name: '1. 夕暮れ' });
      await sunset.click();
      await night.click();
      const attributePosition = await view.evaluate(deck => deck.position);
      assert.ok(attributePosition >= 1.5 && attributePosition < 1.52);
      await view.evaluate(deck => deck.removeAttribute('data-progress'));
      await sunset.click();
      await night.click();
      const native = await view.evaluate(deck => [deck.position, deck.current.id]);
      assert.ok(native[0] >= 1.5 && native[0] < 1.52);
      assert.equal(native[1], 'night');
    }));

    test('the Kepler charts move through their overlapping exit transitions', () => inPage(async page => {
      await page.route(/^https?:\/\//, route => route.abort());
      const errors = [];
      page.on('pageerror', error => errors.push(error.message));
      await page.goto(new URL('examples/kepler.html', root).href);
      const deck = page.locator('#deck');
      const traces = await deck.evaluate(async view => {
        await view.ready;
        view.setAttribute('data-progress', '0');
        const trace = [
          ['title', section => section.querySelector('canvas').toDataURL()],
          ['ptolemy', section => section.querySelector('canvas').toDataURL()],
          ['copernicus', section => getComputedStyle(section.querySelector('.arm')).rotate],
          ['law1', section => section.querySelector('canvas').toDataURL()],
        ].map(([id, drawing]) => {
          const section = document.getElementById(id);
          const transition = section.nextElementSibling;
          view.seekSection(section);
          const end = view.position + (1 - section.progress) * section.duration;
          const start = end - transition.duration;
          const offsets = [0.15, 0.55, 0.97, 0.55, 0.15];
          const frames = offsets.map(offset => {
            view.seek((start + offset * transition.duration) / view.duration);
            return [view.current.id, section.visible, section.progress, drawing(section)];
          });
          return {
            transition: transition.id,
            frames: frames.map(frame => frame.slice(0, 3)),
            uniqueDrawings: new Set(frames.slice(0, 3).map(frame => frame[3])).size,
            rewinds: frames[3][3] === frames[1][3] && frames[4][3] === frames[0][3],
          };
        });
        view.seek(0);
        view.removeAttribute('data-progress');
        return trace;
      });
      for (const { transition, frames, uniqueDrawings, rewinds } of traces) {
        assert.ok(frames.every(([current, visible]) => current === transition && visible), transition);
        const [early, middle, late] = frames.map(frame => frame[2]);
        assert.ok(0 < early && early < middle && middle < late && late < 1 && late > 0.98, transition);
        assert.equal(uniqueDrawings, 3, transition);
        assert.equal(rewinds, true, transition);
      }

      const chapters = page.getByRole('navigation', { name: '章へ移動' });
      for (const [title, id] of [
        ['円という信仰', 'ptolemy'], ['コペルニクス', 'copernicus'], ['ティコ・ブラーエ', 'tycho'],
        ['第1法則', 'law1'], ['第3法則', 'law3'],
      ]) {
        await chapters.getByRole('button', { name: new RegExp(title + '$') }).click();
        assert.equal(await deck.evaluate(view => view.current.id), id);
      }
      await chapters.getByRole('button', { name: /ケプラーの法則$/ }).click();
      await page.locator('#step').click();
      await page.keyboard.press('ArrowRight');
      await page.waitForFunction(() => {
        const view = document.querySelector('#deck');
        return view.current.id === 'title' && view.position > 0.89 && view.position < 0.9;
      });
      await page.keyboard.press('ArrowRight');
      await page.waitForFunction(() => {
        const view = document.querySelector('#deck');
        return view.current.id === 'ptolemy' && view.position > 1.5;
      });
      await page.locator('#step').click();
      await page.getByRole('button', { name: 'ループ再生' }).click();
      await deck.evaluate(view => view.seek(1));
      assert.equal(await deck.evaluate(view => view.current.id), 'finale');
      await deck.evaluate(view => {
        view.seek(0.97);
        view.play();
        view.seek(0.99);
      });
      assert.equal(await deck.evaluate(view => view.current.id), 't-finale-title');
      assert.equal(await page.locator('#now-title').textContent(), '→ ケプラーの法則');
      await deck.evaluate(view => view.pause());
      await page.getByRole('button', { name: 'ループ再生' }).click();
      assert.equal(await deck.evaluate(view => view.current.id), 'finale');
      assert.deepEqual(errors, []);
    }));

    test('a closing transition leaves the manual endpoint intact and supports effects and HUD during playback', () => inPage(async page => {
      await page.addScriptTag({ url: base + '/dist/unroll-hud.js' });
      await page.evaluate(async html => {
        document.body.innerHTML = html + '<unroll-hud for="deck"></unroll-hud>';
        await document.querySelector('#deck').ready;
      }, deck(`<unroll-section id="first" data-title="Opening">
          <p data-unroll-keyframe="-0.5" data-unroll-duration="0.5">Opening</p>
        </unroll-section><unroll-section id="last" data-title="Closing">
          <p data-unroll-keyframe="0 1.125" data-unroll-duration="0 0.25">Closing</p>
        </unroll-section><unroll-transition id="wrap" keyframe="-0.25" duration="0.75"></unroll-transition>`));
      const hud = page.locator('unroll-hud');
      const view = page.locator('#deck');
      const chapters = hud.getByRole('navigation', { name: 'Chapters' });
      const toggle = hud.getByRole('button', { name: 'Loop' });
      const opening = chapters.getByRole('button', { name: '1. Opening' });
      const closing = chapters.getByRole('button', { name: '2. Closing' });
      await toggle.click();
      await view.evaluate(deck => { deck.scrollTop = deck.scrollHeight; });
      await page.waitForFunction(() => document.querySelector('#deck').progress === 1);
      assert.deepEqual(await view.evaluate(deck => [
        deck.progress, deck.duration, deck.current.id, deck.current.progress, deck.lastElementChild.progress,
      ]), [1, 2, 'last', 1, 0]);
      assert.equal(await view.evaluate(deck => {
        deck.setAttribute('data-progress', '1');
        return deck.current.id;
      }), 'last');
      await view.evaluate(deck => {
        deck.removeAttribute('data-progress');
        window.requestAnimationFrame = () => 1;
        window.cancelAnimationFrame = () => {};
        deck.seek(0.5);
        deck.play();
        deck.seek(0.9);
      });
      assert.equal(await hud.getByText('Transition 2→1', { exact: true }).isVisible(), true);
      assert.equal(await opening.getAttribute('data-incoming'), '');
      assert.equal(await closing.getAttribute('aria-current'), 'step');
      const states = await view.evaluate(deck => {
        const [first, last, wrap] = deck.children;
        const read = progress => {
          deck.seek(progress);
          return {
            current: deck.current.id,
            progress: [first.progress, last.progress, wrap.progress],
            active: [first.active, last.active, wrap.active],
            layers: [first, last].map(section => {
              const layer = section.shadowRoot.querySelector('.layer');
              return [section.visible, layer.inert, layer.style.zIndex];
            }),
            opacity: [first, last].map(section => Number(getComputedStyle(section.querySelector('p')).opacity)),
          };
        };
        return [0, 0.75, 0.9, 1, 0.9, 0.75].map(read);
      });
      assert.equal(states[1].current, 'wrap');
      assert.equal(states[1].progress[1], 0.875);
      assert.deepEqual(states[2].active, [false, false, true]);
      assert.deepEqual(states[2].layers, [[true, true, '1'], [true, true, '']]);
      assert.deepEqual(states[2].opacity, [0.5, 0.5]);
      assert.deepEqual(states[3].active, [true, false, false]);
      assert.deepEqual(states[3].layers, states[0].layers);
      assert.deepEqual(states[3].progress, [0, 1, 1]);
      assert.deepEqual(states[4], states[2]);
      assert.deepEqual(states[5], states[1]);
      const paused = await view.evaluate(deck => {
        deck.seek(0.9);
        deck.pause();
        return [deck.current.id, deck.position, deck.duration, deck.loop, deck.playing];
      });
      assert.deepEqual(paused, ['last', 2, 2, true, false]);
      await closing.click();
      assert.equal(await view.evaluate(deck => deck.current.id), 'last');
      await opening.click();
      assert.equal(await view.evaluate(deck => deck.position), 0);
      const queued = await view.evaluate(deck => {
        deck.setAttribute('data-progress', '0');
        const ready = deck.ready;
        deck.addEventListener('progresschange', () => {
          deck.loop = false;
          deck.seekSection(deck.querySelector('#last'));
        }, { once: true });
        deck.seek(0.3);
        return [deck.current.id, deck.loop, deck.duration, deck.ready === ready];
      });
      assert.deepEqual(queued, ['last', false, 2, true]);
    }));

    test('autoplay draws the closing transition before jumping the scroll position to the first section', () => inPage(async page => {
      const result = await page.evaluate(async html => {
        document.body.innerHTML = html;
        const deck = document.querySelector('#deck');
        deck.loop = true;
        await deck.ready;
        let pending;
        let now = 100;
        window.requestAnimationFrame = callback => { pending = callback; return 1; };
        window.cancelAnimationFrame = () => { pending = undefined; };
        const frame = elapsed => {
          const callback = pending;
          pending = undefined;
          callback?.(now += elapsed);
        };
        let ended = 0;
        deck.addEventListener('ended', () => { ended++; });
        const read = () => [deck.current.id, deck.position, deck.scrollTop, deck.playing, ended];
        deck.seek(0.75);
        deck.play();
        frame(0);
        frame(375);
        const entering = read();
        frame(500);
        const finishing = read();
        frame(250);
        const wrapped = read();
        deck.seek(0.9);
        deck.scrollTop = 910;
        frame(16);
        const manual = read();
        deck.seek(0.875);
        deck.play();
        deck.seek(0.9);
        deck.setAttribute('data-progress', '');
        const attribute = read();
        deck.removeAttribute('data-progress');
        deck.seek(0.875);
        deck.play();
        deck.seek(0.9);
        deck.loop = false;
        const disabled = read();
        frame(0);
        return [entering, finishing, wrapped, manual, attribute, disabled, read()];
      }, deck(`<unroll-section id="first">Opening</unroll-section><unroll-section id="last">Closing</unroll-section>
        <unroll-transition id="wrap" keyframe="-0.25" duration="0.75"></unroll-transition>`));
      assert.deepEqual(result, [
        ['wrap', 1.875, 750, true, 0], ['wrap', 2.375, 950, true, 0],
        ['first', 0.125, 50, true, 0], ['last', 2, 800, false, 0], ['last', 2, 0, false, 0],
        ['last', 2, 800, true, 0], ['last', 2, 800, false, 1],
      ]);
    }));

    test('extended keyframes are validated against the actual neighboring transitions', () => inPage(async page => {
      const result = await page.evaluate(async () => {
        const cases = [
          '<unroll-section></unroll-section><unroll-transition keyframe="0.1"></unroll-transition><unroll-section></unroll-section>',
          '<unroll-section></unroll-section><unroll-transition keyframe="-1"></unroll-transition><unroll-section></unroll-section>',
          '<unroll-section><p data-unroll-keyframe="-0.01"></p></unroll-section>',
          '<unroll-section><p data-unroll-keyframe="1.1" data-unroll-duration="0.2"></p></unroll-section><unroll-transition keyframe="-0.25" duration="0.5"></unroll-transition><unroll-section></unroll-section>',
          '<unroll-section></unroll-section><unroll-transition keyframe="-0.25" duration="0.5"></unroll-transition><unroll-section><p data-unroll-keyframe="-0.51" data-unroll-duration="0.1"></p></unroll-section>',
        ];
        document.body.innerHTML = cases.map(html => `<unroll-view style="height:100px">${html}</unroll-view>`).join('');
        return Promise.all(Array.from(document.querySelectorAll('unroll-view'), deck =>
          deck.ready.then(() => null, error => [error.name, deck.current, deck.duration])));
      });
      assert.deepEqual(result, Array.from({ length: 5 }, () => ['RangeError', null, 0]));
    }));

    test('seekSection handles native rounding and leaves the view in place when a chapter is unreachable', () => inPage(async page => {
      const result = await page.evaluate(async html => {
        document.body.innerHTML = html;
        const deck = document.querySelector('#deck');
        const [first, , reachable, , unreachable, last] = deck.children;
        await deck.ready;
        const errorName = operation => {
          try { operation(); } catch (error) { return error.name; }
        };
        deck.seekSection(reachable);
        const reached = deck.current === reachable;
        deck.seekSection(first);
        const badTarget = errorName(() => deck.seekSection(deck.children[1]));
        const tooShort = errorName(() => deck.seekSection(unreachable));
        const unchanged = deck.position === 0 && deck.scrollTop === 0 && deck.current === first;
        deck.setAttribute('data-progress', '0');
        deck.seekSection(unreachable);
        const attributeReached = deck.current === unreachable;
        deck.seekSection(last);
        return [reached, badTarget, tooShort, unchanged, attributeReached, deck.current === last];
      }, deck(`<unroll-section></unroll-section><unroll-transition duration="0.0034"></unroll-transition>
        <unroll-section duration="0.02"></unroll-section><unroll-transition duration="0.001"></unroll-transition>
        <unroll-section duration="0.0001"></unroll-section><unroll-section></unroll-section>`, 100));
      assert.deepEqual(result, [true, 'TypeError', 'RangeError', true, true, true]);
    }));

    test('data-progress drives the timeline without a scroll range', () => inPage(async page => {
      const result = await page.evaluate(async () => {
        document.body.innerHTML = `
          <unroll-view data-progress=".500123" style="height:240px">
            <unroll-section>A</unroll-section><unroll-transition type="fade"></unroll-transition>
            <unroll-section><p data-unroll-keyframe="1" data-unroll-duration="0">End</p></unroll-section>
          </unroll-view>
          <unroll-view data-progress="0x1" style="height:100px">
            <unroll-section duration=".00001">Short</unroll-section>
          </unroll-view>
          <div style="height:1200px"></div>`;
        const [deck, short] = document.querySelectorAll('unroll-view');
        await Promise.all([deck.ready, short.ready]);
        const read = () => [deck.progress, deck.position, deck.current.localName,
          Number(deck.style.getPropertyValue('--progress'))];
        const initial = read();
        const [first, transition, second] = deck.children;
        const intervals = [first.visible, first.progress, transition.active,
          Number(transition.style.getPropertyValue('--progress')), second.visible, second.progress];
        const range = deck.scrollHeight - deck.clientHeight;
        const initialInvalid = [short.progress, short.duration, short.scrollHeight - short.clientHeight];
        const events = [];
        deck.addEventListener('progresschange', event => events.push(event.detail.progress));
        deck.scrollTop = 100;
        deck.setAttribute('data-progress', '');
        deck.setAttribute('data-progress', 'Infinity');
        const held = [deck.progress, deck.scrollTop];
        deck.seek(1.2);
        const end = [deck.progress, deck.getAttribute('data-progress'), deck.querySelector('p').inert];
        deck.setAttribute('data-progress', '2');
        deck.setAttribute('data-progress', '-.2');
        let playError;
        try { deck.play(); } catch (error) { playError = error.name; }
        return { initial, intervals, range, initialInvalid, held, end, events, playError };
      });
      assert.deepEqual(result, {
        initial: [0.500123, 0.500123 * 3, 'unroll-transition', 0.500123],
        intervals: [true, 1, true, 0.500123 * 3 - 1, true, 0],
        range: 0, initialInvalid: [0, 0.00001, 0], held: [0.500123, 0],
        end: [1, '1', false], events: [1, 0], playError: 'InvalidStateError',
      });
      await page.locator('unroll-view').first().hover();
      await page.mouse.wheel(0, 150);
      await page.waitForFunction(() => window.scrollY > 0);
      assert.equal(await page.locator('unroll-view').first().evaluate(deck => deck.progress), 0);
    }));

    test('adding and removing data-progress switches sources in notification order', () => inPage(async page => {
      const result = await page.evaluate(async html => {
        document.body.innerHTML = html;
        const deck = document.querySelector('#deck');
        await deck.ready;
        const sameReady = deck.ready;
        const trace = [];
        for (const type of ['play', 'pause', 'ended', 'progresschange']) {
          deck.addEventListener(type, () => trace.push([type, deck.progress, deck.playing]));
        }
        deck.seek(0.25);
        deck.play();
        deck.setAttribute('data-progress', 'invalid');
        const entered = [deck.progress, deck.playing, deck.scrollTop, trace.splice(0)];
        deck.addEventListener('progresschange', () => {
          deck.seek(0.6);
          deck.setAttribute('data-progress', '0.75');
        }, { once: true });
        deck.setAttribute('data-progress', '0.5');
        const queued = [deck.progress, deck.getAttribute('data-progress'), trace.splice(0)];
        deck.removeAttribute('data-progress');
        const restored = [deck.progress, deck.scrollTop, deck.playing, deck.ready === sameReady];
        deck.scrollTop = 0;
        await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
        return { entered, queued, restored, scrolled: deck.progress, trace };
      }, deck('<unroll-section>A</unroll-section><unroll-section>B</unroll-section>', 240));
      assert.deepEqual(result, {
        entered: [0.25, false, 0, [
          ['progresschange', 0.25, false], ['play', 0.25, true], ['pause', 0.25, false],
        ]],
        queued: [0.75, '0.75', [
          ['progresschange', 0.5, false], ['progresschange', 0.6, false], ['progresschange', 0.75, false],
        ]],
        restored: [0.75, 360, false, true],
        scrolled: 0, trace: [['progresschange', 0, false]],
      });
    }));

    test('data-progress waits for a visible layout and preserves the last input while hidden', () => inPage(async page => {
      const result = await page.evaluate(async () => {
        document.body.innerHTML = `<div hidden><unroll-view data-progress="0.3" style="height:200px">
          <unroll-section>A</unroll-section>
        </unroll-view></div>`;
        const deck = document.querySelector('unroll-view');
        const container = deck.parentElement;
        const advance = () => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
        const initial = deck.ready;
        deck.setAttribute('data-progress', '0.4');
        await advance();
        const before = [deck.duration, deck.current, deck.ready === initial];
        container.hidden = false;
        await initial;
        const first = [deck.progress, deck.duration];
        container.hidden = true;
        await advance();
        const afterHide = [deck.progress, deck.current, deck.ready === initial];
        const visible = deck.ready;
        deck.setAttribute('data-progress', '0.625');
        deck.setAttribute('data-progress', '');
        deck.removeAttribute('data-progress');
        container.hidden = false;
        await visible;
        return { before, first, afterHide, restored: [deck.progress, deck.scrollTop, deck.ready === visible] };
      });
      assert.deepEqual(result, {
        before: [0, null, true], first: [0.4, 1], afterHide: [0, null, false],
        restored: [0.625, 125, true],
      });
    }));

    test('native endpoint, short range, resize and sticky stage', () => inPage(async page => {
      await page.evaluate(html => { document.body.innerHTML = html; },
        deck('<unroll-section duration="0.633"><p id="marker">First</p></unroll-section><unroll-section duration="0.777"><p id="last" data-unroll-keyframe="1" data-unroll-duration="0">Last</p></unroll-section>', 301.375));
      const result = await page.evaluate(async short => {
        const deck = document.querySelector('#deck');
        await deck.ready;
        const marker = document.querySelector('#marker');
        const last = document.querySelector('#last');
        const initialY = marker.getBoundingClientRect().y;
        deck.seek(0.19);
        const sticky = Math.abs(marker.getBoundingClientRect().y - initialY) < 1;
        const original = deck.progress;
        const samePromise = deck.ready;
        const positions = [];
        deck.addEventListener('progresschange', event => positions.push(event.detail.progress));
        deck.style.height = '355.625px';
        await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
        const resized = Math.abs(original - deck.progress) <= 1 / (deck.scrollHeight - deck.clientHeight);
        const sameReady = samePromise === deck.ready;
        const peek = positions.includes(1);
        deck.scrollTo({ top: deck.scrollHeight, behavior: 'instant' });
        await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
        const readEnd = () => [deck.progress, deck.current.progress, last.inert, getComputedStyle(last).visibility];
        const native = readEnd();
        deck.seek(-8);
        const start = deck.progress;
        deck.seek(8);
        const seek = readEnd();
        document.body.insertAdjacentHTML('beforeend', short.replace('id="deck"', 'id="short"'));
        const small = document.querySelector('#short');
        await small.ready;
        small.seek(0.5);
        return { sticky, resized, sameReady, peek, native, seek, start, middle: small.progress,
          middleHidden: small.querySelector('p').inert };
      }, deck('<unroll-section duration="0.01"><p data-unroll-keyframe="1" data-unroll-duration="0">End</p></unroll-section>', 200));
      assert.deepEqual(result.native, [1, 1, false, 'visible']);
      assert.deepEqual(result.seek, result.native);
      assert.equal(result.start, 0);
      assert.equal(result.sticky && result.resized && result.sameReady && !result.peek, true);
      assert.ok(result.middle > 0 && result.middle < 1);
      assert.equal(result.middleHidden, true);
    }));

    test('ready waits across connection changes and rejects invalid hidden markup', () => inPage(async page => {
      const result = await page.evaluate(async html => {
        const host = document.createElement('div');
        host.hidden = true;
        document.body.append(host);
        const wrapper = document.createElement('div');
        wrapper.innerHTML = html;
        const deck = wrapper.firstElementChild;
        const initial = deck.ready;
        const errorName = method => {
          try { deck[method](0.25); } catch (error) { return error.name; }
        };
        const initialError = errorName('seek');
        host.append(deck);
        await Promise.resolve();
        deck.remove();
        host.append(deck);
        const sameInitial = initial === deck.ready;
        host.hidden = false;
        await initial;
        deck.seek(0.37);
        const original = deck.progress;
        host.hidden = true;
        await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
        const hidden = deck.ready;
        const waiting = [deck.duration, deck.position, deck.progress, deck.current, deck.playing, errorName('play')];
        host.hidden = false;
        await hidden;
        const restored = Math.abs(deck.progress - original) <= 1 / (deck.scrollHeight - deck.clientHeight);
        deck.remove();
        host.hidden = true;
        host.append(deck);
        const next = deck.ready;
        const nextError = errorName('seek');
        host.hidden = false;
        await next;
        deck.seek(1);
        const endpoint = deck.progress;
        const second = document.createElement('div');
        second.hidden = true;
        document.body.append(second);
        second.innerHTML = '<unroll-view><unroll-section><p data-unroll-keyframe="">bad</p></unroll-section></unroll-view>';
        const invalid = second.firstElementChild;
        const rejected = await invalid.ready.then(() => false, error => error.message.includes('keyframe'));
        invalid.remove();
        invalid.querySelector('p').removeAttribute('data-unroll-keyframe');
        second.append(invalid);
        second.hidden = false;
        await invalid.ready;
        return { initialError, sameInitial, renewed: hidden !== initial && next !== hidden,
          waiting, restored, nextError, endpoint, rejected, independent: deck.progress === 1 && invalid.progress === 0 };
      }, deck('<unroll-section><p>Content</p></unroll-section>'));
      assert.deepEqual(result, {
        initialError: 'InvalidStateError', sameInitial: true, renewed: true,
        waiting: [0, 0, 0, null, false, 'InvalidStateError'], restored: true,
        nextError: 'InvalidStateError', endpoint: 1, rejected: true, independent: true,
      });
    }));

    test('public API validates inputs and rejects malformed decks atomically', () => inPage(async page => {
      const result = await page.evaluate(async ({ valid, invalid }) => {
        const rejection = async html => {
          document.body.innerHTML = html;
          const deck = document.querySelector('unroll-view');
          try { await deck.ready; } catch (error) {
            return [error.name, deck.duration, deck.current, deck.progress];
          }
          return [];
        };
        const failures = [];
        for (const html of invalid) failures.push(await rejection(html));
        document.body.innerHTML = valid;
        const deck = document.querySelector('#deck');
        await deck.ready;
        const errorName = action => {
          try { action(); } catch (error) { return error.name; }
        };
        const rate = value => errorName(() => { deck.playbackRate = value; });
        const seek = value => errorName(() => deck.seek(value));
        return { failures, invalidRate: [rate('1'), rate(0), rate(Infinity)], invalidSeek: [seek('1'), seek(NaN)],
          stillValid: [deck.playbackRate, deck.progress, deck.current.visible] };
      }, {
        valid: deck('<unroll-section>Valid</unroll-section>'),
        invalid: [
          deck(''), deck('<div>Unknown child</div>'), deck('<unroll-section duration="3px"></unroll-section>'),
          deck('<unroll-transition></unroll-transition><unroll-section></unroll-section>'),
          deck('<unroll-section></unroll-section><unroll-transition type="unknown"></unroll-transition><unroll-section></unroll-section>'),
          deck('<unroll-section><unroll-view><unroll-section></unroll-section></unroll-view></unroll-section>'),
        ],
      });
      assert.equal(result.failures.length, 6);
      assert.ok(result.failures.every(([name, duration, current, progress]) =>
        ['TypeError', 'RangeError'].includes(name) && duration === 0 && current === null && progress === 0));
      assert.deepEqual(result.invalidRate, ['TypeError', 'RangeError', 'RangeError']);
      assert.deepEqual(result.invalidSeek, ['TypeError', 'TypeError']);
      assert.deepEqual(result.stillValid, [1, 0, true]);
    }));

    test('stacked sections only accept pointer input in the active section', () => inPage(async page => {
      await page.evaluate(html => { document.body.innerHTML = html; }, deck(`
        <unroll-section><button>A</button><input aria-label="First section input"></unroll-section>
        <unroll-transition type="fade"></unroll-transition>
        <unroll-section><button>B</button></unroll-section>
        <unroll-transition type="slide"></unroll-transition>
        <unroll-section><button>C</button></unroll-section>`));
      const box = await page.locator('#deck').boundingBox();
      await page.evaluate(async () => {
        const deck = document.querySelector('#deck');
        await deck.ready;
        deck.dataset.clicked = '';
        for (const button of deck.querySelectorAll('button')) {
          button.addEventListener('click', () => { deck.dataset.clicked += button.textContent; });
        }
      });
      for (const [position, y] of [[0, 10], [1.5, 10], [2.5, 10], [3.5, 210], [4.5, 10], [0, 10]]) {
        await page.locator('#deck').evaluate((deck, position) => deck.seek(position / deck.duration), position);
        await page.mouse.click(box.x + 10, box.y + y);
      }
      assert.equal(await page.locator('#deck').getAttribute('data-clicked'), 'ABCA');
      await page.locator('#deck').focus();
      await page.keyboard.press('Tab');
      assert.equal(await page.locator('unroll-section').first().evaluate(section => section.contains(document.activeElement)), true);
      await page.getByRole('button', { name: 'A', exact: true }).focus();
      await page.keyboard.press('Enter');
      assert.equal(await page.locator('#deck').getAttribute('data-clicked'), 'ABCAA');
    }));

    test('an invalid deck displays readable sections and links in normal document flow', () => inPage(async page => {
      await page.evaluate(() => {
        document.body.innerHTML = `
          <unroll-view id="deck">
            <unroll-section duration="invalid"><p>First section</p></unroll-section>
            <unroll-transition></unroll-transition>
            <unroll-section><p><a href="#after">Last section</a></p></unroll-section>
          </unroll-view>
          <p id="after">After the deck</p>`;
      });
      const result = await page.locator('#deck').evaluate(async deck => {
        const error = await deck.ready.then(() => null, error => error.name);
        const [first, last] = [...deck.querySelectorAll('unroll-section p')].map(p => p.getBoundingClientRect());
        const link = deck.querySelector('a').getBoundingClientRect();
        return {
          error, current: deck.current, sequential: first.bottom <= last.top, fitsDeck: last.bottom <= deck.getBoundingClientRect().bottom,
          clickable: document.elementFromPoint(link.x + 2, link.y + 2)?.localName === 'a',
          naturalHeight: deck.clientHeight < window.innerHeight,
        };
      });
      assert.deepEqual(result, { error: 'RangeError', current: null, sequential: true, fitsDeck: true,
        clickable: true, naturalHeight: true });
      await page.getByRole('link', { name: 'Last section' }).click();
      assert.equal(new URL(page.url()).hash, '#after');
    }));

    test('transition states, focus and reentrant notification order', () => inPage(async page => {
      const result = await page.evaluate(async html => {
        document.body.innerHTML = html;
        const deck = document.querySelector('#deck');
        await deck.ready;
        const [a, fade, b, slide, c] = deck.children;
        a.querySelector('button').focus();
        const trace = [];
        for (const node of [a, fade, b, slide, c, deck]) {
          node.addEventListener('progresschange', event => {
            trace.push([node.id, deck.position, event.bubbles, event.composed, event.cancelable]);
            if (node === fade && fade.active) deck.seek(0.7);
          });
        }
        const seek = position => deck.seek(position / deck.duration);
        seek(1.5);
        const afterReentry = [deck.position, deck.current.id, document.activeElement.id];
        const recordAppearance = position => {
          seek(position);
          return [a, b, c].map(section => {
            const style = getComputedStyle(section.shadowRoot.querySelector('.layer'));
            return [section.visible, section.active, section.progress, style.opacity, style.transform];
          });
        };
        const mid = recordAppearance(3.5);
        recordAppearance(5);
        const reverse = recordAppearance(3.5);
        const restored = recordAppearance(2.5);
        const traceLength = trace.length;
        await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
        return { afterReentry, first: trace.slice(0, 4), mid, reverse, restored,
          duplicates: trace.length - traceLength };
      }, deck('<unroll-section id="a"><button>A</button></unroll-section><unroll-transition id="fade"></unroll-transition><unroll-section id="b">B</unroll-section><unroll-transition id="slide" type="slide"></unroll-transition><unroll-section id="c">C</unroll-section>'));
      assert.deepEqual(result.first, [
        ['a', 1.5, false, false, false], ['fade', 1.5, false, false, false],
        ['b', 1.5, false, false, false], ['deck', 1.5, false, false, false],
      ]);
      assert.deepEqual(result.afterReentry, [3.5, 'slide', 'deck']);
      assert.deepEqual(result.mid, result.reverse);
      assert.deepEqual(result.mid.map(state => state.slice(0, 4)), [[false, false, 1, '0'], [true, false, 1, '1'], [true, false, 0, '1']]);
      assert.ok(result.mid[1][4].endsWith(', -200)'));
      assert.ok(result.mid[2][4].endsWith(', 200)'));
      assert.deepEqual(result.restored[1], [true, true, 0.5, '1', 'none']);
      assert.equal(result.duplicates, 0);
    }));

    test('section effect presets overlay the incoming section and reset at the boundary', () => inPage(async page => {
      const types = ['slide-up', 'slide-down', 'slide-left', 'slide-right', 'scale-in', 'scale-out', 'blur'];
      const section = `<unroll-section>
        <p data-unroll-keyframe="0.25" data-unroll-transition="none">Section content</p>
      </unroll-section>`;
      const content = section + types.map(type => `<unroll-transition type="${type}"></unroll-transition>${section}`).join('');
      const result = await page.evaluate(async html => {
        document.body.innerHTML = html;
        const deck = document.querySelector('#deck');
        deck.style.width = '600px';
        await deck.ready;

        const transitions = [...deck.querySelectorAll('unroll-transition')];
        const seek = position => deck.seek(position / deck.duration);
        const appearance = section => {
          const layer = section.shadowRoot.querySelector('.layer');
          const style = getComputedStyle(layer);
          const matrix = new DOMMatrix(style.transform === 'none' ? undefined : style.transform);
          return {
            opacity: Number(style.opacity),
            scale: Number(matrix.a.toFixed(6)),
            offset: [matrix.e, matrix.f],
            transform: style.transform,
            filter: style.filter,
            willChange: style.willChange,
            zIndex: style.zIndex,
            progress: section.progress,
            inert: layer.inert,
            itemInert: section.firstElementChild.inert,
          };
        };

        return transitions.map((transition, index) => {
          const previous = transition.previousElementSibling;
          const next = transition.nextElementSibling;
          const start = 2 * index + 1;
          seek(start);
          const initial = appearance(next);
          seek(start + 0.5);
          const outgoing = appearance(previous);
          const incoming = appearance(next);
          const current = deck.current === transition;
          const transitionProgress = transition.progress;
          seek(start + 1);
          const completed = appearance(next);
          const hidden = appearance(previous);
          seek(start + 0.5);
          const reverse = appearance(next);
          seek(start - 0.5);
          const rewound = appearance(previous);
          return { initial, outgoing, incoming, current, transitionProgress, completed, hidden, reverse, rewound,
            size: [next.clientWidth, next.clientHeight] };
        });
      }, deck(content));

      const [width, height] = result[0].size;
      const midpoints = [
        [1, [0, height / 2], 'none'], [1, [0, -height / 2], 'none'],
        [1, [width / 2, 0], 'none'], [1, [-width / 2, 0], 'none'],
        [0.9, [0, 0], 'none'], [1.1, [0, 0], 'none'], [1, [0, 0], 'blur(4px)'],
      ];
      const neutral = {
        opacity: 1, scale: 1, offset: [0, 0], transform: 'none', filter: 'none', willChange: 'auto', zIndex: 'auto',
      };
      for (const [index, { initial, outgoing, incoming, current, transitionProgress, completed, hidden, reverse, rewound }] of result.entries()) {
        const type = types[index];
        assert.equal(initial.opacity, 0, type);
        assert.equal(current, true, type);
        assert.equal(transitionProgress, 0.5, type);
        assert.deepEqual(outgoing, { ...neutral, progress: 1, inert: true, itemInert: false }, type);
        assert.deepEqual([incoming.scale, incoming.offset, incoming.filter], midpoints[index], type);
        assert.equal(incoming.willChange, type === 'blur' ? 'filter' : 'auto', type);
        assert.deepEqual([incoming.opacity, incoming.zIndex, incoming.progress, incoming.inert, incoming.itemInert],
          [0.5, '1', 0, true, true], type);
        assert.deepEqual(completed, { ...neutral, progress: 0, inert: false, itemInert: true }, type);
        assert.deepEqual(hidden, { ...neutral, opacity: 0, progress: 1, inert: true, itemInert: false }, type);
        assert.deepEqual(reverse, incoming, type);
        assert.deepEqual(rewound, { ...neutral, progress: 0.5, inert: false, itemInert: false }, type);
      }
    }));

    test('section stacking stays local by default and allows a CSS override per section', () => inPage(async page => {
      await page.evaluate(async html => {
        document.body.innerHTML = html;
        const deck = document.querySelector('#deck');
        await deck.ready;
      }, deck(`
        <unroll-section style="--unroll-background:#fff">
          <div style="position:absolute;inset:0 0 50%;z-index:-1;background:#f00"></div>
          <div style="position:absolute;inset:50% 0 0;z-index:10;background:#f00"></div>
        </unroll-section>
        <unroll-transition></unroll-transition>
        <unroll-section style="--unroll-background:#fff">
          <div style="position:absolute;inset:0;z-index:-1;background:#00f"></div>
        </unroll-section>
      `));
      const view = page.locator('#deck');
      async function sampleColors() {
        const screenshot = await view.screenshot({ animations: 'allow' });
        return page.evaluate(async png => {
          const image = new Image();
          image.src = 'data:image/png;base64,' + png;
          await image.decode();
          const canvas = document.createElement('canvas');
          canvas.width = image.width;
          canvas.height = image.height;
          const context = canvas.getContext('2d');
          context.drawImage(image, 0, 0);
          return [0.25, 0.75].map(fraction =>
            Array.from(context.getImageData(20, Math.floor(image.height * fraction), 1, 1).data));
        }, screenshot.toString('base64'));
      }

      const red = [[255, 0, 0, 255], [255, 0, 0, 255]];
      assert.deepEqual(await sampleColors(), red);
      await view.evaluate(deck => deck.seek(0.5));
      for (const [r, g, b, a] of await sampleColors()) {
        assert.ok(Math.abs(r - 128) <= 2 && g === 0 && Math.abs(b - 128) <= 2 && a === 255, [r, g, b, a]);
      }
      await view.evaluate(deck => deck.seek(0));
      assert.deepEqual(await sampleColors(), red);

      await page.addStyleTag({ content: 'unroll-section.shared-stacking { --unroll-isolation: auto; }' });
      await view.locator('unroll-section').first().evaluate(section => section.classList.add('shared-stacking'));
      await view.evaluate(deck => deck.seek(0.5));
      const [[r, g, b, a], foreground] = await sampleColors();
      assert.ok(Math.abs(r - 128) <= 2 && Math.abs(g - 128) <= 2 && b === 255 && a === 255, [r, g, b, a]);
      assert.deepEqual(foreground, red[1]);
      await view.evaluate(deck => deck.seek(1));
      assert.deepEqual(await sampleColors(), [[0, 0, 255, 255], [0, 0, 255, 255]]);
    }));

    test('fade, slide, scale, blur and instant effects preserve layout and author state', () => inPage(async page => {
      const types = ['none', 'fade', 'slide-up', 'slide-down', 'slide-left', 'slide-right', 'scale-in', 'scale-out', 'blur'];
      const effects = types.map(type =>
        `<button data-unroll-keyframe="0.25" data-unroll-duration="0.25" data-unroll-transition="${type}">${type}</button>`).join('');
      const result = await page.evaluate(async html => {
        document.body.innerHTML = html;
        const deck = document.querySelector('#deck');
        await deck.ready;
        const buttons = [...deck.querySelectorAll('button')];
        const [none, fade, , , , , , , blur, mixed, author] = buttons;
        const width = fade.offsetWidth;
        const before = buttons.map(button => [button.inert, getComputedStyle(button).visibility]);
        deck.seek(0.25);
        const start = [none.inert, fade.inert];
        deck.seek(0.375);
        const read = () => buttons.slice(0, 9).map(button => {
          const style = getComputedStyle(button);
          const matrix = new DOMMatrix(style.transform === 'none' ? undefined : style.transform);
          return [Number(style.opacity), Number(matrix.a.toFixed(6)), matrix.e, matrix.f, style.filter];
        });
        const mid = read();
        const observed = [];
        deck.addEventListener('progresschange', () => observed.push(getComputedStyle(mixed).opacity));
        deck.seek(0.5);
        const full = buttons.slice(0, 9).map(button => {
          const style = getComputedStyle(button);
          return [style.opacity, style.transform, style.filter];
        });
        mixed.focus();
        deck.seek(0.875);
        const exit = [getComputedStyle(mixed).transform, getComputedStyle(mixed).opacity];
        deck.seek(1);
        const focus = document.activeElement === deck;
        deck.seek(0.375);
        const reverse = read();
        const layout = fade.offsetWidth === width;
        deck.remove();
        return { before, start, mid, full, exit, focus, reverse, layout, observed,
          preserved: [author.inert, blur.style.filter, mixed.style.transform, fade.inert] };
      }, deck(`<unroll-section>${effects}<div data-unroll-keyframe="0"><button data-unroll-keyframe="0.25 0.75" data-unroll-duration="0.25" data-unroll-transition="slide-up fade">Mixed</button></div><button inert data-unroll-keyframe="0.25">Author inert</button></unroll-section>`));
      assert.ok(result.before.every(state => state[0] && state[1] === 'hidden'));
      assert.deepEqual(result.start, [false, true]);
      assert.deepEqual(result.mid, [
        [1, 1, 0, 0, 'none'], [0.5, 1, 0, 0, 'none'],
        [0.5, 1, 0, 20, 'none'], [0.5, 1, 0, -20, 'none'],
        [0.5, 1, 20, 0, 'none'], [0.5, 1, -20, 0, 'none'],
        [0.5, 0.9, 0, 0, 'none'], [0.5, 1.1, 0, 0, 'none'], [0.5, 1, 0, 0, 'blur(4px)'],
      ]);
      assert.ok(result.full.every(state => state.join(' ') === '1 none none'));
      assert.deepEqual(result.exit, ['none', '0.5']);
      assert.equal(result.observed[1], '0.5');
      assert.equal(result.focus && result.layout, true);
      assert.deepEqual(result.reverse, result.mid);
      assert.deepEqual(result.preserved, [true, '', '', false]);
    }));

    test('inline motion works on an inline-block box without forcing that layout on inline text', () => inPage(async page => {
      const result = await page.evaluate(async html => {
        document.body.innerHTML = html;
        const deck = document.querySelector('#deck');
        await deck.ready;
        const inline = deck.querySelector('#inline');
        const box = deck.querySelector('#box');
        deck.seek(1);
        const full = [inline, box].map(element => element.getBoundingClientRect().y);
        deck.seek(0.25);
        return [inline, box].map((element, index) => ({
          offset: element.getBoundingClientRect().y - full[index],
          rectCount: element.getClientRects().length,
        }));
      }, deck('<unroll-section><p style="width:8ch"><span id="inline" data-unroll-keyframe="0" data-unroll-duration="0.5" data-unroll-transition="slide-up">first second</span></p><p style="width:8ch"><span id="box" style="display:inline-block" data-unroll-keyframe="0" data-unroll-duration="0.5" data-unroll-transition="slide-up">first second</span></p></unroll-section>'));
      assert.ok(result[0].rectCount > 1);
      assert.deepEqual([result[0].offset, result[1].offset, result[1].rectCount], [0, 20, 1]);
    }));

    test('playback reuses actual scroll, accumulates low speeds and sends terminal events once', () => inPage(async page => {
      const result = await page.evaluate(async html => {
        document.body.innerHTML = html;
        const deck = document.querySelector('#deck');
        await deck.ready;
        const last = deck.querySelector('p');
        let pending;
        let now = 100;
        window.requestAnimationFrame = callback => { pending = callback; return 1; };
        window.cancelAnimationFrame = () => { pending = undefined; };
        const frame = elapsed => {
          const callback = pending;
          pending = undefined;
          callback?.(now += elapsed);
        };
        const trace = [];
        for (const type of ['play', 'pause', 'ended', 'progresschange']) {
          deck.addEventListener(type, () => trace.push([type, deck.progress, deck.playing]));
        }
        deck.playbackRate = 0.01;
        deck.play();
        deck.play();
        for (let i = 0; i < 30; i++) frame(16);
        const moved = deck.progress > 0;
        deck.seek(1);
        const sync = [deck.progress, deck.playing, last.inert, trace.at(-1)[0]];
        frame(16);
        const ended = trace.slice(-2);
        deck.play();
        const restart = deck.progress;
        deck.seek(1);
        deck.seek(0.4);
        frame(16);
        const escaped = deck.playing && deck.progress === 0.4;
        deck.seek(1);
        deck.pause();
        frame(16);
        const endedCount = trace.filter(item => item[0] === 'ended').length;
        deck.loop = true;
        deck.playbackRate = 2;
        deck.seek(0.75);
        deck.play();
        frame(16);
        frame(250);
        const loop = [deck.progress, deck.playing];
        Object.defineProperty(document, 'hidden', { configurable: true, value: true });
        document.dispatchEvent(new Event('visibilitychange'));
        frame(5000);
        Object.defineProperty(document, 'hidden', { configurable: true, value: false });
        document.dispatchEvent(new Event('visibilitychange'));
        frame(5000);
        const resumed = [deck.progress, deck.playing];
        deck.playbackRate = Number.MAX_VALUE;
        frame(2000);
        const largeRate = Number.isFinite(deck.progress) && deck.playing;
        deck.remove();
        frame(16);
        return { moved, sync, ended, restart, escaped, endedCount, loop, resumed, largeRate,
          detached: [deck.progress, deck.playing, Boolean(pending)] };
      }, deck('<unroll-section><p data-unroll-keyframe="1" data-unroll-duration="0">End</p></unroll-section>'));
      assert.deepEqual(result, {
        moved: true, sync: [1, true, false, 'progresschange'],
        ended: [['pause', 1, false], ['ended', 1, false]],
        restart: 0, escaped: true, endedCount: 1, loop: [0.25, true], resumed: [0.25, true], largeRate: true,
        detached: [0, false, false],
      });
    }));

    test('play and pause queued by one notification apply in call order', () => inPage(async page => {
      const result = await page.evaluate(async html => {
        document.body.innerHTML = html;
        const deck = document.querySelector('#deck');
        await deck.ready;
        window.requestAnimationFrame = () => 1;
        window.cancelAnimationFrame = () => {};
        const trace = [];
        for (const type of ['play', 'pause']) deck.addEventListener(type, () => trace.push(type));
        const runInNotification = calls => {
          const handler = () => {
            deck.removeEventListener('progresschange', handler);
            for (const call of calls) deck[call]();
          };
          deck.addEventListener('progresschange', handler);
          deck.seek(deck.progress === 0.25 ? 0.5 : 0.25);
          return [deck.playing, trace.splice(0)];
        };
        const playPause = runInNotification(['play', 'pause']);
        const pausePlay = runInNotification(['pause', 'play']);
        const playingPausePlay = runInNotification(['pause', 'play']);
        deck.pause();
        deck.pause();
        const idempotent = [deck.playing, trace.splice(0)];
        return { playPause, pausePlay, playingPausePlay, idempotent };
      }, deck('<unroll-section></unroll-section><unroll-section></unroll-section>'));
      assert.deepEqual(result, {
        playPause: [false, ['play', 'pause']],
        pausePlay: [true, ['play']],
        playingPausePlay: [true, ['pause', 'play']],
        idempotent: [false, ['pause']],
      });
    }));

    test('a throwing queued call does not strand the calls queued after it', () => inPage(async page => {
      const result = await page.evaluate(async html => {
        document.body.innerHTML = html;
        const deck = document.querySelector('#deck');
        await deck.ready;
        window.requestAnimationFrame = () => 1;
        window.cancelAnimationFrame = () => {};
        deck.play();
        const handler = () => {
          deck.removeEventListener('progresschange', handler);
          deck.scrollTo = () => { throw new Error('queued failure'); };
          deck.seek(0.75);
          deck.pause();
        };
        deck.addEventListener('progresschange', handler);
        let caught;
        try {
          deck.seek(0.25);
        } catch (error) {
          caught = error.message;
        }
        delete deck.scrollTo;
        const afterFailure = [caught, deck.playing, deck.progress];
        deck.seek(0.5);
        return { afterFailure, later: [deck.playing, deck.progress] };
      }, deck('<unroll-section></unroll-section><unroll-section></unroll-section>'));
      assert.deepEqual(result, { afterFailure: ['queued failure', false, 0.25], later: [false, 0.5] });
    }));

    test('ready works without Promise.withResolvers', async t => {
      const page = await browser.newPage();
      t.after(() => page.close());
      await page.addInitScript(() => { delete Promise.withResolvers; });
      await page.goto(base + fixture);
      const result = await page.evaluate(async html => {
        await customElements.whenDefined('unroll-view');
        document.body.innerHTML = html;
        const deck = document.querySelector('#deck');
        await deck.ready;
        deck.seek(1);
        return ['withResolvers' in Promise, deck.progress];
      }, deck('<unroll-section></unroll-section><unroll-section></unroll-section>'));
      assert.deepEqual(result, [false, 1]);
    });

    test('native wheel and keyboard input take over without cancelling scroll', () => inPage(async page => {
      await page.evaluate(async html => {
        document.body.innerHTML = html;
        const deck = document.querySelector('#deck');
        await deck.ready;
        deck.playbackRate = 0.05;
        deck.play();
      }, deck('<unroll-section>First</unroll-section><unroll-section>Second</unroll-section>'));
      const locator = page.locator('#deck');
      await locator.hover({ position: { x: 40, y: 80 } });
      await page.mouse.wheel(0, 120);
      await page.waitForFunction(() => {
        const deck = document.querySelector('#deck');
        return deck.progress > 0 && !deck.playing;
      }, null, { timeout: 5000 });
      const beforeKey = await locator.evaluate(deck => {
        deck.play();
        return deck.progress;
      });
      await locator.press('End');
      await page.waitForFunction(() => {
        const deck = document.querySelector('#deck');
        return deck.progress === 1 && !deck.playing;
      }, null, { timeout: 5000 });
      assert.ok(beforeKey < 1);
      await locator.evaluate(deck => {
        deck.seek(0.3);
        deck.play();
        deck.scrollTo({ top: 0, behavior: 'instant' });
      });
      await page.waitForFunction(() => {
        const deck = document.querySelector('#deck');
        return deck.progress === 0 && !deck.playing;
      }, null, { timeout: 5000 });
    }));

    for (const [label, defer] of [
      ['deferred', ' defer'],
      ['blocking head', ''],
    ]) test(`the classic bundles register components via ${label} script tags`, async t => {
      const temp = await mkdtemp(join(tmpdir(), 'unroll-script-'));
      t.after(() => rm(temp, { recursive: true, force: true }));
      const file = join(temp, 'index.html');
      await Promise.all([
        copyFile(new URL('dist/unroll.js', root), join(temp, 'unroll.js')),
        copyFile(new URL('dist/unroll-hud.js', root), join(temp, 'unroll-hud.js')),
        writeFile(file, `<!doctype html>
<head><script${defer} src="./unroll.js"></script><script${defer} src="./unroll-hud.js"></script></head>
<unroll-view id="deck">
  <unroll-section>Start</unroll-section>
  <unroll-transition type="fade"></unroll-transition>
  <unroll-section><p data-unroll-keyframe="1" data-unroll-duration="0">End</p></unroll-section>
</unroll-view>
<unroll-hud for="deck"></unroll-hud>`),
      ]);
      const page = await browser.newPage();
      t.after(() => page.close());
      const errors = [];
      page.on('pageerror', error => errors.push(error.message));
      page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
      await page.goto(pathToFileURL(file).href);
      const states = await page.locator('unroll-view').evaluate(async deck => {
        await deck.ready;
        const first = deck.current.textContent;
        deck.seek(0.5);
        const middle = deck.current.localName;
        deck.seek(1);
        return [first, middle, deck.current.textContent, deck.progress, deck.querySelector('p').inert];
      });
      assert.deepEqual(states, ['Start', 'unroll-transition', 'End', 1, false]);
      assert.equal(await page.locator('unroll-hud').locator('[part="progress"]').textContent(), '1.00');
      assert.deepEqual(errors, []);
    });

    test('basic standalone runs from file:// after copying only the HTML', async () => {
      const temp = await mkdtemp(join(tmpdir(), 'unroll-standalone-'));
      const file = join(temp, 'basic-standalone.html');
      const url = pathToFileURL(file).href;
      const page = await browser.newPage();
      try {
        await copyFile(new URL('examples/basic-standalone.html', root), file);
        const requests = [];
        const errors = [];
        page.on('request', request => requests.push(request.url()));
        page.on('pageerror', error => errors.push(error.message));
        await page.goto(url);
        const view = page.locator('unroll-view');
        const state = await view.evaluate(async deck => {
          if (!deck.ready) return null;
          await deck.ready;
          const title = () => deck.current.querySelector('h2').textContent;
          const initial = title();
          deck.seek(0.5);
          const transition = deck.current.getAttribute('type');
          deck.seek(1);
          const end = title();
          deck.seek(0);
          return [initial, transition, end, title()];
        });
        assert.deepEqual(state, ['最初の画面', 'fade', '次の画面', '最初の画面']);
        await view.press('End');
        await page.waitForFunction(() => document.querySelector('unroll-view').progress === 1, null, { timeout: 5000 });
        assert.deepEqual(requests.filter(request => request !== url), []);
        assert.deepEqual(errors, []);
      } finally {
        await page.close();
        await rm(temp, { recursive: true, force: true });
      }
    });

    test('the single-file feature tour covers every effect and navigates by chapter', async t => {
      const source = await readFile(new URL('examples/tour.html', root), 'utf8');
      const runtime = (await readFile(new URL('dist/unroll.js', root), 'utf8')).trimEnd();
      const hudRuntime = (await readFile(new URL('dist/unroll-hud.js', root), 'utf8')).trimEnd();
      assert.ok(source.includes(`<script id="unroll-runtime">\n${runtime}\n`), 'run npm run build:standalone');
      assert.ok(source.includes(`<script id="unroll-hud-runtime">\n${hudRuntime}\n`), 'run npm run build:standalone');
      const temp = await mkdtemp(join(tmpdir(), 'unroll-tour-'));
      t.after(() => rm(temp, { recursive: true, force: true }));
      const file = join(temp, 'tour.html');
      await copyFile(new URL('examples/tour.html', root), file);
      const url = pathToFileURL(file).href;
      await inPage(async page => {
        const errors = [];
        const requests = [];
        page.on('request', request => requests.push(request.url()));
        page.on('pageerror', error => errors.push(error.message));
        page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
        await page.goto(url);
        const ribbon = page.getByRole('link', { name: 'Fork me on GitHub' });
        assert.match(await ribbon.getAttribute('href'), /^https:\/\/github\.com\/[^/]+\/[^/]+$/);
        assert.equal(await ribbon.getAttribute('data-ribbon'), 'Fork me on GitHub');
        const deck = page.locator('#deck');
        const hud = page.locator('unroll-hud');
        await deck.evaluate(deck => deck.ready);
        await hud.getByRole('button', { name: '再生', exact: true }).waitFor();
        const structure = await deck.evaluate(deck => ({
          segments: document.querySelectorAll('#timeline .segment').length,
          intervals: deck.children.length,
          chapters: document.querySelectorAll('#chapters button').length,
          sections: deck.querySelectorAll('unroll-section').length,
          effects: [...new Set([...deck.querySelectorAll('[data-unroll-transition]')]
            .flatMap(element => element.dataset.unrollTransition.split(/\s+/)))].sort(),
        }));
        assert.equal(structure.segments, structure.intervals);
        assert.equal(structure.chapters, structure.sections);
        assert.deepEqual(structure.effects, ['blur', 'fade', 'none', 'scale-in', 'scale-out', 'slide-down',
          'slide-left', 'slide-right', 'slide-up']);
        assert.equal(await deck.locator('unroll-transition[type="slide-up"]').count(), 1);

        await page.locator('#chapters').getByRole('button', { name: /区間の指定$/ }).click();
        assert.equal(await deck.evaluate(deck => deck.current.dataset.title), '区間の指定');
        assert.equal(await page.locator('#now-title').textContent(), '区間の指定');

        await page.locator('#chapters').getByRole('button', { name: /クロスフェード$/ }).click();
        assert.equal(await deck.evaluate(deck => deck.current.id), 'crossfade-section');
        const crossfade = await deck.evaluate(view => {
          const section = view.querySelector('#crossfade-section');
          const disc = section.querySelector('.crossfade-disc');
          const transition = section.nextElementSibling;
          const next = transition.nextElementSibling;
          const copies = [section.querySelector('.copy'), next.querySelector('.copy')];
          const [specimen, meter] = next.querySelectorAll('.specimen');
          const start = view.position - section.progress * section.duration;
          const fadeStart = start + section.duration + Number(transition.getAttribute('keyframe'));
          const timeline = document.querySelector('#timeline').getBoundingClientRect();
          const segment = document.querySelector('#timeline .segment.overlap');
          const bounds = segment.getBoundingClientRect();
          view.setAttribute('data-progress', String(view.progress));
          const frames = [-0.1, 0.24, 0.45, 0.55, 0.45, 0.24].map(offset => {
            view.seek((fadeStart + offset) / view.duration);
            return {
              current: view.current.id,
              discLeft: parseFloat(getComputedStyle(disc).left),
              visible: [section.visible, next.visible],
              opacity: Number(getComputedStyle(specimen).opacity),
              meterOpacity: Number(getComputedStyle(meter).opacity),
              copyOpacity: copies.map(copy => Number(getComputedStyle(copy).opacity)),
              segmentCurrent: segment.hasAttribute('data-current'),
            };
          });
          view.removeAttribute('data-progress');
          return {
            frames,
            startError: Math.abs(bounds.left - timeline.left - timeline.width * fadeStart / view.duration),
            widthError: Math.abs(bounds.width - timeline.width * transition.duration / view.duration),
            markerWidth: parseFloat(getComputedStyle(segment, '::before').width),
            segmentWidth: bounds.width,
          };
        });
        const [beforeFade, earlyFade, lateFade, afterFade, rewoundLateFade, rewoundEarlyFade] = crossfade.frames;
        assert.equal(beforeFade.current, 'crossfade-section');
        assert.equal(beforeFade.copyOpacity[0], 1);
        assert.equal(earlyFade.current, 'crossfade-to-css-progress');
        assert.deepEqual(earlyFade.visible, [true, true]);
        assert.equal(earlyFade.segmentCurrent, true);
        assert.ok(earlyFade.discLeft > beforeFade.discLeft && lateFade.discLeft > earlyFade.discLeft);
        assert.ok(earlyFade.opacity > 0 && lateFade.opacity > earlyFade.opacity && lateFade.opacity < 1);
        assert.equal(earlyFade.meterOpacity, 0);
        assert.deepEqual(earlyFade.copyOpacity, [0, 0]);
        assert.equal(afterFade.current, 'css-progress');
        assert.deepEqual(afterFade.visible, [false, true]);
        assert.equal(afterFade.opacity, 1);
        assert.equal(afterFade.meterOpacity, 1);
        assert.equal(afterFade.copyOpacity[1], 1);
        assert.deepEqual(rewoundLateFade, lateFade);
        assert.deepEqual(rewoundEarlyFade, earlyFade);
        assert.ok(crossfade.startError < 1 && crossfade.widthError < 1);
        assert.ok(Math.abs(crossfade.markerWidth - crossfade.segmentWidth) < 1);

        await page.locator('#chapters').getByRole('button', { name: /イベント$/ }).click();
        const events = await deck.evaluate(async deck => {
          deck.seek(deck.progress + 0.05);
          return [document.querySelector('#event-active').textContent, Number(document.querySelector('#event-progress').textContent) > 0];
        });
        assert.deepEqual(events, ['true', true]);

        await page.locator('#chapters').getByRole('button', { name: /再生とシーク$/ }).click();
        await deck.evaluate(deck => deck.seek(deck.progress + 0.04));
        await page.getByRole('button', { name: '区間の指定へ' }).click();
        assert.equal(await deck.evaluate(deck => deck.current.dataset.title), '区間の指定');

        await hud.getByRole('button', { name: '再生', exact: true }).click();
        assert.equal(await deck.evaluate(deck => deck.playing), true);
        await hud.getByRole('button', { name: '一時停止', exact: true }).click();
        assert.equal(await page.locator('#log li').first().locator('b').textContent(), 'pause');

        await page.locator('#chapters').getByRole('button', { name: /AIとヒトが共につくる$/ }).click();
        const collaboration = await deck.evaluate(view => {
          const section = view.querySelector('#collaboration');
          const start = view.position - section.progress * section.duration;
          const draft = section.querySelector('.collab-draft');
          const headlines = [...draft.querySelectorAll('.collab-headline')];
          const position = section.querySelector('.collab-position');
          const visible = element => getComputedStyle(element).visibility === 'visible';
          return [0.02, 0.22, 0.42, 0.505, 0.68, 0.78, 0.98, 0.78, 0.505, 0.22].map(progress => {
            view.seek((start + section.duration * progress) / view.duration);
            const headline = headlines.find(visible);
            const letters = headline?.querySelector('.collab-letters');
            return {
              instruction: [...section.querySelectorAll('.collab-steps p')].find(visible)?.textContent,
              coordinate: position.textContent,
              headline: letters ? [...letters.children].filter(visible).map(letter => letter.textContent).join('') : headline?.textContent,
              offset: headline ? headline.getBoundingClientRect().top - draft.getBoundingClientRect().top : null,
            };
          });
        });
        const [initial, draft, firstLetter, typing, renamed, waiting, moved, rewoundWaiting, rewoundTyping, rewoundDraft] = collaboration;
        assert.equal(initial.instruction, 'AIへ指示「このタイミングで見出しを出して」');
        assert.equal(initial.headline, undefined);
        assert.equal(draft.headline, '見出し');
        assert.equal(firstLetter.headline, 'S');
        assert.equal(typing.headline, 'Sec');
        assert.equal(typing.offset, draft.offset);
        assert.equal(renamed.instruction, 'ヒトが直接修正');
        assert.equal(renamed.headline, 'Section');
        assert.equal(renamed.offset, draft.offset);
        assert.equal(waiting.instruction, 'AIへ指示「少し上へ」');
        assert.equal(waiting.headline, 'Section');
        assert.equal(waiting.offset, renamed.offset);
        assert.equal(moved.instruction, 'AIへ指示「少し上へ」');
        assert.equal(moved.headline, 'Section');
        assert.ok(moved.offset < renamed.offset - 20);
        assert.ok(collaboration.every(frame => frame.coordinate === 'Section 2 · Progress 0.40'));
        assert.deepEqual(rewoundWaiting, waiting);
        assert.deepEqual(rewoundTyping, typing);
        assert.deepEqual(rewoundDraft, draft);

        const end = await deck.evaluate(deck => {
          deck.seek(1);
          const stamp = deck.querySelector('.stamp');
          return [deck.current.dataset.title, getComputedStyle(stamp).visibility, stamp.inert];
        });
        assert.deepEqual(end, ['おわりに', 'visible', false]);

        const loop = hud.getByRole('button', { name: 'ループ再生' });
        const closingSegment = page.locator('#timeline [data-closing]');
        assert.equal(await closingSegment.getAttribute('hidden'), '');
        await deck.evaluate(view => view.seekSection(view.querySelector('#timeline-section')));
        await loop.click();
        assert.equal(await closingSegment.getAttribute('hidden'), '');
        await deck.evaluate(view => {
          view.seek(1);
          if (view.current.id !== 'finale') throw new Error('Manual endpoint moved to the first section');
          view.seekSection(view.querySelector('#timeline-section'));
          view.play();
        });
        await page.waitForFunction(() => !document.querySelector('#timeline [data-closing]').hidden);
        const closing = await deck.evaluate(view => {
          const wrap = view.querySelector('#finale-to-intro');
          const timeline = document.querySelector('#timeline').getBoundingClientRect();
          const segment = document.querySelector('#timeline [data-closing]').getBoundingClientRect();
          view.seek(1 - wrap.duration / (2 * view.duration));
          const intro = view.querySelector('#intro');
          return {
            current: view.current.id,
            visible: [view.querySelector('#finale').visible, intro.visible],
            opacity: Number(intro.shadowRoot.querySelector('.layer').style.opacity),
            widthError: Math.abs(segment.width - timeline.width * wrap.duration / view.duration),
            endError: Math.abs(segment.right - timeline.right),
          };
        });
        assert.equal(closing.current, 'finale-to-intro');
        assert.deepEqual(closing.visible, [true, true]);
        assert.ok(Math.abs(closing.opacity - 0.5) < 0.01);
        assert.ok(closing.widthError < 1 && closing.endError < 1);
        assert.equal(await page.locator('#now-title').textContent(), '→ はじめに');
        assert.equal(await page.locator('#chapters button[aria-current]').getAttribute('title'), 'おわりに');
        assert.equal(await closingSegment.getAttribute('data-current'), '');
        await deck.evaluate(view => {
          view.seek(1 - view.lastElementChild.duration / (2 * view.duration));
          view.playbackRate = 2;
        });
        await page.waitForFunction(() => {
          const view = document.querySelector('#deck');
          return view.current.id === 'intro' && view.progress < 0.04 && view.playing;
        });
        await deck.evaluate(view => { view.pause(); view.seek(1); });
        assert.equal(await closingSegment.getAttribute('hidden'), '');
        assert.equal(await deck.evaluate(view => view.current.id), 'finale');
        assert.equal(await loop.getAttribute('aria-pressed'), 'true');
        assert.deepEqual(requests.filter(request => request !== url), []);
        assert.deepEqual(errors, []);
      });
    });

    test('the reading example keeps long text and reduced motion usable on small screens', () => inPage(async page => {
      const url = new URL('examples/reading.html', root).href;
      for (const viewport of [{ width: 320, height: 640 }, { width: 667, height: 375 }]) {
        await page.setViewportSize(viewport);
        await page.goto(url);
        const deck = page.locator('unroll-view');
        await deck.evaluate(deck => deck.ready);
        await page.evaluate(() => { document.documentElement.style.fontSize = '200%'; });
        const pane = page.getByRole('region', { name: '観測メモ' });
        const link = pane.getByRole('link', { name: '作例の解説へ' });
        const endIsVisible = () => link.evaluate(link => {
          const box = link.getBoundingClientRect();
          const container = link.closest('.reading-pane').getBoundingClientRect();
          return box.top >= container.top && box.bottom <= container.bottom;
        });
        await pane.focus();
        assert.equal(await endIsVisible(), false);
        await page.keyboard.press('End');
        await page.waitForFunction(() => {
          const pane = document.querySelector('.reading-pane');
          return pane.scrollTop + pane.clientHeight >= pane.scrollHeight - 1;
        });
        assert.equal(await endIsVisible(), true);
        assert.equal(await deck.evaluate(deck => deck.progress), 0);

        await pane.evaluate(pane => pane.scrollTo({ top: 0, behavior: 'instant' }));
        await pane.hover();
        await page.mouse.wheel(0, 5000);
        await page.waitForFunction(() => document.querySelector('.reading-pane').scrollTop > 0);
        assert.equal(await deck.evaluate(deck => deck.progress), 0);
        await link.click();
        assert.equal(new URL(page.url()).hash, '#reading-notes');

        await deck.evaluate(deck => deck.seek(0.75));
        const rotor = page.locator('.rotor');
        assert.notEqual(await rotor.evaluate(rotor => getComputedStyle(rotor).transform), 'none');
        await page.emulateMedia({ reducedMotion: 'reduce' });
        assert.equal(await rotor.evaluate(rotor => getComputedStyle(rotor).transform), 'none');
        await page.emulateMedia({ reducedMotion: 'no-preference' });
      }
    }));

    test('the reading example retains its content and anchor without JavaScript', async () => {
      const page = await browser.newPage({ javaScriptEnabled: false });
      try {
        await page.goto(new URL('examples/reading.html', root).href);
        const link = page.getByRole('link', { name: '作例の解説へ' });
        const second = page.getByRole('heading', { name: '月の位置' });
        const [endBox, nextBox] = await Promise.all([link.boundingBox(), second.boundingBox()]);
        assert.ok(endBox.y + endBox.height <= nextBox.y);
        await link.click();
        assert.equal(new URL(page.url()).hash, '#reading-notes');
      } finally {
        await page.close();
      }
    });

    test('independent HUDs follow their target across mode changes and rebinding', () => inPage(async page => {
      page.setDefaultTimeout(5000);
      await page.addScriptTag({ url: base + '/dist/unroll-hud.js' });
      await page.evaluate(async () => {
        document.body.innerHTML = `
          <unroll-hud id="hud" for="first"></unroll-hud>
          <unroll-view id="first" style="height:120px"><unroll-section>First</unroll-section></unroll-view>
          <unroll-view id="second" style="height:120px"><unroll-section>Second</unroll-section></unroll-view>
          <unroll-hud for="second"></unroll-hud>`;
        await Promise.all(Array.from(document.querySelectorAll('unroll-view'), deck => deck.ready));
      });
      const hud = page.locator('#hud');
      const first = page.locator('#first');
      const second = page.locator('#second');
      const seek = hud.getByRole('slider', { name: 'Seek' });
      const play = hud.getByRole('button', { name: 'Play' });
      await seek.fill('1');
      assert.equal(await first.evaluate(deck => deck.progress), 1);
      assert.equal(await second.evaluate(deck => deck.progress), 0);

      await first.evaluate(deck => deck.setAttribute('data-progress', '1'));
      assert.equal(await play.isDisabled(), true);
      await seek.fill('0');
      assert.equal(await first.getAttribute('data-progress'), '0');
      await first.evaluate(deck => deck.removeAttribute('data-progress'));
      assert.equal(await play.isEnabled(), true);

      await hud.evaluate(hud => hud.setAttribute('for', 'second'));
      await seek.fill('1');
      assert.equal(await second.evaluate(deck => deck.progress), 1);
      assert.equal(await page.locator('unroll-hud').nth(1).locator('[part="progress"]').textContent(), '1.00');
      await second.evaluate(deck => { deck.replaceWith(deck.cloneNode(true)); });
      await play.click();
      assert.equal(await second.evaluate(deck => deck.playing), true);
      assert.equal(await first.evaluate(deck => deck.playing), false);
    }));

    test('the HUD keeps the chapter dots centered and compacts the controls at narrow widths', () => inPage(async page => {
      await page.goto(new URL('examples/playback.html', root).href);
      let compactHeight;
      for (const width of [250, 280, 320, 900]) {
        const result = await page.locator('unroll-view').evaluate(async (deck, width) => {
          await deck.ready;
          deck.parentElement.style.width = `${width}px`;
          const hud = deck.nextElementSibling;
          const shadow = hud.shadowRoot;
          const dots = [...shadow.querySelectorAll('[part="chapter"]')];
          const positions = () => dots.map(dot => {
            const { x, y } = dot.getBoundingClientRect();
            return [x, y];
          });
          deck.seek(0);
          const before = positions();
          deck.seek(.5);
          const after = positions();
          const wrapper = hud.getBoundingClientRect();
          const first = dots[0].getBoundingClientRect();
          const last = dots.at(-1).getBoundingClientRect();
          const centered = Math.abs((first.left + last.right) - (wrapper.left + wrapper.right)) < 1;
          const readoutRight = Math.max(...[...shadow.querySelectorAll('[part="readouts"] output')]
            .map(output => output.getBoundingClientRect().right));
          const readoutBottom = shadow.querySelector('[part="readouts"]').getBoundingClientRect().bottom;
          const transport = shadow.querySelector('[part="transport"]').getBoundingClientRect();
          const separate = readoutRight <= transport.left || readoutBottom <= transport.top;
          const seekVisible = shadow.querySelector('[part="seek"]').getClientRects().length > 0;
          return { before, after, centered, separate, seekVisible, transportHeight: transport.height, current: deck.current.localName };
        }, width);
        assert.equal(result.current, 'unroll-transition');
        assert.deepEqual(result.after, result.before, `HUD width ${width}px`);
        assert.ok(result.centered && result.separate, `HUD width ${width}px`);
        assert.equal(result.seekVisible, width === 900, `HUD width ${width}px`);
        if (width === 320) compactHeight = result.transportHeight;
        if (width === 900) assert.ok(result.transportHeight > compactHeight);
      }
    }));

    test('the example pages work from file://', () => inPage(async page => {
      const errors = [];
      page.on('pageerror', error => errors.push(error.message));
      for (const sample of ['basic', 'transitions', 'effects', 'crossfade', 'playback']) {
        await page.goto(new URL('examples/' + sample + '.html', root).href);
        const locator = page.locator('unroll-view');
        await locator.evaluate(async deck => {
          await deck.ready;
          if (deck.progress !== 0 || !deck.current?.visible) throw new Error('Initial section is not visible');
        });
        if (sample === 'playback') {
          const hud = page.locator('unroll-hud');
          assert.equal(await hud.locator('[part="toolbar"]').evaluate(bar => getComputedStyle(bar).backgroundColor), 'rgba(0, 0, 0, 0)');
          const chapterNav = hud.getByRole('navigation', { name: 'Chapters' });
          const progress = hud.locator('[part="progress"]');
          const local = hud.locator('[part="section-progress"]');
          assert.equal(await hud.getByText('Section 1', { exact: true }).isVisible(), true);
          const progressSnapshot = await locator.evaluate(deck => {
            deck.seek(.5);
            const hud = deck.nextElementSibling.shadowRoot;
            return [
              hud.querySelector('[part="progress"]').value === deck.progress.toFixed(2),
              hud.querySelector('[part="section-progress"]').value === deck.current.progress.toFixed(2),
            ];
          });
          assert.deepEqual(progressSnapshot, [true, true]);
          assert.equal(await hud.getByText('Transition 1→2', { exact: true }).isVisible(), true);
          assert.equal(await hud.getByText('Total', { exact: true }).isVisible(), true);
          assert.equal(await local.getAttribute('aria-label'), 'Transition 1→2');
          assert.match(await local.getAttribute('title'), /^slide · /);
          assert.equal(await chapterNav.getByRole('button', { name: '1. Start' }).getAttribute('aria-current'), 'step');
          const nextChapter = chapterNav.getByRole('button', { name: '2. End' });
          assert.equal(await nextChapter.getAttribute('title'), 'End');
          assert.equal(await nextChapter.getAttribute('data-incoming'), '');
          await nextChapter.click();
          assert.equal(await locator.evaluate(deck => deck.current.querySelector('h2').textContent), '終点');
          assert.equal(await hud.getByText('Section 2', { exact: true }).isVisible(), true);
          assert.equal(await local.getAttribute('aria-label'), 'Section 2');
          await hud.getByRole('button', { name: 'Play', exact: true }).click();
          assert.equal(await locator.evaluate(deck => deck.playing), true);
          const pause = hud.getByRole('button', { name: 'Pause', exact: true });
          assert.equal(await pause.getAttribute('title'), 'Pause');
          await pause.click();
          assert.equal(await locator.evaluate(deck => deck.playing), false);
          const rate = hud.getByRole('combobox', { name: 'Speed' });
          assert.equal(await rate.evaluate(el => getComputedStyle(el).appearance), 'none');
          await rate.selectOption('2');
          await hud.getByRole('button', { name: 'Loop' }).click();
          assert.deepEqual(await locator.evaluate(deck => [deck.playbackRate, deck.loop]), [2, true]);
          const slider = hud.getByRole('slider', { name: 'Seek' });
          await slider.focus();
          await slider.press('End');
          assert.equal(await progress.textContent(), '1.00');
          assert.equal(await local.textContent(), '1.00');
        } else {
          if (sample === 'transitions') {
            await locator.locator('unroll-section').first().locator('a').focus();
            const focusRetreated = await locator.evaluate(deck => {
              deck.seek(1.375 / deck.duration);
              return document.activeElement === deck && deck.current.localName === 'unroll-transition';
            });
            assert.equal(focusRetreated, true);
          }
          await locator.evaluate(deck => deck.seek(1));
        }
        assert.equal(await locator.evaluate(deck => deck.current.progress), 1, sample);
        if (sample === 'playback') {
          const heightWithHud = await locator.evaluate(deck => deck.clientHeight);
          await page.locator('unroll-hud').evaluate(hud => { hud.hidden = true; });
          assert.ok(await locator.evaluate(deck => deck.clientHeight) > heightWithHud);
          await page.waitForFunction(() => document.querySelector('unroll-view').progress === 1, null, { timeout: 5000 });
        }
      }
      await page.getByRole('link', { name: '外部入力' }).click();
      assert.equal(page.url(), new URL('examples/external-progress.html', root).href);
      await page.locator('#external-progress').fill('1');
      assert.equal(await page.locator('#deck-progress').textContent(), '1.000');
      const mode = page.getByRole('checkbox', { name: '外部進行を使う' });
      const deck = page.locator('#deck');
      await mode.uncheck();
      assert.equal(await deck.getAttribute('data-progress'), null);
      assert.equal(await page.locator('#external-progress').isEnabled(), false);
      assert.equal(await deck.evaluate(view => view.progress), 1);
      await deck.press('Home');
      await page.waitForFunction(() => document.querySelector('#deck').progress === 0);
      await mode.check();
      assert.equal(await deck.getAttribute('data-progress'), '0');
      assert.deepEqual(errors, []);
    }));
  });
}
