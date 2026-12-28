// Shared by the on-device reader and the authenticated approval endpoint.
export const digits = (v) =>
  String(v ?? '')
    .replace(/[٠-٩۰-۹]/g, (c) => String(c.charCodeAt(0) & 15))
    .replaceAll('٫', '.')
    .replaceAll('٬', ',')
    .replace(/[\u200e\u200f\u061c\u202a-\u202e]/g, '')
    .trim();
export const invoiceKey = (v) => digits(v).normalize('NFKC').toUpperCase().replace(/\s/g, '');
export function amount(v) {
  const s = digits(v);
  if (!/^(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d{1,2})?$/.test(s)) return null;
  const [n, d = ''] = s.replaceAll(',', '').split('.');
  const cents = Number(n) * 100 + Number(d.padEnd(2, '0'));
  return Number.isSafeInteger(cents) && cents <= 99999999999999 ? cents : null;
}
export function dateISO(value) {
  const v = digits(value);
  const a = v.match(/^(\d{4})[./-](\d{1,2})[./-](\d{1,2})$/),
    b = v.match(/^(\d{1,2})[./-](\d{1,2})[./-](\d{4})$/);
  if (!a && !b) return '';
  if (b && +b[1] <= 12 && +b[2] <= 12 && +b[1] !== +b[2]) return '';
  const [y, m, d] = a ? a.slice(1) : [b[3], b[2], b[1]];
  if (+y < 1900 || +y > 2200) return '';
  const s = [y, m.padStart(2, '0'), d.padStart(2, '0')].join('-');
  const t = Date.parse(s + 'T00:00Z');
  return Number.isFinite(t) && new Date(t).toISOString().startsWith(s) ? s : '';
}
const labels = {
  no: /^(?:invoice\s*(?:number|no\.?|#|id)|inv\.?\s*(?:no\.?|#)|رقم\s*(?:ال)?فاتور[ةه](?:\s+الضريبية)?)/i,
  date: /^(?:invoice date|issue date|date of issue|date issued|تاريخ (?:إصدار |اصدار )?(?:ال)?فاتور[ةه]|تاريخ (?:الإصدار|الاصدار|الإصدار الضريبي))/i,
  due: /^(?:payment due date|due date|تاريخ (?:ال)?استحقاق|تاريخ السداد المستحق)/i,
  customer:
    /^(?:customer(?: name)?|client(?: name)?|buyer(?: name)?|bill(?:ed)? to|(?:اسم )?(?:العميل|المشتري|الزبون)|فاتورة إلى)/i,
  branch: /^(?:customer branch|branch(?: name)?|فرع العميل|اسم الفرع|الفرع)/i,
  net: /^(?:sub\s*total(?: excluding vat)?|(?:total |amount )(?:excl\.?|before|excluding)\s*(?:vat|tax)|taxable amount|(?:الإجمالي|الاجمالي|المجموع|المبلغ)(?: الفرعي| قبل الضريبة| قبل ضريبة القيمة المضافة| غير شامل الضريبة| الخاضع للضريبة)|إجمالي المبلغ الخاضع للضريبة)/i,
  vat: /^(?:(?:total )?(?:vat|tax)(?: amount)?|(?:إجمالي |اجمالي |مبلغ |قيمة )?(?:ضريبة القيمة المضافة|الضريبة))/i,
  total:
    /^(?:grand total|invoice total|total(?: amount)?(?: (?:including|incl\.?) (?:vat|tax))?|المبلغ الإجمالي شامل ضريبة القيمة المضافة|(?:الإجمالي|الاجمالي|المجموع|إجمالي الفاتورة)(?: النهائي| الكلي| شامل (?:ضريبة القيمة المضافة|الضريبة))?)/i,
  paid: /^(?:amount paid|paid(?: amount)?|(?:المبلغ |إجمالي )?(?:المدفوع|المسدد))/i,
  remaining:
    /^(?:amount due|balance(?: due)?|remaining(?: amount)?|outstanding(?: balance)?|(?:المبلغ |الرصيد )?(?:المتبقي|المستحق))/i,
};
export const names = {
  no: 'رقم الفاتورة',
  date: 'تاريخ الإصدار',
  customer: 'اسم العميل في الفاتورة',
  branch: 'الفرع',
  due: 'تاريخ الاستحقاق',
  net: 'قبل الضريبة',
  vat: 'ضريبة القيمة المضافة',
  total: 'الإجمالي شامل الضريبة',
  paid: 'المدفوع',
  remaining: 'المتبقي',
};
const cash = ['net', 'vat', 'total', 'paid', 'remaining'];
function clean(k, s) {
  if (k === 'date' || k === 'due') return dateISO(s);
  if (cash.includes(k)) {
    const v = s
      .replace(/(?:SAR|ر\.?\s?س\.?|ريال(?: سعودي)?|﷼|⃁)/gi, '')
      .replace(/^\s*\(?\d+(?:\.\d+)?\s*[%٪]\)?\s*[:：]?/, '')
      .trim();
    return amount(v) === null ? '' : (amount(v) / 100).toFixed(2);
  }
  if (k === 'no') return /^[\p{L}\p{N}./_-]{1,80}$/u.test(s) ? s : '';
  if (!s || s.length > 160 || /[<>:：]/.test(s) || /^(?:vat|tax|address|phone|رقم|عنوان|هاتف)\b/i.test(s))
    return '';
  return s;
}
export function extractInvoice(raw) {
  const hits = {},
    fields = {},
    warnings = [],
    rates = new Set();
  const lines = digits(raw)
    .normalize('NFKC')
    .replace(/[\u064b-\u065fـ]/g, '')
    .split(/\r?\n/)
    .map((l) => l.replace(/\s+/g, ' ').trim())
    .filter(Boolean);
  for (const [i, line] of lines.entries()) {
    for (const [k, re] of Object.entries(labels)) {
      const match = line.match(re);
      if (!match) continue;
      let s = line.slice(match[0].length);
      if (s && !/^[\s:#：=\-–(]/.test(s)) continue;
      s = s.replace(/^[\s:=#：]+/, '').replace(/^[-–]\s+/, '');
      if (!s && lines[i + 1] && !Object.values(labels).some((r) => r.test(lines[i + 1]))) s = lines[i + 1];
      if (k === 'vat') {
        const rate = s.match(/^\(?(\d+(?:\.\d+)?)\s*[%٪]/);
        if (rate) rates.add(Number(rate[1]));
      }
      const v = clean(k, s);
      if (!v && s && (k === 'date' || k === 'due'))
        warnings.push('تاريخ غير واضح، راجع ' + names[k] + ' في الأصل.');
      if (v) (hits[k] ??= new Set()).add(v);
      break;
    }
  }
  for (const [k, set] of Object.entries(hits)) {
    if (set.size === 1) fields[k] = [...set][0];
    else warnings.push('أكثر من قيمة لحقل ' + names[k] + '، راجع الأصل.');
  }
  if (rates.size === 1) fields.vatRate = [...rates][0];
  return { fields, warnings, ambiguousNumber: hits.no?.size > 1 };
}
// Saudi TLV QR tags 1 and 2 describe the issuer, never the customer.
export function readQR(raw) {
  try {
    if (!raw || raw.length > 6000) return null;
    const bytes = Uint8Array.from(atob(raw.trim()), (c) => c.charCodeAt(0)),
      tags = {};
    for (let i = 0; i < bytes.length;) {
      const key = bytes[i++],
        len = bytes[i++];
      if (!len || i + len > bytes.length || tags[key]) return null;
      if (key <= 5) tags[key] = new TextDecoder('utf-8', { fatal: true }).decode(bytes.slice(i, i + len));
      i += len;
    }
    const date = dateISO(tags[3]?.slice(0, 10));
    if (!date || !tags[1] || !/^\d{15}$/.test(tags[2]) || amount(tags[4]) === null || amount(tags[5]) === null)
      return null;
    return { date, total: tags[4], vat: tags[5], seller: tags[1], taxId: tags[2] };
  } catch {
    return null;
  }
}
export function qrMismatch(f, qr, vatNo) {
  if (!qr) return [];
  const issues = [];
  for (const k of ['date', 'total', 'vat'])
    if (f[k] !== '' && f[k] != null && (k === 'date' ? f[k] !== qr[k] : amount(f[k]) !== amount(qr[k])))
      issues.push(names[k] + ' يختلف عن QR');
  if (vatNo && digits(vatNo) !== qr.taxId) issues.push('رقم البائع الضريبي يختلف عن رقم المؤسسة');
  return issues;
}
const normal = (s) =>
  digits(s)
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[أإآ]/g, 'ا')
    .replace(/[\u064b-\u065fـ]/g, '')
    .replace(/[^\p{L}\p{N}]/gu, ' ')
    .trim()
    .replace(/\s+/g, ' ');
export function matchClient(customers, name, branch) {
  const n = normal(name),
    b = normal(branch);
  if (!n) return '';
  const options = customers.filter((c) => {
    const full = normal(c.name);
    return b ? full === n + ' ' + b || (full === n && (' ' + full + ' ').includes(' ' + b + ' ')) : full === n;
  });
  if (!b && customers.some((c) => normal(c.name).startsWith(n + ' '))) return '';
  return options.length === 1 ? String(options[0].id) : '';
}
export function suggestDue(f, client, contracts) {
  if (!client || !dateISO(f.date)) return null;
  const choices = contracts.filter(
    (c) =>
      String(c.client_id) === String(client.id) &&
      (!c.project_id || String(c.project_id) === String(f.project || '')) &&
      c.start_date <= f.date &&
      c.end_date >= f.date,
  );
  const exact = choices.filter((c) => c.project_id);
  const list = exact.length ? exact : choices;
  if (new Set(list.map((c) => c.days)).size > 1) return null;
  const days = list.length ? list[0].days : client.payment_terms_days;
  if (!/^\d{1,3}$/.test(digits(days))) return null;
  const d = new Date(f.date + 'T00:00Z');
  d.setUTCDate(d.getUTCDate() + Number(days));
  return {
    date: d.toISOString().slice(0, 10),
    source: list.length ? 'العقد' : 'شروط العميل',
    days: Number(days),
  };
}
export function checkInvoice(f) {
  const errors = [];
  const number = invoiceKey(f.no);
  if (
    !number ||
    number.length > 80 ||
    !/^([\p{L}\p{N}])[\p{L}\p{N}./_-]*$/u.test(number) ||
    Object.hasOwn(Object.prototype, number.toLowerCase())
  )
    errors.push('راجع رقم الفاتورة.');
  if (!f.client) errors.push('اختر العميل والفرع الصحيحين.');
  if (!dateISO(f.date) || f.date !== dateISO(f.date)) errors.push('أدخل تاريخ الإصدار.');
  if (f.due && (!dateISO(f.due) || f.due !== dateISO(f.due) || f.due < f.date))
    errors.push('راجع تاريخ الاستحقاق.');
  const [net, vat, total, paid, left] = cash.map((k) => amount(f[k]));
  if (!total || net === null || vat === null)
    errors.push('أدخل المبالغ والضريبة صراحة، بما فيها الضريبة الصفرية.');
  else if (net + vat !== total) errors.push('قبل الضريبة مع الضريبة لا يساوي الإجمالي.');
  if (f.vatRate != null && f.vatRate !== '' && net !== null && vat !== null) {
    const rate = amount(f.vatRate);
    if (rate === null || rate > 10000 || Math.abs(Math.round((net * rate) / 10000) - vat) > 1)
      errors.push('راجع نسبة الضريبة وقيمتها. اترك النسبة فارغة عند تعدد النسب.');
  }
  if (paid === null || left === null) errors.push('تأكد من المدفوع والمتبقي وأدخلهما، حتى لو كانت القيمة صفرًا.');
  else if (paid + left !== total) errors.push('المدفوع والمتبقي لا يساويان الإجمالي.');
  return errors;
}
