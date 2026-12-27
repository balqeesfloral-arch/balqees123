import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import { chromium } from 'playwright';
const root = path.resolve('integrations/smart-office'),
  output = path.resolve('preview/office-reports');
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
    const { action, args } = route.request().postDataJSON();
    calls.push(action);
    if (action === 'getReport') {
      const [type, filters] = args;
      assert.equal(filters.studio, true);
      const base = { type, filters, generatedAt: '2026-12-26T11:00:00' };
      const rows = Array.from({ length: 62 }, (_, i) => ({
        kind: type,
        date: '2026-12-14',
        ref: 'EX-' + (i + 1),
        description: i === 0 ? '=TEST' : i === 60 ? 'نص '.repeat(1100) : 'توريد مستلزمات المشروع',
        category: i % 2 ? 'صيانة' : 'معدات',
        project: 'حديقة المدخل',
        party: 'مورد تجريبي',
        source: 'حساب المؤسسة',
        method: 'نقدي',
        status: 'مرحّل',
        net: 100,
        vat: 15,
        amount: 115,
      }));
      let data = { ...base, rows };
      if (type === 'personal')
        data.rows = [
          {
            kind: type,
            type: 'سحب شخصي من أموال المؤسسة',
            ref: 'P-1',
            date: '2026-12-04',
            amount: 78.5,
            description: 'عملية شخصية',
          },
        ];
      if (type === 'client_statement')
        data = {
          ...base,
          client: { name: 'الضيافة التجريبية', client_no: 'C01' },
          statementNo: 'ST-001',
          summary: { openingBalance: 115, closingBalance: 60 },
          rows: [
            {
              date: '2026-12-01',
              type: 'مستحق',
              debit: 45,
              credit: 0,
              running_balance: 160,
              ref: 'INV-001',
              description: 'فاتورة مستحقة',
            },
            {
              date: '2026-12-02',
              type: 'سداد',
              debit: 0,
              credit: 100,
              running_balance: 60,
              ref: 'TR-21',
              description: 'حوالة واردة',
              payment_method: 'نقدي',
            },
          ],
        };
      if (filters.project === 'P') await new Promise((resolve) => setTimeout(resolve, 600));
      return route.fulfill({ json: { ok: true, data } });
    }
    const responses = {
      getInitialData: {
        bootstrap: {
          user: { email: 'office@example.test' },
          company: {
            company_name: 'مؤسسة بلقيس الورد للزهور والنباتات',
            vat_no: '1000000000',
            cr_no: '123456',
            phone1: '0500000000',
            email1: 'sample@example.test',
          },
        },
        lookups: {
          clients: [{ id: 'C', name: 'الضيافة التجريبية', client_no: 'C01' }],
          projects: [{ id: 'P', name: 'حديقة المدخل' }],
          suppliers: [],
        },
        dashboard,
      },
      refreshDashboard: dashboard,
      getWeeklyReport: { rows: [], summary: {} },
      listEntity: [],
      getContractData: {
        company: { name: 'بلقيس', cr: '100' },
        clients: [{ id: 'C', name: 'الضيافة التجريبية', client_no: 'C01' }],
        projects: [{ id: 'P', name: 'حديقة المدخل' }],
      },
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
        ...document.querySelectorAll('.br-panel,.br-studio,.br-line,.br-grid,.br-fields,#rType,.br-actions'),
      ]
        .filter((n) => n.scrollWidth > n.clientWidth + 2)
        .map((n) => [n.className, n.scrollWidth, n.clientWidth]),
    );
    assert.deepEqual(overflow, [], name);
  }
  await page.evaluate(() => window.navigate('reports'));
  await el('.br-studio').waitFor();
  await shot('initial', 1440, 900);
  await el('#rClient').selectOption('C');
  await el('#rPrint:enabled').waitFor();
  await shot('client', 1440, 1000);
  assert.match(await el('#reportOut').innerText(), /60\.00/);
  await el('#rParty').fill('TR-21');
  assert.doesNotMatch(await el('#reportOut').innerText(), /الختامي|INV-001/);
  assert.equal(await el('#brSeal').isVisible(), false);
  await el('#rParty').fill('');
  async function print(name) {
    await click('#rPrint');
    const box = el('dialog.bc-print');
    const frame = page.frameLocator('.bc-print iframe');
    try {
      await box.locator('[data-print]:enabled').waitFor();
    } catch (e) {
      console.log(await box.innerText());
      throw e;
    }
    const count = await frame.locator('article').count();
    assert.ok(count >= 1);
    assert.equal(await frame.locator('.folio').last().innerText(), count + ' / ' + count);
    assert.equal(await frame.locator('.ink').count(), 0);
    const html = await frame.locator('html').evaluate((n) => '<!DOCTYPE html>' + n.outerHTML);
    const target = await context.newPage();
    await target.route(url + '/print-test', (r) => r.fulfill({ contentType: 'text/html', body: html }));
    await target.goto(url + '/print-test');
    await target.emulateMedia({ media: 'print' });
    await target.evaluate(() => document.fonts.ready);
    assert.deepEqual(
      await target
        .locator('main,article')
        .evaluateAll((nodes) =>
          nodes
            .filter((n) => n.scrollHeight > n.clientHeight + 1 || n.scrollWidth > n.clientWidth + 1)
            .map((n) => [n.tagName, n.scrollHeight, n.clientHeight]),
        ),
      [],
    );
    const pdf = await target.pdf({
      path: path.join(output, name + '.pdf'),
      printBackground: true,
      preferCSSPageSize: true,
    });
    assert.equal((pdf.toString('latin1').match(/\/Type\s*\/Page\b/g) || []).length, count);
    console.log(name, count);
    if (name === 'expenses') {
      assert.ok(count > 2);
      assert.equal(
        await target
          .locator('.row:not(.head) .amount')
          .evaluateAll((ns) => ns.filter((n) => n.textContent === '115.00').length),
        62,
      );
    }
    await target.close();
    await click('dialog.bc-print [data-close]');
  }
  await print('client');
  await click('[data-mode=expenses]');
  await el('#rExcel:enabled').waitFor();
  await click('#brMore');
  await shot('expenses', 1440, 1080);
  await print('expenses');
  await click('#brNext');
  await el('[data-filter=category]').selectOption('معدات');
  assert.match(await el('#reportOut').innerText(), /3,565\.00/);
  for (const [id, ext] of [
    ['#rExcel', 'xlsx'],
    ['#rCsv', 'csv'],
  ]) {
    const file = page.waitForEvent('download');
    await click(id);
    await (await file).saveAs(path.join(output, 'filtered.' + ext));
  }
  await click('#runReport');
  await el('#rPrint:enabled').waitFor();
  assert.match(await el('#reportOut').innerText(), /3,565\.00/);
  await el('[data-filter=min]').fill('١١٦');
  assert.ok(await el('#rExcel').isDisabled());
  await click('#rClear');
  await el('#rLang').selectOption('en');
  assert.match(await el('#reportOut').innerText(), /Incl. VAT/);
  await el('#rLang').selectOption('ar');
  await el('#rFrom').fill('2027-01-01');
  assert.equal(await el('#rExcel').isVisible(), false);
  await click('#runReport');
  assert.match(await el('#reportOut').innerText(), /تاريخ/);
  await click('#rReset');
  await el('#rPrint:enabled').waitFor();
  await el('#rProject').selectOption('P');
  await click('#runReport');
  await click('[data-mode=personal]');
  await el('#rPrint:enabled').waitFor();
  await page.waitForTimeout(700);
  assert.match(await el('#reportOut').innerText(), /78\.50/);
  assert.doesNotMatch(await el('#reportOut').innerText(), /EX-1/);
  await page.evaluate(() => window.scrollTo(0, 0));
  await shot('personal', 390, 900);
  await click('#brMore');
  await shot('small', 320, 800);
  await print('personal');
  await click('[data-mode=client_statement]');
  await el('#rClient').selectOption('C');
  await el('#rPrint:enabled').waitFor();
  await shot('phone-client', 390, 950);
  assert.deepEqual(errors, []);
  console.log('PASS', calls);
} finally {
  await browser?.close();
  server.close();
}
