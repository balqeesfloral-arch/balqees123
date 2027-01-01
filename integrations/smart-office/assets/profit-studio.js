import {
  services,
  categories,
  groups,
  compute,
  monthlyMaintenance,
  change,
  summarize,
  defaultScope,
  split,
  money,
  today,
  ensure,
} from './profit-model.js';
import { period } from './report-model.js';
import { printStatement } from './report-print.js';
import { workbook } from './report-xlsx.js';
import { normalizeSearch } from './office-tools.js';
import { digits, amount } from './invoice-model.js';
const e = (v) => window.esc(v),
  values = Object.values;
const tabs = {
  report: 'نظرة عامة',
  pool: 'ربحية الصيانة الشهرية',
  links: 'توزيع الفواتير',
  visits: 'الزيارات والتوريدات',
  rates: 'تكلفة العمالة',
  profiles: 'إعداد الخدمات',
};
const types = { sale: 'فاتورة بيع', purchase: 'شراء', expense: 'مصروف عمل' };
const button = (act, label, id = '', cls = '') =>
  `<button type="button" class="${cls}" data-pf="${act}" data-id="${e(id)}">${label}</button>`;
const options = (list, value) =>
  Object.entries(list)
    .map(([k, label]) => `<option value="${e(k)}" ${String(value) === k ? 'selected' : ''}>${e(label)}</option>`)
    .join('');
const select = (name, label, list, v) =>
  `<label>${label}<select name="${name}">${options(list, v)}</select></label>`;
const input = (name, label, v = '', type = 'text') =>
  `<label>${label}<input name="${name}" value="${e(v ?? '')}" ${type === 'num' ? 'inputmode="decimal"' : 'type="' + type + '"'}></label>`;
const check = (name, label, on) =>
  `<label class="pf-check"><input name="${name}" type="checkbox" ${on ? 'checked' : ''}>${label}</label>`;
const items = (rows, label = 'name') => Object.fromEntries(rows.map((r) => [r.id, r[label]]));
const cash = (name, label, n) => input(name, label, n == null ? '' : (n / 100).toFixed(2), 'num');
const num = (name, label, n) => input(name, label, n, 'num');
const val = (f, k) => f.querySelector('[name="' + k + '"]').value;
const tick = (f, k) => f.querySelector('[name="' + k + '"]').checked;
const cents = (f, k) => {
  const n = amount(val(f, k));
  ensure(n != null, 'أدخل مبلغًا صحيحًا حتى منزلتين أو صفرًا.');
  return n;
};
const number = (f, k) => Number(digits(val(f, k)));
const time = (m) =>
  Math.floor(m / 60)
    .toString()
    .padStart(2, '0') +
  ':' +
  String(m % 60).padStart(2, '0');
const clock = (s) => {
  ensure(/^\d\d:\d\d$/.test(s), 'حدّد وقت البداية.');
  return +s.slice(0, 2) * 60 + +s.slice(3);
};
const empty = (t) => `<p class="pf-empty">${e(t)}</p>`;
const span = (label, value) => `<div><small>${label}</small><bdi>${e(value)}</bdi></div>`;
const badge = (txt, cls = '') => `<span class="pf-badge ${cls}">${e(txt)}</span>`;
const ratio = (n) => (n == null ? '—' : n.toFixed(1) + '%');
const api = async (body) => {
  const r = await fetch('/api/profit', {
    method: 'POST',
    cache: 'no-store',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const result = await r.json();
  if (!r.ok) throw Error(result.error || 'تعذّر الاتصال بالمكتب.');
  return result;
};
function exportModel(rows, sum, detail, when, subject, estimated, issues) {
  const fields = [
    ['description', subject],
    ['sales', estimated ? 'المخطط' : 'صافي المفوتر'],
    ['cash', 'المحصّل'],
    ['cost', 'التكلفة'],
    ['labor', 'منها عمالة'],
    ['profit', 'الربح'],
    ['margin', 'الهامش %'],
    ['minutes', 'الدقائق'],
    ['travel', 'وقت التنقل بالريال'],
    ['shared', 'وقت مشترك بالريال'],
    ['transport', 'نقل'],
    ['replacement', 'ضمان'],
  ];
  if (estimated) fields.splice(2, 1);
  const columns = fields.slice(0, estimated ? 6 : 7);
  const lines = rows.map((r) =>
    Object.fromEntries(
      fields.map(([k]) => [
        k,
        k === 'description'
          ? r.label
          : k === 'margin'
            ? r.margin == null
              ? '—'
              : +r.margin.toFixed(2)
            : k === 'minutes'
              ? r.minutes
              : r[k] / 100,
      ]),
    ),
  );
  return {
    title: 'تحليل الربحية' + (estimated ? ' التقديرية' : ''),
    subject,
    rows: lines,
    fields,
    columns,
    unit: 'ر.س',
    screenRows: lines.map((r) => columns.map(([k]) => r[k])),
    details: detail,
    periodText: when,
    generatedAt: new Date(Date.now() + 10800000).toISOString(),
    metrics: [
      ['الإيراد', sum.sales / 100],
      ['التكاليف', sum.cost / 100],
      ['الربح', sum.profit / 100],
      ['الهامش %', sum.margin == null ? '—' : +sum.margin.toFixed(2)],
    ],
    note: issues
      ? 'نتائج أولية. راجع المستندات المعلّقة قبل الاعتماد.'
      : estimated
        ? 'حسب الزيارات المخططة فقط'
        : 'التحصيل حسب تاريخ القبض ولا يضاف إلى الإيراد.',
  };
}
export async function renderProfit(selection = {}) {
  const host = document.createElement('div');
  host.className = 'pf';
  host.dir = 'rtl';
  document.querySelector('#page').replaceChildren(host);
  const $ = (s) => host.querySelector(s);
  let d,
    result,
    model,
    tab = 'report',
    q = '',
    status = '',
    mode = 'actual',
    group = selection.project ? 'project' : 'scope',
    range = selection.project || selection.scope ? 'all' : 'month',
    poolMonth = today().slice(0, 7);
  const filters = { ...selection };
  function dates(k) {
    const [from, to] = period(k, today());
    filters.from = from;
    filters.to = k === 'all' ? '' : to;
    if (k === 'month')
      filters.to = new Date(Date.UTC(+today().slice(0, 4), +today().slice(5, 7), 0)).toISOString().slice(0, 10);
    if (k === 'year') filters.to = today().slice(0, 4) + '-12-31';
    if (k === 'week') filters.to = new Date(Date.parse(from) + 6 * 86400000).toISOString().slice(0, 10);
  }
  dates(range);
  const scopes = () => items(result.scopes, 'label');
  const target = (id) => result.scopes.find((t) => t.id === id);
  let expanded = false;
  async function refresh() {
    host.innerHTML = empty('جارٍ ربط المستحقات بالمشتريات والزيارات…');
    try {
      d = await api({ action: 'read' });
      draw();
    } catch (err) {
      host.innerHTML = empty(err.message) + button('reload', 'إعادة المحاولة');
    }
  }
  function draw() {
    result = compute(d);
    host.innerHTML = `<header class="pf-head"><nav>${Object.entries(tabs)
      .map(([k, label]) =>
        button(
          'tab',
          label + (k === 'links' && result.issues.size ? ' · ' + result.issues.size : ''),
          k,
          k === tab ? 'pf-active' : '',
        ),
      )
      .join(
        '',
      )}</nav>${button('reload', window.ico('refresh') + ' تحديث')}</header><section class="pf-body"></section>`;
    if (tab === 'report') report();
    else if (tab === 'pool') poolReport();
    else {
      const add = tab === 'rates' ? 'إضافة عامل للشهر' : tab === 'visits' ? 'جدولة زيارة أو توريد' : '';
      $('.pf-body').innerHTML =
        `<div class="pf-bar"><h2>${tabs[tab]}</h2>${add ? button('edit', '+ ' + add, '', 'pf-main') : ''}</div>
 <p class="pf-help">${{ profiles: 'حدّد خدمة كل عقد أو مشروع وتكلفة الزيارة المخططة. لا تتغير بنود العقود الموقّعة.', visits: 'الوقت بالدقائق. تُحسب الساعات الفعلية بعد اعتماد الزيارة، وتأتي إيراداتها ومشترياتها من توزيع الفواتير.', rates: 'اختر الراتب المشترك للصيانة دون ساعات أو التوزيع التفصيلي بالساعات. اربط مصروف الراتب من توزيع الفواتير لتفادي تكراره.', links: 'وزّع الإجمالي شامل الضريبة. يخصم المكتب الضريبة القابلة للاسترداد فقط ويترك المستند الأصلي كما هو.' }[tab]}</p>
 <div class="pf-bar">${input('search', 'بحث', q, 'search')}${tab === 'links' ? select('status', 'عرض', { '': 'كل المستندات', issues: 'تحتاج مراجعة', saved: 'تم التوزيع', ...types }, status) : ''}</div><div class="pf-list"></div>`;
      $('[name=search]').oninput = (ev) => {
        q = ev.target.value;
        list();
      };
      if ($('[name=status]'))
        $('[name=status]').onchange = (ev) => {
          status = ev.target.value;
          list();
        };
      list();
    }
  }
  function poolReport() {
    const r = monthlyMaintenance(d, poolMonth, result), a = r.actual;
    const hasData = r.selectedContracts > 0;
    $('.pf-body').innerHTML = `<div class="pf-bar"><h2>ربحية الصيانة الشهرية</h2>${input('poolMonth', 'الشهر', poolMonth, 'month')}</div>
    <p class="pf-help">يجمع صافي فواتير عقود الصيانة المشتركة دون الضريبة ويطرح رواتب الفريق المشتركة والمصاريف المرتبطة بها مرة واحدة. الجدولة والحضور اختياريان لهذا التقرير.</p>
    <div class="pf-hero"><section><small>الربح بعد الرواتب والمصاريف · ر.س</small><strong dir="ltr">${hasData ? money(a.profit) : '—'}</strong><span>هامش الربح <bdi>${ratio(a.margin)}</bdi></span></section>
    ${span('صافي الفواتير المؤكدة', money(a.sales)) + span('رواتب الفريق المشتركة', money(r.sharedWages)) + span('المصاريف المباشرة', money(a.direct))}</div>
    <div class="pf-costs">${span('قيمة العقود الشهرية النشطة (تقديرية)', money(r.expected)) + span('الربح بعد الرواتب فقط (تقديري)', r.active.length ? money(r.expected - r.sharedWages) : '—') + span('عمالة أخرى موزعة بالساعات', money(a.labor - r.sharedWages)) + span('المحصّل شامل الضريبة', money(a.cash))}</div>
    ${(!r.rates.length || r.pending || r.directPending || r.payrollReview || !hasData) ? `<div class="pf-warning">النتيجة أولية: ${!hasData ? 'حدّد عقود الصيانة المشتركة. ' : ''}${!r.rates.length ? 'لم تسجل رواتب مشتركة لهذا الشهر. ' : ''}${r.pending ? 'فواتير عملاء الصيانة غير المؤكدة: ' + r.pending + '. ' : ''}${r.directPending ? 'مصاريف ومشتريات غير مراجعة في المكتب: ' + r.directPending + '. ' : ''}${r.payrollReview ? 'مصروفات رواتب تحتاج مراجعة لتفادي التكرار: ' + r.payrollReview + '. ' : ''}${button('tab', 'راجع توزيع الفواتير', 'links')}</div>` : ''}
    <div class="pf-bar"><h3>عقود الصيانة المشتركة · ${r.active.length}</h3>${button('tab', 'تحديد العقود', 'profiles')}</div>
    <div class="pf-list">${r.active.map(t => `<article><div><strong>${e(t.label)}</strong><small>${e(t.cycle)}</small></div>${span('صافي الدورة', t.revenue == null ? '—' : money(t.revenue))}</article>`).join('') || empty('اختر الصيانة المشتركة من إعداد الخدمات للعقود التي يخدمها الفريق المتنقل.')}</div>
    <div class="pf-bar"><h3>رواتب الفريق · ${r.rates.length}</h3>${button('poolRate', '+ تسجيل راتب مشترك', '', 'pf-main')}</div>
    <div class="pf-list">${r.rates.map(x => `<article><strong>${e(x.name)}</strong>${span('راتب وأعباء الشهر', money(x.salary + x.extras))}${button('poolRate', 'تعديل', x.id)}</article>`).join('') || empty('سجّل رواتب الفريق المتنقل دون إدخال الساعات.')}</div>
    <p class="pf-help">العقود المستقلة مثل الفني المخصص لعقد واحد لا تدخل هنا. تُحتسب الفواتير الموزعة المؤكدة فقط، ولا تتحول قيمة العقد التقديرية إلى مستحق تلقائي.</p>`;
    $('[name=poolMonth]').onchange = ev => { if (ev.target.value) { poolMonth = ev.target.value; poolReport(); } };
  }
  function report() {
    const estimates = mode === 'planned';
    const filter = (k, title, o) => select(k, title, { '': 'الكل', ...o }, filters[k]);
    const labels = Object.fromEntries(
      [...result.actual, ...result.planned].filter((x) => x.branch).map((x) => [x.branch, x.branchLabel]),
    );
    $('.pf-body').innerHTML =
      `<div class="pf-bar"><div class="pf-options">${button('mode', 'فعلي', 'actual', estimates ? '' : 'pf-main')}${button('mode', 'تقديري', 'planned', estimates ? 'pf-main' : '')}</div><div>${button('print', 'معاينة و PDF')}${button('excel', 'Excel')}</div></div>
 <div class="pf-fold">${button('expand', expanded ? 'إخفاء الفلاتر' : 'الفترة والمقارنة والفلاتر')}${button('reload', 'تحديث')}</div>
 <form class="pf-filters ${expanded ? 'pf-expanded' : ''}">${select('range', 'الفترة', { week: 'هذا الأسبوع', month: 'هذا الشهر', previous: 'الشهر الماضي', year: 'هذه السنة', all: 'كل الفترات', custom: 'مخصصة' }, range) + input('from', 'من', filters.from, 'date') + input('to', 'إلى', filters.to, 'date') + select('group', 'مقارنة حسب', groups, group) + filter('client', 'العميل', items(d.clients)) + filter('branch', 'الفندق والفرع', labels) + filter('project', 'المشروع', items(d.projects)) + filter('scope', 'العقد أو النطاق', scopes()) + filter('service', 'الخدمة', services)}${button('reset', 'مسح الفلاتر')}</form><div class="pf-summary"></div>`;
    const form = $('form');
    form.onsubmit = (ev) => ev.preventDefault();
    form.onchange = (ev) => {
      const { name, value } = ev.target;
      if (name === 'range') {
        range = value;
        if (value !== 'custom') dates(value);
        return report();
      }
      if (name === 'group') group = value;
      else {
        filters[name] = value;
        if (['from', 'to'].includes(name)) {
          range = 'custom';
          form.elements.range.value = range;
        }
      }
      summary();
    };
    summary();
  }
  function summary() {
    const planned = mode === 'planned',
      wrap = $('.pf-summary');
    const inRange = (date) => (!filters.from || date >= filters.from) && (!filters.to || date <= filters.to);
    const keys = ['scope', 'client', 'branch', 'project', 'service'];
    const entries = result[mode].filter(
      (x) => inRange(x.date) && keys.every((k) => !filters[k] || x[k] === filters[k]),
    );
    const rows = summarize(entries, group),
      sum = summarize(entries, 'all')[0];
    const issues = !planned && d.sources.filter((s) => inRange(s.date) && result.issues.has(s.id)).length;
    const alert = issues
      ? `<div class="pf-warning">نتيجة أولية · عدد المستندات التي تحتاج مراجعة في الفترة ${issues} ${button('issues', 'راجع التوزيع')}</div>`
      : '';
    model = null;
    for (const b of host.querySelectorAll('[data-pf=print],[data-pf=excel]')) b.disabled = !sum;
    if (!sum) {
      wrap.innerHTML =
        alert +
        empty(
          filters.from && filters.to && filters.from > filters.to
            ? 'راجع ترتيب التواريخ.'
            : planned
              ? 'أضف زيارة أو توريدًا لعرض الخطة.'
              : 'لا توجد حركات مطابقة. جرّب كل الفترات أو راجع توزيع الفواتير.',
        ) +
        button('tab', 'إعداد الخدمات', 'profiles') +
        button('tab', 'الزيارات والتوريدات', 'visits');
      return;
    }
    const detail = keys
      .filter((k) => filters[k])
      .map((k) => $('[name=' + k + ']').selectedOptions[0]?.textContent)
      .join(' · ');
    model = exportModel(
      rows,
      sum,
      detail,
      [filters.from || 'البداية', filters.to || 'النهاية'].join(' — '),
      groups[group],
      planned,
      issues,
    );
    const best = rows.find((r) => r.id && r.profit > 0),
      losses = rows.filter((r) => r.id && r.profit < 0);
    const scale = Math.max(1, ...rows.map((r) => Math.abs(r.profit)));
    const breakdown = Object.entries(categories)
      .map(([k, label]) => [label, entries.filter((r) => r.category === k).reduce((a, r) => a + r.direct, 0)])
      .filter(([, amount]) => amount);
    wrap.innerHTML = `<div class="pf-period">${e(model.periodText)} · ${e(detail || 'جميع الجهات')}</div><div class="pf-hero"><section><small>${planned ? 'الربح التقديري' : 'الربح من الفواتير'} · ر.س</small><strong dir="ltr">${money(sum.profit)}</strong><span>هامش الربح &nbsp; <bdi>${ratio(sum.margin)}</bdi></span></section>
 ${span(planned ? 'الإيرادات المخططة' : 'صافي المفوتر', money(sum.sales)) + span('إجمالي التكلفة', money(sum.cost)) + span(planned ? 'ساعات مخططة' : 'المحصّل شامل الضريبة', planned ? (sum.minutes / 60).toFixed(2) : money(sum.cash))}</div>
 ${alert}
 ${breakdown.length ? '<details class="pf-breakdown"><summary>تفاصيل التكاليف المباشرة · ' + money(sum.direct) + ' ر.س</summary><div class="pf-costs">' + breakdown.map(([k, v]) => span(k, money(v))).join('') + '</div></details>' : ''}
 <div class="pf-costs">${span('تكلفة العمالة', money(sum.labor)) + span('ساعات الفريق', (sum.minutes / 60).toFixed(2)) + span('منها وقت التنقل · ر.س', money(sum.travel)) + span('منها وقت مشترك · ر.س', money(sum.shared)) + span('مصاريف النقل', money(sum.transport)) + span('استبدال الضمان', money(sum.replacement))}</div>
 <p class="pf-help">${planned ? 'حسب التوريدات والزيارات المجدولة والرواتب الشهرية المشتركة المسجلة. لا تُسجّل الخطة قيدًا ماليًا.' : 'تُحسب المبيعات والتكاليف بتاريخ المستند، والتحصيل بتاريخ الدفعة الموزعة على الفواتير. وقت التنقل والمشترك داخل تكلفة العمالة. الرواتب المشتركة تُحمّل في أول يوم من الشهر على مستوى الخدمة فقط، لا على عقد منفرد.'}</p>
 <div class="pf-bar"><h2>مقارنة حسب ${groups[group]}</h2><small>بالريال السعودي</small></div>
 <div class="pf-rank">${best ? badge('الأعلى ربحًا · ' + best.label) : ''}${losses.length ? badge('خسارة · ' + losses.length + ' · ' + losses.at(-1).label, 'pf-loss') : ''}</div>
 <div class="pf-list">${rows
   .map(
     (
       r,
     ) => `<article class="pf-result"><div><strong>${e(r.label)}</strong><div class="pf-track"><i style="width:${(100 * Math.abs(r.profit)) / scale}%;background:${r.profit < 0 ? '#af5142' : '#b19053'}"></i></div></div>
 ${span(planned ? 'إيراد متوقع' : 'المفوتر', money(r.sales))}${planned ? '' : span('المحصّل', money(r.cash))}${span('التكاليف', money(r.cost))}${span('منها عمالة', money(r.labor))}<div class="${r.profit < 0 ? 'pf-loss' : 'pf-gain'}">${span('الربح', money(r.profit))}<small dir="ltr">${ratio(r.margin)}</small></div></article>`,
   )
   .join('')}</div>`;
  }
  function list() {
    const matches = (t) => normalizeSearch(t).includes(normalizeSearch(q));
    let rows = [];
    if (tab === 'profiles')
      rows = result.scopes.map((t) => [
        t.id,
        t.label + ' ' + t.branch + ' ' + services[t.service],
        `<div><strong>${e(t.label)}</strong><small>${e([t.branch, t.frequency, t.start, t.end].filter(Boolean).join(' · '))}</small></div>${badge(services[t.service])}${t.pool ? badge('صيانة مشتركة') : ''}${span('الدورة', t.cycle)}${span('مدة الزيارة', t.minutes ? t.minutes + ' د' : '—')}${span('صافي الدورة', t.revenue == null ? '—' : money(t.revenue))}`,
      ]);
    if (tab === 'rates')
      rows = values(d.state.rates)
        .sort((a, b) => b.month.localeCompare(a.month))
        .map((r) => {
          const used = result.usage[r.id] || { actual: 0, planned: 0 };
          return [
            r.id,
            r.name + ' ' + r.month,
            `<div><strong>${e(r.name)}</strong><small>${r.month}</small></div>${span('إجمالي الشهر', money(r.salary + r.extras))}${r.pool ? badge('راتب صيانة مشترك · يخصم مرة واحدة') + span('ساعات فعلية (اختيارية)', (used.actual / 60).toFixed(2)) : span('تكلفة الساعة', money(((r.salary + r.extras) * 60) / r.capacity)) + span('ساعات فعلية / معتمدة', (used.actual / 60).toFixed(2) + ' / ' + r.capacity / 60) + span('تكلفة غير موزعة', money(r.salary + r.extras - Math.round(((r.salary + r.extras) * used.actual) / r.capacity)))}`,
          ];
        });
    if (tab === 'visits')
      rows = values(d.state.visits)
        .sort((a, b) => b.date.localeCompare(a.date))
        .map((v) => {
          const title = target(v.scope)?.label || '';
          const calc = (k) =>
            summarize(
              result[k].filter((x) => x.visit === v.id),
              'visit',
            )[0];
          const a = calc('actual'),
            p = calc('planned');
          return [
            v.id,
            [v.date, v.name, title].join(' '),
            `<div><strong>${e(v.name)}</strong><small>${e(title)} · ${v.date}</small></div>${badge(v.approved ? 'معتمدة' : 'مجدولة')}${span('الدقائق الفعلية', a?.minutes || 0)}${span('الربح التقديري', money(p?.profit))}${span('الربح الفعلي', a ? money(a.profit) : '—')}`,
          ];
        });
    if (tab === 'links')
      rows = d.sources
        .filter(
          (s) =>
            !status ||
            status === s.kind ||
            (status === 'issues' && result.issues.has(s.id)) ||
            (status === 'saved' && d.state.links[s.id]),
        )
        .sort((a, b) => b.date.localeCompare(a.date))
        .map((s) => {
          const l = d.state.links[s.id],
            warn = result.issues.get(s.id),
            label = l?.payroll
              ? 'راتب ضمن تكلفة الساعة'
              : l
                ? l.parts.map((p) => target(p.scope)?.label).join('، ')
                : target(defaultScope(s, result.scopes))?.label;
          return [
            s.id,
            [s.ref, s.date, s.description, label, s.branch].join(' '),
            `<div><strong>${e(types[s.kind] + ' · ' + s.ref)}</strong><small>${e(s.date + ' · ' + s.description)}</small></div>${span('شامل الضريبة', money(s.gross))}${span('التوزيع', label || '—')}${badge(warn || (l ? 'تم الربط' : 'تلقائي'), warn ? 'pf-warn' : '')}`,
          ];
        });
    $('.pf-list').innerHTML =
      rows
        .filter(([, t]) => matches(t))
        .map(
          ([id, , html]) =>
            `<article>${html}${button('edit', tab === 'links' ? 'مراجعة وتوزيع' : 'تعديل', id)}</article>`,
        )
        .join('') || empty('لا توجد سجلات مطابقة.');
  }
  function editor(key, fromPool = false) {
    const table = fromPool ? 'rates' : tab,
      id = key || crypto.randomUUID(),
      old = d.state[table][id];
    const dlg = document.createElement('dialog');
    dlg.className = 'pf pf-modal';
    dlg.dir = 'rtl';
    dlg.innerHTML = `<form><header><h2>${tabs[table]}</h2>${button('close', 'إغلاق')}</header><section class="pf-content"></section><footer><p role="alert"></p>${old ? button('remove', table === 'links' ? 'فك التوزيع' : table === 'profiles' ? 'إعادة الضبط' : 'حذف', '', 'pf-loss') : ''}<button class="pf-main" type="submit">حفظ التحليل</button></footer></form>`;
    document.body.append(dlg);
    dlg.onclose = () => dlg.remove();
    const f = dlg.querySelector('form'),
      body = f.querySelector('section'),
      alert = f.querySelector('[role=alert]');
    let read;
    const error = (err) => (alert.textContent = err.message);
    if (table === 'profiles') {
      const t = target(id);
      body.innerHTML = `<h3>${e(t.label)}</h3><p>${e(t.frequency || '')}${t.contractValue ? ' · قيمة العقد المسجلة ' + money(t.contractValue) : ''}</p><div class="pf-grid">
 ${select('service', 'الخدمة', services, t.service) + input('branch', 'الفرع أو الموقع', t.branch) + select('cycle', 'دورة قيمة البيع', Object.fromEntries(['أسبوعي', 'شهري', 'ربع سنوي', 'نصف سنوي', 'سنوي', 'دفعة واحدة', 'حسب الطلب'].map((k) => [k, k])), t.cycle) + cash('revenue', 'قيمة الدورة دون الضريبة', t.revenue) + num('units', 'عدد الزيارات أو التوريدات للدورة', t.units) + num('minutes', 'مدة العمل للزيارة بالدقائق', t.minutes)}</div>
 ${check('warranty', 'ضمان استبدال النباتات' + (t.fixedWarranty != null ? ' · من العقد' : ''), t.warranty)}
 ${t.type === 'contract' ? check('pool', 'صيانة مشتركة (تضم إلى الربحية الشهرية للفريق المتنقل)', t.pool) : ''}
 <p class="pf-help">يقترح المكتب حصة كل زيارة من قيمة الدورة عند جدولتها. حدّث التقدير في الزيارات القديمة يدويًا. للعقود المخصصة اختر خدمات متعددة وحدّد الخدمة عند التوزيع.</p>`;
      f.elements.warranty.disabled = t.fixedWarranty != null;
      read = () => ({
        service: val(f, 'service'),
        branch: val(f, 'branch').trim(),
        cycle: val(f, 'cycle'),
        revenue: val(f, 'revenue') ? cents(f, 'revenue') : null,
        minutes: number(f, 'minutes'),
        units: number(f, 'units'),
        warranty: tick(f, 'warranty'),
        pool: !!f.elements.pool?.checked && val(f, 'service') === 'maintenance',
      });
    }
    if (table === 'rates') {
      const r = old || { pool: fromPool, month: fromPool ? poolMonth : undefined };
      body.innerHTML = `<div class="pf-grid">${input('worker', 'اسم العامل أو رقمه الفريد', r.name) + input('month', 'شهر التكلفة', r.month || today().slice(0, 7), 'month') + cash('salary', 'الراتب الشهري', r.salary) + cash('extras', 'أعباء شهرية إضافية', r.extras || 0) + num('hours', 'الساعات المعتمدة للشهر', r.capacity ? r.capacity / 60 : '')}</div>${check('pool', 'راتب فريق الصيانة المشترك (دون توزيع على الفنادق أو اشتراط الساعات)', r.pool)}<p class="pf-preview"></p>
 <p class="pf-help">يشمل وقت العمل المعتمد التنقل والوقت المشترك. الراتب غير الموزع يظهر منفصلًا. تعديل تكلفة الشهر يعيد حساب زياراته.</p>`;
      read = () => ({
        name: val(f, 'worker').trim(),
        month: val(f, 'month'),
        salary: cents(f, 'salary'),
        extras: cents(f, 'extras'),
        capacity: tick(f, 'pool') ? 0 : Math.round(number(f, 'hours') * 60),
        pool: tick(f, 'pool'),
      });
      const preview = () => {
        let label = 'أدخل التكلفة والساعات لحساب سعر الساعة.';
        f.elements.hours.disabled = tick(f, 'pool');
        f.elements.hours.closest('label').hidden = tick(f, 'pool');
        try {
          const v = read();
          f.elements.hours.disabled = v.pool;
          f.elements.hours.closest('label').hidden = v.pool;
          if (v.pool) label = 'خصم شهري واحد · ' + money(v.salary + v.extras) + ' ر.س';
          else if (v.capacity > 0)
            label = 'تكلفة الساعة · ' + money(((v.salary + v.extras) * 60) / v.capacity) + ' ر.س';
        } catch {}
        body.querySelector('.pf-preview').textContent = label;
      };
      f.oninput = preview;
      preview();
    }
    const serviceOptions = (t) => (!t || t.service === 'mixed' ? services : { [t.service]: services[t.service] });
    if (table === 'visits') {
      const v = old || {},
        t = target(v.scope || filters.scope);
      body.innerHTML = `<div class="pf-grid">${select('scope', 'العقد أو المشروع', { '': 'اختر الجهة', ...scopes() }, t?.id) + select('service', 'نوع الخدمة', serviceOptions(t), v.service || t?.service) + input('label', 'مرجع التوريد أو الزيارة', v.name) + input('date', 'التاريخ', v.date || today(), 'date')}</div>
 <h3>الموازنة التقديرية دون الضريبة</h3>
 <div class="pf-grid">${cash('revenue', 'قيمة البيع', v.revenue ?? (t?.revenue != null ? Math.round(t.revenue / t.units) : 0)) + cash('budget', 'شراء ومواد وأعمال مباشرة', v.budget || 0) + cash('transport', 'مصاريف النقل', v.transport || 0) + cash('replacement', 'استبدال بالضمان', v.replacement || 0)}</div>
 <div class="pf-bar"><h3>فريق العمل</h3>${button('add', '+ عامل')}</div><small>كل المدد بالدقائق. ابدأ بأول دقيقة محسوبة، ووزّع وقت الطريق المشترك مرة واحدة فقط.</small><div class="pf-parts"></div>
 ${check('approved', 'اعتماد الدقائق الفعلية لهذه الزيارة', v.approved)}
 <small>تُربط المبيعات والتكاليف الفعلية من توزيع الفواتير. احفظ الزيارة دون عامل إذا كانت توريدًا فقط.</small>`;
      const parts = body.querySelector('.pf-parts');
      const rates = () =>
        Object.fromEntries(
          values(d.state.rates)
            .filter((r) => r.month === val(f, 'date').slice(0, 7))
            .map((r) => [r.id, r.name]),
        );
      const add = (a = {}) => {
        const current = target(val(f, 'scope'));
        parts.insertAdjacentHTML(
          'beforeend',
          `<fieldset><div class="pf-grid">${
            select('rate', 'العامل', { '': 'اختر عامل الشهر', ...rates() }, a.rate) +
            input('start', 'بداية الوقت المحسوب', a.start != null ? time(a.start) : '', 'time') +
            num('planned', 'عمل مخطط', a.planned ?? current?.minutes ?? 0) +
            num('minutes', 'عمل فعلي', a.minutes || 0) +
            num('planTravel', 'تنقل مخطط', a.planTravel || 0) +
            num('travel', 'تنقل فعلي', a.travel || 0) +
            num('planShared', 'مشترك مخطط', a.planShared || 0) +
            num('shared', 'مشترك فعلي', a.shared || 0)
          }</div>${button('drop', 'إزالة العامل')}</fieldset>`,
        );
      };
      v.team?.forEach(add);
      f.elements.scope.onchange = () => {
        const current = target(val(f, 'scope'));
        f.elements.service.innerHTML = options(serviceOptions(current), current?.service);
        f.elements.revenue.value =
          current?.revenue != null ? (Math.round(current.revenue / current.units) / 100).toFixed(2) : '0';
        parts.querySelectorAll('[name=planned]').forEach((x) => (x.value = current?.minutes || 0));
      };
      f.elements.date.onchange = () =>
        parts
          .querySelectorAll('[name=rate]')
          .forEach((x) => (x.innerHTML = options({ '': 'اختر عامل الشهر', ...rates() }, x.value)));
      f.querySelector('[data-pf=add]').onclick = () => {
        if (!Object.keys(rates()).length) {
          alert.textContent = 'أضف العامل أولًا في تكلفة العمالة لشهر الزيارة.';
          return;
        }
        add();
      };
      read = () => ({
        name: val(f, 'label').trim(),
        date: val(f, 'date'),
        scope: val(f, 'scope'),
        service: val(f, 'service'),
        approved: tick(f, 'approved'),
        externalId: v.externalId || '',
        revenue: cents(f, 'revenue'),
        budget: cents(f, 'budget'),
        transport: cents(f, 'transport'),
        replacement: cents(f, 'replacement'),
        team: [...parts.children].map((x) => ({
          rate: val(x, 'rate'),
          start: !tick(f, 'approved') && !val(x, 'start') ? 0 : clock(val(x, 'start')),
          planned: number(x, 'planned'),
          minutes: number(x, 'minutes'),
          travel: number(x, 'travel'),
          shared: number(x, 'shared'),
          planTravel: number(x, 'planTravel'),
          planShared: number(x, 'planShared'),
        })),
      });
    }
    if (table === 'links') {
      const s = d.sources.find((s) => s.id === id),
        sale = s.kind === 'sale';
      const eligible = result.scopes.filter(
        (t) => !sale || ((!s.client || t.client === s.client) && (!s.project || s.project === t.project)),
      );
      body.innerHTML = `<h3>${e(types[s.kind] + ' · ' + s.ref + ' · ' + s.date)}</h3><p>${e([s.description, s.branch].filter(Boolean).join(' · '))}</p>
 <div class="pf-grid">${span('الإجمالي شامل الضريبة', money(s.gross)) + cash('tax', 'ضريبة المستند', s.tax ?? old?.tax)}</div>
 ${sale ? '' : select('recover', 'معالجة ضريبة المشتريات', { '': 'اختر المعالجة', yes: 'قابلة للاسترداد', no: 'غير قابلة للاسترداد' }, old ? (old.recover ? 'yes' : 'no') : s.tax === 0 ? 'no' : '')}
 ${s.kind === 'expense' ? check('payroll', 'الراتب محسوب ضمن تكلفة الساعات. استبعاد من التكاليف المباشرة', old?.payroll) : ''}
 <section data-distribute><div class="pf-bar"><h3>الحصص شاملة الضريبة</h3>${button('add', '+ حصة')}${button('equal', 'توزيع بالتساوي')}${button('spread', 'زيارات شهر المستند')}</div><div class="pf-parts"></div><p class="pf-preview"></p></section>`;
      f.elements.tax.readOnly = s.tax != null;
      const parts = body.querySelector('.pf-parts');
      const update = () => {
        const payroll = !!f.elements.payroll?.checked;
        body.querySelector('[data-distribute]').hidden = payroll;
        if (f.elements.recover) f.elements.recover.disabled = payroll;
        let label = 'راجع الحصص.';
        try {
          const balance = s.gross - [...parts.children].reduce((sum, x) => sum + cents(x, 'gross'), 0);
          label = balance ? 'المتبقي للتوزيع · ' + money(balance) : 'التوزيع مطابق للإجمالي';
        } catch {}
        body.querySelector('.pf-preview').textContent = label;
      };
      const visits = (scope, service) =>
        Object.fromEntries(
          values(d.state.visits)
            .filter((v) => v.scope === scope && v.service === service)
            .map((v) => [v.id, v.date + ' · ' + v.name]),
        );
      const add = (p = {}) => {
        const t = target(p.scope);
        parts.insertAdjacentHTML(
          'beforeend',
          `<fieldset><div class="pf-grid">${select('scope', 'العقد أو المشروع', { '': 'اختر الجهة', ...items(eligible, 'label') }, p.scope) + select('service', 'الخدمة', serviceOptions(t), p.service || t?.service) + select('visit', 'زيارة أو توريد', { '': 'بدون تخصيص', ...visits(p.scope, p.service || t?.service) }, p.visit) + cash('gross', 'قيمة الحصة', p.gross ?? 0) + (sale ? '' : select('category', 'نوع التكلفة', categories, p.category || 'other'))}</div>${button('drop', 'إزالة الحصة')}</fieldset>`,
        );
        const row = parts.lastElementChild,
          field = (k) => row.querySelector('[name=' + k + ']');
        field('scope').onchange = () => {
          const t = target(field('scope').value);
          field('service').innerHTML = options(serviceOptions(t), t?.service);
          field('service').onchange();
        };
        field('service').onchange = () =>
          (field('visit').innerHTML = options(
            { '': 'بدون تخصيص', ...visits(field('scope').value, field('service').value) },
            '',
          ));
        update();
      };
      if (old?.parts.length) old.parts.forEach(add);
      else add({ scope: defaultScope(s, result.scopes), gross: s.gross });
      f.querySelector('[data-pf=add]').onclick = () => add();
      f.querySelector('[data-pf=equal]').onclick = () => {
        if (!parts.children.length) return;
        split(
          s.gross,
          [...parts.children].map(() => 1),
        ).forEach((x, i) => (parts.children[i].querySelector('[name=gross]').value = (x / 100).toFixed(2)));
        update();
      };
      f.querySelector('[data-pf=spread]').onclick = () => {
        if (parts.children.length !== 1) {
          alert.textContent = 'ابدأ بحصة واحدة لاختيار العقد والخدمة.';
          return;
        }
        const scope = val(parts, 'scope'),
          service = val(parts, 'service');
        const options = values(d.state.visits).filter(
          (v) =>
            v.scope === scope && v.service === service && v.approved && v.date.slice(0, 7) === s.date.slice(0, 7),
        );
        if (!options.length) {
          alert.textContent = 'لم نجد زيارات معتمدة للجهة والخدمة في شهر المستند.';
          return;
        }
        const amounts = split(
            s.gross,
            options.map(() => 1),
          ),
          category = sale ? 'sale' : val(parts, 'category');
        parts.replaceChildren();
        alert.textContent = '';
        options.forEach((v, i) => add({ scope, service, visit: v.id, gross: amounts[i], category }));
      };
      f.oninput = update;
      update();
      read = () => {
        const payroll = !!f.elements.payroll?.checked;
        ensure(sale || payroll || val(f, 'recover'), 'حدّد قابلية استرداد الضريبة.');
        return {
          signature: s.signature,
          payroll,
          tax: payroll ? (s.tax ?? 0) : cents(f, 'tax'),
          recover: !sale && !payroll && val(f, 'recover') === 'yes',
          parts: payroll
            ? []
            : [...parts.children].map((x) => ({
                scope: val(x, 'scope'),
                service: val(x, 'service'),
                visit: val(x, 'visit'),
                category: sale ? 'sale' : val(x, 'category'),
                gross: cents(x, 'gross'),
              })),
        };
      };
    }
    let saving = false;
    async function save(remove) {
      if (saving) return;
      try {
        const edit = change(d, { table, id, value: remove ? null : read() });
        saving = true;
        f.inert = true;
        alert.textContent = 'جارٍ الحفظ…';
        d = await api({ action: 'save', version: d.version, edit });
        dlg.close();
        draw();
        window.toast('تم حفظ التحليل دون إنشاء قيد مالي.');
        window
          .gs('refreshDashboard')
          .then((x) => (window.APP.dashboard = x))
          .catch(() => {});
      } catch (err) {
        saving = false;
        f.inert = false;
        error(err);
      }
    }
    dlg.oncancel = (ev) => {
      if (saving) ev.preventDefault();
    };
    f.onsubmit = (ev) => {
      ev.preventDefault();
      save(false);
    };
    f.onclick = (ev) => {
      const action = ev.target.closest('button')?.dataset.pf;
      if (action === 'drop') {
        ev.target.closest('fieldset').remove();
        f.oninput?.();
      }
      if (action === 'close' && !saving) dlg.close();
      if (
        action === 'remove' &&
        window.confirm('إزالة هذا الإعداد من التحليل؟ سيبقى المستند المالي الأصلي محفوظًا.')
      )
        save(true);
    };
    dlg.showModal();
  }
  host.onclick = (ev) => {
    const btn = ev.target.closest('[data-pf]');
    if (!btn) return;
    const { pf, id } = btn.dataset;
    if (pf === 'reload') return refresh();
    if (pf === 'expand') {
      expanded = !expanded;
      return report();
    }
    if (pf === 'tab' || pf === 'issues') {
      tab = id || 'links';
      q = '';
      status = pf === 'issues' ? 'issues' : '';
      draw();
    }
    if (pf === 'mode') {
      mode = id;
      report();
    }
    if (pf === 'reset') {
      for (const k of Object.keys(filters)) delete filters[k];
      range = 'month';
      dates(range);
      group = 'scope';
      report();
    }
    if (pf === 'edit') editor(id);
    if (pf === 'poolRate') editor(id, true);
    if (pf === 'print' && model) printStatement(model, {}, false);
    if (pf === 'excel' && model) {
      const url = URL.createObjectURL(workbook(model)),
        a = document.createElement('a');
      a.href = url;
      a.download = 'Balqees-Profit-' + today() + '.xlsx';
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 30000);
    }
  };
  await refresh();
}
