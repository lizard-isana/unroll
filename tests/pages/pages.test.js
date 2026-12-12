import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { after, before, test } from 'node:test';
import { chromium, firefox, webkit } from 'playwright';

const directory = new URL('../../build/pages/', import.meta.url);
const prefix = '/unroll/';
const repository = process.env.GITHUB_REPOSITORY ?? 'lizard-isana/unroll';
const repositoryUrl = 'https://github.com/' + repository;
const server = createServer(async (request, response) => {
  const pathname = new URL(request.url, 'http://localhost').pathname;
  const path = pathname.startsWith(prefix) ? pathname.slice(prefix.length) : pathname.slice(1);
  const file = new URL(path || 'index.html', directory);
  try {
    if (!file.href.startsWith(directory.href)) throw new Error('Outside Pages directory');
    const body = await readFile(file);
    response.setHeader('Content-Type', (path === 'LICENSE' ? 'text/plain' : 'text/html') + '; charset=utf-8');
    response.end(body);
  } catch {
    response.writeHead(404).end();
  }
});
let base;
before(async () => {
  await readFile(new URL('index.html', directory)).catch(() => {
    throw new Error('Build the site with npm run build:pages before running the Pages tests');
  });
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  base = `http://127.0.0.1:${server.address().port}`;
});
after(() => { if (server.listening) server.close(); });

for (const [name, engine] of Object.entries({ chromium, firefox, webkit })) {
  test(`${name}: the Pages artifact works at both the root and a project subpath`, { timeout: 40_000 }, async () => {
    const browser = await engine.launch();
    try {
      const page = await browser.newPage({ viewport: { width: 320, height: 640 } });
      const errors = [];
      page.on('pageerror', error => errors.push(error.message));
      page.on('response', response => { if (response.status() >= 400) errors.push(response.url()); });
      for (const mount of ['/', prefix]) {
        await page.goto(base + mount);
        const deck = page.locator('unroll-view');
        assert.equal(await deck.evaluate(async view => {
          await view.ready;
          view.seek(1);
          return view.progress;
        }), 1);
        const ribbon = page.getByRole('link', { name: 'Fork me on GitHub' });
        assert.equal(await ribbon.getAttribute('href'), repositoryUrl);
        assert.equal(await ribbon.getAttribute('data-ribbon'), 'Fork me on GitHub');
        const box = await ribbon.boundingBox();
        assert.equal(box.y, 0);
        assert.ok(Math.abs(box.x + box.width - 320) < 1);
        assert.match(await (await fetch(base + mount + 'LICENSE')).text(), /^MIT License/);
      }
      assert.equal((await fetch(base + prefix + 'examples/tour.html')).status, 404);
      assert.equal((await fetch(base + prefix + 'docs/api.html')).status, 404);
      assert.deepEqual(errors, []);
    } finally {
      await browser.close();
    }
  });

  test(`${name}: the published feature page is operable on small screens`, { timeout: 30_000 }, async () => {
    const browser = await engine.launch();
    try {
      const page = await browser.newPage({ viewport: { width: 320, height: 640 }, reducedMotion: 'reduce' });
      await page.goto(base + prefix);
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      const chapters = page.getByRole('combobox', { name: '章へ移動' });
      for (const viewport of [{ width: 320, height: 640 }, { width: 667, height: 375 }]) {
        await page.setViewportSize(viewport);
        for (const title of ['要素エフェクト', '区間の指定', 'クロスフェード', 'イベント', '再生とシーク', 'AIとヒトが共につくる']) {
          await chapters.selectOption({ label: title });
          const section = page.locator(`unroll-section[data-title="${title}"]`);
          assert.equal(await section.evaluate(el => el.active), true);
          const [heading, hud] = await Promise.all([
            section.getByRole('heading', { level: 2 }).boundingBox(),
            page.locator('.hud-bar').boundingBox(),
          ]);
          assert.ok(heading.y >= 0 && heading.y + heading.height <= hud.y, title);
          if (title === 'クロスフェード') {
            const demo = await section.locator('.crossfade-demo').boundingBox();
            assert.ok(demo.y >= 0 && demo.y + demo.height <= hud.y);
            assert.equal(await section.locator('.crossfade-disc').evaluate(disc => getComputedStyle(disc).left), '0px');
          }
        }
        const demo = await page.locator('#collaboration .collab-demo').boundingBox();
        const hud = await page.locator('.hud-bar').boundingBox();
        assert.ok(demo.y >= 0 && demo.y + demo.height <= hud.y);
        if (viewport.width <= 480) {
          const steps = await page.locator('#collaboration .collab-steps').boundingBox();
          assert.ok(steps.x === demo.x && steps.y + steps.height <= demo.y);
        }
      }
      await chapters.selectOption({ label: '区間の指定' });
      const pane = page.locator('unroll-section[data-title="区間の指定"] .slide');
      assert.equal(await pane.getAttribute('tabindex'), '0');
      await pane.press('End');
      await page.waitForFunction(() => document.querySelector('unroll-section[data-title="区間の指定"] .slide').scrollTop > 0);
      assert.equal(await page.locator('unroll-section[data-title="区間の指定"]').evaluate(el => el.active), true);
      assert.equal(await page.locator('#chapters button[aria-current]').getAttribute('aria-current'), 'step');

      await chapters.selectOption({ label: 'CSS 変数' });
      assert.equal(await page.locator('.dial').evaluate(el => getComputedStyle(el).transform), 'none');
      assert.equal(await page.locator('unroll-transition:not([type="fade"])').count(), 0);

      const hud = page.locator('unroll-hud');
      const deck = page.locator('#deck');
      await hud.getByRole('combobox', { name: '再生速度' }).selectOption('2');
      assert.equal(await deck.evaluate(view => view.playbackRate), 2);
      await hud.getByRole('button', { name: '再生', exact: true }).click();
      assert.equal(await deck.evaluate(view => view.playing), true);
      await hud.getByRole('button', { name: '一時停止', exact: true }).click();
      assert.equal(await deck.evaluate(view => view.playing), false);
      assert.ok(await hud.evaluate(hud => Number(hud.style.getPropertyValue('--unroll-hud-progress'))) > 0);

      const loop = hud.getByRole('button', { name: 'ループ再生' });
      await loop.click();
      await deck.evaluate(view => view.seek(1));
      assert.equal(await chapters.locator('option:checked').textContent(), 'おわりに');
      await deck.evaluate(view => {
        view.seek(0.95);
        view.play();
        view.seek(1 - view.lastElementChild.duration / (2 * view.duration));
      });
      assert.equal(await deck.evaluate(view => view.current.id), 'finale-to-intro');
      assert.equal(await chapters.locator('option:checked').textContent(), 'おわりに');
      await deck.evaluate(view => view.pause());
      assert.equal(await chapters.locator('option:checked').textContent(), 'おわりに');
    } finally {
      await browser.close();
    }
  });
}
