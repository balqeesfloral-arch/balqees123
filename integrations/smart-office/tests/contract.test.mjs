import { contractDocument } from '../assets/contract-print.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync } from 'node:crypto';
import { newContract, normalizeContract, readContract, endDate } from '../assets/contract-model.js';
const base = {
  ...newContract({ name: 'المؤسسة', cr: '101' }),
  client_id: 'c1',
  client: { name: 'Sample Hotel' },
  project_id: 'p1',
  start_date: '2027-01-01',
  end_date: '2027-12-31',
  amount: '١٩٠٠٫٥٠',
  indoor: '٦٠',
  outdoor: 18,
  beds: '6',
  days: ['الأحد', 'الثلاثاء', 'الخميس'],
  status: 'ساري',
};
test('maintenance retains 12 articles, independent quantities, weekly days, monthly target and separate extras', () => {
  const d = normalizeContract({ ...base, extra: [{ title: '', body: 'مراجعة المواعيد' }] });
  assert.equal(d.official.length, 12);
  assert.equal(d.extra.length, 1);
  assert.equal(d.services.length, 5);
  assert.match(d.official[0].body, /الداخلية \(60\)/);
  assert.match(d.official[0].body, /الخارجية \(18\)/);
  assert.match(d.official[1].body, /ثلاثين يومًا/);
  assert.match(d.official[2].body, /ثلاثة أيام أسبوعيًا/);
  assert.match(d.official[2].body, /12 زيارة/);
  assert.match(d.official[3].body, /عشرة أيام/);
  assert.doesNotMatch(JSON.stringify(d.official), /فندق|Sample Hotel|مراجعة المواعيد/);
  assert.equal(d.value, 22806);
  assert.equal(d.representative, '');
  assert.deepEqual(readContract({ contract_details_json: JSON.stringify(d) }), d);
  assert.throws(() => readContract({ contract_details_json: 'broken' }));
});
test('flowers and garden-only contracts retain only their own scope', () => {
  const supply = {
    ...base,
    kind: 'flowers',
    unit: 'month',
    frequency: 4,
    days: [],
    vases: 7,
    scope: 'فازات مملوكة للعميل',
  };
  const flowers = normalizeContract(supply);
  assert.equal(flowers.target, '');
  assert.equal(flowers.indoor, '');
  assert.match(flowers.official[2].body, /4 زيارات شهريًا/);
  assert.doesNotMatch(JSON.stringify(flowers.official), /الصيانة|الأشجار|التقليم/);
  assert.throws(() => normalizeContract({ ...supply, scope: '' }));
  const garden = normalizeContract({
    ...base,
    indoor: '',
    outdoor: '',
    beds: '',
    area: '١٨٫٥',
    frequency: 2,
    target: '',
    days: [],
  });
  assert.equal(garden.services.length, 3);
  assert.equal(garden.area, 18.5);
  assert.doesNotMatch(garden.official[2].body, /12 زيارة/);
});
test('inclusive dates, fractional cycles and invalid inputs', () => {
  assert.equal(endDate('2026-12-01', 12), '2027-11-30');
  assert.equal(endDate('2028-01-31', 1), '2028-02-29');
  const custom = { ...base, months: 0, manual_total: '٥٠٠٠' };
  assert.equal(normalizeContract(custom).value, 5000);
  assert.equal(normalizeContract({ ...custom, billing_cycle: 'دفعة واحدة' }).value, 1900.5);
  for (const changes of [
    { months: 0 },
    { end_date: '2027-02-29' },
    { months: 2 },
    { frequency: 2 },
    { days: ['invalid'] },
    { indoor: -1 },
    { outdoor: 0.5 },
    { amount: '2e6' },
    { amount: '' },
    { extra: [{}] },
    { client_id: '' },
  ]) {
    assert.throws(() => normalizeContract({ ...base, ...changes }), { code: 'CONTRACT_INVALID' });
  }
});
test('authenticated contract storage, retry, conflict handling and legacy rows', async () => {
  const savedFetch = globalThis.fetch,
    keys = [
      'GOOGLE_SERVICE_ACCOUNT_JSON',
      'BALQEES_SPREADSHEET_ID',
      'BALQEES_ALLOWED_EMAIL',
      'BALQEES_API_SECRET',
    ],
    saved = Object.fromEntries(keys.map((k) => [k, process.env[k]]));
  const { privateKey } = generateKeyPairSync('rsa', {
    modulusLength: 2048,
    privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
    publicKeyEncoding: { type: 'spki', format: 'pem' },
  });
  Object.assign(process.env, {
    GOOGLE_SERVICE_ACCOUNT_JSON: JSON.stringify({ client_email: 'qa@example.test', private_key: privateKey }),
    BALQEES_SPREADSHEET_ID: 'contract-fixture',
    BALQEES_ALLOWED_EMAIL: 'office@example.test',
    BALQEES_API_SECRET: 'local-contract-fixture',
  });
  const headers =
    'id contract_no client_id client_name project_id project_name start_date end_date status file_id value billing_cycle notes renewal_alert_days responsible created_at updated_at version deleted_at'.split(
      ' ',
    );
  const legacy = [
    'old',
    'C-OLD',
    'c1',
    'Sample Hotel',
    '',
    '',
    '',
    '',
    'ساري',
    'kept-file',
    500,
    'شهري',
    '',
    '',
    '',
    '',
    '',
    1,
    '',
  ];
  const sheets = {
    العقود: [headers, [...legacy]],
    العملاء: [
      ['id', 'name', 'client_no'],
      ['c1', 'Sample Hotel', 'C1'],
    ],
    المشاريع: [
      ['id', 'name', 'client_id'],
      ['p1', 'Lobby', 'c1'],
    ],
    الإعدادات: [
      ['key', 'value'],
      ['company_name', 'بلقيس الورد'],
    ],
    'سجل العمليات': [['id', 'entity', 'payload_json']],
  };
  let appended = 0,
    headerWrites = 0,
    columns = headers.length,
    dimensionAdds = 0,
    driveCalls = 0;
  globalThis.fetch = async (url, opts = {}) => {
    const u = new URL(url);
    if (u.hostname === 'oauth2.googleapis.com')
      return Response.json({ access_token: 'fixture', expires_in: 3600 });
    if (u.hostname.includes('drive')) {
      driveCalls++;
      throw Error('Contracts never require Drive');
    }
    assert.equal(u.hostname, 'sheets.googleapis.com');
    if (u.searchParams.has('fields'))
      return Response.json({
        sheets: [{ properties: { sheetId: 4, title: 'العقود', gridProperties: { columnCount: columns } } }],
      });
    if (u.pathname.endsWith(':batchUpdate')) {
      const b = JSON.parse(opts.body);
      assert.equal(b.requests[0].appendDimension.sheetId, 4);
      columns += b.requests[0].appendDimension.length;
      dimensionAdds++;
      return Response.json({});
    }
    if (u.pathname.endsWith(':batchGet'))
      return Response.json({
        valueRanges: u.searchParams
          .getAll('ranges')
          .map((range) => ({ values: sheets[range.match(/^'(.*)'!/)[1]] || [] })),
      });
    const sheet = decodeURIComponent(u.pathname).split("'")[1];
    if (u.pathname.endsWith(':append')) {
      sheets[sheet].push(JSON.parse(opts.body).values[0]);
      if (sheet === 'العقود') appended++;
      return Response.json({});
    }
    if (opts.method === 'PUT') {
      const b = JSON.parse(opts.body),
        row = Number(b.range.match(/!A(\d+)/)[1]);
      sheets[sheet][row - 1] = b.values[0];
      if (sheet === 'العقود' && row === 1) headerWrites++;
      return Response.json({});
    }
    return Response.json({ values: sheets[sheet] || [] });
  };
  try {
    const { saveRecord, getContractData } = await import('../lib/balqees-db.js');
    const id = '50000000-0000-4000-8000-000000000001',
      p = { contract_request_id: id, contract_details: base };
    const save = (data) => saveRecord('office@example.test', 'contracts', data);
    await assert.rejects(save({ ...p, contract_details: { ...base, client_id: 'missing' } }));
    await assert.rejects(save({ ...p, contract_details: { ...base, project_id: 'missing' } }));
    const r = await save(p);
    assert.equal(r.record.id, id);
    assert.equal(headerWrites, 1);
    assert.equal(dimensionAdds, 1);
    assert.equal(driveCalls, 0);
    assert.equal((await save(p)).reconciled, true);
    assert.equal(appended, 1);
    const data = await getContractData(id);
    assert.equal(readContract(data.record).company.cr, data.company.cr);
    const change = {
      ...p,
      id,
      version: 1,
      contract_request_id: '60000000-0000-4000-8000-000000000002',
      contract_details: { ...base, representative: 'الممثل', treeWarranty: false },
    };
    assert.equal((await save(change)).record.version, 2);
    assert.equal((await save(change)).reconciled, true);
    const savedContract = readContract((await getContractData(id)).record);
    assert.equal(savedContract.treeWarranty, false);
    assert.equal(savedContract.official.length, 11);
    await assert.rejects(save({ ...change, contract_request_id: '70000000-0000-4000-8000-000000000003' }), {
      code: 'CONTRACT_CONFLICT',
    });
    await assert.rejects(save({ id, version: 2, notes: 'legacy update' }), { code: 'CONTRACT_CONFLICT' });
    await assert.rejects(save({ ...change, id: 'old' }), { code: 'CONTRACT_CONFLICT' });
    assert.deepEqual(sheets['العقود'][1], legacy);
    assert.equal(appended, 1);
    assert.equal(headerWrites, 1);
    const { default: handler } = await import('../api/balqees.js'),
      res = {
        code: 200,
        setHeader() {},
        status(c) {
          this.code = c;
          return this;
        },
        json(data) {
          this.data = data;
          return this;
        },
      };
    await handler({ method: 'POST', headers: {}, body: { action: 'getContractData', args: [id] } }, res);
    assert.equal(res.code, 401);
  } finally {
    globalThis.fetch = savedFetch;
    for (const k of keys) {
      if (saved[k] === undefined) delete process.env[k];
      else process.env[k] = saved[k];
    }
  }
});

test('printing uses the saved wording, escapes all customer input and omits internal fields', () => {
  const d = normalizeContract({
    ...base,
    notes: 'OFFICE_PRIVATE',
    responsible: 'STAFF_ONLY',
    signer: 'Company signer',
    representative: 'Customer signer',
    extra: [{ title: 'مادة خاصة', body: '<script>alert(1)</script>' }],
  });
  d.official[0].body = 'ARCHIVED CLAUSE';
  const record = { contract_details_json: JSON.stringify(d), contract_no: 'X-123', status: 'ساري' };
  const page = contractDocument(record, { logo: 'javascript:bad' });
  assert.match(page, /ARCHIVED CLAUSE/);
  assert.match(page, /&lt;script&gt;/);
  assert.match(page, /Company signer/);
  assert.match(page, /Customer signer/);
  assert.doesNotMatch(page, /STAFF_ONLY|OFFICE_PRIVATE|javascript:bad|<script>|مسودة/);
  assert.equal((page.match(/class="ink"/g) || []).length, 2);
  assert.equal((page.match(/class="clause"/g) || []).length, 12);
  assert.match(page, /@page\s*\{\s*size:\s*A4/);
  assert.throws(() => contractDocument({ ...record, status: 'ملغي' }));
  assert.throws(() => contractDocument({ ...record, contract_details_json: '' }));
});
test('unsaved changes cannot yield a final print and do not alter the persisted contract', () => {
  const d = normalizeContract(base);
  const record = { contract_details_json: JSON.stringify(d), contract_no: 'X-123', status: 'ساري' };
  const preview = contractDocument(record, { changes: { ...d, indoor: 122, amount: '' } });
  assert.match(preview, /مسودة/);
  assert.match(preview, /الداخلية \(122\)/);
  assert.match(contractDocument(record), /الداخلية \(60\)/);
  assert.doesNotMatch(contractDocument(record), /مسودة/);
  assert.throws(() => contractDocument(null, { changes: { ...base, client_id: '' } }));
});

test('omitting tree warranty removes automatic replacement and renumbers articles, including in print', () => {
  const d = normalizeContract({ ...base, treeWarranty: false, extra: [{ body: 'مراجعة المواعيد' }] });
  assert.equal(d.official.length, 11);
  assert.match(d.official[4].title, /المادة الخامسة: التزامات الطرف الأول/);
  assert.match(d.official.at(-1).title, /المادة الحادية عشرة: أحكام عامة/);
  assert.match(d.official[6].body, /استبدال الأشجار والنباتات التالفة.*عرض سعر مستقل وموافقة كتابية/);
  assert.match(d.official[7].body, /الأضرار المباشرة/);
  const row = { status: d.status, contract_no: 'T-1', contract_details_json: JSON.stringify(d) };
  const saved = readContract(row);
  for (const page of [contractDocument(row), contractDocument(row, { changes: saved })]) {
    assert.doesNotMatch(page, /ضمان|يضمن|تبديل ما يلزم|استبدال التالف المشمول/);
    assert.match(page, /مراجعة المواعيد/);
    assert.match(page, /استبدال الأشجار والنباتات التالفة/);
  }
  assert.deepEqual(normalizeContract({ ...saved, treeWarranty: true }).official, normalizeContract(base).official);
  assert.throws(() => normalizeContract({ ...base, treeWarranty: 'false' }));
  assert.throws(() =>
    readContract({ ...row, contract_details_json: JSON.stringify({ ...d, treeWarranty: true }) }),
  );
});
test('pre-option contracts retain their original warranty and flowers never use the maintenance setting', () => {
  const legacy = { ...base };
  delete legacy.treeWarranty;
  const saved = normalizeContract(legacy);
  const row = { status: saved.status, contract_no: 'T-2', contract_details_json: JSON.stringify(saved) };
  assert.equal(readContract(row).official.length, 12);
  assert.match(contractDocument(row), /ضمان الأشجار والنباتات/);
  assert.deepEqual(saved.official, normalizeContract(base).official);
  const flowers = { ...base, kind: 'flowers', vases: 3, scope: 'ورد طبيعي' };
  const document = normalizeContract({ ...flowers, treeWarranty: false });
  assert.deepEqual(document, normalizeContract(flowers));
  assert.equal(document.official.length, 12);
  assert.match(document.official[4].title, /جودة الزهور والاستبدال/);
});
