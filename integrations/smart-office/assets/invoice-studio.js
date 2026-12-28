import * as drive from './invoice-drive.js';
import { fingerprint, readFile, preview } from './invoice-reader.js';
import { names, checkInvoice, amount, suggestDue, matchClient, invoiceKey, qrMismatch } from './invoice-model.js';
import { normalizeSearch } from './office-tools.js';

const e = (v) => window.esc(v),
  icon = (k) => window.ico(k);
const money = (n) => Number(n).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const size = (n) => (n > 1024 ** 3 ? (n / 1024 ** 3).toFixed(2) + ' GB' : (n / 1024 ** 2).toFixed(2) + ' MB');
const options = (items, empty) =>
  '<option value="">' +
  e(empty) +
  '</option>' +
  items.map((i) => '<option value="' + e(i.id) + '">' + e(i.name) + '</option>').join('');
const clients = () =>
  data.clients.map((c) => ({ ...c, name: [c.name, c.client_no].filter(Boolean).join(' · ') }));
const payState = (r) =>
  amount(r.paid) === null || !amount(r.total) || amount(r.paid) > amount(r.total)
    ? 'للمراجعة'
    : amount(r.paid) === 0
      ? 'غير مدفوعة'
      : amount(r.paid) === amount(r.total)
        ? 'مدفوعة بالكامل'
        : 'مدفوعة جزئيًا';
const payOptions = ['غير مدفوعة', 'مدفوعة جزئيًا', 'مدفوعة بالكامل'];
const choices = (list, title) =>
  options(
    list.map((name) => ({ name, id: name })),
    title,
  );
const pending = [];
let data = { clients: [], projects: [], records: [], contracts: [] },
  root,
  serial = Promise.resolve(),
  page = 1,
  ready = false;
const $ = (s) => root.querySelector(s);
const busy = (item) => item.loading || item.saving;
const today = () => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Riyadh' }).format(new Date());
const titleFor = (c) => data.clients.find((x) => String(x.id) === c)?.name;
const error = (err) => window.toast(err.message || 'حصل خطأ، أعد المحاولة.', true);
const note = (s, t) => {
  s.textContent = t;
  s.hidden = !t;
};
function duplicate(f, other) {
  return (
    data.records.find((r) => (f.no && invoiceKey(r.no) === invoiceKey(f.no)) || (f.hash && r.hash === f.hash)) ||
    pending
      .slice(0, pending.indexOf(other))
      .find((i) => (f.hash && i.fields.hash === f.hash) || (f.no && invoiceKey(i.fields.no) === invoiceKey(f.no)))
  );
}
function renderQueue() {
  if (!root.isConnected) return;
  $('#biQueue').innerHTML = pending
    .map(
      (
        i,
      ) => `<article><span class="bi-round">${icon(i.loading ? 'refresh' : 'reports')}</span><div><strong>${e(i.file.name)}</strong><small>${e(i.status)} · ${e(size(i.file.size))}</small></div>
 <button data-open="${i.id}" ${busy(i) || !i.fields.hash ? 'disabled' : ''}>مراجعة</button>
 <button data-remove="${i.id}" aria-label="إزالة من الانتظار" ${i.saving ? 'disabled' : ''}>${icon('close')}</button></article>`,
    )
    .join('');
  $('#biPending').textContent = pending.length ? 'قيد المراجعة · ' + pending.length : '';
  renderTable();
}
function due(item) {
  const f = item.fields;
  if (item.explicitDue) return;
  const guess = suggestDue(
    f,
    data.clients.find((c) => String(c.id) === f.client),
    data.contracts,
  );
  f.due = guess?.date || '';
  item.terms = guess ? guess.source + ' · ' + guess.days + ' يوم' : '';
}
function enqueue(item) {
  item.loading = true;
  item.status = 'في الانتظار';
  serial = serial
    .then(async () => {
      if (!pending.includes(item)) return;
      const progress = (msg) => {
        item.status = msg;
        renderQueue();
      };
      try {
        progress('فحص الملف');
        const hash = await fingerprint(item.file);
        item.fields.hash = hash;
        if (duplicate({ hash }, item)) {
          item.status = 'ملف مكرر، راجع القائمة أو الأرشيف';
          item.blocked = true;
          return;
        }
        const result = await readFile(item.file, item.lang, progress);
        if (!pending.includes(item)) return;
        Object.assign(item, result);
        if (result.ambiguousNumber) {
          item.blocked = true;
          item.status = 'أكثر من رقم فاتورة. افصل كل فاتورة في ملف مستقل.';
          item.warnings.push(item.status);
          return;
        }
        item.fields = { ...result.fields, hash };
        const f = item.fields;
        f.client = matchClient(data.clients, f.customer, f.branch);
        item.explicitDue = !!f.due;
        due(item);
        item.status = duplicate(f, item)
          ? 'رقم مكرر في القائمة أو الأرشيف'
          : result.needsDrive
            ? 'بانتظار قراءة Google'
            : (result.ocr ? 'قراءة Google' : 'قراءة محلية') + ' · راجع البيانات';
      } catch (err) {
        item.status = err.message;
        item.warnings = [err.message];
      } finally {
        item.loading = false;
        renderQueue();
      }
    })
    .catch(error);
}
function add(files) {
  for (const file of files) {
    const item = { file, fields: {}, id: crypto.randomUUID(), lang: $('#biLanguage').value, warnings: [] };
    pending.push(item);
    enqueue(item);
  }
  page = 1;
  renderQueue();
}
function updateConnection() {
  const q = drive.quota();
  $('#biConnect').innerHTML = icon('cloud') + (drive.connected() ? 'Drive متصل' : 'ربط Google Drive');
  $('#biSpace').textContent =
    drive.connected() && q?.usage
      ? 'المستخدم في Drive ' + size(Number(q.usage)) + (q.limit ? ' من ' + size(Number(q.limit)) : '')
      : 'بحساب المكتب · نستخدم مستندًا مؤقتًا للقراءة ثم نحذفه';
}
async function connect() {
  await drive.connect(window.APP.user?.email);
  updateConnection();
  for (const i of pending) if (i.needsDrive && !busy(i) && !i.edited) enqueue(i);
  renderQueue();
}
async function refresh() {
  const r = root;
  ready = false;
  note($('#biError'), 'جارٍ تحديث الأرشيف…');
  try {
    const result = await drive.request('list');
    if (r !== root) return;
    data = result;
    ready = true;
    note($('#biError'), '');
    for (const id of ['biPick', 'biCamera']) $('#' + id).disabled = false;
    const value = $('#biClient').value;
    $('#biClient').innerHTML = options(clients(), 'كل العملاء');
    $('#biClient').value = value;
    const totalSize = data.records.reduce((s, r) => s + Number(r.size || 0), 0);
    $('#biStored').textContent = 'الأصول المستوردة · ' + size(totalSize);
    renderQueue();
  } catch (err) {
    note($('#biError'), err.message + ' استخدم زر التحديث.');
  }
}
function renderTable() {
  const filter = Object.fromEntries(new FormData($('#biFilters')));
  const rows = [
    ...pending.map((i) => ({ ...i.fields, item: i, approval: 'قيد المراجعة' })),
    ...data.records.map((r) => ({ ...r, approval: r.imported ? 'معتمدة' : 'مسجلة سابقًا' })),
  ]
    .filter((r) => {
      const text = normalizeSearch([r.no, r.customer, titleFor(r.client), r.branch, r.item?.file.name].join(' '));
      return (
        text.includes(normalizeSearch(filter.q)) &&
        (!filter.client || String(r.client) === filter.client) &&
        (!filter.branch || normalizeSearch(r.branch).includes(normalizeSearch(filter.branch))) &&
        (!filter.payment || payState(r) === filter.payment) &&
        (!filter.approval || r.approval === filter.approval) &&
        (!filter.from || r.date >= filter.from) &&
        (!filter.to || r.date <= filter.to)
      );
    })
    .sort(
      (a, b) => Number(!!b.item) - Number(!!a.item) || String(b.date || '').localeCompare(String(a.date || '')),
    );
  const posted = rows.filter((r) => !r.item);
  $('#biStats').innerHTML = [
    ['total', 'إجمالي الفواتير'],
    ['paid', 'المدفوع'],
    ['remaining', 'المتبقي'],
  ]
    .map(
      ([key, label]) =>
        `<div><span>${label}</span><strong dir="ltr">${money(posted.reduce((s, r) => s + Math.round(100 * r[key]), 0) / 100)}</strong> <small>ر.س</small></div>`,
    )
    .join('');
  $('#biCount').textContent = rows.length + ' نتيجة · الإجماليات للمسجّل فقط';
  const count = Math.max(1, Math.ceil(rows.length / 20));
  page = Math.max(1, Math.min(page, count));
  $('#biRows').innerHTML =
    rows
      .slice((page - 1) * 20, page * 20)
      .map(
        (r) => `<article>
 <div><strong>${e(r.no || 'دون رقم')}</strong><small>${e(r.date || '—')}</small></div>
 <div><strong>${e(titleFor(r.client) || r.customer || 'اختر العميل')}</strong><small>${e(r.branch || '—')}</small></div>
 <div><bdi>${amount(r.total) != null ? money(amount(r.total) / 100) : '—'}</bdi><small>المتبقي · ${amount(r.remaining) != null ? money(amount(r.remaining) / 100) : '—'}</small></div>
 <div><strong>${e(payState(r))}</strong><small>${e(r.approval)}</small></div>
 ${r.item ? `<button data-open="${r.item.id}" ${busy(r.item) || !r.item.fields.hash ? 'disabled' : ''}>مراجعة</button>` : `<button data-record="${e(r.id)}">التفاصيل</button>`}</article>`,
      )
      .join('') || '<p>لا توجد فواتير مطابقة.</p>';
  $('#biNav').innerHTML =
    count <= 1
      ? ''
      : `<button data-dir="-1" ${page === 1 ? 'disabled' : ''}>السابق</button><bdi dir="ltr">${page} / ${count}</bdi><button data-dir="1" ${page === count ? 'disabled' : ''}>التالي</button>`;
}
function dialog(title, body) {
  const d = document.createElement('dialog');
  d.className = 'bi bi-modal';
  d.dir = 'rtl';
  d.setAttribute('aria-label', title);
  d.innerHTML = `<header><h2>${e(title)}</h2><button data-close>إغلاق</button></header>${body}`;
  document.body.append(d);
  d.addEventListener('close', () => d.remove(), { once: true });
  d.querySelector('[data-close]').onclick = () => d.close();
  d.showModal();
  return d;
}
async function paper(d, file, n = 1) {
  const host = d.querySelector('.bi-paper');
  host.textContent = 'جارٍ تحميل الأصل…';
  try {
    const { canvas, count } = await preview(file, n);
    if (!d.open) return;
    canvas.setAttribute('aria-label', 'الفاتورة الأصلية');
    const bar = document.createElement('div');
    bar.className = 'bi-actions';
    bar.innerHTML = `<button data-zoom>تكبير</button><button data-prev ${n === 1 ? 'disabled' : ''}>السابق</button><bdi dir="ltr">${n} / ${count}</bdi><button data-next ${n === count ? 'disabled' : ''}>التالي</button>`;
    const wrap = document.createElement('div');
    wrap.append(canvas);
    host.replaceChildren(bar, wrap);
    bar.querySelector('[data-zoom]').onclick = (ev) =>
      (ev.target.textContent = canvas.classList.toggle('zoom') ? 'ملاءمة' : 'تكبير');
    bar.querySelector('[data-prev]').onclick = () => paper(d, file, n - 1);
    bar.querySelector('[data-next]').onclick = () => paper(d, file, n + 1);
  } catch {
    host.textContent = 'تعذرت المعاينة. تحقق من سلامة الملف.';
  }
}
async function record(r) {
  const link = r.fileId ? 'https://drive.google.com/file/d/' + encodeURIComponent(r.fileId) + '/view' : '';
  const d = dialog(
    'الفاتورة ' + r.no,
    `<div class="bi-columns"><section class="bi-paper"></section><div class="bi-detail"><h2>${e(r.customer)}</h2>
 ${['branch', 'date', 'due', 'net', 'vat', 'total', 'paid', 'remaining'].map((k) => '<p>' + names[k] + ' &nbsp; <strong>' + e(r[k] ?? '—') + '</strong></p>').join('')}
 ${link ? `<a target="_blank" rel="noopener noreferrer" href="${link}">فتح الأصل في Drive</a> <button data-view>معاينة وتنزيل</button>` : 'لا يوجد مرفق'}</div></div>`,
  );
  const host = d.querySelector('.bi-paper');
  host.textContent = link ? 'اختر معاينة وتنزيل لقراءة المرفق الخاص.' : 'لا يوجد مرفق';
  if (!link) return;
  const show = async () => {
    if (!drive.connected()) await drive.connect(window.APP.user.email);
    updateConnection();
    const blob = await drive.downloadOriginal(r.fileId);
    if (!d.open) return;
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'Balqees-' + r.no + '.' + (blob.type === 'application/pdf' ? 'pdf' : blob.type.split('/')[1]);
    a.textContent = 'تنزيل الأصل';
    d.addEventListener('close', () => URL.revokeObjectURL(url), { once: true });
    d.querySelector('[data-view]').replaceWith(a);
    await paper(d, blob);
  };
  d.querySelector('[data-view]').onclick = () => show().catch(error);
  if (r.imported && drive.connected())
    show().catch(() => (host.textContent = 'تعذّر تحميل الملف. افتح الأصل في Drive.'));
}
const field = (key, label, type = 'text', opts = '') =>
  `<label><span>${label}</span>${opts ? `<select name="${key}">${opts}</select>` : `<input name="${key}" type="${type}" ${['net', 'total', 'paid', 'vat', 'remaining'].includes(key) ? 'inputmode="decimal"' : ''}>`}</label>`;
function review(item) {
  if (!ready || busy(item)) return;
  const f = item.fields;
  const controls =
    field('no', names.no) +
    field('date', names.date, 'date') +
    field('customer', names.customer) +
    field('branch', names.branch) +
    field('client', 'عميل المكتب', '', options(clients(), 'اختر العميل يدويًا')) +
    field('project', 'المشروع', '', options([], 'بدون مشروع')) +
    field('due', names.due, 'date') +
    '<small data-terms></small>' +
    field('vatRate', 'نسبة الضريبة % · اختياري') +
    ['net', 'vat', 'total', 'paid', 'remaining'].map((k) => field(k, names[k] + ' · ر.س')).join('');
  const d = dialog(
    'مراجعة الفاتورة',
    `<div class="bi-columns"><section class="bi-paper"></section><form>
 <div class="bi-detail"><h3>${e(item.file.name)}</h3><small>${e(item.status)}</small>
 <p class="bi-alert" data-notice hidden></p>
 ${item.raw ? '<details><summary>النص المقروء</summary><pre>' + e(item.raw) + '</pre></details>' : ''}
 ${item.qr ? '<details open><summary>بيانات QR للمقارنة</summary><p>' + e([item.qr.seller, item.qr.taxId, item.qr.date, 'الإجمالي ' + item.qr.total, 'الضريبة ' + item.qr.vat].join(' · ')) + '</p></details>' : ''}
 <div class="bi-fields">${controls}</div>
 <section data-payment hidden><h3>دفعة غير مسجلة في المكتب</h3><div class="bi-fields">${field('paymentDate', 'تاريخ القبض الفعلي', 'date') + field('method', 'طريقة الدفع', '', choices(['تحويل بنكي', 'نقدي', 'بطاقة', 'شيك', 'أخرى'], 'اختر الوسيلة')) + field('bankRef', 'مرجع الحوالة أو سند القبض')}</div></section>
 <p data-errors class="bi-alert" hidden></p><div data-review hidden></div></div>
 <footer><button type="button" data-check>مراجعة الدفعات السابقة</button><button class="bi-main" type="submit" disabled>اعتماد وتسجيل المستحقات</button></footer></form></div>`,
  );
  const q = (s) => d.querySelector(s),
    form = q('form'),
    el = (k) => form.elements.namedItem(k),
    submit = q('[type=submit]'),
    check = q('[data-check]'),
    preview = q('[data-review]');
  paper(d, item.file);
  let plan = null;
  const setProjects = () => {
    el('project').innerHTML = options(
      data.projects.filter((p) => String(p.client_id) === f.client),
      'بدون مشروع',
    );
    el('project').value = f.project || '';
  };
  setProjects();
  for (const x of form.elements) if (x.name) x.value = f[x.name] ?? '';
  const mismatch = () => qrMismatch(f, item.qr, window.APP.company?.vat_no);
  const update = () => {
    plan = null;
    preview.hidden = true;
    submit.disabled = true;
    el('due').value = f.due || '';
    q('[data-terms]').textContent = item.terms || 'يمكن تعديل تاريخ الاستحقاق';
    for (const x of form.querySelectorAll('input[name],select[name]'))
      x.classList.toggle('missing', !x.value && !['project', 'vatRate'].includes(x.name));
    note(
      q('[data-notice]'),
      [
        ...item.warnings,
        ...mismatch(),
        !f.client ? 'راجع اسم العميل والفرع واختر السجل المطابق.' : '',
        duplicate(f, item) ? 'الملف أو رقم الفاتورة موجود في الأرشيف أو قائمة الانتظار.' : '',
        f.date && f.date < today() ? 'فاتورة سابقة. طابق كل دفعة قبل الاعتماد.' : '',
      ]
        .filter(Boolean)
        .join(' '),
    );
    note(q('[data-errors]'), checkInvoice(f).join(' '));
    check.disabled = !!duplicate(f, item) || !!checkInvoice(f).length || !!item.blocked;
  };
  form.oninput = (ev) => {
    if (!ev.target.name) return;
    item.edited = true;
    const k = ev.target.name;
    f[k] = ev.target.value;
    if (k === 'client') {
      f.project = '';
      setProjects();
    }
    if (k === 'due') {
      item.explicitDue = true;
      item.terms = '';
    }
    if (['client', 'date', 'project'].includes(k)) due(item);
    if (k === 'customer' || k === 'branch') {
      el('client').value = f.client = '';
      f.project = '';
      setProjects();
      due(item);
    }
    update();
  };
  d.addEventListener('close', renderQueue, { once: true });
  d.addEventListener('cancel', (ev) => {
    if (item.saving) ev.preventDefault();
  });
  function lock(value) {
    item.saving = value;
    for (const x of d.querySelectorAll('form input,form select,form button,[data-close]')) x.disabled = value;
    if (!value) update();
  }
  check.onclick = async () => {
    lock(true);
    try {
      const result = await drive.request('review', { ...f });
      if (!d.open) return;
      lock(false);
      plan = result;
      q('[data-payment]').hidden = !plan.delta;
      preview.hidden = false;
      preview.innerHTML = `<h3>مطابقة السداد</h3><p>محسوب مسبقًا <b>${money(plan.already)}</b> · دفعة جديدة <b>${money(plan.delta)}</b> ر.س</p>
 ${plan.unchecked ? '<p class="bi-alert">تعذر فحص بصمة ' + Number(plan.unchecked) + ' من المرفقات القديمة. تحقق من عدم تكرارها قبل الاعتماد.</p>' : ''}
 ${plan.candidates.length ? '<details open><summary>حوالات للمراجعة</summary>' + plan.candidates.map((t) => '<p>' + e([t.date, t.ref, money(t.amount), t.invoice || 'غير مربوطة'].join(' · ')) + '</p>').join('') + '</details>' : ''}
 ${
   !plan.snapshot
     ? '<p>أدخل بيانات الدفعة الفعلية أعلاه ثم راجع الدفعات مجددًا.</p>'
     : `<label class="bi-confirm"><input type="checkbox" data-confirm>طابقت الأصل والفرع والضريبة والدفعات السابقة${mismatch().length ? ' وراجعت اختلاف QR' : ''}.</label>
 ${plan.delta ? '<label class="bi-confirm"><input type="checkbox" data-pay>أؤكد أن الدفعة الجديدة لم تُسجّل من قبل وأوافق على قيدها كحوالة واردة.</label>' : ''}
 ${drive.connected() ? '' : '<button type="button" data-connect>ربط Drive قبل الاعتماد</button>'}`
 }`;
      const enable = () =>
        (submit.disabled =
          !plan?.snapshot ||
          !drive.connected() ||
          !q('[data-confirm]')?.checked ||
          (!!plan?.delta && !q('[data-pay]')?.checked));
      preview.onchange = enable;
      if (q('[data-connect]'))
        q('[data-connect]').onclick = async (ev) => {
          try {
            await drive.connect(window.APP.user.email);
            ev.target.remove();
            updateConnection();
            enable();
          } catch (err) {
            note(q('[data-errors]'), err.message);
          }
        };
      preview.scrollIntoView({ block: 'nearest' });
    } catch (err) {
      lock(false);
      note(q('[data-errors]'), err.message);
    }
  };
  form.onsubmit = async (ev) => {
    ev.preventDefault();
    if (submit.disabled || !plan?.snapshot || !q('[data-confirm]')?.checked || !drive.connected()) return;
    const fields = { ...f, snapshot: plan.snapshot, confirm: true, confirmPayment: !!q('[data-pay]')?.checked };
    lock(true);
    try {
      note(q('[data-errors]'), 'حفظ الأصل في مجلد فواتير بلقيس…');
      fields.fileId = await drive.archiveOriginal(
        item.file,
        fields,
        data.clients.find((c) => String(c.id) === fields.client),
      );
      note(q('[data-errors]'), 'التحقق من الملف وتسجيل الفاتورة…');
      await drive.request('approve', fields);
      pending.splice(pending.indexOf(item), 1);
      d.close();
      window.toast('اعتمدت الفاتورة وسُجّلت في المستحقات.');
      await refresh();
      window
        .gs('refreshDashboard')
        .then((v) => (window.APP.dashboard = v))
        .catch(() => {});
    } catch (err) {
      lock(false);
      note(q('[data-errors]'), err.message);
    }
  };
  update();
}
export function renderInvoices() {
  const pageRoot = document.querySelector('#page');
  pageRoot.innerHTML = `<section class="bi" dir="rtl" id="biHome">
 <section class="bi-start">
 <div><span class="bi-brand">BALQEES &nbsp; / &nbsp; INVOICES</span><h2>استيراد الفواتير</h2>
 <p>ارفع كل فاتورة في ملف مستقل. لن يُسجّل أي مبلغ قبل اعتمادك.</p>
 <div class="bi-actions"><button id="biConnect"></button><small id="biSpace"></small></div></div>
 <section id="biDrop"><strong>اسحب ملفاتك هنا أو اخترها من جهازك</strong>
 <div class="bi-actions"><button class="bi-main" id="biPick" disabled>${icon('plus')} اختيار الملفات</button>
 <button id="biCamera" disabled><svg viewBox="0 0 24 24" stroke="currentColor" stroke-width="1.6" fill="none"><path d="M3 7h4l2-3h6l2 3h4v13H3Z"/><circle cx="12" cy="13" r="4"/></svg> تصوير</button></div>
 <small>PDF · JPG · PNG · WebP &nbsp; حتى 25 MB للملف</small>
 <label>لغة قراءة الصور <select id="biLanguage"><option value="ar">العربية</option><option value="en">English</option></select></label>
 <input hidden id="biFiles" type="file" multiple accept="application/pdf,image/jpeg,image/png,image/webp">
 <input hidden id="biPhoto" type="file" accept="image/*" capture="environment"></section></section>
 <div class="bi-line"><strong id="biPending"></strong><small>تبقى الملفات قيد المراجعة في هذه الجلسة فقط. تُحفظ الأصول في Drive عند الاعتماد.</small></div>
 <div id="biQueue"></div>
 <section class="bi-box"><div class="bi-line"><div><h2>أرشيف الفواتير</h2><small id="biStored"></small></div><button id="biRefresh">${icon('refresh')} تحديث</button></div>
 <p class="bi-alert" id="biError" role="status"></p>
 <form id="biFilters">
 ${field('q', 'البحث', 'search')}<label>العميل<select id="biClient" name="client"></select></label>
 ${field('branch', 'الفرع') + field('approval', 'الاعتماد', '', choices(['قيد المراجعة', 'معتمدة', 'مسجلة سابقًا'], 'جميع الحالات')) + field('payment', 'السداد', '', choices(payOptions, 'كل الدفعات')) + field('from', 'من', 'date') + field('to', 'إلى', 'date')}
 <button type="reset">مسح الفلاتر</button></form>
 <div id="biStats"></div><small id="biCount"></small><div id="biRows"></div><div id="biNav" class="bi-actions"></div></section></section>`;
  root = pageRoot.firstElementChild;
  page = 1;
  $('#biFilters').elements.q.placeholder = 'رقم الفاتورة أو العميل';
  $('#biFilters').onsubmit = (ev) => ev.preventDefault();
  $('#biFilters').oninput = () => {
    page = 1;
    renderTable();
  };
  $('#biFilters').onreset = () =>
    setTimeout(() => {
      page = 1;
      renderTable();
    });
  $('#biPick').onclick = () => $('#biFiles').click();
  $('#biCamera').onclick = () => $('#biPhoto').click();
  $('#biFiles').onchange = $('#biPhoto').onchange = (ev) => {
    add([...ev.target.files]);
    ev.target.value = '';
  };
  $('#biDrop').ondragover = (ev) => {
    ev.preventDefault();
    $('#biDrop').classList.add('over');
  };
  $('#biDrop').ondragleave = () => $('#biDrop').classList.remove('over');
  $('#biDrop').ondrop = (ev) => {
    ev.preventDefault();
    $('#biDrop').classList.remove('over');
    if (ready) add([...ev.dataTransfer.files]);
  };
  $('#biRefresh').onclick = refresh;
  $('#biConnect').onclick = () => connect().catch((err) => note($('#biError'), err.message));
  root.addEventListener('click', (ev) => {
    const btn = ev.target.closest('button');
    if (!btn) return;
    const d = btn.dataset;
    if (d.dir) {
      page += Number(d.dir);
      renderTable();
    }
    if (d.open) {
      const item = pending.find((i) => i.id === d.open);
      if (item) review(item);
    }
    if (d.remove) {
      const n = pending.findIndex((i) => i.id === d.remove);
      if (n >= 0 && !pending[n].saving) {
        pending.splice(n, 1);
        renderQueue();
      }
    }
    if (d.record) record(data.records.find((r) => r.id === d.record)).catch(error);
  });
  updateConnection();
  refresh();
  drive.prepare().catch(() => {});
}
