import {
  modes,
  labels,
  facets,
  period,
  buildStatement,
  statementCsv,
  display,
  translated,
} from './report-model.js';
import { normalizeSearch } from './office-tools.js';
import { workbook } from './report-xlsx.js';
import { printStatement } from './report-print.js';

const esc = (v) => window.esc(v);
const icon = (k) => window.ico(k);
const paths = {
  print: 'M6 9V3h12v6M6 17H3V9h18v8h-3M6 14h12v7H6ZM17 11.5h1',
  file: 'M14 3H5v18h14V8ZM14 3v5h5M9 12l6 6m0-6-6 6',
  filter: 'M3 6h5m4 0h9M3 18h10m4 0h4M10 4v4m5 8v4M3 12h12m4 0h2m-4-2v4',
  arrow: 'M19 12H5m6 6-6-6 6-6',
};
const symbol = (k) =>
  `<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"><path d="${paths[k]}"/></svg>`;
const option = (value, text) => `<option value="${esc(value)}">${esc(text)}</option>`;
const field = (label, control) => `<label><span>${esc(label)}</span>${control}</label>`;
function save(blob, name) {
  const url = URL.createObjectURL(blob),
    a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}
const pageSize = 25;
function table(m, page) {
  const head = m.columns.map(([, label]) => '<th scope="col">' + esc(label) + '</th>').join('');
  const body = m.screenRows
    .slice((page - 1) * pageSize, page * pageSize)
    .map(
      (row) =>
        '<tr>' +
        row
          .map(
            (v, i) =>
              `<td data-label="${esc(m.columns[i][1])}" class="br-${m.columns[i][0]}"><bdi ${typeof v === 'number' || i === 0 ? 'dir="ltr"' : ''}>${esc(display(v))}</bdi></td>`,
          )
          .join('') +
        '</tr>',
    )
    .join('');
  return `<div class="br-grid"><table><thead><tr>${head}</tr></thead><tbody>${body}</tbody></table></div>`;
}
function summary(m) {
  const count = m.rows.length;
  return `<div class="br-heading"><div><h2>${esc(m.title)}</h2><strong>${esc(m.subject)}</strong></div><div class="br-period"><bdi dir="ltr">${esc(m.periodText)}</bdi><span>${count} ${m.lang ? 'entries' : 'حركة'} · ${m.unit}</span></div></div>
 ${m.clientInfo ? '<p>' + esc(m.clientInfo) + '</p>' : ''}
 ${m.details ? '<p>' + esc(m.details) + '</p>' : ''}
 ${m.note ? '<p class="br-note">' + esc(m.note) + '</p>' : ''}
 <div class="br-metrics">${m.metrics.map(([label, value]) => `<div><span>${esc(label)}</span><bdi dir="ltr">${esc(display(value))}</bdi></div>`).join('')}</div>`;
}
const status = (message, key = 'reports') =>
  `<div class="br-empty">${icon(key)}<strong>${esc(message)}</strong></div>`;

export function renderReports() {
  window.setTitle('الكشوفات والتصدير', 'كشوف الحساب والمصاريف');
  const page = document.querySelector('#page');
  page.innerHTML = `<section class="br-studio" dir="rtl" aria-label="الكشوفات">
 <div id="rType" role="group" aria-label="نوع الكشف">${Object.entries(modes)
   .map(([key, [name, , svg]]) => `<button data-mode="${key}" aria-pressed="false">${icon(svg)}${name}</button>`)
   .join('')}</div>
 <form class="br-panel">
 <div class="br-line"><h2>${symbol('filter')} نطاق الكشف</h2><button type="button" id="brToggle" aria-expanded="true" aria-controls="brScope">طي</button><button type="button" id="rReset">${icon('refresh')} إعادة ضبط</button></div>
 <div id="brScope"><div class="br-range">${[
   ['month', 'هذا الشهر'],
   ['previous', 'الشهر السابق'],
   ['week', 'هذا الأسبوع'],
   ['today', 'اليوم'],
   ['year', 'هذه السنة'],
   ['all', 'من البداية'],
 ]
   .map(([k, v]) => `<button type="button" data-period="${k}">${v}</button>`)
   .join('')}</div>
 <div class="br-fields">
 <div id="brClient">${field('العميل', '<select id="rClient"></select>')}<input type="search" id="rFind" aria-label="بحث عن عميل" placeholder="ابحث بالاسم أو الرقم"></div>
 ${field('من تاريخ', '<input type="date" id="rFrom">')}${field('إلى تاريخ', '<input type="date" id="rTo" required>')}
 ${field('المشروع', '<select id="rProject"></select>')}
 <button id="runReport" class="br-primary" type="submit">عرض الكشف ${symbol('arrow')}</button>
 </div><label class="br-check" hidden><input id="rPersonal" type="checkbox"> تضمين الحساب الشخصي في الكشف الشامل</label></div>
 </form>
 <section class="br-panel br-result">
 <div id="brTools" hidden>
 <div class="br-line"><div class="br-search">${icon('search')}<input id="rParty" type="search" aria-label="بحث داخل الكشف" placeholder="ابحث بالمرجع أو الجهة أو البيان"><button id="brMore" aria-expanded="false">${symbol('filter')} <span>الفلاتر</span></button></div>
 <div class="br-actions">
 <select id="rLang" aria-label="لغة الكشف"><option value="ar">العربية</option><option value="en">English</option></select>
 <button id="rCsv">CSV</button><button id="rExcel">${symbol('file')} Excel</button>
 <button class="br-primary" id="rPrint">${symbol('print')} طباعة / PDF</button>
 </div></div>
 <div id="brFilters" hidden></div>
 <label class="br-check" hidden><input type="checkbox" id="brSeal"> إظهار الختم والتوقيع في نسخة العميل المطبوعة</label>
 </div>
 <div id="reportOut" aria-live="polite"></div><div id="brPages"></div></section></section>`;
  const root = page.querySelector('.br-studio'),
    $ = (s) => root.querySelector(s),
    all = (s) => [...root.querySelectorAll(s)];
  const today = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Riyadh' }).format(new Date());
  let type = 'client_statement',
    data = null,
    model = null,
    revision = 0,
    current = 1;
  let lookups = window.APP.lookups || {};
  const text = (message, key) => {
    $('#reportOut').innerHTML = status(message, key);
    $('#brPages').innerHTML = '';
  };
  const account = () => type === 'client_statement';
  const withClient = () => account() || ['receivables', 'transfers'].includes(type);
  const clients = () => {
    const search = normalizeSearch($('#rFind').value);
    const list = (lookups.clients || []).filter((c) =>
      normalizeSearch([c.name, c.client_no].join(' ')).includes(search),
    );
    $('#rClient').innerHTML =
      option('', !list.length ? 'لا توجد نتائج' : account() ? 'اختر العميل' : 'جميع العملاء') +
      list.map((c) => option(c.id, [c.name, c.client_no].filter(Boolean).join(' · '))).join('');
  };
  const projects = () => {
    const client = withClient() ? $('#rClient').value : '';
    const list = (lookups.projects || []).filter(
      (p) => !client || !p.client_id || String(p.client_id) === client,
    );
    $('#rProject').innerHTML = option('', 'جميع المشاريع') + list.map((p) => option(p.id, p.name)).join('');
  };
  function scope(open) {
    if (!data && !open) return;
    $('#brScope').hidden = !open;
    $('#brToggle').setAttribute('aria-expanded', String(open));
    $('#brToggle').textContent = open ? 'طي' : 'تعديل الفترة والفلاتر';
    $('#rReset').hidden = !open;
    $('#brToggle').hidden = !data;
  }
  $('#brToggle').onclick = () => scope($('#brScope').hidden);
  function invalidate() {
    revision++;
    data = model = null;
    scope(true);
    $('#runReport').disabled = false;
    $('#brTools').hidden = true;
    $('#brSeal').checked = false;
    text(
      account() && !$('#rClient').value ? 'اختر عميلًا لعرض كشف حسابه' : 'اضغط «عرض الكشف» لتحديث النتائج',
      modes[type][2],
    );
  }
  function choosePeriod(k) {
    if (k) [$('#rFrom').value, $('#rTo').value] = period(k, today);
    all('[data-period]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.period === k)));
    invalidate();
  }
  function clearLocal() {
    $('#rParty').value = '';
    for (const input of all('[data-filter]')) input.value = '';
  }
  function filters() {
    // Refreshing a period must never silently widen a filtered export.
    const previous = Object.fromEntries(all('[data-filter]').map((el) => [el.dataset.filter, el.value]));
    const selections = facets[type]
      .map((k) => {
        const values = [
          ...new Set(
            data.rows
              .map((r) => (account() && k === 'method' ? r.payment_method : r[k]) || '')
              .filter(Boolean)
              .map(String),
          ),
        ].sort((a, b) => a.localeCompare(b, 'ar'));
        if (previous[k] && !values.includes(previous[k])) values.unshift(previous[k]);
        if (!values.length) return '';
        return field(
          k === 'status' && type === 'purchases' ? 'نوع المستند' : labels[k][0],
          `<select data-filter="${k}">${option('', 'الكل')}${values.map((v) => option(v, translated(k, v, 0))).join('')}</select>`,
        );
      })
      .join('');
    $('#brFilters').innerHTML =
      selections +
      ['min', 'max']
        .map((k) =>
          field(labels[k][0] + ' (ر.س)', `<input inputmode="decimal" placeholder="0.00" data-filter="${k}">`),
        )
        .join('') +
      '<button id="rClear">مسح الفلاتر</button>';
    for (const el of all('[data-filter]')) el.value = previous[el.dataset.filter] || '';
    $('#rClear').onclick = () => {
      clearLocal();
      draw();
    };
  }
  function draw(pageNo = 1) {
    if (!data) return;
    current = pageNo;
    model = null;
    const input = { search: $('#rParty').value.trim() };
    all('[data-filter]').forEach((el) => (input[el.dataset.filter] = el.value));
    const n = Object.values(input).filter(Boolean).length;
    $('#brMore span').textContent = n ? 'الفلاتر (' + n + ')' : 'الفلاتر';
    const context = {
      project: $('#rProject').value ? $('#rProject').selectedOptions[0].text : '',
      client: withClient() && $('#rClient').value ? $('#rClient').selectedOptions[0].text : '',
    };
    try {
      const m = buildStatement(data, input, $('#rLang').value, context);
      const full = m.account && !m.partial;
      if (!m.rows.length && !full) text('لا توجد حركات مطابقة. جرّب تغيير الفترة أو مسح الفلاتر.', 'search');
      else {
        model = m;
        const pages = Math.ceil(m.rows.length / pageSize);
        $('#reportOut').innerHTML =
          `<div dir="${m.lang ? 'ltr' : 'rtl'}">${summary(m)}${m.rows.length ? table(m, current) : status(m.lang ? 'No transactions in this period' : 'لا توجد حركات خلال الفترة')}</div>`;
        $('#brPages').innerHTML =
          pages > 1
            ? `<button id="brPrev" ${current === 1 ? 'disabled' : ''}>السابق</button><bdi dir="ltr">${current} / ${pages}</bdi><button id="brNext" ${current === pages ? 'disabled' : ''}>التالي</button>`
            : '';
        if (pages > 1)
          for (const [id, d] of [
            ['#brPrev', -1],
            ['#brNext', 1],
          ])
            $(id).onclick = () => {
              draw(current + d);
              $('#reportOut').scrollIntoView({ block: 'start' });
            };
      }
    } catch (e) {
      text(e.message, 'alert');
    }
    $('#brSeal').parentElement.hidden = !model?.account || model.partial;
    if ($('#brSeal').parentElement.hidden) $('#brSeal').checked = false;
    for (const button of all('.br-actions button'))
      button.disabled = !model || (button.id === 'rCsv' && !model.rows.length);
  }
  async function run() {
    invalidate();
    if (account() && !$('#rClient').value) return;
    if (withClient() && $('#rFind').value.trim() && !$('#rClient').value)
      return text('اختر العميل من القائمة أو امسح نص البحث.', 'clients');
    const params = {
      studio: true,
      from: $('#rFrom').value,
      to: $('#rTo').value,
      project: $('#rProject').value,
      client: withClient() ? $('#rClient').value : '',
      includePersonal: type === 'all' && $('#rPersonal').checked,
    };
    if (!params.to || params.from > params.to)
      return text('حدّد تاريخ نهاية يساوي تاريخ البداية أو يأتي بعده.', 'alert');
    const version = revision;
    $('#runReport').disabled = true;
    text('جارٍ تجهيز الكشف…', 'refresh');
    try {
      const result = await window.gs('getReport', type, params);
      if (!root.isConnected || revision !== version) return;
      if (result?.type !== type || !Array.isArray(result.rows)) throw Error('تعذر قراءة الكشف. أعد المحاولة.');
      data = result;
      filters();
      $('#brTools').hidden = false;
      draw();
      scope(!model || root.clientWidth >= 540);
    } catch (e) {
      if (root.isConnected && version === revision) {
        data = model = null;
        $('#brTools').hidden = true;
        text(e.message, 'alert');
      }
    } finally {
      if (version === revision) $('#runReport').disabled = false;
    }
  }
  function setMode(key, reset = false) {
    clearLocal();
    type = key;
    all('[data-mode]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.mode === type)));
    $('#brClient').hidden = !withClient();
    $('#rPersonal').checked = false;
    $('#rPersonal').parentElement.hidden = type !== 'all';
    $('#rFind').value = '';
    clients();
    projects();
    $('#brFilters').hidden = true;
    $('#brMore').setAttribute('aria-expanded', 'false');
    if (reset) choosePeriod('month');
    else invalidate();
    if (!account()) run();
  }
  all('[data-mode]').forEach(
    (b) =>
      (b.onclick = () => {
        if (type !== b.dataset.mode) setMode(b.dataset.mode);
      }),
  );
  all('[data-period]').forEach(
    (b) =>
      (b.onclick = () => {
        choosePeriod(b.dataset.period);
        run();
      }),
  );
  $('#rReset').onclick = () => setMode(type, true);
  $('#rFind').oninput = () => {
    clients();
    projects();
    invalidate();
  };
  $('#rClient').onchange = () => {
    clearLocal();
    projects();
    run();
  };
  $('#rProject').onchange = $('#rPersonal').onchange = invalidate;
  $('#rFrom').oninput = $('#rTo').oninput = () => choosePeriod('');
  $('form').onsubmit = (e) => {
    e.preventDefault();
    run();
  };
  $('#brMore').onclick = () => {
    $('#brFilters').hidden = !$('#brFilters').hidden;
    $('#brMore').setAttribute('aria-expanded', String(!$('#brFilters').hidden));
  };
  $('#rParty').oninput = $('#brFilters').oninput = $('#rLang').onchange = () => draw();
  for (const id of ['rExcel', 'rCsv', 'rPrint'])
    $('#' + id).onclick = () => {
      if (!model) return;
      try {
        if (id === 'rPrint') printStatement(model, data, $('#brSeal').checked);
        else if (id === 'rExcel') save(workbook(model), model.name + '.xlsx');
        else save(new Blob([statementCsv(model)], { type: 'text/csv;charset=utf-8' }), model.name + '.csv');
      } catch (e) {
        window.toast(e.message, true);
      }
    };
  setMode(type, true);
  if (!lookups.clients || !lookups.projects)
    window
      .gs('getLookups')
      .then((result) => {
        if (!root.isConnected) return;
        lookups = result;
        clients();
        projects();
        invalidate();
      })
      .catch(() => text('تعذر تحميل قائمة العملاء والمشاريع. أعد فتح الكشوفات.', 'alert'));
}
