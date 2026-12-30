import crypto from 'node:crypto';
import { blank, compute, summarize } from '../assets/profit-model.js';
const sum = (v) => Math.round((+v + Number.EPSILON) * 100);
const id = (v) => String(v || '');
const hash = (v) => crypto.createHash('sha256').update(JSON.stringify(v)).digest('hex');
function parse(v) {
  try {
    return JSON.parse(v) || {};
  } catch {
    return {};
  }
}
export const tabs = [
  'المستحقات',
  'الحوالات',
  'المشتريات',
  'مصروفات العمل',
  'العملاء',
  'المشاريع',
  'العقود',
  'سجل العمليات',
];
export function profitLedger(all, rowsFromValues, allocate) {
  const rows = (tab) => rowsFromValues(all[tab]);
  const clients = rows('العملاء').map((r) => ({ id: id(r.id), name: r.name }));
  const projects = rows('المشاريع').map((r) => ({ id: id(r.id), name: r.name, client: id(r.client_id) }));
  const names = new Map(clients.map((c) => [c.id, c.name])),
    projectMap = new Map(projects.map((p) => [p.id, p]));
  const common = {
    service: 'mixed',
    cycle: 'حسب الطلب',
    warranty: false,
    minutes: 0,
    units: 1,
    revenue: null,
    branch: '',
  };
  const targets = rows('العقود').map((r) => {
    const c = parse(r.contract_details_json),
      client = id(r.client_id),
      project = id(r.project_id);
    const units = c.unit === 'month' ? c.frequency : c.target;
    const cycle = r.billing_cycle || c.billing_cycle || 'حسب الطلب';
    const mult = { شهري: 1, 'ربع سنوي': 3, 'نصف سنوي': 6, سنوي: 12 }[cycle];
    const warranty = c.kind === 'maintenance' && typeof c.treeWarranty === 'boolean' ? c.treeWarranty : null;
    return {
      ...common,
      id: 'c:' + r.id,
      type: 'contract',
      label: [r.contract_no, r.client_name || names.get(client), r.project_name].filter(Boolean).join(' · '),
      client,
      project,
      branch: c.site || '',
      start: r.start_date,
      end: r.end_date,
      active: !['مسودة', 'ملغي'].includes(r.status),
      service: ['flowers', 'maintenance'].includes(c.kind) ? c.kind : 'mixed',
      warranty: !!warranty,
      fixedWarranty: warranty,
      cycle,
      minutes: 0,
      units: units && mult ? Number(units) * mult : 1,
      revenue: c.vat === 'exclusive' && +c.amount > 0 ? sum(c.amount) : null,
      contractValue: sum(r.value || 0),
      frequency: c.frequency ? c.frequency + (c.unit === 'month' ? ' شهريًا' : ' أسبوعيًا') : '',
    };
  });
  for (const p of projects)
    targets.push({
      ...common,
      id: 'p:' + p.id,
      type: 'project',
      project: p.id,
      client: p.client,
      label: 'مشروع · ' + p.name + ' · ' + (names.get(p.client) || ''),
    });
  for (const c of clients)
    targets.push({
      ...common,
      id: 'u:' + c.id,
      type: 'client',
      client: c.id,
      project: '',
      label: 'عميل · ' + c.name,
    });
  const state = blank(),
    imports = new Map();
  let revision = 'new';
  for (const log of rows('سجل العمليات')) {
    if (log.action === 'invoice_import') imports.set(id(log.entity_id), parse(log.payload_json));
    if (log.action !== 'profit_v1') continue;
    const { table, id: key, value } = JSON.parse(log.payload_json);
    if (!Object.hasOwn(state, table) || Object.hasOwn(Object.prototype, key)) throw Error('invalid entry');
    if (value) state[table][key] = value;
    else delete state[table][key];
    revision = log.id;
  }
  const payments = new Map(),
    recs = rows('المستحقات');
  allocate(recs, rows('الحوالات'), (r, t, amount) => {
    if (!payments.has(r)) payments.set(r, []);
    payments.get(r).push({ amount: sum(amount), date: String(t.date || '').slice(0, 10) });
  });
  const sources = [];
  for (const [kind, list] of [
    ['sale', recs],
    ['purchase', rows('المشتريات')],
    ['expense', rows('مصروفات العمل')],
  ]) {
    for (const r of list) {
      const sale = kind === 'sale',
        gross = sum(sale ? r.invoice_total : r.total);
      if (!Number.isSafeInteger(gross) || gross <= 0 || !r.id) continue;
      const meta = imports.get(id(r.id));
      const tax = sale ? meta?.vat : r.vat_amount;
      const known =
        tax !== undefined &&
        tax !== '' &&
        tax != null &&
        sum(tax) >= 0 &&
        sum(tax) <= gross &&
        (!sale || sum(meta.net) + sum(tax) === gross);
      const project = id(r.project_id),
        client = id(r.client_id || projectMap.get(project)?.client);
      const source = {
        id: kind + ':' + r.id,
        kind,
        gross,
        tax: known ? sum(tax) : null,
        ref: id(r.invoice_no || r.purchase_no || r.expense_no || r.id),
        description: [r.client_name || r.supplier_name, r.category, r.description, r.project_name]
          .filter(Boolean)
          .join(' · ')
          .slice(0, 200),
        client,
        project,
        branch: sale ? meta?.branch || '' : '',
        date: String(sale ? r.invoice_date : r.date).slice(0, 10),
        salary:
          kind === 'expense' &&
          /راتب|رواتب|أجور|اجور|salary|payroll/i.test([r.category, r.description].join(' ')),
      };
      sources.push({ ...source, signature: hash(source), payments: payments.get(r) || [] });
    }
  }
  return {
    clients,
    projects,
    targets,
    state,
    sources,
    revision,
    version: hash([revision, clients, projects, targets, sources]),
  };
}
export function projectFigures(d) {
  const { actual, issues } = compute(d);
  const map = new Map(summarize(actual, 'project').map((r) => [r.id, r]));
  return d.projects.map((p) => {
    const r = map.get(p.id);
    return {
      id: p.id,
      billed: (r?.sales || 0) / 100,
      collected: (r?.cash || 0) / 100,
      costs: (r?.cost || 0) / 100,
      profit: (r?.profit || 0) / 100,
      margin: (r?.margin || 0) / 100,
      provisional: issues.size > 0,
    };
  });
}
