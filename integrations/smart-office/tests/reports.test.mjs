import test from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync } from 'node:crypto';
import { buildStatement, statementCsv, period } from '../assets/report-model.js';
import { workbook } from '../assets/report-xlsx.js';
import { reportSources, ledgerRows, clientMovements } from '../lib/report-rows.js';

test('ranges roll across years, align with the weekly ledger and include leap day', () => {
  assert.deepEqual(period('previous', '2026-01-01'), ['2025-12-01', '2025-12-31']);
  assert.deepEqual(period('previous', '2024-03-18'), ['2024-02-01', '2024-02-29']);
  assert.deepEqual(period('week', '2026-12-27'), ['2026-12-21', '2026-12-27']);
  assert.deepEqual(period('all', '2026-12-27'), ['', '2026-12-27']);
});
test('expense fields, Arabic search, gross limits, safe text and spreadsheet totals', async () => {
  const rows = ledgerRows(
    'expenses',
    [
      {
        expense_no: 'E-001',
        date: '2026-12-15',
        category: 'إيجار',
        supplier_name: 'مؤسسة الوردة',
        description: '=TEST',
        amount_before_vat: 12,
        vat_amount: 1.8,
        total: 13.8,
        attachment_file_id: 'secret',
        notes: 'private',
      },
      { date: '2026-12-15', category: 'نقل', total: 100 },
    ],
    {},
  );
  const report = { type: 'expenses', rows };
  const m = buildStatement(report, { category: 'إيجار', search: 'ورده ٠٠١', min: '١٣٫٨', max: '13.80' });
  assert.strictEqual(m.rows.length, 1);
  assert.deepEqual(
    m.metrics.map((x) => x[1]),
    [12, 1.8, 13.8],
  );
  assert.match(statementCsv(m), /"'=TEST"/);
  const file = await workbook(m).text();
  assert.match(file, /inlineStr/);
  assert.match(file, /<v>13.8<\/v>/);
  assert.doesNotMatch(file, /<f>|secret|private/);
  assert.throws(() => buildStatement(report, { min: '100', max: '50' }));
  assert.throws(() => buildStatement(report, { min: '10a' }));
});
test('personal movements are separated, combined view excludes personal entries unless requested', () => {
  assert.ok(!reportSources('all').includes('personal'));
  assert.ok(reportSources('all', true).includes('personal'));
  assert.throws(() => reportSources('settings'));
  const rows = ledgerRows(
    'personal',
    ['سحب شخصي من أموال المؤسسة', 'استرداد مبلغ لي', 'دفعت من مالي الخاص للمؤسسة', 'إيداع شخصي للمؤسسة'].map(
      (type, i) => ({ date: '2026-12-11', type, amount: 20 + i }),
    ),
    {},
  );
  assert.deepEqual(
    buildStatement({ type: 'personal', rows }).metrics.map((x) => x[1]),
    [20, 21, 22, 23],
  );
  const selected = buildStatement({ type: 'personal', rows }, { type: rows[2].type }, 'en');
  assert.equal(selected.rows.length, 1);
  assert.equal(selected.rows[0].amount, 22);
});
test('ambiguous unlinked movements cannot be attributed to two clients', () => {
  const clients = [
    { id: 'a', name: 'فندق' },
    { id: 'b', name: 'فندق' },
  ];
  assert.throws(() => clientMovements(clients, clients[0], [{ client_name: 'فندق' }], []));
});
test('read-only Sheets fixture checks carry-in, client identity, project, dates, soft deletes, and isolated ledgers', async () => {
  const original = globalThis.fetch;
  const old = { ...process.env };
  const { privateKey } = generateKeyPairSync('rsa', {
    modulusLength: 2048,
    privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
  });
  process.env.GOOGLE_SERVICE_ACCOUNT_JSON = JSON.stringify({
    client_email: 'qa@example.test',
    private_key: privateKey,
  });
  process.env.BALQEES_SPREADSHEET_ID = 'reports-fixture';
  const sheets = {
    العملاء: [
      ['id', 'name', 'client_no'],
      ['a', 'الزهور', 'A-01'],
    ],
    المستحقات: [
      ['client_id', 'invoice_date', 'invoice_total', 'invoice_no', 'project_id', 'deleted_at'],
      ['a', '2026-11-30', 70, '01', 'p'],
      ['a', '2026-12-01', 115.05, '02', 'p'],
      ['b', '2026-12-01', 500, '03', 'p'],
      ['a', '2026-12-01', 1234, '04', 'q'],
      ['a', '2026-12-01', 52, '05', 'p', 'x'],
    ],
    الحوالات: [
      ['party_id', 'party_type', 'direction', 'date', 'amount', 'project_id', 'transfer_no'],
      ['a', 'عميل', 'وارد', '2026-12-31', 100, 'p', 'T01'],
      ['a', 'مورد', 'وارد', '2026-12-30', 500, 'p'],
      ['a', 'عميل', 'صادر', '2026-12-30', 300, 'p'],
      ['a', 'عميل', 'وارد', '2027-01-01', 700, 'p'],
    ],
    'مصروفات العمل': [
      ['expense_no', 'date', 'project_id', 'total'],
      ['EX-01', '2026-12-01', 'p', 30],
      ['EX-02', '2026-12-31', 'p', 10],
      ['EX-03', '2027-01-01', 'p', 60],
    ],
  };
  let requested;
  globalThis.fetch = async (url) => {
    const u = new URL(url);
    if (u.hostname === 'oauth2.googleapis.com')
      return Response.json({ access_token: 'fixture', expires_in: 3600 });
    assert.equal(u.hostname, 'sheets.googleapis.com');
    assert.ok(u.pathname.endsWith(':batchGet'));
    requested = u.searchParams.getAll('ranges').map((r) => r.match(/^'(.*)'!/)[1]);
    return Response.json({ valueRanges: requested.map((k) => ({ values: sheets[k] || [] })) });
  };
  try {
    const { getReport } = await import('../lib/balqees-db.js');
    const filters = { studio: true, from: '2026-12-01', to: '2026-12-31', project: 'p' };
    const full = await getReport('client_statement', { ...filters, client: 'a' });
    assert.deepEqual(
      buildStatement(full).metrics.map((x) => x[1]),
      [70, 115.05, 100, 85.05],
    );
    assert.deepEqual(
      full.rows.map((r) => r.running_balance),
      [185.05, 85.05],
    );
    const partial = buildStatement(full, { type: 'سداد' });
    assert.equal(partial.partial, true);
    assert.equal(partial.rows.length, 1);
    assert.doesNotMatch(statementCsv(partial), /الرصيد|85.05/);
    const quiet = await getReport('client_statement', {
      ...filters,
      client: 'a',
      from: '2026-12-02',
      to: '2026-12-03',
    });
    assert.deepEqual(
      buildStatement(quiet).metrics.map((x) => x[1]),
      [185.05, 0, 0, 185.05],
    );
    const costs = await getReport('expenses', filters);
    assert.deepEqual(requested, ['مصروفات العمل']);
    assert.equal(costs.rows.length, 2);
    assert.equal(buildStatement(costs).metrics.at(-1)[1], 40);
    await assert.rejects(getReport('expenses', { ...filters, to: '2025-12-01' }));
  } finally {
    globalThis.fetch = original;
    for (const key of ['GOOGLE_SERVICE_ACCOUNT_JSON', 'BALQEES_SPREADSHEET_ID'])
      if (old[key] === undefined) delete process.env[key];
      else process.env[key] = old[key];
  }
});
