import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import { chromium, webkit } from 'playwright';
const root = path.resolve('integrations/smart-office'),
  output = path.resolve('preview/invoice-import');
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
const errors = [],
  calls = [],
  demo = 'test@example.test';
const clients = [
  { name: 'Rose Hotel North', id: 'a', client_no: 'C01', payment_terms_days: 10 },
  { name: 'Rose Hotel South', id: 'b', client_no: 'C02' },
  { name: 'فندق تجريبي النسيم', id: 'c', client_no: 'C03' },
];
const records = [
  {
    id: '001',
    client: 'c',
    no: 'OLD-1',
    total: 100,
    paid: 25,
    remaining: 75,
    date: '2026-09-11',
    fileId: '',
    branch: 'النسيم',
  },
];
const en =
  'Invoice Number: INV-555\nInvoice Date: 2026-12-01\nCustomer: Rose Hotel\nBranch: North\nSubtotal: 100\nVAT 15%: 15\nTotal including VAT: 115\nAmount Paid: 45\nRemaining: 70';
const ar =
  'رقم الفاتورة: ١٢٣\nتاريخ الإصدار: ٢٢/١٢/٢٠٢٦\nاسم العميل: فندق تجريبي\nالفرع: النسيم\nالمبلغ قبل الضريبة: ٢٠٠٠\nضريبة القيمة المضافة: ٣٠٠\nالإجمالي شامل الضريبة: ٢٣٠٠\nالمدفوع: ٠\nالمتبقي: ٢٣٠٠';
const hash = (b) => crypto.createHash('sha256').update(b).digest('hex');
let original;
try {
  const context = await browser.newContext({ viewport: { width: 1440, height: 1040 }, locale: 'ar-SA' });
  const page = await context.newPage();
  page.on('pageerror', (err) => {
    errors.push(err.message);
    console.error(err.message);
  });
  page.on('console', (msg) => {
    if (msg.type() === 'error') console.log(msg.text().slice(0, 160));
  });
  page.setDefaultTimeout(17000);
  const fixture = async (text, name) => {
    await page.setContent(
      '<html dir=ltr><body style="font:25px/1.7 sans-serif;margin:40px;width:650px;white-space:pre"><div dir="' +
        (text === ar ? 'rtl' : 'ltr') +
        '">' +
        text +
        (name.endsWith('png')
          ? '<img style="position:absolute;top:418px;left:55px" src="data:image/png;base64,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">'
          : '') +
        '</div></body></html>',
    );
    await page.evaluate(() => document.fonts.ready);
    if (name.endsWith('png'))
      return page.screenshot({ path: path.join(output, name), clip: { x: 0, y: 0, width: 750, height: 640 } });
    if (engine === 'chromium') return page.pdf({ path: path.join(output, name), format: 'A4' });
    return fs.readFile(path.join(output, name));
  };
  const pdf = await fixture(en, 'english.pdf'),
    arabic = await fixture(ar, 'arabic.pdf'),
    photo = await fixture(ar, 'scan.png');
  const metadata = { ownedByMe: true, owners: [{ emailAddress: demo }], permissions: [{ role: 'owner' }] };
  await page.route('**/api/**', (route) => {
    const req = route.request(),
      { action, fields } = req.postDataJSON() || {};
    let json;
    if (req.url().endsWith('/session')) json = { authenticated: true, user: { email: demo } };
    else if (req.url().endsWith('/config')) json = { googleClientId: 'fixture' };
    else if (req.url().endsWith('/invoices')) {
      calls.push(action);
      if (action === 'list') json = { clients, contracts: [], projects: [], records };
      if (action === 'review')
        json = { already: 0, delta: 45, candidates: [], snapshot: fields.bankRef ? 'ok' : null };
      if (action === 'approve') {
        assert.equal(fields.confirm, true);
        assert.equal(fields.confirmPayment, true);
        assert.equal(fields.hash, hash(pdf));
        assert.equal(fields.client, 'a');
        records.push({ ...fields, id: 'approved', imported: true });
        json = { id: 'approved' };
      }
    } else
      json = {
        ok: true,
        data:
          action === 'getInitialData'
            ? {
                bootstrap: { user: { email: demo }, company: {} },
                lookups: { clients, projects: [], suppliers: [] },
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
  await page.route('https://accounts.google.com/gsi/client', (r) =>
    r.fulfill({
      contentType: 'text/javascript',
      body: `window.google={accounts:{oauth2:{initTokenClient(o){return {requestAccessToken(){o.callback({access_token:'fixture',expires_in:3600})}}}}}}`,
    }),
  );
  await page.route('https://www.googleapis.com/**', async (route) => {
    const req = route.request(),
      u = new URL(req.url()),
      headers = {
        'Access-Control-Allow-Origin': url,
        'Access-Control-Allow-Methods': 'GET, POST, DELETE, OPTIONS',
        'Access-Control-Allow-Headers': 'authorization,content-type',
      };
    if (req.method() === 'OPTIONS') return route.fulfill({ headers, status: 204 });
    if (req.method() === 'DELETE') {
      calls.push('cleanup');
      return route.fulfill({ headers, status: 204 });
    }
    if (u.pathname.endsWith('/export')) return route.fulfill({ headers, body: ar });
    if (u.pathname.includes('/upload/')) {
      const docs = u.searchParams.has('ocrLanguage');
      if (engine === 'chromium')
        assert.equal(req.postDataBuffer().includes(Buffer.from('application/vnd.google-apps.document')), docs);
      calls.push(docs ? 'ocr' : 'original');
      if (!docs) {
        original = req.postDataBuffer() || engine;
        if (engine === 'chromium') assert.ok(original.includes(pdf));
      }
      return route.fulfill({ headers, json: { ...metadata, id: 'private-file-001', sha256Checksum: hash(pdf) } });
    }
    if (u.searchParams.get('alt') === 'media')
      return route.fulfill({ headers, contentType: 'application/pdf', body: pdf });
    if (u.pathname.endsWith('/about')) return route.fulfill({ headers, json: { user: { emailAddress: demo } } });
    return route.fulfill({
      headers,
      json: req.method() === 'POST' ? { ...metadata, id: 'folderId' } : { files: [] },
    });
  });
  await page.goto(url);
  await page.locator('.oh-home').waitFor();
  await page.setViewportSize({ width: 390, height: 844 });
  await page.click('#menu');
  await page.locator('#nav [data-nav=invoiceImport]').click();
  await page.locator('#biPick:enabled').waitFor();
  assert.equal(await page.locator('#biPhoto').getAttribute('capture'), 'environment');
  await page.setViewportSize({ width: 1440, height: 1040 });
  await page.locator('#biPick:enabled').waitFor();
  await page.click('#biConnect');
  await page.getByText('Drive متصل').waitFor();
  const upload = (name, mimeType, buffer) => ({ name, mimeType, buffer });
  await page.setInputFiles('#biFiles', [
    upload('english.pdf', 'application/pdf', pdf),
    upload('العربية.pdf', 'application/pdf', arabic),
    upload('صورة.png', 'image/png', photo),
    upload('duplicate.pdf', 'application/pdf', pdf),
  ]);
  await page.waitForFunction(() => document.querySelectorAll('#biQueue [data-open]:enabled').length === 4, null, {
    timeout: 60000,
  });
  console.log(engine, await page.locator('#biQueue').innerText(), calls);
  assert.equal(calls.filter((a) => a === 'ocr').length, 1);
  assert.ok(calls.includes('cleanup'));
  assert(!calls.includes('approve'));
  const shot = async (name, w) => {
    await page.setViewportSize({ width: w, height: 940 });
    await page.screenshot({ path: path.join(output, engine + name + '.png'), animations: 'disabled' });
    const overflow = await page.evaluate(() =>
      [document.documentElement, ...document.querySelectorAll('#biHome,.bi-box,.bi-modal,.bi-columns')]
        .filter((n) => n.scrollWidth > n.clientWidth + 2)
        .map((n) => [n.className, n.scrollWidth, n.clientWidth]),
    );
    assert.deepEqual(overflow, []);
  };
  await shot('desktop', 1440);
  const open = async (i) => {
    await page.locator('#biQueue [data-open]').nth(i).click();
    await page.locator('.bi-paper canvas').waitFor();
  };
  const field = (k) => page.locator('.bi-modal [name=' + k + ']');
  for (const i of [1, 2]) {
    await open(i);
    console.log('ar', await page.locator('.bi-modal form').evaluate((f) => Object.fromEntries(new FormData(f))));
    if (i === 2) assert.match(await page.locator('.bi-modal').innerText(), /Test Seller/);
    assert.equal(await field('no').inputValue(), '123');
    assert.equal(await field('date').inputValue(), '2026-12-22');
    assert.equal(await field('total').inputValue(), '2300.00');
    assert.equal(await field('client').inputValue(), 'c');
    await page.click('.bi-modal [data-close]');
  }
  await open(0);
  console.log('en', await page.locator('.bi-modal form').evaluate((f) => Object.fromEntries(new FormData(f))));
  assert.equal(await field('due').inputValue(), '2026-12-11');
  await shot('review', 1440);
  await shot('phone', 390);
  await shot('narrow', 320);
  await page.setViewportSize({ width: 1440, height: 940 });
  await page.click('[data-check]');
  await field('paymentDate').fill('2026-12-01');
  await field('method').selectOption('نقدي');
  await field('bankRef').fill('test-ref');
  await page.click('[data-check]');
  await page.check('[data-confirm]');
  await page.check('[data-pay]');
  assert(!calls.includes('original'));
  await page.click('.bi-modal [type=submit]');
  await page.locator('.bi-modal').waitFor({ state: 'detached' });
  assert.equal(calls.filter((a) => a === 'approve').length, 1);
  assert.ok(original);
  await page.fill('#biFilters [name=q]', 'INV-555');
  await page.selectOption('#biFilters [name=approval]', 'معتمدة');
  assert.match(await page.locator('#biStats').innerText(), /70.00/);
  await page.locator('#biStats').scrollIntoViewIfNeeded();
  await shot('archive', 390);
  await page.click('[data-record=approved]');
  await page.locator('.bi-paper canvas').waitFor();
  assert.equal(await page.locator('.bi-modal [download]').getAttribute('download'), 'Balqees-INV-555.pdf');
  await page.click('.bi-modal [data-close]');
  assert.deepEqual(errors, []);
  console.log('PASS', engine, calls);
} finally {
  await browser.close();
  server.close();
}
