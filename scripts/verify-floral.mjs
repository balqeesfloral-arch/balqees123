// Run from the website root. No requests to live customer or catalog services.
import { chromium, webkit, devices } from 'playwright';
import { build, preview } from 'vite';
import { mkdir } from 'node:fs/promises';
import assert from 'node:assert/strict';
const dir = 'preview/floral-' + (process.env.ENGINE || 'chromium');
const outDir = dir + '/site';
await mkdir(dir, { recursive: true });
process.env.VITE_SUPABASE_URL = 'https://catalog.example.test';
process.env.VITE_SUPABASE_PUBLISHABLE_KEY = 'fixture';
await build({ logLevel: 'error', build: { outDir, emptyOutDir: true } });
const server = await preview({ logLevel: 'error', build: { outDir }, preview: { port: 0, host: '127.0.0.1' } });
const url = server.resolvedUrls.local[0];
const wk = process.env.ENGINE === 'webkit';
const launch = () =>
  wk
    ? webkit.launch()
    : chromium.launch({
        executablePath: process.env.CHROME_EXECUTABLE,
        args: ['--no-sandbox', '--no-zygote', '--single-process'],
      });
const cases = wk ? ['iPhone 13'] : ['Pixel 7', 'Desktop Chrome'];
const product = {
  id: '11111111-1111-4111-8111-111111111111',
  slug: 'blush',
  name_ar: 'ورد بلقيس',
  name_en: 'Blush',
  price: 100,
  is_active: true,
  visibility: 'public',
  image_url: '/assets/home/floral-pink.webp',
};
let browser;
try {
  for (const [i, name] of cases.entries()) {
    browser = await launch();
    const context = await browser.newContext({ ...devices[name], serviceWorkers: 'block' });
    const page = await context.newPage();
    if (i) await page.setViewportSize({ width: 1366, height: 768 });
    const capture = !!process.env.CAPTURE;
    if (capture) await page.clock.install({ time: new Date('2026-12-30T12:00:00Z') });
    const errors = [];
    page.on('pageerror', (e) => {
      errors.push(e.message);
      console.log('Error', e.message.slice(0, 130));
    });
    page.setDefaultTimeout(wk ? 20000 : 6000);
    let slow = false;
    await page.route('**/*', async (route) => {
      const req = route.request(),
        href = req.url();
      if (href.startsWith(url)) return route.continue();
      if (href.startsWith('https://catalog.example.test/')) {
        const catalog = href.includes('/products?');
        if (slow && catalog) await new Promise((resolve) => setTimeout(resolve, 750));
        return route.fulfill({ json: catalog ? [product] : [] });
      }
      return route.abort();
    });
    await page.addInitScript(() => {
      window.transitions = [];
      const starts = new WeakMap();
      new MutationObserver((list) => {
        for (const m of list) {
          if (m.attributeName === 'data-phase' && m.target.dataset.phase === 'covered') {
            const rec = starts.get(m.target);
            const band = m.target.querySelector('.flower-band');
            const box = band.getBoundingClientRect();
            const scale = band.height / box.height;
            const pixels = band
              .getContext('2d')
              .getImageData(
                0,
                Math.floor(-box.top * scale),
                band.width,
                Math.ceil(innerHeight * scale) + 1,
              ).data;
            rec.gaps = 0;
            for (let i = 3; i < pixels.length; i += 4) if (pixels[i] !== 255) rec.gaps++;
            rec.full = box.left <= 0 && box.right >= innerWidth && box.top <= 0 && box.bottom >= innerHeight;
            rec.services = !!document.querySelector('.services-hero');
          }
          for (const n of m.addedNodes)
            if (n.classList?.contains('floral-transition')) {
              const record = {
                kind: n.dataset.motion,
                start: performance.now(),
                pointer: getComputedStyle(n).pointerEvents,
                frames: 0,
                home: !!document.querySelector('.hero-primary'),
              };
              window.transitions.push(record);
              starts.set(n, record);
              const next = () => {
                if (n.isConnected) {
                  record.frames++;
                  requestAnimationFrame(next);
                }
              };
              next();
            }
          for (const n of m.removedNodes)
            if (starts.has(n)) {
              const rec = starts.get(n);
              rec.elapsed = performance.now() - rec.start;
            }
        }
      }).observe(document, { subtree: true, childList: true, attributeFilter: ['data-phase'] });
    });
    await page.goto(url);
    await page.locator('.hero-primary').waitFor();
    await page.waitForTimeout(wk ? 2400 : 600);
    const nav = (path) => page.locator('.bottom-nav a[href="' + path + '"]').evaluate((a) => a.click());
    const layer = page.locator('.floral-transition');
    const shot = async (key) =>
      process.env.CAPTURE && page.screenshot({ scale: 'css', path: dir + '/' + name + '-' + key + '.png' });
    const idle = async () => {
      await layer.waitFor({ state: 'detached' });
      await page.waitForTimeout(65);
    };
    assert.equal(await layer.count(), 0);
    if (capture) await page.clock.pauseAt(new Date('2026-12-30T12:01:00Z'));
    await nav('/services');
    if (capture) await page.clock.runFor(32);
    await layer.waitFor({ state: 'attached' });
    if (capture) {
      await page.clock.runFor(283);
      await shot('descent');
      await page.clock.runFor(230);
      await shot('cascade');
      await page.clock.runFor(195);
      await shot('reveal');
      await page.clock.resume();
    }
    await idle();
    await nav('/store');
    await page.locator('main#main-content .store-product-more').first().waitFor();
    await idle();
    slow = true;
    await page
      .locator('#main-content .store-product-more')
      .first()
      .evaluate((a) => a.click());
    await layer.waitFor({ state: 'attached' });
    await page.waitForTimeout(process.env.CAPTURE ? 85 : 10);
    await shot('petals');
    await idle();
    slow = false;
    await page.waitForURL('**/store/blush');
    await page.waitForTimeout(800);
    await page.goBack();
    await page.waitForURL('**/store');
    await idle();
    await page.waitForTimeout(160);
    const records = await page.evaluate(() => window.transitions);
    console.log(
      name,
      records.map(({ kind, elapsed, frames }) => [kind, Math.round(elapsed), frames]),
    );
    assert.deepEqual(
      records.map((r) => r.kind),
      ['cascade', 'cascade', 'breeze', 'breeze'],
    );
    assert.ok(records[0].home && records[0].services);
    console.log(
      'Midpoint uncovered pixels',
      records.slice(0, 2).map((r) => r.gaps),
    );
    assert.ok(records.slice(0, 2).every((r) => r.full && r.gaps === 0));
    assert.ok(records.every((r) => r.pointer === 'none'));
    if (!process.env.CAPTURE)
      assert.ok(records.every((r) => r.elapsed < (r.kind === 'cascade' ? 1250 : 495) && r.frames >= 2));
    await page.evaluate(async () => {
      for (const url of ['/about', '/services', '/projects']) {
        document.querySelector('.bottom-nav a[href="' + url + '"]').click();
        await new Promise((resolve) => setTimeout(resolve, 65));
      }
    });
    await page.waitForURL('**/projects');
    await page.locator('.projects-grid').waitFor();
    await idle();
    assert.equal((await page.evaluate(() => window.transitions)).length, 5);
    await page.waitForTimeout(540);
    await nav('/');
    await layer.waitFor({ state: 'attached' });
    await page.evaluate(() => window.dispatchEvent(new Event('touchmove')));
    await idle();
    await page.locator('.hero-primary').waitFor();
    await page.evaluate(() => window.scrollTo({ top: 300, behavior: 'instant' }));
    assert.ok(await page.evaluate(() => scrollY > 0));
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.waitForTimeout(500);
    const count = await page.evaluate(() => window.transitions.length);
    await nav('/about');
    await page.waitForURL('**/about');
    await page.waitForTimeout(120);
    assert.equal(await page.evaluate(() => window.transitions.length), count);
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await page.locator('.language-button').click();
    await page.waitForTimeout(100);
    await nav('/about');
    await page.waitForTimeout(200);
    assert.equal(await page.evaluate(() => window.transitions.length), count);
    assert.equal(await page.locator('.floral-transition').count(), 0);
    // Back while a main route is still descending must not replay the outgoing destination.
    await page.waitForTimeout(600);
    await nav('/services');
    await layer.waitFor({ state: 'attached' });
    await page.goBack();
    await page.waitForURL('**/about');
    await idle();
    await page.waitForTimeout(1100);
    await page.locator('.about-page').waitFor();
    assert.equal(await layer.count(), 0);
    if (i === 1) {
      // A failed first download must not block the target or leave a backdrop.
      await page.route('**/flowers-*.webp', (route) => route.abort());
      await page.reload();
      await page.locator('.about-page').waitFor();
      await nav('/services');
      await page.locator('.services-hero').waitFor();
      assert.equal(await layer.count(), 0);
    }
    assert.deepEqual(errors, []);
    console.log('PASS', name);
    await browser.close();
    browser = null;
  }
} finally {
  await browser?.close();
  server.httpServer.close();
}
