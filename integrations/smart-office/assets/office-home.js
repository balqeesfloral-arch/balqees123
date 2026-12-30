import { normalizeSearch } from './office-tools.js';
// The original office owns authentication, routing, form actions and the financial calculations.
const $ = (selector) => document.querySelector(selector);
const esc = (value) => window.esc(value);
const paths = {
  fold: 'M4 3.5h16a1.5 1.5 0 0 1 1.5 1.5v14a1.5 1.5 0 0 1-1.5 1.5H4A1.5 1.5 0 0 1 2.5 19V5A1.5 1.5 0 0 1 4 3.5ZM15 4v16M8 9l3 3-3 3',
  exit: 'M10 4h9v16h-9M14 12H3m4-4-4 4 4 4',
  back: 'M20 12H4m7 7-7-7 7-7',
  external: 'M8 5H4v15h15v-4M12 4h8v8m0-8L9 15',
  incoming: 'M18 5 6 17m0-10v10h10',
  outgoing: 'M6 17 18 5M8 5h10v10',
  home: 'M3 10 12 3l9 7v10H14.6v-6.8H9.4V20H3Z',
};
const icon = (key) =>
  Object.hasOwn(paths, key)
    ? `<svg class="i" aria-hidden="true" viewBox="0 0 24 24" stroke="currentColor" stroke-linejoin="round" stroke-linecap="round" fill="none"><path d="${paths[key]}"/></svg>`
    : window.ico(key);
const months = [
  'يناير',
  'فبراير',
  'مارس',
  'أبريل',
  'مايو',
  'يونيو',
  'يوليو',
  'أغسطس',
  'سبتمبر',
  'أكتوبر',
  'نوفمبر',
  'ديسمبر',
];
const numbers = new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 });
const numeric = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0);
const amount = (v) =>
  `<bdi class="oh-amount" dir="ltr" style="--digits:${numbers.format(numeric(v)).length}">${numbers.format(numeric(v))}</bdi> <span class="oh-unit">ر.س</span>`;
const actions = [
  ['receivables', 'مستحق'],
  ['transfers', 'حوالة'],
  ['quotes', 'عرض سعر'],
  ['contracts', 'عقد'],
  ['letters', 'خطاب'],
  ['purchases', 'شراء'],
  ['expenses', 'مصروف'],
  ['clients', 'عميل'],
];
const monthIndex = (row) => Number(row.month?.slice?.(5, 7)) - 1;
const dateParts = () =>
  new Intl.DateTimeFormat('en-US', { timeZone: 'Asia/Riyadh', year: 'numeric', month: '2-digit' }).formatToParts(
    new Date(),
  );
const part = (type) => Number(dateParts().find((x) => x.type === type).value);
function activeYearRows(rows) {
  const month = part('month');
  return rows.filter((row) => monthIndex(row) < month);
}
const chartRows = (flow) => (range === 6 ? activeYearRows(flow).slice(-6) : flow);
const dayLabel = () =>
  new Intl.DateTimeFormat('ar-SA-u-ca-gregory-nu-latn', {
    timeZone: 'Asia/Riyadh',
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(new Date());
let range = 12;

function sidebar() {
  const groups = new Map();
  for (const [key, glyph, label, group] of window.NAV) {
    const heading = key === 'portal' ? 'العمل' : group;
    if (!groups.has(heading)) groups.set(heading, []);
    groups.get(heading)
      .push(`<button type="button" data-nav="${esc(key)}" title="${esc(label)}" aria-label="${esc(label)}">
      <span class="nav-icon">${icon(glyph)}</span><span class="nav-label">${esc(label)}</span></button>`);
  }
  return Array.from(
    groups,
    ([label, items]) => `<div class="nav-group"><span>${esc(label)}</span></div>${items.join('')}`,
  ).join('');
}
function installMenuSearch(nav) {
  const form = document.createElement('div');
  form.className = 'oh-menu-search';
  form.innerHTML =
    icon('search') +
    '<input type="search" placeholder="ابحث في القائمة" aria-label="ابحث في القائمة" aria-controls="nav" autocomplete="off"><div role="status" hidden>لا يوجد قسم بهذا الاسم</div>';
  nav.before(form);
  const input = form.querySelector('input');
  const update = () => {
    const query = normalizeSearch(input.value);
    let group,
      matches = 0;
    for (const child of nav.children) {
      if (child.classList.contains('nav-group')) {
        group = child;
        group.hidden = Boolean(query);
        continue;
      }
      child.hidden = !normalizeSearch(child.textContent + ' ' + group.textContent).includes(query);
      if (!child.hidden) {
        group.hidden = false;
        matches++;
      }
    }
    form.lastElementChild.hidden = matches > 0;
    nav.scrollTop = 0;
  };
  const clear = () => {
    if (input.value) {
      input.value = '';
      update();
    }
  };
  input.addEventListener('input', update);
  input.addEventListener('keydown', (event) => {
    const first = nav.querySelector('button:not([hidden])');
    if (event.key === 'Enter' && first) first.click();
    if (event.key === 'ArrowDown' && first) {
      event.preventDefault();
      first.focus();
    }
    if (event.key === 'Escape' && input.value) {
      event.preventDefault();
      event.stopPropagation();
      clear();
    }
  });

  return clear;
}

function installNavigation() {
  const shell = $('.app'),
    side = $('#side'),
    nav = $('#nav'),
    dock = $('.mobile-dock');
  window.navHtml = sidebar;
  const clearFilter = installMenuSearch(nav);
  new MutationObserver(() => {
    if (!side.classList.contains('open')) clearFilter();
  }).observe(side, { attributes: true, attributeFilter: ['class'] });
  nav.setAttribute('aria-label', 'أقسام المكتب');
  dock.setAttribute('aria-label', 'التنقل السريع');
  side.querySelector('.brand small').textContent = 'BALQEES SMART OFFICE';
  side.querySelector('.brand-logo img').src = window.PDF_BRAND_LOGO || window.BRAND_MARK;
  const close = $('.office-side-close');
  close.setAttribute('aria-label', 'إغلاق القائمة');
  close.innerHTML = icon('close');
  const fold = document.createElement('button');
  fold.type = 'button';
  fold.className = 'oh-fold';
  fold.innerHTML = icon('fold');
  fold.setAttribute('aria-controls', 'nav');
  $('.top>div').prepend(fold);
  const toggle = (compact) => {
    clearFilter();
    document.body.classList.toggle('executive-collapsed', compact);
    fold.title = compact ? 'توسيع القائمة' : 'طي القائمة';
    fold.setAttribute('aria-label', fold.title);
    fold.setAttribute('aria-expanded', String(!compact));
  };
  toggle(false);
  try {
    toggle(localStorage.getItem('balqees-executive-sidebar') === 'collapsed');
  } catch {}
  fold.onclick = () => {
    toggle(!document.body.classList.contains('executive-collapsed'));
    try {
      localStorage.setItem(
        'balqees-executive-sidebar',
        document.body.classList.contains('executive-collapsed') ? 'collapsed' : 'expanded',
      );
    } catch {}
  };
  const footer = $('.sidefoot'),
    email = $('#userEmail'),
    logout = $('#logoutBtn'),
    density = $('#officeDensity');
  const account = document.createElement('div');
  account.className = 'oh-account';
  account.innerHTML = `<span class="cloudIcon">${icon('cloud')}</span><div><strong>سحابة بلقيس</strong></div>`;
  account.querySelector('div').append(email);
  logout.title = 'تسجيل الخروج من المكتب';
  logout.setAttribute('aria-label', logout.title);
  logout.innerHTML = icon('exit');
  account.append(logout);
  footer.replaceChildren(account, density);
  density.title = 'تغيير كثافة العرض';
  // boot supplies the dock icons after the office session has loaded.
  const home = dock.querySelector('.homeIcon');
  const atPhoneWidth = matchMedia('(max-width:1100px)');
  atPhoneWidth.addEventListener('change', () => {
    clearFilter();
    side.classList.remove('open');
  });
  $('#mobileAdd').setAttribute('aria-label', 'إضافة عملية');
  const title = window.setTitle;
  window.setTitle = (heading, caption) => {
    title(heading, caption);
    if (!home.dataset.ready) {
      home.innerHTML = icon('home');
      home.dataset.ready = 'true';
    }
    const current = window.APP.current;
    shell.dataset.officePage = current;
    for (const button of document.querySelectorAll('#nav [data-nav],.mobile-dock [data-nav]')) {
      if (button.dataset.nav === current) button.setAttribute('aria-current', 'page');
      else button.removeAttribute('aria-current');
    }
    const selected = nav.querySelector('.active');
    if (selected) {
      const top = selected.getBoundingClientRect().top - nav.getBoundingClientRect().top;
      if (top < 0 || top + selected.offsetHeight > nav.clientHeight) nav.scrollTop += top - 50;
    }
  };
  document.addEventListener(
    'click',
    (e) => {
      if (e.target.closest('[data-nav]')) {
        clearFilter();
        window.scrollTo({ top: 0, behavior: 'instant' });
      }
    },
    true,
  );
  const reload = document.createElement('button');
  reload.type = 'button';
  reload.className = 'oh-reload';
  reload.title = 'تحديث البيانات';
  reload.setAttribute('aria-label', reload.title);
  reload.innerHTML = icon('refresh');
  reload.onclick = async () => {
    reload.disabled = true;
    try {
      window.APP.dashboard = await window.gs('refreshDashboard');
      if (window.APP.current === 'dashboard') {
        renderHome();
        window.toast('تم تحديث لوحة القيادة');
      }
    } catch (error) {
      window.toast(error.message, true);
    } finally {
      reload.disabled = false;
    }
  };
  $('#quickAdd').before(reload);
}

function trend(rows, key) {
  const values = rows.slice(-7).map((row) => numeric(row[key]));
  if (values.length < 2 || values.every((x) => !x)) return '';
  const bottom = Math.min(0, ...values),
    scale = Math.max(1, Math.max(...values) - bottom);
  const points = values.map((v, i) => [(i * 200) / (values.length - 1), 42 - (37 * (v - bottom)) / scale]);
  const line = points.slice(1).reduce(
    (path, [x, y], i) => {
      const [px, py] = points[i],
        mid = (px + x) / 2;
      return path + ' C ' + mid + ' ' + py + ' ' + mid + ' ' + y + ' ' + x + ' ' + y;
    },
    'M ' + points[0].join(' '),
  );
  return `<svg class="oh-trend" viewBox="0 0 200 48" preserveAspectRatio="none" aria-hidden="true">
   <defs><linearGradient id="oh-${key}" x2="0" y2="1"><stop stop-color="currentColor" stop-opacity=".24"/><stop offset="1" stop-color="currentColor" stop-opacity="0"/></linearGradient></defs>
   <path d="${line} L200 48 H0Z" fill="url(#oh-${key})"/><path d="${line}" fill="none" stroke="currentColor" stroke-width="2" vector-effect="non-scaling-stroke"/></svg>`;
}
function summary(data, rows) {
  const k = data.kpi;
  const metric = (
    key,
    glyph,
    name,
    value,
  ) => `<button ${key === 'costs' ? 'data-costs aria-haspopup="dialog"' : 'data-nav="transfers"'} class="oh-box oh-stat oh-${key}">
    <span class="oh-stat-head"><i>${icon(glyph)}</i>${name}</span>
    <strong>${amount(value)}</strong>
    ${trend(rows, key) || '<span class="oh-quiet">' + (numeric(value) ? months[part('month') - 1] : 'لا توجد حركة مسجلة') + '</span>'}
    </button>`;
  return `<section class="oh-summary" aria-label="ملخص الحسابات">
   <button data-nav="receivables" class="oh-balance${numbers.format(numeric(k.outstanding)).length > 9 ? ' oh-large' : ''}" title="فتح سجل المستحقات">
    <span class="oh-stat-head">${icon('wallet')} إجمالي المستحقات</span>
    <strong>${amount(k.outstanding)}</strong>
    <span class="oh-arrears"><span>المتأخر</span> <b>${amount(k.overdue)}</b> <span>· ${numeric(k.overdueCount)} فاتورة</span></span>
   </button>
   ${metric('receipts', 'incoming', 'تحصيلات الشهر', k.receiptsMonth)}
   ${metric('costs', 'outgoing', 'تكاليف الشهر', k.costsMonth)}
  </section>`;
}
function shortcuts() {
  return `<section class="oh-box oh-quick" aria-label="تسجيل سريع">
    ${actions.map(([key, label]) => `<button data-create="${key}" title="إضافة ${label}" aria-label="إضافة ${label}"><span>${icon(key)}</span>${label}</button>`).join('')}
 </section>`;
}
function head(title, nav, text = 'عرض الكل') {
  return `<div class="oh-head"><h2>${title}</h2>${nav ? `<button data-nav="${nav}">${text} ${icon('back')}</button>` : ''}</div>`;
}
function priorities(k) {
  const rows = [
    ['receivables', 'alert', 'فواتير متأخرة', k.overdueCount],
    ['quotes', 'quotes', 'عروض تحتاج متابعة', k.quoteFollowups],
    ['contracts', 'contracts', 'عقود تنتهي خلال 30 يومًا', k.contractsSoon],
    ['today', 'expenses', 'تكاليف غير مرحّلة', k.unpostedCosts],
  ];
  return `<section class="oh-box oh-focus">${head('قائمة المتابعة', 'today', 'مركز اليوم')}
   ${rows.map(([nav, glyph, label, value]) => `<button data-nav="${nav}"><i>${icon(glyph)}</i><span>${label}</span><b>${numeric(value)}</b></button>`).join('')}
 </section>`;
}
const compact = new Intl.NumberFormat('en-US', { notation: 'compact', maximumFractionDigits: 1 });
function chart(flow) {
  const year = String(flow[0]?.month || '').slice(0, 4) || String(part('year'));
  const periods = chartRows(flow);
  const highest = Math.max(0, ...periods.flatMap((x) => [numeric(x.receipts), numeric(x.costs)]));
  const lowest = Math.min(0, ...periods.flatMap((x) => [numeric(x.receipts), numeric(x.costs)]));
  const unit = Math.pow(10, Math.floor(Math.log10((highest - lowest || 1) / 4)));
  const step = Math.ceil((highest - lowest || 1) / (4 * unit)) * unit;
  const min = Math.floor(lowest / step) * step,
    max = Math.ceil(highest / step) * step;
  const label = (row) => months[monthIndex(row)] || '';
  const frac = (value) => (100 * (numeric(value) - min)) / (max - min);
  const bar = (x, key) =>
    `<i class="oh-bar-${key}" style="bottom:${Math.min(frac(0), frac(x[key]))}%;height:${Math.abs(frac(x[key]) - frac(0))}%"></i>`;
  const plot =
    highest !== lowest
      ? `<div class="oh-plot" dir="ltr">
   <div class="oh-rules">${Array.from({ length: Math.round((max - min) / step) + 1 }, (_, i) => `<div><span>${compact.format(max - step * i)}</span></div>`).join('')}</div>
   ${periods
     .map(
       (
         row,
         i,
       ) => `<button type="button" data-period="${i}" aria-label="${label(row)}، التحصيلات ${numbers.format(numeric(row.receipts))}، التكاليف ${numbers.format(numeric(row.costs))}">
    ${bar(row, 'receipts')}${bar(row, 'costs')}<span>${label(row)}</span></button>`,
     )
     .join('')}
  </div><div class="oh-detail" aria-live="polite"></div>`
      : '<div class="oh-blank">لا توجد حركة مالية مسجّلة في هذه الفترة.</div>';
  return `<div class="oh-head"><h2>التدفق النقدي</h2><select aria-label="فترة التدفق النقدي"><option value="12">عام ${esc(year)}</option><option value="6" ${range === 6 ? 'selected' : ''}>آخر 6 أشهر من العام</option></select></div>
    <div class="oh-legend"><span>التحصيلات</span><span>التكاليف</span><small>بالريال السعودي</small></div>${plot}`;
}
function connectChart(flow) {
  const root = $('.oh-chart');
  const points = Array.from(root.querySelectorAll('[data-period]'));
  const visible = chartRows(flow);
  function highlight(index) {
    const selected = visible[index];
    if (!selected || !points[index]) return;
    points.forEach((button, i) => button.setAttribute('aria-pressed', String(i === index)));
    $('.oh-detail').innerHTML =
      `<b>${months[monthIndex(selected)]}</b><span>تحصيلات ${amount(selected.receipts)}</span><span>تكاليف ${amount(selected.costs)}</span>`;
  }
  for (const [i, button] of points.entries()) {
    for (const event of ['focus', 'click', 'pointerenter']) button.addEventListener(event, () => highlight(i));
  }
  const currentMonth = part('month') - 1;
  const current = visible.findIndex((r) => monthIndex(r) === currentMonth);
  highlight(current === -1 ? visible.length - 1 : current);
  root.querySelector('select').onchange = (e) => {
    range = Number(e.target.value);
    root.innerHTML = chart(flow);
    connectChart(flow);
    root.querySelector('select').focus({ preventScroll: true });
  };
}
function records(title, key, items, empty, describe) {
  return `<section class="oh-box oh-records">${head(title, key)}
  ${items?.length ? items.slice(0, 5).map(describe).join('') : `<div class="oh-blank">${empty}</div>`}</section>`;
}
function workspace() {
  return `<section class="oh-box oh-tools" id="officeWorkspace" aria-label="مركز العمل">
    <button data-search>${icon('search')} البحث في المكتب</button>
    <button data-nav="portal">${icon('wallet')} ربط الموقع والمكتب</button>
    <a href="https://balqeesfloral.vercel.app/admin/quote-requests" rel="noopener noreferrer" target="_blank">${icon('external')} طلبات تسعير الموقع</a></section>`;
}
function renderHome() {
  if (window.APP.current !== 'dashboard') return;
  window.setTitle('لوحة القيادة', dayLabel());
  const root = $('#page'),
    data = window.APP.dashboard;
  if (!data?.kpi) {
    root.innerHTML =
      '<div class="oh-loading" role="status"><div class="spin"></div>بانتظار بيانات المكتب…<button type="button">إعادة المحاولة</button></div>';
    root.querySelector('button').onclick = () => location.reload();
    return;
  }
  const flow = data.cashflow || [],
    monthsSoFar = activeYearRows(flow);
  root.innerHTML = `<div class="oh-home">
    ${summary(data, monthsSoFar)}
    ${shortcuts()}
    <div class="oh-middle"><section class="oh-box oh-chart">${chart(flow)}</section>${priorities(data.kpi)}</div>
    <div class="oh-pair">
    ${records('أعلى المتأخرات', 'receivables', data.topOverdue, 'لا توجد فواتير متأخرة.', (r) => `<div class="oh-entry"><div><strong>${esc(r.client_name)}</strong><small>استحقاق <bdi>${esc(r.due_date)}</bdi></small></div><b>${amount(r.balance)}</b></div>`)}
    ${records('أداء المشاريع', 'projects', data.projectStats, 'أضف مشروعًا لعرض تكاليفه وربحيته.', (r) => `<div class="oh-entry"><div><strong>${esc(r.name)}</strong><small>${esc(r.client_name)}${r.provisional ? ' · أولي' : ''} · مفوتر ${amount(r.billed)} · تكاليف ${amount(r.costs)}</small></div><b class="${numeric(r.profit) < 0 ? 'oh-loss' : 'oh-profit'}">${amount(r.profit)}</b></div>`)}
    </div>${workspace()}
  </div>`;
  connectChart(flow);
}
export function installOfficeHome() {
  installNavigation();
  window.renderDashboard = renderHome;
  $('#page').addEventListener('click', (e) => {
    if (!e.target.closest('.oh-home')) return;
    const action = e.target.closest('[data-create]');
    if (action) window.openForm(action.dataset.create, {});
    if (e.target.closest('[data-costs]')) {
      window.showModal(
        'تكاليف الشهر',
        'اختر السجل الذي تريد مراجعته',
        '<div class="oh-cost-links"><button data-nav="purchases">' +
          icon('purchases') +
          'المشتريات</button><button data-nav="expenses">' +
          icon('expenses') +
          'مصروفات العمل</button></div>',
      );
      $('.oh-cost-links').addEventListener('click', (event) => {
        if (event.target.closest('button')) window.closeModal();
      });
    }
    if (e.target.closest('[data-search]')) $('#officeGlobalSearch').click();
  });
}
