// All persisted monetary amounts are integer halalas. Visit durations are minutes.
export const services = {
  flowers: 'توريد الورد',
  trees: 'توريد الأشجار والنباتات',
  maintenance: 'صيانة النباتات والحدائق',
  landscape: 'تنفيذ لاندسكيب',
  mixed: 'خدمات متعددة',
};
export const categories = {
  purchase: 'شراء وتوريد',
  arrange: 'تنسيق',
  transport: 'نقل',
  install: 'تركيب',
  materials: 'مواد الصيانة',
  warranty: 'استبدال بالضمان',
  external: 'عمالة خارجية',
  other: 'تكاليف مباشرة أخرى',
};
export const groups = {
  scope: 'العقد أو نطاق العمل',
  client: 'العميل',
  branch: 'الفندق والفرع',
  project: 'المشروع',
  service: 'نوع الخدمة',
  visit: 'الزيارة أو التوريد',
  month: 'الشهر',
};
export const blank = () => ({ profiles: {}, rates: {}, visits: {}, links: {} });
export function ensure(test, message) {
  if (!test) throw Error(message);
}
export const today = () => new Date(Date.now() + 10800000).toISOString().slice(0, 10);
export const money = (n) =>
  ((n || 0) / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const num = (v, max = 1e12) => ensure(Number.isSafeInteger(v) && v >= 0 && v <= max, 'راجع المبلغ أو المدة.');
const text = (v, limit = 120) =>
  ensure(typeof v === 'string' && v.length <= limit && !/[\u0000-\u001f]/.test(v), 'راجع طول النص.');
const date = (s) =>
  /^\d{4}-\d\d-\d\d$/.test(s) && Number.isFinite(Date.parse(s)) && new Date(s).toISOString().slice(0, 10) === s;
const nameKey = (v) =>
  v
    .normalize('NFKC')
    .replace(/[٠-٩۰-۹]/g, (c) => String(c.charCodeAt(0) & 15))
    .trim()
    .replace(/\s+/g, ' ')
    .toLowerCase();
const values = Object.values;
export function targets(d) {
  return d.targets.map((t) => ({
    ...t,
    ...d.state.profiles[t.id],
    ...(t.fixedWarranty != null ? { warranty: t.fixedWarranty } : {}),
  }));
}
export function split(total, weights) {
  const sum = weights.reduce((a, b) => a + b, 0);
  ensure(sum > 0, 'لا يمكن توزيع مبلغ بدون حصص.');
  let cumulative = 0,
    last = 0;
  return weights.map((w) => {
    cumulative += w;
    const rounded = Number((BigInt(total) * BigInt(cumulative) + BigInt(Math.floor(sum / 2))) / BigInt(sum));
    const delta = rounded - last;
    last = rounded;
    return delta;
  });
}
export function defaultScope(s, scopes) {
  const candidates = scopes.filter(
    (t) =>
      t.type === 'contract' &&
      t.active &&
      (s.project ? t.project === s.project : s.client && s.client === t.client) &&
      (!s.client || t.client === s.client) &&
      (!t.start || s.date >= t.start) &&
      (!t.end || s.date <= t.end) &&
      (!t.branch || !s.branch || nameKey(t.branch) === nameKey(s.branch)),
  );
  if (candidates.length === 1) return candidates[0].id;
  return scopes.find((t) => (s.project ? t.id === 'p:' + s.project : t.id === 'u:' + s.client))?.id || '';
}
const duration = (a, actual) =>
  actual ? a.minutes + a.travel + a.shared : a.planned + a.planTravel + a.planShared;
function overlaps(a, b) {
  return a.start < b.end && b.start < a.end;
}
function validateLabor(state) {
  const used = new Map(),
    intervals = new Map(),
    seen = new Set();
  for (const r of values(state.rates)) {
    const key = r.month + '|' + nameKey(r.name);
    ensure(!seen.has(key), 'راتب العامل مسجل لهذا الشهر. عدّل السجل الموجود.');
    seen.add(key);
  }
  const portal = new Set();
  for (const v of values(state.visits)) {
    if (v.externalId) {
      ensure(!portal.has(v.externalId), 'سجل الزيارة موجود مسبقًا.');
      portal.add(v.externalId);
    }
    const people = new Set();
    for (const a of v.team) {
      const r = state.rates[a.rate];
      ensure(r && r.month === v.date.slice(0, 7), 'اختر تكلفة العامل لشهر الزيارة نفسه.');
      ensure(!people.has(a.rate), 'اجمع دقائق العامل في سطر واحد للزيارة.');
      people.add(a.rate);
      if (!v.approved) continue;
      const sum = duration(a, true),
        key = a.rate + '|' + v.date;
      ensure(sum > 0 && a.start + sum <= 1440, 'راجع بداية الزيارة ومدتها الفعلية مع التنقل والوقت المشترك.');
      const slot = { start: a.start, end: a.start + sum },
        list = intervals.get(key) || [];
      ensure(!list.some((i) => overlaps(slot, i)), 'تداخلت أوقات العامل في زيارتين. راجع أوقات التنقل والعمل.');
      list.push(slot);
      intervals.set(key, list);
      const minutes = (used.get(a.rate) || 0) + sum;
      ensure(
        minutes <= r.capacity,
        'تجاوزت ساعات العامل الساعات الشهرية المعتمدة. راجع الزيارات أو الطاقة المعتمدة.',
      );
      used.set(a.rate, minutes);
    }
  }
}
const selected = (o, keys) => Object.fromEntries(keys.split(' ').map((k) => [k, o[k]]));
function validateLink(d, s, l, scopes) {
  ensure(l.signature === s.signature, 'تغيرت الفاتورة. راجع التوزيع من جديد.');
  ensure(typeof l.recover === 'boolean' && typeof l.payroll === 'boolean', 'راجع المعالجة المحاسبية.');
  num(l.tax, s.gross);
  if (s.tax != null) ensure(s.tax === l.tax, 'الضريبة تختلف عن المستند المسجل.');
  ensure(!l.payroll || s.kind === 'expense', 'الراتب من مصروفات العمل فقط.');
  if (l.payroll) {
    ensure(!l.parts.length, 'استبعد الراتب من التوزيع المباشر.');
    return;
  }
  ensure(l.parts.length > 0 && l.parts.length <= 120, 'أضف حصة واحدة على الأقل.');
  let sum = 0;
  for (const p of l.parts) {
    text(p.visit, 180);
    text(p.scope, 180);
    text(p.category);
    text(p.service);
    const t = scopes.find((x) => x.id === p.scope);
    ensure(t, 'اختر جهة التوزيع.');
    if (s.kind === 'sale')
      ensure(
        (!s.client || t.client === s.client) && (!s.project || t.project === s.project),
        'العقد أو المشروع لا يطابق فاتورة العميل.',
      );
    num(p.gross);
    sum += p.gross;
    ensure(p.gross > 0, 'أدخل قيمة كل حصة.');
    ensure(
      Object.hasOwn(services, p.service) && (t.service === 'mixed' || t.service === p.service),
      'راجع نوع الخدمة.',
    );
    ensure(s.kind === 'sale' || Object.hasOwn(categories, p.category), 'اختر نوع التكلفة.');
    ensure(
      p.category !== 'warranty' || (t.warranty && p.service === 'maintenance'),
      'الاستبدال يتطلب صيانة بضمان ساري في بيانات العقد.',
    );
    if (s.kind === 'sale' && s.branch && t.branch)
      ensure(
        nameKey(s.branch) === nameKey(t.branch),
        'الفرع لا يطابق الفاتورة. راجع اسم الفرع في إعداد الخدمات.',
      );
    const visit = d.state.visits[p.visit];
    if (p.visit)
      ensure(
        visit && visit.scope === p.scope && visit.service === p.service,
        'الزيارة لا تتبع نفس العقد والخدمة.',
      );
  }
  ensure(sum === s.gross, 'يجب أن يطابق مجموع الحصص قيمة الفاتورة شاملة الضريبة تمامًا.');
}
export function change(d, { table, id, value }) {
  ensure(
    Object.hasOwn(blank(), table) &&
      typeof id === 'string' &&
      id.length > 0 &&
      id.length <= 180 &&
      !Object.hasOwn(Object.prototype, id),
    'مرجع غير صالح.',
  );
  const state = { ...d.state, [table]: { ...d.state[table] } },
    next = { ...d, state };
  const scopes = targets(d);
  let row = null;
  if (value == null) {
    ensure(Object.hasOwn(state[table], id), 'السجل غير موجود.');
    if (table === 'visits')
      ensure(
        !values(state.links).some((l) => l.parts.some((p) => p.visit === id)),
        'افصل الفواتير عن الزيارة أولًا.',
      );
    delete state[table][id];
  } else {
    const v = value;
    if (table === 'profiles') {
      const t = scopes.find((t) => t.id === id);
      ensure(t, 'اختر عقدًا أو مشروعًا.');
      row = selected(v, 'service branch cycle warranty minutes units revenue');
      ensure(
        Object.hasOwn(services, v.service) &&
          ['أسبوعي', 'شهري', 'ربع سنوي', 'نصف سنوي', 'سنوي', 'دفعة واحدة', 'حسب الطلب'].includes(v.cycle),
        'اختر الخدمة والدورة.',
      );
      text(v.branch);
      num(v.minutes, 1440);
      num(v.units, 1000);
      ensure(v.units > 0, 'حدّد عدد الزيارات أو التوريدات للدورة.');
      if (v.revenue != null) num(v.revenue);
      ensure(
        v.service === 'mixed' || v.service === 'maintenance' || !v.warranty,
        'ضمان الصيانة يتطلب اختيار الصيانة أو خدمة مخصصة.',
      );
      ensure(
        typeof v.warranty === 'boolean' && (t.fixedWarranty == null || v.warranty === t.fixedWarranty),
        'اتبع ضمان العقد الأصلي.',
      );
    } else if (table === 'rates') {
      row = selected(v, 'name month salary extras capacity');
      text(v.name, 80);
      ensure(v.name.trim() && date(v.month + '-01'), 'اختر العامل والشهر.');
      num(v.salary);
      num(v.extras);
      num(v.capacity, 31 * 1440);
      ensure(v.capacity > 0 && v.salary + v.extras > 0, 'أدخل تكاليف العامل وساعات الشهر.');
    } else if (table === 'visits') {
      row = selected(v, 'scope date name service approved revenue budget transport replacement externalId');
      text(v.name);
      text(v.externalId || '');
      ensure(v.name.trim() && date(v.date) && typeof v.approved === 'boolean', 'راجع اسم الزيارة وتاريخها.');
      ensure(!v.approved || v.date <= today(), 'لا تعتمد زيارة مستقبلية.');
      const t = scopes.find((x) => x.id === v.scope);
      ensure(
        t && Object.hasOwn(services, v.service) && (t.service === 'mixed' || v.service === t.service),
        'اختر جهة وخدمة متوافقتين.',
      );
      for (const key of ['revenue', 'budget', 'transport', 'replacement']) num(v[key]);
      ensure(
        !v.replacement || (t.warranty && v.service === 'maintenance'),
        'لا يمكن إدخال استبدال دون ضمان للصيانة.',
      );
      ensure(Array.isArray(v.team) && v.team.length <= 60, 'راجع فريق الزيارة.');
      row.team = v.team.map((a) => {
        const line = selected(a, 'rate planned planTravel planShared start minutes travel shared');
        text(line.rate);
        for (const k of Object.keys(line).slice(1)) num(line[k], 1440);
        return line;
      });
      ensure(
        !values(state.visits).some(
          (o) => o.id !== id && o.scope === v.scope && o.date === v.date && nameKey(o.name) === nameKey(v.name),
        ),
        'اسم الزيارة مكرر في اليوم نفسه.',
      );
    } else {
      const s = d.sources.find((x) => x.id === id);
      ensure(s, 'لم يعد المستند موجودًا.');
      row = selected(v, 'signature tax recover payroll');
      row.parts = v.parts.map((p) => selected(p, 'scope service visit category gross'));
      validateLink(next, s, row, scopes);
    }
    row.id = id;
    state[table][id] = row;
  }
  if (table !== 'links') validateLabor(state);
  if (table === 'profiles' || table === 'visits') {
    const after = targets(next);
    for (const v of values(state.visits).filter((v) => v.scope === id)) {
      const t = after.find((t) => t.id === id);
      ensure(
        t && (v.service === t.service || t.service === 'mixed') && (!v.replacement || t.warranty),
        'هناك زيارات مرتبطة. راجع الخدمة والضمان فيها أولًا.',
      );
    }
    for (const l of values(state.links)) {
      if (!l.parts.some((p) => p.scope === id || p.visit === id)) continue;
      const s = d.sources.find((s) => s.id === l.id);
      if (s) validateLink(next, s, l, after);
    }
  }
  ensure(JSON.stringify(row).length < 30000, 'قسّم العملية إلى عدد أقل من السطور.');
  return { table, id, value: row };
}
const metrics = [
  'gross',
  'sales',
  'cash',
  'direct',
  'labor',
  'travel',
  'shared',
  'transport',
  'replacement',
  'minutes',
];
export function summarize(entries, key) {
  const map = new Map();
  for (const e of entries) {
    const id = e[key] || '';
    if (!map.has(id))
      map.set(id, {
        id,
        label: e[key + 'Label'] || 'غير موزّع',
        ...Object.fromEntries(metrics.map((k) => [k, 0])),
      });
    const r = map.get(id);
    for (const k of metrics) r[k] += e[k] || 0;
    r.cost = r.direct + r.labor;
    r.profit = r.sales - r.cost;
    r.margin = r.sales ? (r.profit / r.sales) * 100 : null;
  }
  return [...map.values()].sort((a, b) => b.profit - a.profit);
}
export function compute(d) {
  const scopes = targets(d),
    byId = new Map(scopes.map((t) => [t.id, t])),
    actual = [],
    planned = [],
    issues = new Map(),
    usage = {},
    state = d.state;
  const clients = new Map(d.clients.map((c) => [c.id, c.name])),
    projects = new Map(d.projects.map((p) => [p.id, p.name]));
  function entry(p, date, branch = '') {
    const t = byId.get(p.scope),
      v = state.visits[p.visit],
      client = t?.client || '',
      clientLabel = clients.get(client) || 'بدون عميل',
      hotel = v?.fieldSite?.hotel || clientLabel,
      branchName = v?.fieldSite?.branch || branch || t?.branch || 'بدون فرع';
    return {
      date,
      month: date.slice(0, 7),
      monthLabel: date.slice(0, 7),
      scope: p.scope,
      scopeLabel: t?.label,
      client,
      clientLabel,
      branch: JSON.stringify(hotel === clientLabel ? [client, branchName] : [client, branchName, hotel]),
      branchLabel: hotel === branchName ? hotel : hotel + ' · ' + branchName,
      project: t?.project || '',
      projectLabel: projects.get(t?.project),
      service: p.service,
      serviceLabel: services[p.service],
      visit: p.visit || '',
      visitLabel: v && [v.date, v.name, t?.label].join(' · '),
    };
  }
  for (const s of d.sources) {
    let link = state.links[s.id];
    if (link)
      try {
        validateLink(d, s, link, scopes);
      } catch {
        issues.set(s.id, 'تغيّر المستند أو ارتباطه. راجع التوزيع.');
        continue;
      }
    if (link?.payroll) continue;
    if (!link && s.salary) {
      issues.set(s.id, 'مصروف رواتب محتمل. حدّد طريقة احتسابه.');
      continue;
    }
    const sale = s.kind === 'sale',
      tax = link?.tax ?? s.tax;
    if (!link && tax == null) issues.set(s.id, 'ضريبة غير محددة. تظهر القيمة مؤقتًا بالإجمالي.');
    if (!link && !sale && tax > 0) issues.set(s.id, 'حدّد قابلية استرداد الضريبة. أُدرجت مؤقتًا ضمن التكلفة.');
    const scope = link ? '' : defaultScope(s, scopes),
      t = byId.get(scope);
    if (!link && (!scope || t.type !== 'contract' || t.service === 'mixed'))
      issues.set(
        s.id,
        [issues.get(s.id), scope ? 'راجع العقد أو نوع الخدمة.' : 'حدّد جهة التوزيع.'].filter(Boolean).join(' '),
      );
    const parts = link?.parts || [{ scope, service: t?.service || '', gross: s.gross, category: 'other' }];
    const weights = parts.map((p) => p.gross);
    const amounts = split(s.gross - (sale || link?.recover ? tax || 0 : 0), weights);
    for (const [i, p] of parts.entries()) {
      const row = entry(p, s.date, s.branch);
      actual.push({
        ...row,
        source: s.id,
        category: sale ? 'sale' : p.category,
        ...(sale
          ? { sales: amounts[i], gross: p.gross }
          : {
              direct: amounts[i],
              transport: p.category === 'transport' ? amounts[i] : 0,
              replacement: p.category === 'warranty' ? amounts[i] : 0,
            }),
      });
    }
    if (sale) {
      // Allocate collections on their own dates and conserve the last halala.
      const remaining = [...weights];
      for (const payment of s.payments) {
        const balance = remaining.reduce((a, b) => a + b, 0);
        if (!balance) break;
        const current = split(Math.min(payment.amount, balance), remaining);
        parts.forEach((p, i) => {
          remaining[i] -= current[i];
          if (current[i]) actual.push({ ...entry(p, payment.date, s.branch), source: s.id, cash: current[i] });
        });
      }
    }
  }
  const visits = values(state.visits).sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id));
  for (const v of visits) {
    const base = entry({ ...v, visit: v.id }, v.date);
    planned.push({
      ...base,
      sales: v.revenue,
      direct: v.budget + v.transport + v.replacement,
      transport: v.transport,
      replacement: v.replacement,
    });
    if (v.approved) actual.push({ ...base });
    for (const a of v.team) {
      const rate = state.rates[a.rate];
      if (!rate) continue;
      const calc = (m) => Math.round(((rate.salary + rate.extras) * m) / rate.capacity);
      const used = (usage[a.rate] ??= { actual: 0, planned: 0 });
      for (const mode of ['actual', 'planned']) {
        const real = mode === 'actual';
        if (real && !v.approved) continue;
        const minutes = duration(a, real);
        if (!minutes) continue;
        const cost = calc(used[mode] + minutes) - calc(used[mode]);
        used[mode] += minutes;
        const [, travel, shared] = split(
          cost,
          real ? [a.minutes, a.travel, a.shared] : [a.planned, a.planTravel, a.planShared],
        );
        (real ? actual : planned).push({ ...base, rate: a.rate, labor: cost, minutes, travel, shared });
      }
    }
  }
  return { actual, planned, issues, usage, scopes };
}
