import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import { chromium } from 'playwright';
const root = path.resolve('integrations/smart-office'),
  output = path.resolve('preview/office-home');
await fs.mkdir(output, { recursive: true });
const types = {
  '.svg': 'image/svg+xml',
  '.html': 'text/html',
  '.js': 'text/javascript',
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
const dashboard = {
  kpi: {
    outstanding: 127850,
    overdue: 18600,
    overdueCount: 5,
    receiptsMonth: 42850,
    costsMonth: 19240,
    quoteFollowups: 3,
    contractsSoon: 2,
    unpostedCosts: 6,
  },
  cashflow: [21, 32, 27, 45, 33, 38, 31, 48, 35, 46, 39, 42.85].map((n, i) => ({
    month: '2026-' + String(i + 1).padStart(2, '0'),
    receipts: n * 1000,
    costs: [11, 16, 12, 24, 22, 14, 21, 24, 16, 18, 23, 19.24][i] * 1000,
  })),
  topOverdue: ['شركة الضيافة النموذجية', 'فندق الواحة التجريبي', 'عميل تجريبي'].map((client_name, i) => ({
    client_name,
    balance: 5700 - i * 700,
    due_date: '2026-12-0' + (i + 1),
  })),
  projectStats: ['تنسيق ورد الاستقبال', 'صيانة الحدائق', 'النباتات الداخلية'].map((name, i) => ({
    name,
    client_name: 'عميل تجريبي',
    profit: 4200 - i * 2300,
    billed: 8000,
    costs: 3800 + i * 2300,
  })),
  upcomingContracts: [],
  followQuotes: [],
};
const errors = [],
  calls = [];
let browser;
try {
  browser = await chromium.launch({
    headless: true,
    executablePath: process.env.CHROME_EXECUTABLE || undefined,
    args: ['--no-sandbox', '--no-zygote', '--single-process', '--disable-dev-shm-usage'],
  });
  const context = await browser.newContext({ viewport: { width: 1440, height: 1000 }, locale: 'ar-SA' });
  await context.addInitScript(() => {
    window.print = () => {};
  });
  await context.route('**/api/session', (r) =>
    r.fulfill({ json: { authenticated: true, user: { email: 'office@example.test' } } }),
  );
  await context.route('**/api/config', (r) => r.fulfill({ json: { googleClientId: '' } }));
  await context.route('**/api/balqees', async (route) => {
    const { action } = route.request().postDataJSON();
    calls.push(action);
    const responses = {
      getInitialData: {
        bootstrap: { user: { email: 'office@example.test' }, company: {} },
        lookups: { clients: [], projects: [], suppliers: [] },
        dashboard,
      },
      refreshDashboard: dashboard,
      getWeeklyReport: { rows: [], summary: {} },
      listEntity: [],
      getContractData: { company: { name: 'بلقيس', cr: '100' }, clients: [], projects: [] },
    };
    if (!(action in responses)) errors.push('Unexpected request: ' + action);
    await route.fulfill({ json: { ok: true, data: responses[action] ?? [] } });
  });
  const page = await context.newPage();
  await page.clock.setFixedTime(new Date('2026-12-26T10:00:00Z'));
  page.on('pageerror', (e) => {
    console.error(e);
    errors.push(e.message);
  });
  page.setDefaultTimeout(5500);
  await page.goto(url);
  const el = (q) => page.locator(q);
  const click = (q) => el(q).click();
  await el('.oh-home').waitFor();
  await el('#toast.show').waitFor({ state: 'hidden' });
  async function shot(name, width, height) {
    await page.setViewportSize({ width, height });
    await page.evaluate(() => document.fonts.ready);
    await page.screenshot({
      path: path.join(output, name + '.png'),
      animations: 'disabled',
      style: '#toast {visibility:hidden!important}',
    });
    const overflow = await page.evaluate(() =>
      [
        document.documentElement,
        ...document.querySelectorAll('.oh-home,.oh-summary,.oh-box,.top,.mobile-dock,#nav,.oh-quick'),
      ]
        .filter((n) => n.scrollWidth > n.clientWidth + 2)
        .map((n) => [n.className, n.scrollWidth, n.clientWidth]),
    );
    assert.deepEqual(overflow, [], name);
  }
  await shot('desktop', 1440, 980);
  await shot('laptop', 1120, 800);
  await click('.oh-fold');
  await shot('rail', 1200, 800);
  assert.equal(await page.evaluate(() => localStorage.getItem('balqees-executive-sidebar')), 'collapsed');
  await page.reload();
  await el('.oh-home').waitFor();
  assert.equal(await el('.oh-fold').getAttribute('aria-expanded'), 'false');
  await click('.oh-fold');
  await shot('tablet', 820, 1090);
  await shot('medium', 740, 990);
  await shot('phone', 390, 850);
  await shot('small', 320, 680);
  assert.equal(await el('#side').isVisible(), false);
  await click('#menu');
  await el('#side.open').waitFor();
  await page.evaluate(() =>
    Promise.all(
      document
        .getAnimations()
        .filter((a) => a.effect.getTiming().iterations !== Infinity)
        .map((a) => a.finished.catch(() => {})),
    ),
  );
  await shot('menu', 320, 710);
  await el('.oh-menu-search input').fill('عقود');
  assert.deepEqual(await el('#nav button:visible').evaluateAll(nodes=>nodes.map(n=>n.dataset.nav).sort()), ['contracts','profit']);
  await el('.oh-menu-search input').press('Escape');
  assert.equal(await el('#nav button:visible').count(), 21);
  await page.keyboard.press('Escape');
  await el('#side.open').waitFor({ state: 'hidden' });
  assert.equal(await el('#nav button').count(), 21);
  assert.equal(await el('#nav [data-nav=profit]').count(), 1);
  assert.equal(await el('#nav [data-nav=invoiceImport]').count(), 1);
  await click('[data-costs]');
  await el('.oh-cost-links').waitFor();
  await click('#modalClose');
  await click('#mobileAdd');
  await el('#modalBack.show').waitFor();
  await click('#modalClose');
  await click('.oh-quick [data-create=contracts]');
  await el('#bcEditor[open]').waitFor();
  await click('#bcEditor [data-do=close]');
  await click('.mobile-dock [data-nav=today]');
  await el('.mobile-dock [data-nav=today].active').waitFor();
  await click('.mobile-dock [data-nav=weekly]');
  await el('#weeklyOut .report-summary').waitFor();
  await click('.mobile-dock [data-nav=reports]');
  await el('#rType').waitFor();
  await click('.mobile-dock [data-nav=dashboard]');
  await click('.oh-reload');
  await el('.oh-reload:enabled').waitFor();
  await click('#officeGlobalSearch');
  await el('#officeSearchDialog[open]').waitFor();
  await page.keyboard.press('Escape');
  await page.setViewportSize({ width: 1350, height: 890 });
  await el('.oh-chart select').selectOption('6');
  assert.equal(await el('.oh-plot button').count(), 6);
  await click('.oh-plot button[data-period="0"]');
  assert.match(await el('.oh-detail').textContent(), /31,000/);
  await click('#nav [data-nav=contracts]');
  await el('.bc-office').waitFor();
  await click('#nav [data-nav=dashboard]');
  assert.equal(await el('.oh-quick button').count(), 8);
  assert.equal(await el('#nav button[aria-current=page]').count(), 1);
  assert.equal(
    await el('.oh-tools a').getAttribute('href'),
    'https://balqeesfloral.vercel.app/admin/quote-requests',
  );
  await page.evaluate(() => {
    window.APP.dashboard = { kpi: {}, cashflow: [], topOverdue: [], projectStats: [] };
    window.renderDashboard();
  });
  await shot('empty', 390, 850);
  await page.evaluate(() => {
    window.APP.dashboard.kpi = { outstanding: 123456789.95, receiptsMonth: 12345678.56, costsMonth: 12345678 };
    window.renderDashboard();
  });
  await shot('large-values', 320, 680);
  assert.deepEqual(errors, []);
  console.log('PASS', calls);
} finally {
  await browser?.close();
  server.close();
}
