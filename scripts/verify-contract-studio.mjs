import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import { chromium } from 'playwright';
import { normalizeContract } from '../integrations/smart-office/assets/contract-model.js';
const root = path.resolve('integrations/smart-office'),
  output = path.resolve('preview/contract-studio');
await fs.mkdir(output, { recursive: true });
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.ttf': 'font/ttf' };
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
const company = {
  name: 'مؤسسة بلقيس الورد للزهور',
  cr: '4031235716',
  address: 'مكة المكرمة – العوالي – شارع إبراهيم الجفالي',
  phone: '0599076267 | 0583799559',
  email: 'balqessfloral@gmail.com , bestbalkissflowerfort@gmail.com',
};
const clients = [
  {
    id: 'c1',
    client_no: 'C-001',
    name: 'شركة الضيافة النموذجية',
    address: 'مكة المكرمة',
    phone: '0500000000',
    email: 'office@example.test',
  },
  { id: 'c2', name: 'عميل تجريبي' },
];
const projects = [{ id: 'p1', client_id: 'c1', name: 'تنسيق الاستقبال' }];
const rows = [
  { id: 'old', contract_no: 'C-OLD', client_name: 'عميل تجريبي', status: 'ساري', file_id: 'kept', version: 1 },
];
const dashboard = {
  kpi: {
    outstanding: 0,
    overdue: 0,
    overdueCount: 0,
    receiptsMonth: 0,
    costsMonth: 0,
    quoteFollowups: 0,
    contractsSoon: 0,
    unpostedCosts: 0,
  },
  cashflow: Array.from({ length: 12 }, () => ({ receipts: 0, costs: 0 })),
  topOverdue: [],
  projectStats: [],
  followQuotes: [],
  upcomingContracts: [],
};
const calls = [],
  errors = [];
let browser,
  appends = 0,
  lostResponse = true,
  failedRequest = null;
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
    const { action, args = [] } = route.request().postDataJSON();
    calls.push({ action, args });
    let data;
    if (action === 'getInitialData')
      data = {
        bootstrap: { version: '26.3.0', company, user: { email: 'office@example.test' } },
        lookups: { clients, projects, suppliers: [] },
        dashboard,
      };
    else if (action === 'getContractData')
      data = { record: rows.find((r) => r.id === args[0]) || null, company, clients, projects };
    else if (action === 'getQuotationData') data = { record: null, company, clients, projects };
    else if (action === 'listEntity') data = args[0] === 'contracts' ? rows : args[0] === 'clients' ? clients : [];
    else if (action === 'getLookups') data = { clients, projects, suppliers: [] };
    else if (action === 'refreshDashboard') data = dashboard;
    else if (action === 'getBootstrap') data = { company, user: { email: 'office@example.test' } };
    else if (action === 'saveRecord') {
      const [entity, p] = args;
      assert.equal(entity, 'contracts');
      if (p.contract_details.kind === 'flowers') {
        if (!failedRequest) {
          failedRequest = p.contract_request_id;
          return route.fulfill({ status: 503, json: { ok: false } });
        }
        assert.equal(p.contract_request_id, failedRequest);
      }
      const d = normalizeContract(p.contract_details);
      d.request_id = p.contract_request_id;
      const id = p.id || p.contract_request_id;
      let record = rows.find((r) => r.id === id);
      if (!record) {
        record = { id, version: 0, contract_no: 'BC-2026-EXAMPLE-' + (appends + 1) };
        rows.push(record);
        appends++;
      }
      Object.assign(record, {
        contract_details_json: JSON.stringify(d),
        client_name: d.client.name,
        status: d.status,
        start_date: d.start_date,
        end_date: d.end_date,
        value: d.value,
        version: record.version + 1,
      });
      data = { ok: true, record };
      if (lostResponse) {
        lostResponse = false;
        return route.fulfill({ status: 503, json: { ok: false, error: 'lost confirmation' } });
      }
    } else throw Error('Unexpected action ' + action);
    await route.fulfill({ json: { ok: true, data } });
  });
  const page = await context.newPage();
  page.on('pageerror', (e) => {
    errors.push(e.message);
    console.error(e.message);
  });
  page.on('dialog', (d) => d.accept());
  page.setDefaultTimeout(7000);
  await page.goto(url);
  await page.waitForFunction(() => !document.body.classList.contains('auth-pending') && window.APP?.company);
  await page.locator('#nav [data-nav=contracts]').click();
  const modal = page.locator('#bcEditor');
  const act = (key) =>
    page
      .locator('[data-do="' + key + '"]')
      .first()
      .click();
  const ctrl = (key) => modal.locator('[name="' + key + '"]');
  const shot = async (name, widths = [1440, 390, 320, 768]) => {
    for (const width of widths) {
      await page.setViewportSize({ width, height: width > 800 ? 1000 : 850 });
      await page.evaluate(() => document.fonts.ready);
      const overflow = await page.evaluate(() =>
        [
          document.documentElement,
          ...document.querySelectorAll(
            '.bc-editor[open],.bc-scroll,.bc-content,.bc-box,.bc-foot,.bc-office,.bc-paper,.bc-row,.bc-steps',
          ),
        ]
          .filter((e) => e.scrollWidth > e.clientWidth + 1)
          .map((e) => [e.className, e.scrollWidth, e.clientWidth]),
      );
      assert.deepEqual(overflow, [], name + ' ' + width + ' ' + JSON.stringify(overflow));
      await page.screenshot({ path: path.join(output, name + '-' + width + '.png') });
    }
    await page.setViewportSize({ width: 1440, height: 1000 });
  };
  const preview = async (name, draft, extraBody = '') => {
    const box = page.locator('dialog.bc-print');
    const frame = page.frameLocator('.bc-print iframe');
    await box.waitFor();
    try {
      await box.locator('[data-print]:enabled').waitFor();
    } catch (e) {
      console.log(await box.innerText());
      throw e;
    }
    const count = await frame.locator('.page').count();
    const text = await frame.locator('#pages').innerText();
    assert.equal(text.includes('مسودة'), draft);
    assert.equal(await frame.locator('.ink').count(), 2);
    assert.doesNotMatch(text, /PRIVATE-OFFICE/);
    assert.equal(await frame.locator('.folio').last().innerText(), count + ' / ' + count);
    assert.equal(await frame.locator('.page').last().locator('.ink').count(), 2);
    if (extraBody) {
      const body = (await frame.locator('.extra p').allTextContents()).join('');
      assert.equal(body, extraBody);
    }
    if (name === 'flowers' || name === 'long') {
      assert.doesNotMatch(text, /أعمال الصيانة|التقليم/);
      assert.match(text, /الفازات ملك للمؤسسة/);
    } else {
      assert.match(text, /الأشجار الداخلية/);
      assert.match(text, /24,000/);
      if (name === 'without-warranty') {
        assert.doesNotMatch(text, /ضمان|يضمن|تبديل ما يلزم|استبدال التالف المشمول/);
        assert.match(text, /المادة الخامسة: التزامات الطرف الأول/);
        assert.match(text, /استبدال الأشجار والنباتات التالفة/);
        assert.equal(await frame.locator('.clause:not(.extra)').count(), 11);
        assert.equal(await frame.locator('.extra').count(), 1);
      } else assert.match(text, /ضمان الأشجار والنباتات/);
    }
    const overflow = await frame
      .locator('main')
      .evaluateAll(
        (nodes) =>
          nodes.filter((n) => n.scrollHeight > n.clientHeight + 1 || n.scrollWidth > n.clientWidth + 1).length,
      );
    assert.equal(overflow, 0);
    if (name !== 'long') {
      await shot('print-' + name, [1440, 390, 320]);
      const html = await frame.locator('html').evaluate((el) => '<!DOCTYPE html>' + el.outerHTML);
      const target = await context.newPage();
      await target.route(url + '/print-test', (r) => r.fulfill({ contentType: 'text/html', body: html }));
      await target.goto(url + '/print-test');
      await target.emulateMedia({ media: 'print' });
      await target.evaluate(() => document.fonts.ready);
      const pdf = await target.pdf({
        path: path.join(output, name + '.pdf'),
        preferCSSPageSize: true,
        printBackground: true,
      });
      assert.equal((pdf.toString('latin1').match(/\/Type\s*\/Page\b/g) || []).length, count);
      await target.close();
    }
    await box.locator('iframe').evaluate((f) => {
      f.contentWindow.print = () => {
        f.dataset.printed = 'yes';
      };
    });
    await box.locator('[data-print]').click();
    assert.equal(await box.locator('iframe').getAttribute('data-printed'), 'yes');
    await box.locator('[data-close]').click();
    await box.waitFor({ state: 'detached' });
    console.log(name, count, 'pages');
  };
  await page.locator('.bc-office').waitFor();
  await shot('list');
  await act('create');
  await ctrl('client_id').selectOption('c1');
  await ctrl('project_id').selectOption('p1');
  await ctrl('representative').fill('عبدالله محمد');
  await ctrl('indoor').fill('٦٠');
  await ctrl('outdoor').fill('١٨');
  await ctrl('beds').fill('6');
  await modal.locator('.bc-scroll').evaluate((el) => (el.scrollTop = 0));
  await shot('parties');
  await act('next');
  await ctrl('start_date').fill('2027-01-01');
  assert.equal(await ctrl('end_date').inputValue(), '2027-12-31');
  await ctrl('amount').fill('٢٠٠٠');
  for (const day of ['الأحد', 'الثلاثاء', 'الخميس']) await modal.locator('input[value="' + day + '"]').check();
  await shot('schedule');
  await act('next');
  await act('add');
  await ctrl('extra.0.title').fill('التنسيق المسبق');
  await ctrl('extra.0.body').fill('تُحدد مواعيد الزيارات بالتنسيق مع مسؤول الموقع.');
  await shot('clauses', [1440, 390]);
  await act('next');
  await ctrl('signer').fill('مسؤول العقود');
  await ctrl('status').selectOption('ساري');
  assert.equal(await modal.locator('.bc-article').count(), 13);
  assert.equal(await modal.locator('.bc-sign-line').count(), 2);
  assert.match(await modal.locator('.bc-paper').innerText(), /الأشجار الداخلية \(60\)/);
  await ctrl('notes').fill('PRIVATE-OFFICE');
  await shot('review');
  await modal.locator('[data-do=print]').click();
  await preview('draft', true);
  assert.equal(appends, 0);
  await act('save');
  await modal.getByRole('alert').filter({ hasText: 'تم حفظ العقد' }).waitFor();
  assert.equal(appends, 1);
  assert.equal(rows[1].value, 24000);
  assert.equal(calls.filter((c) => c.action === 'saveRecord').length, 1);
  await act('close');
  await page.locator('.bc-row').filter({ hasText: 'BC-2026' }).locator('[data-do=print]').click();
  await preview('maintenance', false);
  await page.locator('.bc-row').filter({ hasText: 'BC-2026' }).getByText('تعديل').click();
  assert.equal(await ctrl('indoor').inputValue(), '60');
  await ctrl('outdoor').fill('28');
  const warranty = (choice) => modal.locator('input[name="treeWarranty"][value="' + choice + '"]');
  assert.equal(await warranty('yes').isChecked(), true);
  await warranty('no').check();
  await modal.locator('.bc-warranty').evaluate((el) => el.scrollIntoView({ block: 'center' }));
  await shot('without-warranty', [1440, 390, 320]);
  assert.match(await modal.locator('.bc-summary').textContent(), /11 مادة/);
  await act('step-2');
  assert.equal(await modal.locator('.bc-article').count(), 11);
  await act('step-3');
  assert.doesNotMatch(await modal.locator('.bc-paper').innerText(), /ضمان|يضمن|تبديل ما يلزم/);
  await act('save');
  await modal.getByRole('alert').filter({ hasText: 'تم حفظ العقد' }).waitFor();
  assert.equal(JSON.parse(rows[1].contract_details_json).outdoor, 28);
  assert.equal(JSON.parse(rows[1].contract_details_json).treeWarranty, false);
  await act('close');
  await page.locator('.bc-row').filter({ hasText: 'BC-2026' }).locator('[data-do=print]').click();
  await preview('without-warranty', false);
  await page.locator('.bc-row').filter({ hasText: 'BC-2026' }).getByText('تعديل').click();
  assert.equal(await warranty('no').isChecked(), true);
  await warranty('yes').check();
  await act('step-3');
  assert.match(await modal.locator('.bc-paper').innerText(), /ضمان الأشجار والنباتات/);
  await act('close');
  await act('create');
  assert.equal(await warranty('yes').isChecked(), true);
  await act('flowers');
  assert.equal(await modal.locator('[name=treeWarranty]').count(), 0);
  await ctrl('client_id').selectOption('c1');
  await ctrl('representative').fill('اسم مؤقت');
  await ctrl('client_id').selectOption('c2');
  assert.equal(await ctrl('representative').inputValue(), '');
  await ctrl('vases').fill('4');
  await ctrl('scope').fill('ورد طبيعي للاستقبال، الفازات ملك للمؤسسة.');
  await act('next');
  assert.equal(await ctrl('frequency').inputValue(), '4');
  assert.equal(await ctrl('unit').inputValue(), 'month');
  await ctrl('start_date').fill('2027-01-01');
  await ctrl('amount').fill('1500');
  await act('step-3');
  assert.doesNotMatch(await modal.locator('.bc-paper').innerText(), /الأشجار|الري والتقليم|أعمال الصيانة/);
  await act('save');
  await modal.getByRole('button', { name: 'إعادة محاولة الحفظ' }).waitFor();
  await act('save');
  await modal.getByRole('alert').filter({ hasText: 'تم حفظ العقد' }).waitFor();
  await modal.locator('[data-do=print]').click();
  await preview('flowers', true);
  await act('step-2');
  await act('add');
  const extraBody = ('موعد التوريد مع إدارة الموقع. '.repeat(112) + 'خاتمة').trim();
  await ctrl('extra.0.body').fill(extraBody);
  await act('step-3');
  await modal.locator('[data-do=print]').click();
  await preview('long', true, extraBody);
  await act('close');
  assert.equal(appends, 2);
  await shot('filled', [1440, 390]);
  await page.locator('.bc-row').filter({ hasText: 'C-OLD' }).getByText('تعديل').click();
  await page.locator('#recordForm [name=attachment]').waitFor();
  assert.equal(rows[0].file_id, 'kept');
  assert.deepEqual(errors, []);
  console.log(
    'PASS: subscription, mixed maintenance, Arabic numbers, custom terms, signed fields, schedule, legacy form, save recovery and edit, four viewports',
  );
} finally {
  await browser?.close();
  server.close();
}
