import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import { chromium, webkit } from 'playwright';
const root = path.resolve('integrations/smart-office'),
  output = path.resolve('preview/field');
await fs.mkdir(output, { recursive: true });
const types = {
  '.svg': 'image/svg+xml',
  '.html': 'text/html',
  '.js': 'text/javascript',
  '.mjs': 'application/javascript',
  '.wasm': 'application/wasm',
  '.css': 'text/css',
  '.ttf': 'font/ttf',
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
import crypto from 'node:crypto';
const engine = process.env.ENGINE || 'chromium';
const browser = await (engine === 'webkit'
  ? webkit.launch()
  : chromium.launch({
      executablePath: process.env.CHROME_EXECUTABLE || undefined,
      args: ['--no-sandbox', '--no-zygote', '--single-process'],
    }));
import { dispatch } from '../integrations/smart-office/lib/field-service.js';
import { fold } from '../integrations/smart-office/lib/field-store.js';
import { blank } from '../integrations/smart-office/assets/profit-model.js';
import { dayOf, atMinute } from '../integrations/smart-office/worker/shift.js';
process.env.BALQEES_API_SECRET = crypto.randomUUID();
process.env.BALQEES_ALLOWED_EMAIL = 'office@example.test';
const day = dayOf(Date.now() - 86400000),
  admin = { email: process.env.BALQEES_ALLOWED_EMAIL };
const events = [],
  errors = [];
let now = atMinute(day, 450),
  token = '',
  worker = false;
const state = blank();
state.rates.r = {
  id: 'r',
  name: 'موظف تجريبي',
  month: day.slice(0, 7),
  salary: 320000,
  extras: 0,
  capacity: 9600,
};
const office = {
  d: {
    state,
    targets: [
      {
        id: 'c:one',
        label: 'عقد تجريبي · فندق النخيل',
        client: 'a',
        branch: 'الشمال',
        active: true,
        service: 'maintenance',
        minutes: 60,
      },
    ],
    clients: [{ id: 'a', name: 'فندق النخيل' }],
  },
  headers: 'id timestamp user_email action entity entity_id summary payload_json'.split(' '),
};
try {
  const context = await browser.newContext({
    serviceWorkers: engine === 'webkit' ? 'block' : 'allow',
    viewport: { width: 1440, height: 990 },
    locale: 'ar-SA',
  });
  const page = await context.newPage();
  page.setDefaultTimeout(12000);
  page.on('pageerror', (err) => {
    errors.push(err.message);
    console.error(err.message);
  });
  page.on('dialog', (d) => d.accept());
  await page.clock.setFixedTime(now);
  const set = async (m) => {
    now = atMinute(day, m);
    await page.clock.setFixedTime(now);
  };
  await page.route('**/api/**', async (route) => {
    const req = route.request(),
      body = req.postDataJSON() || {},
      path = new URL(req.url()).pathname;
    let json;
    if (path === '/api/session')
      json = worker ? { authenticated: !!token, user: { role: 'worker' } } : { authenticated: true, user: admin };
    else if (path === '/api/config') json = {};
    else if (path === '/api/field') {
      const db = fold(events);
      db.commit = async (ev, at) => {
        events.push({ ...ev, id: crypto.randomUUID(), at });
      };
      db.readPhoto = async (p) => events[p.row - 1].photo;
      try {
        const result = await dispatch(
          db,
          { body, headers: { cookie: token } },
          worker ? null : admin,
          now,
          async () => office,
        );
        if (result.cookies) token = result.cookies[1].split(';')[0];
        json = result.data;
      } catch (err) {
        console.log('API', body.action, err.message);
        return route.fulfill({ status: err.status || 503, json: { error: err.message } });
      }
    } else
      json = {
        ok: true,
        data:
          body.action === 'getInitialData'
            ? {
                bootstrap: { user: admin, company: {} },
                lookups: { clients: [], projects: [], suppliers: [] },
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
    await page.setViewportSize({ width: w, height: 930 });
    await page.screenshot({ path: path.join(output, engine + '-' + name + '.png'), animations: 'disabled' });
    const spills = await page.evaluate(() =>
      [
        document.documentElement,
        ...document.querySelectorAll('.staff,.staff .pf-body,.staff .pf-content,#team,.staff article'),
      ]
        .filter((n) => n.scrollWidth > n.clientWidth + 3)
        .map((n) => [n.className, n.scrollWidth, n.clientWidth]),
    );
    assert.deepEqual(spills, []);
  };
  const go = async () => {
    worker = false;
    await page.setViewportSize({ width: 1420, height: 960 });
    await page.goto(url);
    await page.locator('.oh-home').waitFor();
    await page.click('#nav [data-nav=field]');
    await page.locator('#fieldView').waitFor();
  };
  const action = (k, id) =>
    page
      .locator('[data-act=' + k + ']' + (id ? '[data-id="' + id + '"]' : ''))
      .first()
      .click();
  const tab = (k) => action('tab', k);
  const fill = (k, v) => page.fill('dialog [name=' + k + ']', v);
  const submit = () => page.click('dialog [type=submit]');
  await go();
  await tab('workers');
  await action('account');
  await fill('name', 'موظف تجريبي');
  await fill('number', 'W001');
  await page.selectOption('dialog [name=rateName]', 'موظف تجريبي');
  await submit();
  const temp = await page.locator('dialog code').innerText();
  await action('close');
  await tab('tasks');
  await action('schedule');
  await page.selectOption('dialog [name=scope]', 'c:one');
  await page.check('[name=workers]');
  await shot('schedule', 390);
  await submit();
  await page.locator('[data-act=review]').waitFor();
  await shot('dashboard', 1440);
  worker = true;
  await page.goto(url + '/worker/');
  await page.locator('[name=number]').waitFor();
  await shot('login', 390);
  await page.fill('[name=number]', 'W001');
  await page.fill('[name=password]', temp);
  await page.click('form button');
  await page
    .locator('[name=confirm]')
    .waitFor()
    .catch(async (err) => {
      console.log('notice', await page.locator('#notice').textContent());
      throw err;
    });
  const fresh = crypto.randomUUID();
  await page.fill('[name=password]', fresh);
  await page.fill('[name=confirm]', fresh);
  await page.click('form button');
  await page.locator('[data-act=in]').waitFor();
  await shot('worker', 390);
  await shot('narrow', 320);
  await page.click('#lang');
  await page.getByText('Clock in', { exact: true }).waitFor();
  await page.click('#lang');
  await set(480);
  await action('in');
  await page.locator('[data-act=travel]').waitFor();
  await set(485);
  await action('travel');
  await page.locator('[data-act=resume]').waitFor();
  await set(500);
  await action('start');
  await page.locator('#note').waitFor();
  await page.setInputFiles('input[data-photo=before]', path.join(root, 'assets/app/office-180.png'));
  await page.waitForFunction(() =>
    document.querySelector('[data-photo=before]').parentNode.innerText.includes('1'),
  );
  await page.fill('#note', 'تم الري والعناية بالأشجار');
  await shot('ongoing', 390);
  await context.setOffline(true);
  await page.waitForFunction(() => !navigator.onLine);
  await set(560);
  await action('finish');
  await page.locator('[data-act=out]').waitFor();
  await set(570);
  await action('out');
  await page.getByText(/بانتظار المزامنة.*2/).waitFor();
  assert.equal(events.filter((e) => e.value.type === 'finish').length, 0);
  await shot('offline', 390);
  if (engine === 'chromium') {
    await page.evaluate(() => navigator.serviceWorker.ready);
    await page.reload();
    await page.getByText(/بانتظار المزامنة.*2/).waitFor();
  }
  await context.setOffline(false);
  await page.getByText('محفوظ في المكتب').waitFor();
  await action('sync');
  assert.equal(events.filter((e) => e.value.type === 'finish').length, 1);
  assert.equal(events.filter((e) => e.value.type === 'out').length, 1);
  await page.goto(url);
  await page.waitForURL('**/worker/');
  await page.locator('#hours').waitFor();
  await page.click('#lang');
  await page.getByText('Hours today').waitFor();
  await page.click('#lang');
  await go();
  await action('review');
  await page.locator('dialog img[src]').waitFor();
  await shot('approval', 390);
  await submit();
  await page.getByText(/منجزة.*معتمدة/).waitFor();
  assert.equal(events.filter((e) => e.profit).length, 1);
  await tab('reports');
  await page.selectOption('[name=report]', 'hotel');
  await action('print');
  await page.locator('.bc-print [data-print]:enabled').waitFor();
  const frame = page.frames().find((f) => f.parentFrame());
  const content = await frame.locator('#pages').innerText();
  assert.doesNotMatch(content, /320000|موظف تجريبي|أجر|التكلفة|راتب|W001/);
  assert.match(content, /العناية/);
  assert.equal(await frame.locator('figure img').count(), 1);
  await shot('print', 1160);
  if (engine === 'chromium') {
    const html = await frame.locator('html').evaluate((el) => '<!doctype html>' + el.outerHTML);
    const target = await context.newPage();
    await target.route(url + '/print-test', (r) => r.fulfill({ contentType: 'text/html', body: html }));
    await target.goto(url + '/print-test');
    assert.match(await target.locator('#pages').innerText(), /تقرير صيانة ميدانية/);
    await target.emulateMedia({ media: 'print' });
    await target.evaluate(() => document.fonts.ready);
    const pdf = await target.pdf({
      path: path.join(output, 'hotel.pdf'),
      preferCSSPageSize: true,
      printBackground: true,
    });
    assert.equal((pdf.toString('latin1').match(/\/Type\s*\/Page\b/g) || []).length, 2);
    await target.close();
  }
  await page.click('.bc-print [data-close]');
  for (const report of ['attendance', 'visits', 'tasks', 'hours']) {
    await page.selectOption('[name=report]', report);
    await action('print');
    await page.locator('.bc-print [data-print]:enabled').waitFor();
    await page.click('.bc-print [data-close]');
    const download = page.waitForEvent('download');
    await action('excel');
    await (await download).saveAs(path.join(output, engine + report + '.xlsx'));
  }
  await shot('reports', 390);
  assert.deepEqual(errors, []);
  console.log('PASS', engine, 'events', events.length);
} catch (err) {
  console.log(err.message);
  throw err;
} finally {
  await browser.close();
  server.close();
}
