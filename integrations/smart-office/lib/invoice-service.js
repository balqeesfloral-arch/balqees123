import crypto from 'node:crypto';
import { batchGetSheets, appendInvoiceBatch, legacyInvoiceChecksums } from './google.js';
import { rowsFromValues, buildReceivableAllocation, now } from './balqees-db.js';
import { amount, invoiceKey, checkInvoice, dateISO, digits } from '../assets/invoice-model.js';

const receipts = 'المستحقات',
  payments = 'الحوالات',
  archive = 'الأرشيف',
  log = 'سجل العمليات';
const hash = (v) => crypto.createHash('sha256').update(v).digest('hex');
export class ReviewError extends Error {}
const check = (test, msg) => {
  if (!test) throw new ReviewError(msg);
};
const value = (v, n = 160) => {
  check(
    (typeof v === 'string' || typeof v === 'number' || v == null) && String(v ?? '').length <= n,
    'راجع طول الحقول.',
  );
  return String(v ?? '').trim();
};
const dirNames = [receipts, payments, archive, log, 'العملاء', 'المشاريع', 'العقود'];
export async function loadLedger(compareFiles = false) {
  const all = await batchGetSheets(dirNames);
  const rows = (tab) => rowsFromValues(all[tab]);
  const clients = rows('العملاء').map(({ id, name, client_no, payment_terms_days }) => ({
    id,
    name,
    client_no,
    payment_terms_days,
  }));
  const projects = rows('المشاريع').map(({ id, name, client_id }) => ({ id, name, client_id }));
  const contracts = [];
  for (const c of rows('العقود')) {
    if (!c.contract_details_json || ['ملغي', 'مسودة', 'معلق'].includes(c.status)) continue;
    try {
      const d = JSON.parse(c.contract_details_json);
      if (Number.isInteger(d.payment_days))
        contracts.push({
          client_id: c.client_id,
          project_id: c.project_id,
          start_date: c.start_date,
          end_date: c.end_date,
          days: d.payment_days,
        });
    } catch {}
  }
  const recs = rows(receipts),
    transfers = rows(payments),
    paid = buildReceivableAllocation(recs, transfers);
  const prior = new Map();
  for (const row of rows(log))
    if (row.action === 'invoice_import') {
      try {
        prior.set(row.entity_id, JSON.parse(row.payload_json));
      } catch {}
    }
  const records = recs.map((r) => {
    const meta = prior.get(r.id) || {};
    const total = Math.round(Number(r.invoice_total) * 100),
      received = Math.round(Number(paid[r.invoice_no] || 0) * 100);
    return {
      id: r.id,
      no: String(r.invoice_no || ''),
      client: r.client_id,
      customer: r.client_name,
      date: r.invoice_date,
      due: r.due_date,
      project: r.project_id,
      branch: meta.branch || '',
      total: total / 100,
      paid: received / 100,
      remaining: Math.max(0, total - received) / 100,
      fileId: r.invoice_file_id || '',
      size: meta.size || 0,
      hash: meta.hash || '',
      net: meta.net,
      vat: meta.vat,
      imported: !!meta.hash,
    };
  });
  let unchecked = 0;
  if (compareFiles) {
    const legacy = records.filter((r) => !r.hash && r.fileId);
    const digests = await legacyInvoiceChecksums(legacy.map((r) => r.fileId));
    for (const r of legacy) {
      r.hash = digests.get(String(r.fileId)) || '';
      if (!r.hash) unchecked++;
    }
  }
  return { all, recs, transfers, paid, unchecked, publicData: { clients, projects, contracts, records } };
}
const identity = (t) => String(t.party_id || '');
const cents = (n) => Math.round(Number(n || 0) * 100);
export function plan(ledger, f, inquiry = false) {
  const {
    publicData: { clients, projects, records },
    recs,
    transfers,
    paid,
  } = ledger;
  const errs = checkInvoice(f);
  check(!errs.length, errs[0]);
  const no = digits(f.no),
    key = invoiceKey(no);
  check(
    !Object.hasOwn(Object.prototype, no) && !records.some((r) => invoiceKey(r.no) === key),
    'رقم الفاتورة مسجل مسبقًا. افتح المستحق الموجود.',
  );
  check(/^[a-f0-9]{64}$/.test(f.hash), 'بصمة الملف مفقودة.');
  check(!records.some((r) => r.hash === f.hash), 'الملف مسجل سابقًا.');
  const client = clients.find((c) => String(c.id) === f.client);
  check(client, 'اختر عميلًا مسجلًا.');
  const project = f.project
    ? projects.find((p) => String(p.id) === f.project && String(p.client_id) === f.client)
    : null;
  check(!f.project || project, 'المشروع لا يتبع العميل.');
  const rec = {
    invoice_no: no,
    client_id: client.id,
    client_name: client.name,
    invoice_date: f.date,
    invoice_total: amount(f.total) / 100,
    due_date: f.due || '',
    payment_terms: f.due ? String((Date.parse(f.due) - Date.parse(f.date)) / 86400000) : '',
    project_id: project?.id || '',
    project_name: project?.name || '',
    notes: value(f.branch) ? 'فرع ' + value(f.branch) : '',
  };
  const incoming = transfers.filter((t) => t.direction === 'وارد');
  const linked = incoming.filter((t) => invoiceKey(t.invoice_no) === key);
  check(
    !linked.some(
      (t) =>
        identity(t) !== f.client ||
        (t.party_type && t.party_type !== 'عميل') ||
        String(t.invoice_no).trim() !== no,
    ),
    'توجد حوالة بنفس الرقم تحتاج مطابقة العميل ورقم الفاتورة أولًا.',
  );
  check(
    linked.reduce((s, t) => s + cents(t.amount), 0) <= amount(f.total),
    'الحوالات المرتبطة أعلى من قيمة الفاتورة.',
  );
  const simulate = (rows) => {
    const map = buildReceivableAllocation([...recs, rec], rows);
    check(
      !recs.some((r) => cents(map[r.invoice_no]) !== cents(paid[r.invoice_no])),
      'إضافة هذه الفاتورة ستغيّر توزيع دفعات قديمة. اربط الدفعات السابقة بفواتيرها في الحوالات ثم أعد المراجعة.',
    );
    return cents(map[no]);
  };
  const already = simulate(transfers),
    delta = amount(f.paid) - already;
  check(
    delta >= 0,
    'المدفوع أقل من الدفعات المحتسبة في المكتب (' + (already / 100).toFixed(2) + ' ر.س). راجع الحوالات.',
  );
  const candidates = incoming
    .filter(
      (t) =>
        identity(t) === f.client &&
        (!t.invoice_no || invoiceKey(t.invoice_no) === key || cents(t.amount) === delta),
    )
    .map((t) => ({ ref: t.transfer_no, date: t.date, amount: t.amount, invoice: t.invoice_no || '' }));
  if (inquiry && delta && (!f.paymentDate || !f.method || !f.bankRef))
    return { review: { already: already / 100, delta: delta / 100, candidates } };
  let transfer = null;
  if (delta) {
    const ref = value(f.bankRef, 100);
    check(
      dateISO(f.paymentDate) === f.paymentDate && !!f.paymentDate && f.paymentDate <= now().slice(0, 10),
      'أدخل تاريخ الدفعة الفعلي ولا تسجل دفعة مستقبلية.',
    );
    check(
      ['تحويل بنكي', 'نقدي', 'بطاقة', 'شيك', 'أخرى'].includes(f.method) && ref,
      'حدّد وسيلة الدفع ومرجع الدفعة الجديدة.',
    );
    check(
      !incoming.some((t) => invoiceKey(t.bank_ref) === invoiceKey(ref)),
      'مرجع الدفعة مسجل بالفعل. طابق الحوالة الموجودة أولًا.',
    );
    check(
      !incoming.some(
        (t) => identity(t) === f.client && t.date === f.paymentDate && cents(t.amount) === delta && !t.invoice_no,
      ),
      'توجد دفعة غير مرتبطة بنفس التاريخ والمبلغ. راجعها أولًا.',
    );
    transfer = {
      direction: 'وارد',
      party_type: 'عميل',
      party_id: client.id,
      party_name: client.name,
      project_id: rec.project_id,
      project_name: rec.project_name,
      invoice_no: no,
      date: f.paymentDate,
      payment_method: f.method,
      bank_ref: ref,
      amount: delta / 100,
    };
    check(simulate([...transfers, transfer]) === amount(f.paid), 'توزيع السداد يتعارض مع الحوالات الموجودة.');
  }
  const snapshot = hash(
    JSON.stringify([
      ledger.unchecked,
      rec,
      transfer,
      already,
      f.hash,
      amount(f.net),
      amount(f.vat),
      value(f.customer),
      candidates,
      recs.map((r) => [r.id, r.version]),
      transfers.map((t) => [t.id, t.version]),
    ]),
  );
  return {
    rec,
    transfer,
    review: { already: already / 100, delta: delta / 100, candidates, snapshot, unchecked: ledger.unchecked },
  };
}
async function verifyDriveFile(email, token, id, f) {
  check(/^[\w-]{10,160}$/.test(id) && token && token.length < 5000, 'أعد ربط Google Drive.');
  const fields =
    'id,ownedByMe,owners(emailAddress),permissions(type,role),trashed,size,sha256Checksum,mimeType,appProperties';
  const response = await fetch(
    'https://www.googleapis.com/drive/v3/files/' + id + '?fields=' + encodeURIComponent(fields),
    { headers: { Authorization: 'Bearer ' + token }, redirect: 'error' },
  );
  check(response.ok, 'تعذر التحقق من الأصل. أعد ربط Google Drive بحساب المكتب.');
  const file = await response.json();
  check(
    file.id === id &&
      !file.trashed &&
      file.ownedByMe &&
      file.owners?.[0]?.emailAddress?.toLowerCase() === email.toLowerCase() &&
      file.permissions?.length === 1 &&
      file.permissions[0].role === 'owner',
    'يجب أن يكون الملف خاصًا بمالك حساب المكتب.',
  );
  check(
    file.appProperties?.balqees === 'original' &&
      file.sha256Checksum === f.hash &&
      Number(file.size) > 0 &&
      ['application/pdf', 'image/jpeg', 'image/png', 'image/webp'].includes(file.mimeType),
    'ملف Drive مختلف عن الفاتورة المراجعة.',
  );
  return Number(file.size);
}
export async function approve(ledger, f, email, token) {
  const { rec, transfer, review } = plan(ledger, f);
  check(
    f.confirm === true && f.snapshot === review.snapshot && (!transfer || f.confirmPayment === true),
    'راجع الدفعات واعتمد أحدث نسخة قبل التسجيل.',
  );
  const fileId = value(f.fileId);
  const size = await verifyDriveFile(email, token, fileId, f);
  const stamp = now(),
    base = { created_at: stamp, updated_at: stamp, version: 1 };
  const id = crypto.randomUUID(),
    suffix = id.slice(0, 8).toUpperCase();
  const rows = [];
  function add(tab, fields) {
    const headers = ledger.all[tab]?.[0] || [];
    check(
      Object.keys(fields).every((k) => headers.includes(k)),
      'تغيّرت أعمدة المكتب. لم يتم تسجيل أي مبلغ.',
    );
    rows.push({ tab, values: headers.map((k) => fields[k] ?? '') });
  }
  add(receipts, { ...base, ...rec, id, receivable_no: 'BI-' + suffix, invoice_file_id: fileId });
  if (transfer) add(payments, { ...base, ...transfer, id: crypto.randomUUID(), transfer_no: 'BT-' + suffix });
  add(archive, {
    ...base,
    id: crypto.randomUUID(),
    archive_no: 'BA-' + suffix,
    date: rec.invoice_date,
    document_type: 'فاتورة',
    party_name: rec.client_name,
    reference_no: rec.invoice_no,
    project_id: rec.project_id,
    project_name: rec.project_name,
    file_id: fileId,
    notes: rec.notes,
  });
  const meta = {
    hash: f.hash,
    branch: value(f.branch),
    customer: value(f.customer),
    net: amount(f.net) / 100,
    vat: amount(f.vat) / 100,
    size,
    fileId,
    paidAtApproval: amount(f.paid) / 100,
  };
  add(log, {
    id: crypto.randomUUID(),
    timestamp: stamp,
    user_email: email,
    action: 'invoice_import',
    entity: 'receivables',
    entity_id: id,
    summary: 'استيراد فاتورة ' + rec.invoice_no,
    payload_json: JSON.stringify(meta),
  });
  const reservations = ['BI_NO_' + hash(invoiceKey(rec.invoice_no)), 'BI_FILE_' + f.hash];
  if (transfer) reservations.push('BI_PAY_' + hash(invoiceKey(transfer.bank_ref)));
  await appendInvoiceBatch(rows, reservations);
  return { id, no: rec.invoice_no };
}
