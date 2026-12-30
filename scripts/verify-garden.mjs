import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import { chromium, webkit } from 'playwright';
const root = path.resolve('integrations/smart-office'),
  output = path.resolve('preview/garden', process.env.ENGINE || 'chromium');
await fs.mkdir(output, { recursive: true });
const types = {
  '.svg': 'image/svg+xml',
  '.html': 'text/html',
  '.js': 'text/javascript',
  '.mjs': 'application/javascript',
  '.wasm': 'application/wasm',
  '.css': 'text/css',
  '.ttf': 'font/ttf',
  '.webp': 'image/webp',
  '.png': 'image/png',
  '.webmanifest': 'application/manifest+json',
};
const server = http.createServer(async (req, res) => {
  try {
    const p = decodeURIComponent(new URL(req.url, 'http://local').pathname),
      file = path.resolve(root, '.' + (p.endsWith('/') ? p + 'index.html' : p));
    if (!file.startsWith(root + path.sep)) throw Error('scope');
    const data = await fs.readFile(file);
    res.writeHead(200, { 'Content-Type': types[path.extname(file)] || 'application/octet-stream' });
    res.end(data);
  } catch {
    res.writeHead(404);
    res.end();
  }
});
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const url = `http://127.0.0.1:${server.address().port}`;

const engine = process.env.ENGINE || 'chromium';
const browser = await (engine === 'webkit'
  ? webkit.launch()
  : chromium.launch({
      executablePath: process.env.CHROME_EXECUTABLE || undefined,
      args: ['--no-sandbox', '--no-zygote', '--single-process'],
    }));
try {
  const ctx = await browser.newContext({
    serviceWorkers: engine === 'webkit' ? 'block' : 'allow',
    viewport: { width: 1366, height: 820 },
    locale: 'ar-SA',
  });
  const page = await ctx.newPage(),
    errors = [];
  page.setDefaultTimeout(20000);
  page.on('pageerror', (e) => {
    console.log(e.message);
    errors.push(e.message);
  });
  page.on('console', (e) => {
    if (e.type() === 'error') console.log(e.text().slice(0, 125));
  });
  let role;
  await page.route('**/api/**', (r) => {
    const api = new URL(r.request().url()).pathname;
    let json;
    if (api === '/api/session') json = { authenticated: !!role, user: role ? { role } : null };
    else if (api === '/api/config') json = { googleClientId: 'test-client' };
    else if (api === '/api/auth') {
      role = r.request().postDataJSON().credential;
      json = { ok: true, user: { role } };
    } else if (api === '/api/field') {
      json = { force: true };
    } else
      json = {
        ok: true,
        data: {
          bootstrap: { user: { email: 'office@example.test' }, company: {} },
          lookups: { clients: [], projects: [], suppliers: [] },
          dashboard: {
            kpi: {},
            cashflow: [],
            projectStats: [],
            topOverdue: [],
            followQuotes: [],
            upcomingContracts: [],
          },
        },
      };
    return r.fulfill({ json });
  });
  await page.route('https://accounts.google.com/gsi/client', (r) =>
    r.fulfill({
      contentType: 'application/javascript',
      body: `window.google={accounts:{id:{initialize(x){this.config=x},renderButton(el,o){let b=document.createElement('button');b.id='fake';b.style='background:#fff;border:1px solid #ddd;border-radius:32px;height:40px;font-size:15px;width:'+o.width+'px';b.textContent='Google • المتابعة باستخدام';b.onclick=()=>this.config.callback({credential:window.testRole||'admin'});el.append(b)}}}}`,
    }),
  );
  const snap = async (name, width, height) => {
    await page.setViewportSize({ width, height });
    await page.locator('.bq-seal img').evaluate((img) => img.decode());
    await page.evaluate(() => document.fonts.ready);
    await page.waitForTimeout(170);
    await page.screenshot({ path: path.join(output, name + '.png'), animations: 'disabled' });
    const result = await page.evaluate(() => {
      const box = (s) => document.querySelector(s)?.getBoundingClientRect();
      const content = box('.bq-center'),
        scene = box('.bq-scene');
      return [
        innerWidth,
        document.documentElement.scrollWidth,
        innerHeight,
        document.querySelector('.bq-stage')?.offsetHeight,
        Math.round(scene.bottom - scene.height * 0.45 - content.bottom),
      ];
    });
    console.log(name, ...result);
    assert.equal(result[0], result[1]);
    assert.ok(result[4] > 0, 'garden overlap ' + name);
  };
  await page.goto(url);
  await page.locator('#fake').waitFor({ state: 'attached' });
  const motion = () =>
    page.evaluate(() =>
      ['.bq-shears', '.bq-stream', '.bq-west', '.bq-fall i', '.bq-grasses'].map((q) => {
        const style = getComputedStyle(document.querySelector(q));
        return [style.transform, style.rotate, style.strokeDashoffset].join(' ');
      }),
    );
  await page.evaluate(
    () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))),
  );
  const first = await motion();
  await page.waitForTimeout(730);
  const second = await motion();
  assert.ok(first.filter((v, i) => second[i] !== v).length >= 4, 'motion playback');
  await snap('desktop', 1366, 820);
  await snap('phone', 390, 844);
  await page.click('.bq-light-switch');
  await snap('dawn', 1440, 900);
  await snap('day', 390, 844);
  await snap('tablet', 820, 1180);
  await snap('compact', 768, 650);
  await snap('small', 360, 650);
  await snap('wide', 1920, 900);
  await snap('landscape', 844, 390);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const frozen = await motion();
  await page.waitForTimeout(360);
  assert.deepEqual(await motion(), frozen);
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.click('.bq-light-switch');
  await snap('mini', 320, 568);
  await page.click('button.bq-door');
  await snap('admin', 390, 844);
  await page.click('.bq-return');
  await page.click('a.bq-door');
  await page.waitForURL('**/worker/');
  await page.locator('#fake').waitFor();
  await snap('worker', 390, 844);
  await snap('workerDesk', 1280, 770);
  await page.click('#lang');
  await page.locator('#fake').waitFor();
  await snap('english', 375, 690);
  await page.evaluate(() => (window.testRole = 'worker'));
  await page.click('#fake');
  await page.locator('[name=confirm]').waitFor();
  assert.equal(role, 'worker');
  await snap('change', 390, 844);
  role = null;
  await page.goto(url);
  await page.click('button.bq-door');
  await page.click('#fake');
  await page.locator('.oh-home').waitFor();
  assert.equal(role, 'admin');
  assert.ok(await page.locator('#authGate').isHidden());
  console.log('PASS', engine);
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
  server.close();
}
