import { normalizeSearch, buildCsv } from './office-tools.js';

export const modes = {
  client_statement: ['كشف حساب عميل', 'Client statement', 'clients'],
  expenses: ['مصاريف العمل', 'Business expenses', 'expenses'],
  personal: ['المصاريف الشخصية', 'Personal transactions', 'personal'],
  purchases: ['المشتريات', 'Purchases', 'purchases'],
  receivables: ['المستحقات', 'Invoices', 'receivables'],
  transfers: ['الحوالات', 'Transfers', 'transfers'],
  all: ['الكشف الشامل', 'Combined statement', 'reports'],
};
export const labels = {
  date: ['التاريخ', 'Date'],
  ref: ['المرجع', 'Reference'],
  project: ['المشروع', 'Project'],
  party: ['الجهة', 'Party'],
  type: ['نوع الحركة', 'Entry type'],
  category: ['التصنيف', 'Category'],
  method: ['طريقة الدفع', 'Method'],
  source: ['مصدر الدفع', 'Paid from'],
  status: ['الحالة', 'Status'],
  net: ['قبل الضريبة', 'Excl. VAT'],
  vat: ['الضريبة', 'VAT'],
  amount: ['المبلغ', 'Amount'],
  debit: ['مدين', 'Debit'],
  credit: ['دائن', 'Credit'],
  running_balance: ['الرصيد', 'Balance'],
  due: ['الاستحقاق', 'Due date'],
  description: ['البيان', 'Details'],
  invoice: ['الفاتورة', 'Invoice'],
  kind: ['القسم', 'Ledger'],
  search: ['البحث', 'Search'],
  min: ['أقل مبلغ', 'Minimum'],
  max: ['أعلى مبلغ', 'Maximum'],
  client: ['العميل', 'Client'],
};
export const facets = {
  client_statement: ['type', 'method'],
  expenses: ['category', 'party', 'source', 'method', 'status'],
  personal: ['type'],
  purchases: ['category', 'party', 'source', 'method', 'status'],
  receivables: ['party'],
  transfers: ['type', 'party', 'method'],
  all: ['kind', 'party', 'category', 'method'],
};
const english = {
  وارد: 'Incoming',
  صادر: 'Outgoing',
  مستحق: 'Invoice',
  سداد: 'Payment',
  'فاتورة مستحقة': 'Invoice',
  'حوالة واردة': 'Incoming transfer',
  'سحب شخصي من أموال المؤسسة': 'Personal withdrawal',
  'استرداد مبلغ لي': 'Reimbursement',
  'إيداع شخصي للمؤسسة': 'Personal deposit',
  'دفعت من مالي الخاص للمؤسسة': 'Paid on behalf of business',
  'تحويل بنكي': 'Bank transfer',
  بطاقة: 'Card',
  نقدي: 'Cash',
  شيك: 'Cheque',
  آجل: 'Deferred',
  أخرى: 'Other',
};
export function translated(key, value, lang) {
  if (key === 'kind') return modes[value]?.[lang] || value;
  if (lang && ['type', 'method', 'description'].includes(key) && Object.hasOwn(english, value))
    return english[value];
  return value;
}
export function period(key, today) {
  const end = new Date(today + 'T00:00Z'),
    start = new Date(end);
  if (key === 'all') return ['', today];
  if (key === 'week') start.setUTCDate(end.getUTCDate() - ((end.getUTCDay() + 6) % 7));
  if (key === 'month') start.setUTCDate(1);
  if (key === 'previous') {
    start.setUTCDate(1);
    start.setUTCMonth(start.getUTCMonth() - 1);
    end.setUTCDate(0);
  }
  if (key === 'year') start.setUTCMonth(0, 1);
  return [start, end].map((d) => d.toISOString().slice(0, 10));
}
export function amountInput(value) {
  const text = normalizeSearch(value).replace('٫', '.');
  if (!text) return '';
  if (!/^\d+(?:\.\d{0,2})?$/.test(text) || !Number.isSafeInteger(Math.round(Number(text) * 100)))
    throw Error('أدخل مبلغًا صحيحًا بحد أقصى منزلتين عشريتين.');
  return Number(text);
}
const cents = (n) => Math.round((Number(n || 0) + Number.EPSILON) * 100);
const format = new Intl.NumberFormat('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
export const display = (value) => (typeof value === 'number' ? format.format(value) : String(value || '—'));

export function buildStatement(data, input = {}, language = 'ar', context = {}) {
  const { type, filters = {}, client, summary = {} } = data;
  const lang = language === 'en' ? 1 : 0,
    t = (ar, en) => (lang ? en : ar);
  const account = type === 'client_statement',
    cost = ['expenses', 'purchases'].includes(type);
  const min = amountInput(input.min),
    max = amountInput(input.max);
  if (min !== '' && max !== '' && min > max) throw Error('أقل مبلغ يتجاوز أعلى مبلغ.');
  const tokens = normalizeSearch(input.search).split(' ').filter(Boolean);
  const exact = facets[type].filter((k) => input[k]);
  const partial = account && !!(tokens.length || exact.length || min !== '' || max !== '');
  const records = data.rows.filter((r) => {
    if (exact.some((k) => String(account && k === 'method' ? r.payment_method : r[k]) !== input[k])) return false;
    const amount = cents(account ? r.debit || r.credit : r.amount);
    if ((min !== '' && amount < cents(min)) || (max !== '' && amount > cents(max))) return false;
    if (!tokens.length) return true;
    const text = normalizeSearch(
      [
        r.ref,
        r.receivable_no,
        r.invoice_no,
        r.invoice,
        r.party,
        r.project,
        r.category,
        r.description,
        r.type,
        r.status,
        r.method,
        r.payment_method,
        r.source,
        r.date,
        modes[r.kind]?.[0],
      ].join(' '),
    );
    return tokens.every((token) => text.includes(token));
  });
  const metrics = [];
  const sum = (key, match = () => true) => records.reduce((s, r) => s + (match(r) ? cents(r[key]) : 0), 0) / 100;
  const metric = (ar, en, value) => metrics.push([t(ar, en), value]);
  let keys;
  if (account) {
    if (!partial) metric('الرصيد الافتتاحي', 'Opening balance', summary.openingBalance);
    metric('المستحقات', 'Invoiced', sum('debit'));
    metric('المدفوعات', 'Payments', sum('credit'));
    if (!partial) metric('الرصيد الختامي', 'Closing balance', summary.closingBalance);
    keys = ['date', 'ref', 'description', 'debit', 'credit', ...(partial ? [] : ['running_balance'])];
  } else if (cost) {
    keys = ['date', 'ref', 'description', 'net', 'vat', 'amount'];
    metric(...labels.net, sum('net'));
    metric(...labels.vat, sum('vat'));
    metric('شامل الضريبة', 'Incl. VAT', sum('amount'));
  } else if (type === 'personal') {
    keys = ['date', 'ref', 'type', 'description', 'amount'];
    for (const [kind, ar, en] of [
      ['سحب شخصي من أموال المؤسسة', 'سحوبات شخصية', 'Withdrawals'],
      ['استرداد مبلغ لي', 'مبالغ مستردة', 'Reimbursements'],
      ['دفعت من مالي الخاص للمؤسسة', 'دفعت للمؤسسة', 'Paid on behalf'],
      ['إيداع شخصي للمؤسسة', 'إيداعات شخصية', 'Deposits'],
    ]) {
      metric(
        ar,
        en,
        sum('amount', (r) => r.type === kind),
      );
    }
  } else if (type === 'receivables') {
    keys = ['date', 'ref', 'description', 'due', 'amount'];
    metric('قيمة الفواتير', 'Invoice value', sum('amount'));
  } else {
    keys = ['date', 'ref', type === 'all' ? 'kind' : 'type', 'description', 'amount'];
    if (type === 'all')
      for (const kind of ['receivables', 'expenses', 'purchases'])
        metric(
          ...modes[kind],
          sum('amount', (r) => r.kind === kind),
        );
    metric(
      'حوالات واردة',
      'Incoming',
      sum('amount', (r) => r.kind === 'transfers' && r.type === 'وارد'),
    );
    metric(
      'حوالات صادرة',
      'Outgoing',
      sum('amount', (r) => r.kind === 'transfers' && r.type === 'صادر'),
    );
    if (type === 'all' && filters.includePersonal)
      metric('حركات شخصية', 'Personal entries', String(records.filter((r) => r.kind === 'personal').length));
  }
  const fields = {
    client_statement: [
      'date',
      'ref',
      'type',
      'invoice',
      'description',
      'project',
      'due',
      'method',
      'debit',
      'credit',
      ...(partial ? [] : ['running_balance']),
    ],
    personal: ['date', 'ref', 'type', 'description', 'project', 'amount'],
    transfers: ['date', 'ref', 'type', 'party', 'invoice', 'description', 'project', 'method', 'amount'],
    receivables: ['date', 'ref', 'party', 'description', 'project', 'due', 'amount'],
    all: [
      'date',
      'ref',
      'kind',
      'type',
      'party',
      'invoice',
      'category',
      'description',
      'project',
      'source',
      'method',
      'status',
      'amount',
    ],
  }[type] || [
    'date',
    'ref',
    'party',
    'category',
    'description',
    'project',
    'source',
    'method',
    'status',
    'net',
    'vat',
    'amount',
  ];
  const titleFor = (k) =>
    k === 'status' && type === 'purchases' ? t('نوع المستند', 'Document') : labels[k][lang];
  const column = (k) => [k, titleFor(k)];
  const details = [
    context.project,
    type === 'all'
      ? filters.includePersonal
        ? t('يشمل الحساب الشخصي', 'Includes personal entries')
        : t('دون الحساب الشخصي', 'Excludes personal entries')
      : '',
    ...['search', 'min', 'max', ...exact]
      .filter((k) => String(input[k] ?? '').trim())
      .map((k) => titleFor(k) + ' · ' + translated(k, input[k], lang)),
  ]
    .filter(Boolean)
    .join('   |   ');
  const rows = records.map((r) => {
    const row = {};
    for (const key of fields) {
      let v = r[key];
      if (account) {
        if (key === 'method') v = r.payment_method;
        if (key === 'due') v = r.due_date;
        if (key === 'invoice') v = r.invoice_no;
      }
      row[key] = ['net', 'vat', 'amount', 'debit', 'credit', 'running_balance'].includes(key)
        ? cents(v) / 100
        : translated(key, String(v ?? ''), lang);
    }
    return row;
  });
  const lines = (row) => {
    const parts = [
      row.party,
      row.category,
      row.type && !keys.includes('type') ? row.type : '',
      row.description,
      row.invoice && row.invoice !== row.ref ? titleFor('invoice') + ' ' + row.invoice : '',
      row.project,
      row.source,
      row.method,
      row.status,
      account && row.due ? titleFor('due') + ' ' + row.due : '',
    ];
    return [...new Set(parts.filter(Boolean))];
  };
  const screenRows = rows.map((row) => keys.map((k) => (k === 'description' ? lines(row).join(' · ') : row[k])));
  const periodText = (filters.from || t('البداية', 'Start')) + '  —  ' + (filters.to || t('اليوم', 'Today'));
  const subject = client ? [client.name, client.client_no].filter(Boolean).join('  ·  ') : context.client || '';
  const title = partial ? t('حركات العميل المختارة', 'Selected client entries') : modes[type][lang];
  const note = partial
    ? t('نتائج جزئية لا تمثل رصيد الحساب.', 'Filtered entries do not reflect the account balance.')
    : type === 'all'
      ? t(
          'تُعرض المجاميع حسب القسم لتجنب احتساب الحركة مرتين.',
          'Totals are separated by ledger to prevent double counting.',
        )
      : '';
  return {
    title,
    subject,
    clientInfo: client
      ? [
          client.contact_name,
          client.phone,
          client.email,
          client.payment_terms_days &&
            t('مهلة السداد ', 'Terms ') + client.payment_terms_days + t(' يوم', ' days'),
          summary.creditLimit > 0 && t('حد الائتمان ', 'Credit limit ') + display(summary.creditLimit),
        ]
          .filter(Boolean)
          .join(' · ')
      : '',
    periodText,
    lang,
    partial,
    note,
    details,
    metrics,
    columns: keys.map(column),
    screenRows,
    fields: fields.map(column),
    rows,
    account,
    statementNo: partial ? '' : data.statementNo,
    generatedAt: data.generatedAt,
    unit: t('ر.س', 'SAR'),
    name: 'Balqees-' + type + '-' + (filters.to || 'report') + (partial ? '-filtered' : ''),
  };
}
export function statementCsv(m) {
  if (!m.account) return buildCsv(m.fields, m.rows);
  return buildCsv(
    [['client', labels.client[m.lang]], ...m.fields],
    m.rows.map((r) => ({ ...r, client: m.subject })),
  );
}
