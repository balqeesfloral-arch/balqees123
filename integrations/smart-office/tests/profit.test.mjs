import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { change, compute, summarize, split, monthlyMaintenance } from '../assets/profit-model.js';
import { profitLedger, projectFigures, tabs } from '../lib/profit-ledger.js';
import { rowsFromValues, buildReceivableAllocation, getInitialData, listEntity } from '../lib/balqees-db.js';
import { createSession } from '../lib/auth.js';
import api from '../api/profit.js';
const header = 'id timestamp user_email action entity entity_id summary payload_json'.split(' ');
const sheets = () => ({
  'سجل العمليات': [
    header,
    ['log', '', '', 'invoice_import', '', 'r', '', JSON.stringify({ net: 1000, vat: 150, branch: 'الشمال' })],
  ],
  العملاء: [
    ['id', 'name'],
    ['a', 'فندق الشمال'],
    ['b', 'فندق الجنوب'],
  ],
  المشاريع: [
    ['id', 'name', 'client_id'],
    ['pa', 'حديقة', 'a'],
    ['pb', 'مدخل', 'b'],
  ],
  العقود: [
    ['id', 'client_id', 'project_id', 'contract_no', 'billing_cycle', 'contract_details_json'],
    ...['a', 'b'].map((k) => [
      k,
      k,
      'p' + k,
      'C-' + k,
      'شهري',
      JSON.stringify({
        kind: 'maintenance',
        treeWarranty: k === 'a',
        vat: 'exclusive',
        amount: 1000,
        target: 10,
        unit: 'week',
        site: k === 'a' ? 'الشمال' : 'الجنوب',
      }),
    ]),
  ],
  المستحقات: [
    ['id', 'invoice_no', 'invoice_date', 'invoice_total', 'client_id', 'project_id'],
    ['r', 'INV-1', '2025-10-03', 1150, 'a', 'pa'],
  ],
  الحوالات: [
    ['invoice_no', 'direction', 'date', 'amount', 'party_type', 'party_id'],
    ['INV-1', 'وارد', '2025-11-01', 450, 'عميل', 'a'],
  ],
  المشتريات: [
    ['id', 'purchase_no', 'date', 'total', 'vat_amount', 'deleted_at'],
    ['p', 'PUR', '2025-10-01', 230, 30],
    ['removed', 'x', '2025-10-01', 500, 0, 'yes'],
  ],
  'مصروفات العمل': [
    ['id', 'expense_no', 'date', 'total', 'vat_amount', 'description', 'project_id'],
    ['sal', 'EXP', '2025-10-01', 3000, 0, 'راتب عامل', 'pa'],
  ],
});
const data = () => profitLedger(sheets(), rowsFromValues, buildReceivableAllocation);
function save(d, table, id, value) {
  d.state[table][id] = change(d, { table, id, value }).value;
}
const rate = { name: 'عامل ١', month: '2025-10', salary: 300000, extras: 20000, capacity: 160 * 60 };
const visit = (key, start) => ({
  scope: 'c:' + key,
  date: '2025-10-03',
  name: 'زيارة ' + key,
  service: 'maintenance',
  revenue: 10000,
  budget: 1000,
  transport: 500,
  replacement: 0,
  approved: true,
  team: [{ rate: 'w', start, minutes: 60, travel: 20, shared: 10, planned: 45, planTravel: 10, planShared: 5 }],
});
const part = (k, gross, category = 'materials') => ({
  scope: 'c:' + k,
  visit: '',
  service: 'maintenance',
  category,
  gross,
});
const link = (d, parts) => ({
  signature: d.sources.find((x) => x.id === 'purchase:p').signature,
  parts,
  payroll: false,
  recover: true,
  tax: 3000,
});
test('two hotels share one monthly wage, approved minutes include travel and shared time once', () => {
  const d = data();
  save(d, 'rates', 'w', rate);
  save(d, 'visits', 'a', visit('a', 480));
  assert.throws(() => save(d, 'visits', 'b', visit('b', 568)), /تداخل/);
  save(d, 'visits', 'b', visit('b', 570));
  assert.throws(() => save(d, 'rates', 'w', { ...rate, capacity: 179 }), /تجاوزت/);
  assert.throws(() => save(d, 'rates', 'w2', rate), /راتب/);
  const r = compute(d),
    summary = summarize(r.actual, 'all')[0],
    plan = summarize(r.planned, 'all')[0];
  assert.deepEqual([summary.labor, summary.minutes, summary.travel, summary.shared], [6000, 180, 1334, 666]);
  assert.equal(summary.direct, 23000);
  assert.equal(plan.labor, 4000);
  assert.equal(plan.profit, 13000);
  assert.equal(r.usage.w.actual, 180);
  assert.ok(r.issues.has('expense:sal'));
  assert.equal(summarize(r.actual, 'branch').filter((x) => x.labor === 3000).length, 2);
  save(d, 'visits', 'b', { ...visit('b', 570), approved: false });
  assert.equal(compute(d).usage.w.actual, 90);
});
test('a shared invoice balances gross precisely, nets recoverable VAT, enforces warranty and revisions', () => {
  const d = data(),
    edit = (parts) => save(d, 'links', 'purchase:p', link(d, parts));
  assert.throws(() => edit([part('a', 11500), part('b', 11499)]), /مجموع/);
  assert.throws(() => edit([part('b', 23000, 'warranty')]), /ضمان/);
  edit([part('a', 11500, 'warranty'), part('b', 11500, 'transport')]);
  const rows = projectFigures(d);
  assert.equal(rows[0].profit, 900);
  assert.equal(rows[1].profit, -100);
  const total = summarize(compute(d).actual, 'all')[0];
  assert.deepEqual(
    [total.gross, total.sales, total.direct, total.profit, total.margin, total.replacement, total.transport],
    [115000, 100000, 20000, 80000, 80, 10000, 10000],
  );
  d.state.links['purchase:p'].recover = false;
  assert.equal(summarize(compute(d).actual, 'all')[0].direct, 23000);
  d.sources.find((s) => s.kind === 'purchase').signature = 'new';
  assert.ok(compute(d).issues.has('purchase:p'));
  assert.deepEqual(split(100, [1, 1, 1]), [33, 34, 33]);
});
test('sales, receipts and visits use independent dates and reject cross-client allocation', () => {
  const d = data();
  const sale = d.sources[0];
  const base = { signature: sale.signature, recover: false, payroll: false, tax: 15000 };
  assert.throws(() => save(d, 'links', sale.id, { ...base, parts: [part('b', 115000, 'sale')] }), /العميل/);
  save(d, 'visits', 'delivery', { ...visit('a', 480), team: [] });
  save(d, 'links', sale.id, { ...base, parts: [{ ...part('a', 115000, 'sale'), visit: 'delivery' }] });
  const rows = compute(d).actual,
    months = summarize(rows, 'month');
  assert.equal(months.find((m) => m.id === '2025-10').cash, 0);
  assert.equal(months.find((m) => m.id === '2025-11').cash, 45000);
  assert.equal(months.find((m) => m.id === '2025-11').sales, 0);
  assert.equal(summarize(rows, 'visit').find((v) => v.id === 'delivery').sales, 100000);
  assert.throws(() => change(d, { table: 'visits', id: 'delivery', value: null }), /افصل/);
});
test('one append-only analysis event with session and version checks, same dashboard and project profit', async (t) => {
  const book = sheets(),
    unchanged = JSON.stringify(book['المشتريات']),
    user = 'qa@example.test',
    env = process.env;
  process.env = {
    ...env,
    BALQEES_API_SECRET: crypto.randomUUID(),
    BALQEES_ALLOWED_EMAIL: user,
    BALQEES_SPREADSHEET_ID: 'fixture',
    GOOGLE_SERVICE_ACCOUNT_JSON: JSON.stringify({
      client_email: user,
      private_key: crypto.generateKeyPairSync('rsa', {
        modulusLength: 2048,
        privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
      }).privateKey,
    }),
  };
  t.after(() => (process.env = env));
  let writes = 0;
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    const u = new URL(url);
    if (u.hostname === 'oauth2.googleapis.com') return Response.json({ access_token: 'mock', expires_in: 3600 });
    assert.equal(u.hostname, 'sheets.googleapis.com');
    if (u.pathname.endsWith(':batchGet'))
      return Response.json({
        valueRanges: u.searchParams.getAll('ranges').map((r) => ({ values: book[r.match(/^'(.*)'!/)[1]] || [] })),
      });
    if (!u.pathname.endsWith(':batchUpdate'))
      return Response.json({ sheets: tabs.map((title, sheetId) => ({ properties: { title, sheetId } })) });
    const { requests } = JSON.parse(options.body);
    assert.equal(requests.length, 2);
    assert.ok(requests[0].addNamedRange);
    const a = requests[1].appendCells;
    assert.equal(tabs[a.sheetId], 'سجل العمليات');
    writes++;
    book['سجل العمليات'].push(a.rows[0].values.map((x) => Object.values(x.userEnteredValue)[0]));
    return Response.json({});
  });
  const call = async (body, login = true) => {
    const res = {
      code: 200,
      setHeader() {},
      status(n) {
        this.code = n;
        return this;
      },
      json(data) {
        return { code: this.code, data };
      },
    };
    return api(
      {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          cookie: login ? 'balqees_session=' + createSession(user) : '',
        },
        body,
      },
      res,
    );
  };
  assert.equal((await call({ action: 'read' }, false)).code, 401);
  const { data: d } = await call({ action: 'read' });
  assert.equal(writes, 0);
  const body = {
    action: 'save',
    version: d.version,
    edit: { table: 'links', id: 'purchase:p', value: link(d, [part('a', 11500), part('b', 11500)]) },
  };
  assert.equal((await call(body)).code, 200);
  assert.equal((await call(body)).code, 409);
  assert.equal(writes, 1);
  assert.equal(JSON.stringify(book['المشتريات']), unchanged);
  const initial = await getInitialData(user),
    projects = await listEntity('projects');
  assert.equal(initial.dashboard.projectStats.find((r) => r.id === 'pa').profit, 900);
  assert.equal(projects.find((r) => r.id === 'pa').profit, 900);
  assert.equal(JSON.stringify(initial.dashboard).includes('payload_json'), false);
});
test('mixed services share one customer sale, halalas and collections are conserved across all splits', () => {
  const d = data(),
    s = d.sources[0];
  save(d, 'profiles', 'c:a', {
    service: 'mixed',
    cycle: 'شهري',
    branch: 'الشمال',
    warranty: true,
    minutes: 60,
    revenue: 100000,
    units: 4,
  });
  const parts = ['flowers', 'trees', 'landscape'].map((service, i) => ({
    ...part('a', [31000, 31000, 53000][i], 'sale'),
    service,
  }));
  s.payments = [
    { date: '2025-10-02', amount: 1 },
    { date: '2025-10-03', amount: 1 },
    { date: '2025-11-15', amount: 114998 },
  ];
  save(d, 'links', s.id, { signature: s.signature, recover: false, tax: s.tax, payroll: false, parts });
  const result = compute(d),
    sales = summarize(
      result.actual.filter((x) => x.source === s.id),
      'service',
    );
  assert.equal(sales.length, 3);
  assert.equal(
    sales.reduce((n, r) => n + r.sales, 0),
    100000,
  );
  for (const r of sales) assert.equal(r.cash, r.gross);
  assert.ok(result.actual.every((x) => !x.cash || x.cash > 0));
});
test('future worker portal identifiers are unique and a full month never exceeds payroll', () => {
  const d = data();
  save(d, 'rates', 'w', { ...rate, salary: 300001, capacity: 270 });
  for (let i = 0; i < 3; i++) {
    const v = { ...visit('a', 480 + i * 90), name: 'زيارة ' + i, externalId: 'qa-' + i };
    save(d, 'visits', 'v' + i, v);
  }
  assert.throws(() => save(d, 'visits', 'extra', { ...visit('b', 850), externalId: 'qa-1' }), /مسبقًا/);
  assert.equal(summarize(compute(d).actual, 'all')[0].labor, 320001);
  assert.throws(() => change(d, { table: 'rates', id: 'w', value: null }), /العامل/);
});


test('shared maintenance monthly profit deducts two wages once without visits or monthly hours', () => {
  const d = data();
  const profile = { service: 'maintenance', cycle: 'شهري', branch: 'الشمال', warranty: true,
    minutes: 0, units: 26, revenue: 1000000, pool: true };
  save(d, 'profiles', 'c:a', profile);
  // One explicitly distributed invoice for 10,000 net; the second hotel is independent.
  d.sources = [
    { id: 'sale:shared', signature: 'a', kind: 'sale', client: 'a', project: 'pa', date: '2025-10-03',
      gross: 1150000, tax: 150000, payments: [] },
    { id: 'sale:dedicated', signature: 'b', kind: 'sale', client: 'b', project: 'pb', date: '2025-10-03',
      gross: 460000, tax: 60000, payments: [] },
    { id: 'sale:unconfirmed', signature: 'c', kind: 'sale', client: 'a', project: 'pa', date: '2025-10-04',
      gross: 115000, tax: 15000, payments: [] },
  ];
  for (const [id, scope, gross, tax, signature] of [
    ['sale:shared', 'c:a', 1150000, 150000, 'a'], ['sale:dedicated', 'c:b', 460000, 60000, 'b']
  ]) save(d, 'links', id, { signature, tax, payroll: false, recover: false,
    parts: [{ scope, service: 'maintenance', visit: '', gross, category: 'sale' }] });
  for (const [id, name] of [['w', 'مد مد'], ['w2', 'عامل جديد']]) {
    save(d, 'rates', id, { name, month: '2025-10', salary: 150000, extras: 0, capacity: 0, pool: true });
  }
  save(d, 'rates', 'dedicated', { name: 'جويل', month: '2025-10', salary: 150000, extras: 0, capacity: 12480 });
  let m = monthlyMaintenance(d, '2025-10');
  assert.deepEqual([m.actual.sales, m.actual.labor, m.actual.profit, m.pending, m.expected], [1000000, 300000, 700000, 1, 1000000]);
  assert.equal(m.rates.length, 2);
  assert.equal(m.active.length, 1);
  assert.equal(monthlyMaintenance(d, '2025-11').actual.labor, 0);
  // Visits can be approved without capacity for a shared wage; do not deduct their wage again.
  save(d, 'visits', 'a', visit('a', 480));
  m = monthlyMaintenance(d, '2025-10');
  assert.equal(m.actual.profit, 700000);
  assert.equal(compute(d).actual.filter(x => x.rate === 'w').reduce((n,x) => n + (x.labor || 0),0), 150000);
  assert.throws(() => save(d, 'rates', 'duplicate', { name: 'مد مد', month: '2025-10', salary: 150000, extras: 0, capacity: 0, pool: true }), /راتب/);
  assert.throws(() => save(d, 'rates', 'noHours', { name: 'عامل آخر', month: '2025-10', salary: 150000, extras: 0, capacity: 0 }), /ساعات/);
});
