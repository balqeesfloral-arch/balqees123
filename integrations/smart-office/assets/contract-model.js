import { articleCount, articles, days, periods, quantities, serviceRows, titles } from './contract-terms.js';

export const statuses = ['مسودة', 'لم يبدأ', 'ساري', 'معلق', 'منتهي', 'ملغي'];
export class ContractError extends Error {
  constructor(message, code = 'CONTRACT_INVALID') {
    super(message);
    this.code = code;
  }
}
const check = (ok, message) => {
  if (!ok) throw new ContractError(message);
};
export const digits = (value) =>
  String(value ?? '')
    .trim()
    .replace(/[٠-٩۰-۹]/g, (c) => String(c.charCodeAt(0) % 16))
    .replace('٫', '.');
export function validDate(v) {
  return (
    /^\d{4}-\d{2}-\d{2}$/.test(v) && Number.isFinite(Date.parse(v)) && new Date(v).toISOString().slice(0, 10) === v
  );
}
export function endDate(start, months) {
  if (!validDate(start) || !Number.isInteger(+months) || +months < 1 || +months > 600) return '';
  const d = new Date(start),
    day = d.getUTCDate();
  d.setUTCDate(1);
  d.setUTCMonth(d.getUTCMonth() + Number(months));
  const last = new Date(d);
  last.setUTCMonth(last.getUTCMonth() + 1, 0);
  d.setUTCDate(Math.min(day - 1, last.getUTCDate()));
  return d.toISOString().slice(0, 10);
}
export function total(d) {
  if (!d.amount) return '';
  if (d.billing_cycle === 'دفعة واحدة') return +digits(d.amount);
  const cycle = { شهري: 1, 'ربع سنوي': 3, 'نصف سنوي': 6, سنوي: 12 }[d.billing_cycle];
  if (!d.months || !cycle || d.months % cycle) return null;
  return (Math.round(Number(digits(d.amount)) * 100) * (d.months / cycle)) / 100;
}
export function newContract(company) {
  const start = new Date(Date.now() + 10800000).toISOString().slice(0, 10);
  return {
    kind: 'maintenance',
    treeWarranty: true,
    company,
    client_id: '',
    project_id: '',
    client: {},
    representative: '',
    role: '',
    signer: '',
    signerRole: '',
    indoor: '',
    outdoor: '',
    beds: '',
    gardens: '',
    area: '',
    vases: '',
    scope: '',
    site: '',
    start_date: start,
    end_date: endDate(start, 12),
    months: 12,
    unit: 'week',
    frequency: 3,
    target: 12,
    days: [],
    billing_cycle: 'شهري',
    amount: '',
    words: '',
    vat: 'exclusive',
    payment_days: 10,
    manual_total: '',
    responsible: '',
    notes: '',
    renewal_alert_days: 30,
    status: 'مسودة',
    extra: [],
  };
}
export function readContract(record, company) {
  if (!record?.contract_details_json) return newContract(company);
  let d;
  try {
    d = JSON.parse(record.contract_details_json);
  } catch {}
  check(
    d?.schema === 1 &&
      (d.treeWarranty === undefined || typeof d.treeWarranty === 'boolean') &&
      Array.isArray(d.official) &&
      d.official.length === articleCount(d) &&
      Array.isArray(d.extra),
    'تعذر قراءة نص العقد المحفوظ. لم يُعدّل السجل.',
  );
  return d;
}
function text(v, max = 200) {
  check(v == null || typeof v === 'string' || typeof v === 'number', 'تحقق من صيغة الحقول النصية.');
  const s = String(v ?? '')
    .trim()
    .replace(/\r\n?/g, '\n');
  check(s.length <= max, 'أحد الحقول أطول من الحد المسموح (' + max + ' حرف).');
  return s;
}
function number(v, label, min, max, optional = false, decimal = false) {
  const s = digits(v);
  if (!s && optional) return '';
  check(
    (decimal ? /^\d+(\.\d{1,2})?$/ : /^\d+$/).test(s) && +s >= min && +s <= max,
    'راجع ' + label + ' (من ' + min + ' إلى ' + max + ').',
  );
  return +s;
}
function party(p) {
  return Object.fromEntries(
    ['name', 'address', 'cr', 'vat', 'phone', 'email', 'contact'].map((k) => [
      k,
      text(p?.[k], k === 'address' ? 700 : 240),
    ]),
  );
}
export function normalizeContract(input) {
  check(input && Object.hasOwn(titles, input.kind) && statuses.includes(input.status), 'اختر نوع العقد وحالته.');
  const draft = input.status === 'مسودة',
    flowers = input.kind === 'flowers';
  const d = {
    schema: 1,
    kind: input.kind,
    status: input.status,
    company: party(input.company),
    client: party(input.client),
  };
  if (!flowers && input.treeWarranty !== undefined) {
    check(typeof input.treeWarranty === 'boolean', 'راجع اختيار ضمان الأشجار والنباتات.');
    d.treeWarranty = input.treeWarranty;
  }
  for (const k of ['client_id', 'project_id', 'representative', 'role', 'signer', 'signerRole', 'responsible'])
    d[k] = text(input[k]);
  check(d.company.name && d.company.cr && d.client_id && d.client.name, 'اختر العميل وتحقق من بيانات الطرفين.');
  d.site = text(input.site, 600);
  d.scope = text(input.scope, 2400);
  d.notes = text(input.notes, 2400);
  for (const k of ['indoor', 'outdoor', 'beds', 'gardens', 'area', 'vases']) {
    d[k] = (k === 'vases') === flowers ? number(input[k], 'الكميات', 0, 10000000, true, k === 'area') : '';
  }
  check(
    quantities(d).some(([, v]) => v > 0),
    flowers ? 'أدخل عدد الفازات في كل توريد.' : 'حدّد عدد الأشجار أو الأحواض أو الحدائق أو مساحتها.',
  );
  check(!flowers || draft || d.scope, 'حدّد مواصفات الورد والفازات وملكيتها قبل اعتماد العقد.');
  d.months = number(input.months || 0, 'مدة العقد', 0, 600);
  d.start_date = text(input.start_date);
  d.end_date = text(input.end_date);
  check(
    validDate(d.start_date) && validDate(d.end_date) && d.end_date >= d.start_date,
    'تحقق من تاريخ بداية العقد ونهايته.',
  );
  if (d.months) check(d.end_date === endDate(d.start_date, d.months), 'تاريخ النهاية لا يطابق مدة العقد.');
  check(['week', 'month'].includes(input.unit), 'اختر تكرار الزيارات.');
  d.unit = input.unit;
  const week = d.unit === 'week';
  d.frequency = number(input.frequency, 'عدد الزيارات', 1, week ? 7 : 31);
  d.target = week ? number(input.target, 'المستهدف الشهري', 1, 31, true) : '';
  check(Array.isArray(input.days) && input.days.every((day) => days.includes(day)), 'راجع أيام العمل.');
  d.days = days.filter((day) => input.days.includes(day));
  check(
    !week || !d.days.length || d.days.length === d.frequency,
    'اختر أيامًا بعدد الزيارات الأسبوعية أو اتركها للاتفاق.',
  );
  check(
    Object.hasOwn(periods, input.billing_cycle) && ['inclusive', 'exclusive'].includes(input.vat),
    'راجع دورة الفوترة والضريبة.',
  );
  d.billing_cycle = input.billing_cycle;
  d.vat = input.vat;
  d.amount = number(input.amount, 'قيمة الدفعة', 0.01, 999999999, draft, true);
  d.words = d.amount ? text(input.words, 350) : '';
  d.manual_total =
    total(d) === null
      ? number(input.manual_total, 'إجمالي العقد المتفق عليه', 0.01, 999999999999, draft, true)
      : '';
  d.value = total(d) ?? d.manual_total;
  d.payment_days = number(input.payment_days, 'مهلة السداد', 1, 365);
  d.renewal_alert_days = number(input.renewal_alert_days, 'التنبيه الداخلي', 0, 365);
  check(Array.isArray(input.extra) && input.extra.length <= 30, 'الحد الأقصى 30 بندًا إضافيًا.');
  d.extra = input.extra.map((x, i) => {
    const title = text(x?.title),
      body = text(x?.body, 4000);
    check(body, 'اكتب نص البند الإضافي رقم ' + (i + 1) + ' أو احذفه.');
    return { title, body };
  });
  d.services = serviceRows(d);
  d.official = articles(d);
  check(JSON.stringify(d).length < 43000, 'تجاوز النص سعة حفظ العقد. اختصر التفاصيل الإضافية.');
  return d;
}
