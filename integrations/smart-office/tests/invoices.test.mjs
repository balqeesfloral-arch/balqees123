import test from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync } from 'node:crypto';
import { buildStatement, statementCsv } from '../assets/report-model.js';
import {
  dateISO,
  checkInvoice,
  matchClient,
  suggestDue,
  readQR,
  qrMismatch,
  extractInvoice,
} from '../assets/invoice-model.js';
import { loadLedger, plan, approve } from '../lib/invoice-service.js';
import { getReport, buildReceivableAllocation } from '../lib/balqees-db.js';
import endpoint from '../api/invoices.js';

const client = { id: 'a', name: 'فندق تجريبي النسيم', payment_terms_days: 10 };
const f = {
  client: 'a',
  project: 'p',
  branch: 'النسيم',
  no: 'INV-5',
  date: '2026-12-01',
  due: '2026-12-11',
  net: '100',
  vat: '15',
  total: '115',
  paid: '45',
  remaining: '70',
  hash: 'a'.repeat(64),
  fileId: 'private-file-0001',
  bankRef: 'receipt-1',
  method: 'نقدي',
  paymentDate: '2026-12-01',
};

test('explicit amounts, Arabic numerals, conflicting lines and invalid totals', () => {
  const a = extractInvoice(
    'رقم الفاتورة: ٥٥٦\nاسم العميل: فندق تجريبي\nضريبة القيمة المضافة: ١٥٠\nالمبلغ قبل الضريبة: ١٬٠٠٠٫٠٠\nالإجمالي شامل الضريبة: ١١٥٠',
  );
  assert.deepEqual(a.fields, {
    no: '556',
    customer: 'فندق تجريبي',
    vat: '150.00',
    net: '1000.00',
    total: '1150.00',
  });
  const b = extractInvoice('Invoice Number: 005\nVAT 15%: 15\nInvoice total: 115\nGrand total: 200');
  assert.deepEqual(b.fields, { no: '005', vat: '15.00', vatRate: 15 });
  assert.equal(b.warnings.length, 1);
  assert.equal(dateISO('2026-02-29'), '');
  assert.equal(dateISO('29/02/2024'), '2024-02-29');
  assert.deepEqual(checkInvoice(f), []);
  assert.equal(dateISO('03/05/2026'), '');
  assert.ok(checkInvoice({ ...f, vatRate: 5 }).length);
  assert.equal(extractInvoice('Invoice no: 1\nInvoice no: 2').ambiguousNumber, true);
  for (const d of [
    { vat: '14.99' },
    { paid: '' },
    { paid: '45.01' },
    { date: '2026-02-30' },
    { due: '2026-11-30' },
    { total: '0' },
    { net: '100.000' },
    { client: '' },
  ])
    assert.ok(checkInvoice({ ...f, ...d }).length);
});

test('no fuzzy branch selection or invented due dates', () => {
  const clients = [client, { name: 'فندق تجريبي النور', id: 'b' }];
  assert.equal(matchClient(clients, 'فندق تجريبي', ''), '');
  assert.equal(matchClient(clients, 'فندق تجريبي', 'النسيم'), 'a');
  assert.equal(matchClient(clients, 'فندق تجريبي', 'العزيزية'), '');
  assert.equal(suggestDue(f, client, []).date, '2026-12-11');
  const terms = { client_id: 'a', project_id: 'p', start_date: '2026-01-01', end_date: '2026-12-31', days: 30 };
  assert.equal(suggestDue(f, client, [terms]).date, '2026-12-31');
  assert.equal(suggestDue(f, client, [terms, { ...terms, days: 20 }]), null);
  assert.equal(suggestDue(f, clients[1], []), null);
});
test('compare Saudi QR fields without treating the seller as a customer', () => {
  const tags = ['مورد تجريبي', '310000000000003', '2026-12-01T09:00:00Z', '115.00', '15'];
  const qr = readQR(
    Buffer.concat(
      tags.map((s, i) => Buffer.concat([Buffer.from([i + 1, Buffer.byteLength(s)]), Buffer.from(s)])),
    ).toString('base64'),
  );
  assert.equal(qr.seller, tags[0]);
  assert.equal(qr.customer, undefined);
  assert.deepEqual(qrMismatch(f, qr, tags[1]), []);
  assert.equal(qrMismatch({ ...f, total: 116 }, qr, '111').length, 2);
  assert.equal(readQR('not an invoice'), null);
});
test('historical payments are counted once and do not move off another invoice', () => {
  const t = { party_id: 'a', party_type: 'عميل', direction: 'وارد', invoice_no: f.no, amount: 45, date: f.date };
  const ledger = {
    transfers: [t],
    recs: [],
    paid: {},
    publicData: { clients: [client], projects: [{ id: 'p', client_id: 'a' }], records: [] },
  };
  assert.equal(plan(ledger, f).review.already, 45);
  assert.equal(plan(ledger, f).transfer, null);
  assert.throws(() => plan(ledger, { ...f, paid: '0', remaining: '115' }), /المدفوع/);
  assert.equal(plan(ledger, { ...f, paid: '50', remaining: '65' }).transfer.amount, 5);
  assert.throws(() => plan(ledger, { ...f, project: 'other' }), /المشروع/);
  t.invoice_no = '';
  ledger.recs = [{ client_id: 'a', invoice_no: 'old', invoice_date: '2026-12-02', invoice_total: 50 }];
  ledger.paid = buildReceivableAllocation(ledger.recs, ledger.transfers);
  assert.throws(() => plan(ledger, f), /توزيع/);
});
test('session required before reading any sheet', async () => {
  const res = {
    setHeader() {},
    status(code) {
      this.code = code;
      return this;
    },
    json(x) {
      return x;
    },
  };
  await endpoint({ headers: {} }, res);
  assert.equal(res.code, 401);
});
test('atomic approval, private archive, linked receipt and real statement pipeline on fixture sheets', async (t) => {
  const owner = 'qa@example.test';
  const env = {
    GOOGLE_SERVICE_ACCOUNT_JSON: JSON.stringify({
      client_email: owner,
      private_key: generateKeyPairSync('rsa', {
        modulusLength: 2048,
        privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
      }).privateKey,
    }),
    BALQEES_SPREADSHEET_ID: 'fixture',
  };
  const old = process.env;
  process.env = { ...old, ...env };
  t.after(() => {
    process.env = old;
  });
  const sheets = {
    المستحقات: [
      [
        'id',
        'receivable_no',
        'invoice_no',
        'invoice_date',
        'client_id',
        'client_name',
        'project_id',
        'project_name',
        'invoice_total',
        'due_date',
        'payment_terms',
        'invoice_file_id',
        'notes',
        'created_at',
        'updated_at',
        'version',
        'deleted_at',
      ],
    ],
    الحوالات: [
      [
        'id',
        'transfer_no',
        'date',
        'direction',
        'party_type',
        'party_id',
        'party_name',
        'project_id',
        'project_name',
        'invoice_no',
        'amount',
        'payment_method',
        'bank_ref',
        'attachment_file_id',
        'notes',
        'created_at',
        'updated_at',
        'version',
        'deleted_at',
      ],
    ],
    الأرشيف: [
      [
        'id',
        'archive_no',
        'date',
        'document_type',
        'party_name',
        'reference_no',
        'project_id',
        'project_name',
        'file_id',
        'notes',
        'created_at',
        'updated_at',
        'version',
        'deleted_at',
      ],
    ],
    'سجل العمليات': [
      ['id', 'timestamp', 'user_email', 'action', 'entity', 'entity_id', 'summary', 'payload_json'],
    ],
  };
  Object.assign(sheets, {
    العملاء: [
      ['id', 'name', 'client_no', 'payment_terms_days'],
      ['a', client.name, 'C01', 10],
    ],
    المشاريع: [
      ['id', 'client_id', 'name'],
      ['p', 'a', 'P01'],
    ],
    العقود: [['id']],
  });
  const titles = Object.keys(sheets),
    reserved = new Set();
  let writes = 0,
    shared = true;
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    const u = new URL(url);
    if (u.hostname === 'oauth2.googleapis.com') return Response.json({ access_token: 'mock', expires_in: 3600 });
    if (u.hostname === 'www.googleapis.com')
      return Response.json({
        id: f.fileId,
        ownedByMe: true,
        owners: [{ emailAddress: owner }],
        permissions: shared ? [{ role: 'owner' }, { role: 'reader' }] : [{ role: 'owner' }],
        appProperties: { balqees: 'original' },
        size: 500,
        mimeType: 'application/pdf',
        sha256Checksum: f.hash,
      });
    assert.equal(u.hostname, 'sheets.googleapis.com');
    if (u.pathname.endsWith(':batchGet'))
      return Response.json({
        valueRanges: u.searchParams
          .getAll('ranges')
          .map((r) => ({ values: sheets[r.match(/^'(.*)'!/)[1]] || [] })),
      });
    if (u.pathname.endsWith(':batchUpdate')) {
      const { requests } = JSON.parse(options.body);
      const keys = requests.filter((r) => r.addNamedRange).map((r) => r.addNamedRange.namedRange.name);
      if (keys.some((k) => reserved.has(k)))
        return Response.json({ error: { message: 'duplicate' } }, { status: 400 });
      assert.equal(keys.length, 3);
      keys.forEach((k) => reserved.add(k));
      for (const { appendCells: a } of requests)
        if (a) sheets[titles[a.sheetId]].push(a.rows[0].values.map((v) => Object.values(v.userEnteredValue)[0]));
      writes++;
      return Response.json({});
    }
    return Response.json({ sheets: titles.map((title, sheetId) => ({ properties: { title, sheetId } })) });
  });
  const ledger = await loadLedger(),
    { review } = plan(ledger, f);
  assert.equal(plan(ledger, { ...f, bankRef: '' }, true).review.snapshot, undefined);
  for (const paid of [0, 115])
    assert.equal(plan(ledger, { ...f, paid, remaining: 115 - paid }).review.delta, paid);
  const fields = { ...f, snapshot: review.snapshot, confirm: true, confirmPayment: true };
  for (const d of [{ confirm: false }, { confirmPayment: false }, { net: 99, vat: 16 }, { snapshot: 'old' }])
    await assert.rejects(approve(ledger, { ...fields, ...d }, owner, 'mock'), /راجع الدفعات/);
  await assert.rejects(approve(ledger, fields, owner, 'mock'), /خاصًا/);
  assert.equal(writes, 0);
  shared = false;
  await approve(ledger, fields, owner, 'mock');
  await assert.rejects(approve(ledger, fields, owner, 'mock'));
  assert.equal(writes, 1);
  for (const tab of titles.slice(0, 4)) assert.equal(sheets[tab].length, 2);
  const audit = sheets['سجل العمليات'].pop();
  const legacy = await loadLedger(true);
  assert.throws(() => plan(legacy, { ...f, no: 'INV-6' }), /الملف/);
  sheets['سجل العمليات'].push(audit);
  const updated = await loadLedger(),
    r = updated.publicData.records[0];
  assert.equal(r.paid, 45);
  assert.equal(r.remaining, 70);
  assert.equal(r.branch, f.branch);
  assert.equal(r.fileId, f.fileId);
  assert.throws(() => plan(updated, { ...f, no: 'inv-٥', hash: 'b'.repeat(64) }), /رقم الفاتورة/);
  assert.throws(() => plan(updated, { ...f, no: 'INV-6' }), /الملف/);
  assert.throws(() => plan(updated, { ...f, no: 'INV-6', hash: 'b'.repeat(64) }), /مرجع/);
  const report = await getReport('client_statement', {
    studio: true,
    client: 'a',
    project: 'p',
    from: '2026-12-01',
    to: '2026-12-31',
  });
  const statement = buildStatement(report);
  assert.deepEqual(
    statement.metrics.map((x) => x[1]),
    [0, 115, 45, 70],
  );
  assert.equal(report.rows.length, 2);
  assert.equal(report.rows.at(-1).running_balance, 70);
  assert.match(statementCsv(statement), /70/);
});
