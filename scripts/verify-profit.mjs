import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import { chromium, webkit } from 'playwright';
const root = path.resolve('integrations/smart-office'),
  output = path.resolve('preview/profit');
await fs.mkdir(output, { recursive: true });
const types = {
  '.svg': 'image/svg+xml',
  '.html': 'text/html',
  '.js': 'text/javascript',
  '.mjs': 'application/javascript',
  '.wasm': 'application/wasm',
  '.css': 'text/css',
  '.ttf': 'font/ttf',
};
const server = http.createServer(async (req, res) => {
  try {
    const p = decodeURIComponent(new URL(req.url, 'http://local').pathname),
      file = path.resolve(root, '.' + (p === '/' ? '/index.html' : p));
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
import crypto from 'node:crypto';
const engine = process.env.ENGINE || 'chromium';
const browser = await (engine === 'webkit'
  ? webkit.launch()
  : chromium.launch({
      executablePath: process.env.CHROME_EXECUTABLE || undefined,
      args: ['--no-sandbox', '--no-zygote', '--single-process'],
    }));
import { blank, change, today } from '../integrations/smart-office/assets/profit-model.js';
const day = today(),
  email = 'qa@example.test';
const data = { state: blank(), version: 'test', clients: [], projects: [], targets: [], sources: [] };
for (const [id, name] of [
  ['a', 'فندق الشمال'],
  ['b', 'فندق الجنوب'],
]) {
  data.clients.push({ id, name });
  data.projects.push({ id, name: 'مشروع ' + name, client: id });
  data.targets.push({
    id: 'c:' + id,
    client: id,
    project: id,
    service: 'maintenance',
    type: 'contract',
    active: true,
    warranty: true,
    label: 'عقد صيانة · ' + name,
    revenue: 200000,
    cycle: 'شهري',
    minutes: 60,
    units: 10,
    branch: name,
  });
  data.sources.push({
    id: 'sale:' + id,
    kind: 'sale',
    ref: 'INV-' + id,
    date: day,
    client: id,
    project: id,
    signature: id,
    gross: 115000,
    tax: 15000,
    description: name,
    payments: [{ date: day, amount: 45000 }],
  });
}
data.sources.push({
  id: 'purchase:1',
  ref: 'PUR-01',
  date: day,
  kind: 'purchase',
  signature: 'buy',
  description: 'مشتريات مشتركة',
  gross: 23000,
  tax: 3000,
});
let saved = 0;
try {
  const context = await browser.newContext({ viewport: { width: 390, height: 850 }, locale: 'ar-SA' });
  const page = await context.newPage();
  page.setDefaultTimeout(8000);
  const errors = [];
  page.on('pageerror', (err) => {
    console.log(err.message);
    errors.push(err.message);
  });
  await page.route('**/api/**', (route) => {
    const req = route.request(),
      { action, version, edit } = req.postDataJSON() || {};
    let json;
    if (req.url().endsWith('/session')) json = { authenticated: true, user: { email } };
    else if (req.url().endsWith('/profit')) {
      if (action === 'save') {
        assert.equal(version, data.version);
        const event = change(data, edit);
        data.state[event.table][event.id] = event.value;
        data.version = crypto.randomUUID();
        saved++;
      }
      json = data;
    } else
      json = {
        ok: true,
        data:
          action === 'getInitialData'
            ? {
                bootstrap: { user: { email }, company: {} },
                lookups: { clients: data.clients, projects: data.projects, suppliers: [] },
                dashboard: {
                  kpi: {},
                  cashflow: [],
                  projectStats: [],
                  topOverdue: [],
                  followQuotes: [],
                  upcomingContracts: [],
                },
              }
            : {},
      };
    return route.fulfill({ json });
  });
  const shot = async (name, w) => {
    await page.setViewportSize({ width: w, height: 980 });
    await page.screenshot({ path: path.join(output, engine + '-' + name + '.png'), animations: 'disabled' });
    const overflow = await page.evaluate(() =>
      [
        document.documentElement,
        ...document.querySelectorAll('.pf,.pf-body,.pf-content,.pf-filters,.pf-list article'),
      ]
        .filter((n) => n.scrollWidth > n.clientWidth + 3)
        .map((n) => [n.className, n.scrollWidth, n.clientWidth]),
    );
    assert.deepEqual(overflow, []);
  };
  const click = (k, id) =>
    page
      .locator('[data-pf="' + k + '"]' + (id === undefined ? '' : '[data-id="' + id + '"]'))
      .first()
      .click();
  const tab = (k) => click('tab', k);
  const field = (k) => page.locator('.pf-modal [name="' + k + '"]');
  const submit = async () => {
    await page.locator('.pf-modal [type=submit]').click();
    await page.locator('.pf-modal').waitFor({ state: 'detached' });
  };
  await page.goto(url);
  await page.locator('.oh-home').waitFor();
  await page.click('#menu');
  await page.click('#nav [data-nav=profit]');
  await page.locator('.pf-hero').waitFor();
  await shot('mobile', 390);
  await shot('small', 320);
  await shot('desktop', 1440);
  await tab('profiles');
  await click('edit', 'c:a');
  await field('minutes').fill('75');
  await submit();
  await tab('rates');
  await click('edit', '');
  await field('worker').fill('عامل تجريبي');
  await field('salary').fill('3200');
  await field('hours').fill('160');
  await submit();
  const worker = Object.keys(data.state.rates)[0];
  for (const [id, start] of [
    ['a', '08:00'],
    ['b', '10:00'],
  ]) {
    await tab('visits');
    await click('edit', '');
    await field('scope').selectOption('c:' + id);
    await field('label').fill('صيانة ' + id);
    await click('add');
    await field('rate').selectOption(worker);
    await field('start').fill(start);
    await field('minutes').fill('60');
    await field('travel').fill('20');
    await field('shared').fill('10');
    await field('approved').check();
    await shot('worker', 390);
    await submit();
  }
  await tab('links');
  await click('edit', 'purchase:1');
  await field('recover').selectOption('yes');
  await field('scope').selectOption('c:a');
  await click('add');
  await field('scope').last().selectOption('c:b');
  await field('gross').last().fill('3');
  await page.locator('.pf-modal [type=submit]').click();
  assert.match(await page.locator('.pf-modal [role=alert]').innerText(), /مجموع/);
  await click('equal');
  await shot('split', 390);
  await submit();
  assert.equal(saved, 5);
  await click('edit', 'sale:a');
  await click('spread');
  assert.equal(
    await field('visit').inputValue(),
    Object.values(data.state.visits).find((v) => v.scope === 'c:a').id,
  );
  await submit();
  await tab('report');
  assert.match(await page.locator('.pf-hero').innerText(), /1,740.00/);
  await click('mode', 'planned');
  assert.match(await page.locator('.pf-hero').innerText(), /400.00/);
  await click('mode', 'actual');
  await page.setViewportSize({ width: 1440, height: 980 });
  await page.selectOption('.pf-filters [name=group]', 'branch');
  await shot('results', 1440);
  const download = page.waitForEvent('download');
  await click('excel');
  const file = await download;
  await file.saveAs(path.join(output, engine + '.xlsx'));
  await click('print');
  await page.locator('.bc-print [data-print]:enabled').waitFor();
  const frame = page.frames().find((x) => x.parentFrame());
  const text = await frame.locator('#pages').innerText();
  assert.match(text, /1,740.00/);
  const spills = await frame.evaluate(
    () =>
      [...document.querySelectorAll('article,main,.row')].filter(
        (x) => x.scrollWidth > x.clientWidth + 2 || x.scrollHeight > x.clientHeight + 2,
      ).length,
  );
  assert.equal(spills, 0);
  if (engine === 'chromium') {
    const html = await frame.locator('html').evaluate((el) => '<!DOCTYPE html>' + el.outerHTML);
    const target = await context.newPage();
    await target.route(url + '/print-test', (r) => r.fulfill({ contentType: 'text/html', body: html }));
    await target.goto(url + '/print-test');
    await target.emulateMedia({ media: 'print' });
    await target.evaluate(() => document.fonts.ready);
    const pdf = await target.pdf({
      path: path.join(output, 'profit.pdf'),
      preferCSSPageSize: true,
      printBackground: true,
    });
    assert.equal((pdf.toString('latin1').match(/\/Type\s*\/Page\b/g) || []).length, 1);
    await target.close();
  }
  await shot('print', 1280);
  await page.click('.bc-print [data-close]');
  await tab('profiles');
  await click('edit', 'c:a');
  await field('pool').check();
  await submit();
  await tab('pool');
  for (const name of ['عامل الصيانة 1', 'عامل الصيانة 2']) {
    await click('poolRate', '');
    assert.equal(await field('hours').isVisible(), false);
    await field('worker').fill(name);
    await field('salary').fill('1500');
    await submit();
  }
  const pool = await page.locator('.pf-hero').innerText();
  assert.match(pool, /3,000.00/);
  assert.match(pool, /1,000.00/);
  assert.match(pool, /-2,130.00/);
  await shot('monthly-maintenance-mobile', 390);
  await shot('monthly-maintenance-small', 320);
  await shot('monthly-maintenance-desktop', 1440);
  assert.deepEqual(errors, []);
  console.log('PASS', engine, saved);
} finally {
  await browser.close();
  server.close();
}
