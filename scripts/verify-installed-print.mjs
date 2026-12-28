import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import { chromium, webkit } from 'playwright';
const root = path.resolve('integrations/smart-office'),
  output = path.resolve('preview/installed-print');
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

const engine = process.env.ENGINE || 'chromium';
const browser = await (engine === 'webkit'
  ? webkit.launch()
  : chromium.launch({
      executablePath: process.env.CHROME_EXECUTABLE || undefined,
      args: ['--no-sandbox', '--no-zygote', '--single-process'],
    }));
const errors = [];
try {
  const context = await browser.newContext({
    isMobile: true,
    hasTouch: true,
    viewport: { width: 390, height: 850 },
    locale: 'ar-SA',
  });
  await context.addInitScript(() => {
    Object.defineProperty(navigator, 'standalone', { value: true });
    Object.defineProperty(navigator, 'canShare', { value: ({ files }) => files[0]?.type === 'application/pdf' });
    Object.defineProperty(navigator, 'share', {
      value: async ({ files }) => {
        window.shared = files[0];
        if (window.cancelShare) throw new DOMException('Cancelled', 'AbortError');
      },
    });
    window.open = () => {
      throw Error('unexpected popup');
    };
    window.print = () => {
      throw Error('unexpected native print');
    };
  });
  const page = await context.newPage();
  page.on('pageerror', (err) => {
    errors.push(err.message);
    console.error(err.message);
  });
  page.on('console', (msg) => {
    if (['error', 'warning'].includes(msg.type())) console.log(msg.text().slice(0, 240));
  });
  page.setDefaultTimeout(12000);
  await page.route('**/api/**', (r) => {
    const action = r.request().postData() ? r.request().postDataJSON()?.action : null;
    if (['getLetterData', 'getQuotationData'].includes(action)) {
      const record =
        action === 'getLetterData'
          ? {
              letter_no: 'L-01',
              recipient: 'عميل تجريبي',
              subject: 'مراسلة تجريبية',
              notes: 'تم إعداد هذا المستند لأغراض اختبار الطباعة.',
            }
          : {
              quote_no: 'Q-01',
              client_name: 'عميل تجريبي',
              description: 'صيانة النباتات',
              subtotal: 2000,
              vat_rate: 15,
            };
      return r.fulfill({
        json: {
          ok: true,
          data: { record, clients: [], projects: [], company: { company_name: 'مؤسسة بلقيس الورد' } },
        },
      });
    }
    const response = r.request().url().endsWith('/session')
      ? { authenticated: true, user: { email: 'test@example.test' } }
      : {
          ok: true,
          data:
            action === 'getReport'
              ? {
                  type: 'expenses',
                  filters: { from: '2026-12-01', to: '2026-12-27' },
                  rows: Array.from({ length: 33 }, (_, i) => ({
                    kind: 'expenses',
                    date: '2026-12-19',
                    ref: 'EX-' + (i + 1),
                    description: 'مصاريف تجريبية للصيانة',
                    category: 'صيانة',
                    net: 100 + i,
                    vat: 15,
                    amount: 115 + i,
                  })),
                }
              : {
                  bootstrap: {
                    user: { email: 'test@example.test' },
                    company: { company_name: 'مؤسسة بلقيس الورد' },
                  },
                  lookups: { clients: [], projects: [] },
                  dashboard: {
                    kpi: {},
                    cashflow: [],
                    topOverdue: [],
                    projectStats: [],
                    followQuotes: [],
                    upcomingContracts: [],
                  },
                },
        };
    return r.fulfill({ json: response });
  });
  await page.goto(url);
  await page.locator('.oh-home').waitFor();
  assert.equal(await page.locator('meta[name=apple-mobile-web-app-title]').getAttribute('content'), 'مكتب بلقيس');
  await page.evaluate(() => {
    window.PDF_SIGNATURE = window.PDF_STAMP = '';
    window.navigate('reports');
  });
  await page.click('[data-mode=expenses]');
  await page.locator('#rPrint:enabled').waitFor();
  const send = async (name, button = 'dialog.bc-print [data-print]') => {
    await page.click(button);
    const panel = page.locator('#officeSharePrint');
    try {
      await panel.locator('[data-share]').waitFor({ timeout: 30000 });
    } catch (e) {
      console.log(await panel.innerText());
      throw e;
    }
    await panel.locator('[data-share]').click();
    await panel.waitFor({ state: 'detached' });
    await page.locator('dialog.bc-print').waitFor({ state: 'detached' });
    assert.equal(await page.locator('dialog[open]').count(), 0);
    assert.equal(await page.evaluate(() => window.APP.current), 'reports');
    const bytes = Buffer.from(
      await page.evaluate(async () => {
        const file = window.shared;
        window.shared = null;
        return new Promise((resolve) => {
          const r = new FileReader();
          r.onload = () => resolve(r.result.split(',')[1]);
          r.readAsDataURL(file);
        });
      }),
      'base64',
    );
    assert.equal(bytes.subarray(0, 5).toString(), '%PDF-');
    const count = (bytes.toString('latin1').match(/\/Type \/Page\b/g) || []).length;
    if (['expenses', 'contract'].includes(name)) assert.ok(count > 1);
    else assert.equal(count, 1);
    await fs.writeFile(path.join(output, engine + '-' + name + '.pdf'), bytes);
    console.log(engine, name, count, bytes.length);
  };
  await page.click('#rPrint');
  await send('expenses');
  await page.evaluate(() => {
    window.cancelShare = true;
    window.printReport(
      'الكشف الأسبوعي',
      [{ date: '2026-12-09', ref: 'W1', description: 'حركة تجريبية', type: 'مصروف', outflow: 110, inflow: 0 }],
      {},
    );
  });
  await send('weekly');
  await page.evaluate(() => window.printRecord('quotes', { id: 'q' }));
  await send('quote', '#qsPrintPreview');
  await page.evaluate(() => window.printRecord('letters', { id: 'l' }));
  await send('letter', '#lsPrintPreview');
  await page.evaluate(async () => {
    const { newContract, normalizeContract } = await import('/assets/contract-model.js');
    const { showContractPrint } = await import('/assets/contract-print.js');
    const d = normalizeContract({
      ...newContract({ name: 'المؤسسة', cr: '101' }),
      client_id: 'c1',
      client: { name: 'عميل تجريبي' },
      start_date: '2027-01-01',
      end_date: '2027-12-31',
      amount: 2000,
      indoor: 10,
      outdoor: 8,
      beds: 6,
      days: ['الأحد', 'الثلاثاء', 'الخميس'],
      status: 'ساري',
    });
    showContractPrint(
      { contract_no: 'BC-TEST', status: d.status, contract_details_json: JSON.stringify(d) },
      false,
    );
  });
  await send('contract');
  await page.evaluate(() =>
    window.printRecord('receivables', { client_name: 'عميل تجريبي', invoice_no: 'INV-10', invoice_total: 360 }),
  );
  await page.click('dialog.bc-print [data-print]');
  await page.click('#officeSharePrint [data-return]');
  await page.locator('dialog.bc-print').waitFor({ state: 'detached' });
  assert.equal(await page.evaluate(() => window.APP.current), 'reports');

  assert.equal(context.pages().length, 1);
  assert.deepEqual(errors, []);
  console.log('PASS', engine);
} finally {
  await browser.close();
  server.close();
}
