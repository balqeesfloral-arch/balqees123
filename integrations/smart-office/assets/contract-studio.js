import { showContractPrint } from './contract-print.js';
import {
  articleCount,
  articles,
  days,
  hasTreeWarranty,
  periods,
  quantities,
  scheduleText,
  serviceRows,
  titles,
} from './contract-terms.js';
import { digits, endDate, normalizeContract, readContract, statuses, total } from './contract-model.js';
import { normalizeSearch, buildCsv } from './office-tools.js';

const html = (value) =>
  String(value ?? '').replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c],
  );
const icon = (key) => window.ico(key);
const money = (n) =>
  n === '' || n == null || !Number.isFinite(+n)
    ? '—'
    : Number(n).toLocaleString('en-US', { maximumFractionDigits: 2 }) + ' ر.س';
const button = (key, label, cls = '', glyph = '') =>
  `<button type="button" class="bc-button ${cls}" data-do="${key}">${glyph ? icon(glyph) : ''}${html(label)}</button>`;
const logo = () => `<img class="bc-logo" src="${window.PDF_BRAND_LOGO || window.BRAND_MARK}" alt="بلقيس الورد">`;
const options = (items, v) =>
  items
    .map((item) => {
      const [id, label] = Array.isArray(item) ? item : [item, item];
      return `<option value="${html(id)}" ${String(id) === String(v) ? 'selected' : ''}>${html(label)}</option>`;
    })
    .join('');
const prior = {
  draw: window.drawEntity,
  open: window.openForm,
  edit: window.editRecord,
  filter: window.filterCurrent,
  print: window.printRecord,
};
const dialog = document.createElement('dialog');
dialog.id = 'bcEditor';
dialog.className = 'bc-editor';
dialog.setAttribute('aria-labelledby', 'bc-title');
document.body.append(dialog);
const $ = (selector) => dialog.querySelector(selector);
const steps = ['الأطراف والخدمة', 'المدة والقيمة', 'مواد العقد', 'الاعتماد والمراجعة'];
const pendingKey = 'balqees.contract.pending';
let rows = [],
  context,
  doc,
  record,
  step = 0,
  loading = false,
  busy = false,
  dirty = false,
  uncertain = null,
  saved = false;
const pending = () => {
  try {
    return JSON.parse(sessionStorage.getItem(pendingKey) || 'null');
  } catch {
    return null;
  }
};
function remember(p) {
  try {
    if (p)
      sessionStorage.setItem(
        pendingKey,
        JSON.stringify({ id: p.id || p.contract_request_id, token: p.contract_request_id }),
      );
    else sessionStorage.removeItem(pendingKey);
  } catch {}
}
function message(s = '', error = false) {
  const bar = $('.bc-notice');
  bar.textContent = s;
  bar.hidden = !s;
  bar.classList.toggle('bc-error', error);
}
function field(label, key, type = 'text', config = {}) {
  const v = config.value ?? doc[key] ?? '';
  const attrs = `name="${key}" aria-label="${html(label)}" ${config.hint ? 'placeholder="' + html(config.hint) + '"' : ''} maxlength="${config.max || 200}"`;
  const control =
    type === 'select'
      ? `<select ${attrs}>${options(config.items, v)}</select>`
      : type === 'textarea'
        ? `<textarea ${attrs} rows="${config.rows || 3}">${html(v)}</textarea>`
        : `<input ${attrs} type="${type === 'num' ? 'text' : type}" ${type === 'num' ? 'inputmode="decimal" dir="ltr"' : ''} value="${html(v)}">`;
  return `<label class="bc-field${config.full ? ' bc-wide' : ''}"><span>${html(label)}</span>${control}</label>`;
}
const pick = (label, key, items, full = false) => field(label, key, 'select', { items, full });
const num = (label, key, hint = '') => field(label, key, 'num', { hint });
const section = (title, body, note = '') =>
  `<section class="bc-box"><h3>${html(title)}</h3>${note ? `<p class="bc-help">${html(note)}</p>` : ''}${body}</section>`;
const grid = (body) => `<div class="bc-grid">${body}</div>`;
const hint = (s) => `<p class="bc-help">${html(s)}</p>`;
const isFlower = () => doc.kind === 'flowers';
function party(p) {
  const items = [
    p.cr && 'سجل تجاري ' + p.cr,
    p.vat && 'الرقم الضريبي ' + p.vat,
    p.address,
    p.phone,
    p.email,
    p.contact && 'مسؤول التواصل: ' + p.contact,
  ];
  return `<div class="bc-party"><strong>${html(p.name || 'لم يُحدّد العميل')}</strong>${items
    .filter(Boolean)
    .map((v) => `<bdi>${html(v)}</bdi>`)
    .join('')}</div>`;
}
function warrantyOptions() {
  if (isFlower()) return '';
  const included = hasTreeWarranty(doc);
  return `<fieldset class="bc-wide bc-days bc-warranty">
    <legend>ضمان الأشجار والنباتات التالفة</legend>
    <label><input type="radio" name="treeWarranty" value="yes" ${included ? 'checked' : ''}><span>مع الضمان</span></label>
    <label><input type="radio" name="treeWarranty" value="no" ${!included ? 'checked' : ''}><span>بدون ضمان</span></label>
    <p class="bc-help" aria-live="polite">${warrantyHint()}</p>
  </fieldset>`;
}
function warrantyHint() {
  return hasTreeWarranty(doc)
    ? 'يشمل الاستبدال دون تكلفة إذا ثبت أن التلف ناتج عن تقصير بلقيس، وفق شروط الضمان.'
    : 'يُحذف بند الضمان، ويحتاج استبدال التالف إلى عرض سعر مستقل وموافقة كتابية من العميل.';
}
function first() {
  const projects = context.projects.filter((p) => String(p.client_id) === doc.client_id);
  const client = doc.client;
  const types = [
    ['maintenance', 'صيانة ورعاية', 'أشجار داخلية وخارجية وحدائق', 'projects'],
    ['flowers', 'توريد ورد', 'زهور وفازات دورية', 'spark'],
  ];
  return (
    section(
      'نوع العقد',
      `<div class="bc-types">${types
        .map(
          ([key, title, desc, svg]) => `
    <button data-do="${key}" type="button" aria-pressed="${doc.kind === key}">${icon(svg)}<span><b>${title}</b><small>${desc}</small></span></button>`,
        )
        .join('')}</div>`,
    ) +
    section(
      'الطرف الثاني · العميل',
      grid(
        pick(
          'العميل',
          'client_id',
          [
            ['', 'اختر من سجل العملاء'],
            ...context.clients.map((c) => [c.id, c.name + (c.client_no ? ' · ' + c.client_no : '')]),
          ],
          true,
        ) +
          (doc.client_id
            ? `<div class="bc-wide">${party(client)}</div>` +
              field('ممثل العميل (اختياري)', 'representative', 'text', { hint: 'الاسم الكامل' }) +
              field('صفة الممثل (اختياري)', 'role') +
              (projects.length
                ? pick('المشروع (اختياري)', 'project_id', [
                    ['', 'دون مشروع'],
                    ...projects.map((p) => [p.id, p.name]),
                  ])
                : '') +
              field('موقع تنفيذ الخدمة', 'site', 'text', { max: 600, hint: 'العنوان أو اسم الفرع' }) +
              `<details class="bc-wide bc-contact"><summary>استكمال بيانات العميل لهذا العقد</summary>${grid(
                [
                  ['cr', 'السجل التجاري'],
                  ['vat', 'الرقم الضريبي'],
                  ['phone', 'الهاتف'],
                  ['email', 'البريد الإلكتروني'],
                  ['address', 'العنوان'],
                ]
                  .map(([k, l]) =>
                    field(l, 'client.' + k, 'text', {
                      value: client[k] || '',
                      max: k === 'address' ? 700 : 240,
                      full: k === 'address',
                    }),
                  )
                  .join(''),
              )}</details>`
            : ''),
      ),
      context.clients.length ? '' : 'أضف عميلًا أولًا من سجل العملاء.',
    ) +
    section(
      isFlower() ? 'توريد الورد وتنسيق الفازات' : 'نطاق الصيانة',
      grid(
        (isFlower()
          ? num('عدد الفازات في كل توريد', 'vases', 'مثال 4')
          : num('الأشجار الداخلية', 'indoor', '0') +
            num('الأشجار الخارجية', 'outdoor', '0') +
            num('الأحواض', 'beds', '0') +
            num('الحدائق', 'gardens', '0') +
            num('مساحة الحدائق (م²)', 'area', 'اختياري')) +
          warrantyOptions() +
          field(isFlower() ? 'مواصفات الورد والفازات وملكيتها' : 'تفاصيل نطاق الخدمة', 'scope', 'textarea', {
            full: true,
            max: 2400,
            hint: isFlower()
              ? 'الأصناف والألوان والأحجام ومواقع الفازات ومن يملكها…'
              : 'مثل الأحواض على السطح أو مواقع الأشجار…',
          }),
      ),
      isFlower()
        ? 'حدّد الكمية لكل مرة، ثم اختر عدد مرات التوريد في الخطوة التالية.'
        : 'أدخل الكميات المشمولة فقط. يمكن الجمع بين أكثر من نوع.',
    ) +
    section('الطرف الأول · بيانات المؤسسة', party(doc.company))
  );
}
function second() {
  const week = doc.unit === 'week';
  return (
    section(
      'مدة العقد',
      grid(
        field('تاريخ البداية', 'start_date', 'date') +
          pick('مدة العقد', 'months', [
            [1, 'شهر'],
            [3, '3 أشهر'],
            [6, '6 أشهر'],
            [12, 'سنة كاملة'],
            [24, 'سنتان'],
            [36, '3 سنوات'],
            [0, 'تاريخ نهاية مخصص'],
          ]) +
          field('تاريخ النهاية', 'end_date', 'date') +
          num('التنبيه الداخلي قبل الانتهاء (يوم)', 'renewal_alert_days'),
      ),
      'يشمل العقد يوم النهاية. تنص المادة الثانية على التجديد التلقائي ما لم يرد إخطار قبل ثلاثين يومًا.',
    ) +
    section(
      isFlower() ? 'مواعيد التوريد' : 'جدول الصيانة',
      grid(
        pick('تكرار العمل', 'unit', [
          ['week', 'أسبوعيًا'],
          ['month', 'شهريًا'],
        ]) +
          pick(
            isFlower() ? 'مرات التوريد' : 'عدد الزيارات',
            'frequency',
            Array.from({ length: week ? 7 : 31 }, (_, i) => i + 1),
          ) +
          (week ? num('المستهدف الشهري (اختياري)', 'target', 'حسب الاتفاق') : ''),
      ) +
        `<fieldset class="bc-days"><legend>أيام العمل</legend>${days.map((day) => `<label><input type="checkbox" name="day" value="${day}" ${doc.days.includes(day) ? 'checked' : ''}><span>${day}</span></label>`).join('')}</fieldset>` +
        hint(
          week
            ? 'اختر يومًا لكل زيارة أو اترك الأيام للاتفاق المسبق. المستهدف الشهري مستقل عن عدد أسابيع الشهر.'
            : 'اختر الأيام المناسبة للتنسيق أو اتركها للاتفاق المسبق.',
        ),
    ) +
    section(
      'القيمة المالية والسداد',
      grid(
        pick('دورة الفوترة', 'billing_cycle', Object.keys(periods)) +
          num('القيمة ' + periods[doc.billing_cycle] + ' (ر.س)', 'amount', '0.00') +
          pick('ضريبة القيمة المضافة', 'vat', [
            ['exclusive', 'المبلغ غير شامل الضريبة'],
            ['inclusive', 'المبلغ شامل الضريبة'],
          ]) +
          num('مهلة السداد من إصدار الفاتورة (يوم)', 'payment_days') +
          field('المبلغ كتابةً (اختياري)', 'words', 'text', {
            full: true,
            max: 350,
            hint: 'قيمة الدفعة الواحدة بالحروف',
          }) +
          `<div class="bc-wide" id="bcManual" ${total(doc) === null ? '' : 'hidden'}>${num('إجمالي العقد المتفق عليه (ر.س)', 'manual_total')}${hint('أدخل الإجمالي للمدة المخصصة أو دورة الفوترة غير المكتملة.')}</div>`,
      ) + '<div class="bc-total"></div>',
    )
  );
}
function clauseList(items, expand = false) {
  return items
    .map(
      ({ title, body }, i) =>
        `<details class="bc-article" ${expand || !i ? 'open' : ''}><summary>${html(title || 'بند إضافي ' + (i + 1))}</summary><p>${html(body)}</p></details>`,
    )
    .join('');
}
function currentTerms() {
  return !dirty && doc.official ? doc.official : articles(doc);
}
function third() {
  return (
    section(
      'بنود إضافية',
      doc.extra
        .map(
          (e, i) => `<div class="bc-extra">
    ${field('عنوان البند ' + (i + 1), 'extra.' + i + '.title', 'text', { value: e.title, hint: 'اختياري' })}
    ${field('نص البند ' + (i + 1), 'extra.' + i + '.body', 'textarea', { value: e.body, max: 4000, rows: 4 })}
    ${button('remove-' + i, 'حذف البند', 'bc-link')}</div>`,
        )
        .join('') + button('add', 'إضافة بند', 'bc-soft', 'plus'),
      'تظهر بعد المواد الأساسية وقبل التوقيع، وفق ترتيب إضافتها.',
    ) +
    section(
      'مواد العقد الأساسية',
      button('expand', 'فتح جميع المواد', 'bc-link') + clauseList(currentTerms()),
      isFlower()
        ? 'صياغة مقترحة لتوريد الورد مع الأحكام المشتركة من عقد الصيانة. راجعها قبل الاعتماد.'
        : hasTreeWarranty(doc)
          ? 'يشمل العقد مادة ضمان الأشجار والنباتات. يمكنك تغيير الاختيار في نطاق الصيانة.'
          : 'العقد بدون بند ضمان الأشجار والنباتات. راجع أي بنود إضافية كتبتها بخصوص الاستبدال.',
    )
  );
}
function signature(title, org, name, role) {
  return `<div><small>${title}</small><strong>${html(org)}</strong><span>${html([name, role].filter(Boolean).join(' · ') || 'الاسم ................................')}</span>
    <div class="bc-sign-line">التوقيع <i></i><span>الختم</span></div></div>`;
}
function fourth() {
  const d = doc;
  return (
    section(
      'بيانات الاعتماد',
      grid(
        field('ممثل بلقيس (اختياري)', 'signer') +
          field('صفته لدى بلقيس', 'signerRole') +
          field('ممثل العميل (اختياري)', 'representative') +
          field('صفة الممثل (اختياري)', 'role') +
          field('المسؤول في المكتب', 'responsible') +
          pick('حالة العقد', 'status', statuses) +
          field('ملاحظات داخلية', 'notes', 'textarea', {
            full: true,
            max: 2400,
            hint: 'للمكتب فقط، لا تدخل في نص العقد',
          }),
      ),
      'تسجيل الحالة لا يوقّع العقد ولا يرسله إلى العميل.',
    ) +
    `<article class="bc-paper"><div class="bc-mark">${logo()}<small>${html(record?.contract_no || 'مسودة للمراجعة')}</small></div>
    <h2>${titles[d.kind]}</h2>
    <div class="bc-pair"><div><h4>الطرف الأول</h4>${party(d.company)}<p id="bcFirstSigner"></p></div><div><h4>الطرف الثاني</h4>${party(d.client)}<p id="bcSecondSigner"></p></div></div>
    ${d.site ? '<p>موقع التنفيذ: ' + html(d.site) + '</p>' : ''}
    <h3>نطاق الخدمات</h3>${(!dirty && d.services ? d.services : serviceRows(d)).map(([name, value]) => `<p><b>${html(name)}</b> · ${html(value)}</p>`).join('')}
    <div class="bc-total"></div>
    <h3>مواد العقد</h3>${clauseList(currentTerms(), true)}
    ${d.extra.length ? '<h3>بنود إضافية</h3>' + clauseList(d.extra, true) : ''}
    <h3>الاعتماد والتوقيع</h3><div id="bcSign" class="bc-pair"></div>
  </article>`
  );
}
function updateSummary() {
  const amount = total(doc),
    value = amount ?? digits(doc.manual_total);
  if ($('#bcManual')) $('#bcManual').hidden = amount !== null;
  if ($('.bc-total'))
    $('.bc-total').textContent =
      'إجمالي العقد ' + (doc.vat === 'inclusive' ? 'شامل الضريبة' : 'قبل الضريبة') + ' · ' + money(value);
  if ($('#bcSign')) {
    $('#bcFirstSigner').textContent = doc.signer
      ? 'يمثلها ' + [doc.signer, doc.signerRole].filter(Boolean).join(' · ')
      : '';
    $('#bcSecondSigner').textContent = doc.representative
      ? 'يمثله ' + [doc.representative, doc.role].filter(Boolean).join(' · ')
      : '';
    $('#bcSign').innerHTML =
      signature('الطرف الأول', doc.company.name, doc.signer, doc.signerRole) +
      signature('الطرف الثاني', doc.client.name, doc.representative, doc.role);
  }
  const details = [
    ['العميل', doc.client.name || 'لم يُحدّد بعد'],
    ['مدة التعاقد', doc.start_date + ' — ' + doc.end_date],
    [
      'نطاق الخدمة',
      quantities(doc)
        .map(([name, v]) => name.replace('عدد ', '') + ' ' + (v || '—'))
        .join(' · ') || 'لم يُحدّد بعد',
    ],
    [isFlower() ? 'التوريد' : 'الزيارات', scheduleText(doc)],
    ...(isFlower() ? [] : [['ضمان التالف', hasTreeWarranty(doc) ? 'مشمول وفق الشروط' : 'غير مشمول']]),
    ['المواد', articleCount(doc) + ' مادة' + (doc.extra.length ? ' و' + doc.extra.length + ' إضافية' : '')],
  ];
  $('.bc-summary').innerHTML =
    `${logo()}<h3>${titles[doc.kind]}</h3><dl>${details.map(([k, v]) => `<div><dt>${k}</dt><dd>${html(v)}</dd></div>`).join('')}</dl>
    <small>إجمالي العقد ${doc.vat === 'inclusive' ? 'شامل الضريبة' : 'قبل الضريبة'}</small><strong>${money(value)}</strong>`;
}
function render(scroll = true) {
  const pos = $('.bc-scroll')?.scrollTop || 0;
  dialog.innerHTML = `<div class="bc-frame" dir="rtl"><div class="bc-head">
    <div><small>${html(record?.contract_no || 'BALQEES  /  CONTRACTS')}</small><h2 id="bc-title">${record ? 'تفاصيل العقد' : 'إنشاء عقد'}</h2></div>
    ${button('close', 'إغلاق', 'bc-link', 'close')}</div>
    <nav class="bc-steps" aria-label="مراحل إعداد العقد">${steps.map((label, i) => `<button type="button" data-do="step-${i}" ${i === step ? 'aria-current="step"' : ''}><b>0${i + 1}</b>${label}</button>`).join('')}</nav>
    <div class="bc-scroll"><div class="bc-content"><main>${[first, second, third, fourth][step]()}</main><aside class="bc-summary"></aside></div></div>
    <div class="bc-notice" role="alert" hidden></div>
    <div class="bc-foot">${step ? button('back', 'السابق') : ''}${step < 3 ? button('next', step === 2 ? 'مراجعة العقد' : 'التالي', 'bc-primary') : ''}
      ${step === 3 ? button('print', 'معاينة وطباعة', 'bc-soft') : ''}
      ${button('save', doc.status === 'مسودة' ? 'حفظ المسودة' : 'حفظ العقد', step === 3 ? 'bc-primary' : 'bc-soft', 'cloud')}</div></div>`;
  updateSummary();
  if (!scroll) $('.bc-scroll').scrollTop = pos;
}
dialog.addEventListener('input', (e) => {
  const field = e.target,
    key = field.name;
  if (!key || busy || uncertain) return;
  dirty = true;
  message();
  const [group, sub, attr] = key.split('.');
  if (key === 'treeWarranty') {
    doc.treeWarranty = field.value === 'yes';
    $('.bc-warranty .bc-help').textContent = warrantyHint();
  } else if (group === 'client') doc.client[sub] = field.value;
  else if (group === 'extra') doc.extra[sub][attr] = field.value;
  else if (key === 'day')
    doc.days = days.filter((day) => dialog.querySelector('input[value="' + day + '"]').checked);
  else doc[key] = field.inputMode === 'decimal' ? digits(field.value) : field.value;
  if (key === 'client_id') {
    const c = context.clients.find((r) => String(r.id) === doc.client_id);
    doc.client = c ? { ...c } : {};
    doc.project_id = doc.site = doc.representative = doc.role = '';
    render(false);
    return;
  }
  if (key === 'unit') {
    doc.frequency = doc.unit === 'week' ? 2 : 4;
    doc.days = [];
    doc.target = '';
  }
  if (key === 'frequency') doc.target = '';
  if (key === 'amount') {
    doc.words = '';
    doc.manual_total = '';
    $('[name=words]').value = '';
    $('[name=manual_total]').value = '';
  }
  if (key === 'end_date') {
    doc.months = 0;
    $('[name=months]').value = '0';
  }
  if (key === 'months' || key === 'start_date') {
    doc.months = +doc.months;
    if (doc.months) doc.end_date = $('[name=end_date]').value = endDate(doc.start_date, doc.months);
  }
  if (['billing_cycle', 'start_date', 'end_date', 'months'].includes(key)) {
    doc.manual_total = '';
    $('[name=manual_total]').value = '';
  }
  if (['unit', 'billing_cycle', 'status'].includes(key)) {
    render(false);
    return;
  }
  updateSummary();
});
function go(next) {
  if (next > step) {
    try {
      if (!doc.client_id) throw Error('اختر العميل من السجل.');
      if (!quantities(doc).some(([, v]) => +digits(v) > 0))
        throw Error(isFlower() ? 'أدخل عدد الفازات.' : 'أدخل الكميات المشمولة بالصيانة.');
      if (next >= 2) normalizeContract({ ...doc, status: 'مسودة', extra: next === 2 ? [] : doc.extra });
    } catch (e) {
      message(e.message, true);
      return;
    }
  }
  step = next;
  render();
  $('.bc-steps [aria-current]').focus({ preventScroll: true });
}
function close() {
  if (busy) return;
  if (
    dirty &&
    !confirm(
      uncertain
        ? 'لم يتم تأكيد الحفظ. سيبقى المرجع للتحقق منه في السجل. هل تود الإغلاق؟'
        : 'لديك تعديلات غير محفوظة. هل تريد إغلاق العقد؟',
    )
  )
    return;
  dialog.close();
}
dialog.addEventListener('cancel', (e) => {
  e.preventDefault();
  close();
});
dialog.addEventListener('close', () => {
  dialog.replaceChildren();
  doc = context = record = uncertain = null;
});
window.addEventListener('beforeunload', (e) => {
  if (dialog.open && (dirty || busy)) {
    e.preventDefault();
    e.returnValue = '';
  }
});
document.addEventListener(
  'keydown',
  (e) => {
    if (
      dialog.open &&
      (e.ctrlKey || e.metaKey) &&
      e.key.toLowerCase() === 'p' &&
      !document.querySelector('.bc-print[open]')
    ) {
      e.preventDefault();
      if (!busy && !uncertain) {
        if (step !== 3) go(3);
        if (step === 3) $('[data-do=print]').click();
      }
      return;
    }
    if (dialog.open && (e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
      e.preventDefault();
      e.stopImmediatePropagation();
    }
  },
  true,
);
dialog.addEventListener('click', (e) => {
  const btn = e.target.closest('[data-do]');
  if (!btn || busy) return;
  const key = btn.dataset.do;
  if (key === 'close') return close();
  if (key === 'save') return save();
  if (uncertain) return;
  if (key === 'print') {
    try {
      if (!dirty && record) return window.printRecord('contracts', record);
      showContractPrint(record, doc);
    } catch (err) {
      message(err.message, true);
    }
    return;
  }
  if (key.startsWith('step-')) return go(+key.slice(5));
  if (key === 'next' || key === 'back') return go(step + (key === 'next' ? 1 : -1));
  if (Object.hasOwn(titles, key) && doc.kind !== key) {
    if (
      (dirty || record) &&
      !confirm('تغيير نوع العقد يعيد ضبط الكميات والمواصفات والزيارات والبنود الإضافية. هل تريد المتابعة؟')
    )
      return;
    Object.assign(doc, {
      kind: key,
      treeWarranty: true,
      scope: '',
      indoor: '',
      outdoor: '',
      area: '',
      gardens: '',
      beds: '',
      vases: '',
      extra: [],
      days: [],
      unit: key === 'flowers' ? 'month' : 'week',
      frequency: key === 'flowers' ? 4 : 3,
      target: key === 'flowers' ? '' : 12,
    });
    dirty = true;
    render(false);
  }
  if (key === 'expand') {
    const items = dialog.querySelectorAll('.bc-article');
    const expand = Array.from(items).some((el) => !el.open);
    items.forEach((el) => (el.open = expand));
    btn.textContent = expand ? 'طي جميع المواد' : 'فتح جميع المواد';
  }
  if (key === 'add') {
    if (doc.extra.length >= 30) return message('الحد الأقصى 30 بندًا إضافيًا.', true);
    doc.extra.push({ title: '', body: '' });
    dirty = true;
    render(false);
    $('[name="extra.' + (doc.extra.length - 1) + '.title"]').focus();
  }
  if (key.startsWith('remove-')) {
    const index = +key.slice(7);
    if (doc.extra[index].body && !confirm('حذف هذا البند من العقد؟')) return;
    doc.extra.splice(index, 1);
    dirty = true;
    render(false);
  }
});
function lock() {
  for (const n of dialog.querySelectorAll('button,input,select,textarea'))
    n.disabled = busy || (!!uncertain && !['close', 'save'].includes(n.dataset.do));
  if (uncertain) $('[data-do=save]').textContent = saved ? 'التحقق من الحفظ' : 'إعادة محاولة الحفظ';
}
async function openEditor(row = {}, review = false) {
  if (loading || dialog.open) return;
  loading = true;
  dirty = false;
  dialog.innerHTML = '<div class="bc-loading" role="status">جارٍ تحميل بيانات العقد…</div>';
  dialog.showModal();
  try {
    context = await window.gs('getContractData', row.id || '');
    if (!dialog.open) return;
    if (row.id && !context.record) throw Error('لم يُعثر على العقد. حدّث السجل.');
    record = context.record;
    doc = readContract(record, context.company);
    step = review ? 3 : 0;
    dirty = busy = saved = false;
    uncertain = null;
    render();
  } catch (e) {
    dialog.close();
    window.toast(e.message, true);
  } finally {
    loading = false;
  }
}
async function save() {
  if (busy) return;
  if (!uncertain) {
    let data;
    try {
      if (doc.status !== 'مسودة' && step !== 3) {
        go(3);
        if (step === 3) message('راجع العقد ثم اضغط حفظ العقد.');
        return;
      }
      data = normalizeContract(doc);
    } catch (e) {
      message(e.message, true);
      return;
    }
    uncertain = {
      id: record?.id,
      version: record?.version,
      contract_request_id: crypto.randomUUID(),
      contract_details: data,
    };
    remember(uncertain);
  }
  const p = uncertain;
  busy = true;
  lock();
  message('جارٍ حفظ العقد والتحقق من السجل…');
  try {
    let result;
    if (!saved) {
      saved = true;
      const response = await fetch('/api/balqees', {
        method: 'POST',
        credentials: 'same-origin',
        cache: 'no-store',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'saveRecord', args: ['contracts', p] }),
        signal: AbortSignal.timeout(55000),
      });
      const body = await response.json();
      if (!response.ok || !body.ok) {
        if ([400, 401, 403, 409].includes(response.status)) {
          uncertain = null;
          saved = false;
          remember(null);
          render(false);
          message(body.error || 'تعذر حفظ العقد.', true);
          return;
        }
        throw Error('تعذر التأكيد');
      }
      result = body.data.record;
    }
    if (!result) result = (await window.gs('getContractData', p.id || p.contract_request_id)).record;
    complete(result);
  } catch {
    try {
      const checked = await window.gs('getContractData', p.id || p.contract_request_id);
      if (
        (!p.id && !checked.record) ||
        (p.id && checked.record && Number(p.version) === Number(checked.record.version))
      ) {
        saved = false;
        message('لم يظهر الحفظ في السجل. يمكنك إعادة المحاولة بنفس المرجع.', true);
      } else complete(checked.record);
    } catch {
      message('لم يتأكد الحفظ. تحقّق من السجل قبل إنشاء عقد بديل.', true);
    }
  } finally {
    busy = false;
    lock();
  }
}
function complete(result) {
  const d = readContract(result, context.company);
  if (!result || d.request_id !== uncertain.contract_request_id) throw Error('لم يظهر التأكيد');
  doc = d;
  record = result;
  dirty = saved = false;
  uncertain = null;
  remember(null);
  step = 3;
  render();
  message('تم حفظ العقد برقم ' + record.contract_no + ' · ' + doc.status);
  if (window.APP.current === 'contracts') {
    const others = rows.filter((r) => r.id !== record.id);
    window.APP.rows = [record, ...others];
    draw(window.APP.rows);
  }
  window.refreshDataLight?.();
}
function draw(data) {
  rows = data;
  window.setTitle('العقود', 'إعداد العقود ومتابعة المدد والتجديدات');
  const root = document.createElement('div');
  root.className = 'bc-office';
  root.dir = 'rtl';
  const iso = window.todayISO(),
    soon = new Date(Date.parse(iso) + 30 * 86400000).toISOString().slice(0, 10);
  const summary = [
    ['العقود السارية', rows.filter((r) => r.status === 'ساري').length],
    [
      'تنتهي خلال 30 يومًا',
      rows.filter((r) => r.status === 'ساري' && r.end_date >= iso && r.end_date <= soon).length,
    ],
    ['المسودات', rows.filter((r) => r.status === 'مسودة').length],
  ];
  root.innerHTML = `<section class="bc-hero"><div><small>BALQEES &nbsp; / &nbsp; CONTRACTS</small><h2>سجلّ العقود</h2>
    <p>توريد الورد والفازات · صيانة الأشجار والحدائق</p></div>
    <div class="bc-actions">${button('create', 'إنشاء عقد', 'bc-primary', 'plus')}${button('upload', 'تسجيل عقد مرفق', 'bc-soft', 'archive')}</div></section>
    <div class="bc-stats">${summary.map(([label, n]) => `<div><span>${label}</span><b>${n}</b></div>`).join('')}</div>
    ${pending() ? button('verify', 'التحقق من حفظ سابق', 'bc-soft') : ''}
    <div class="bc-toolbar"><input type="search" id="bcSearch" aria-label="البحث في العقود" placeholder="ابحث برقم العقد أو العميل أو المشروع…">
    <select aria-label="نوع الخدمة"><option value="">كل الخدمات</option>${options(Object.entries(titles), '')}</select>
    <select aria-label="حالة العقود"><option value="">كل الحالات</option>${options(statuses, '')}</select>
    ${button('csv', 'تصدير CSV')}</div><div class="bc-list"></div>`;
  const search = root.querySelector('input'),
    [kind, status] = root.querySelectorAll('select'),
    host = root.querySelector('.bc-list');
  let visible;
  const renderList = () => {
    const terms = normalizeSearch(search.value).split(' ').filter(Boolean);
    visible = [];
    host.innerHTML = rows
      .map((r, index) => {
        let d;
        try {
          d = JSON.parse(r.contract_details_json || 'null');
        } catch {}
        if (
          (kind.value && kind.value !== d?.kind) ||
          (status.value && r.status !== status.value) ||
          !terms.every((t) =>
            normalizeSearch(
              [r.contract_no, r.client_name, r.project_name, r.notes, d?.representative, d?.scope].join(' '),
            ).includes(t),
          )
        )
          return '';
        visible.push(r);
        const title = titles[d?.kind] || 'عقد مسجّل سابقًا';
        return `<article data-index="${index}" class="bc-row">
        <div><small>${html(r.contract_no)} · ${html(r.status)}</small><h3>${html(r.client_name || 'عميل')}</h3>
        <p>${html(title)}${r.project_name ? ' · ' + html(r.project_name) : ''}</p></div>
        <div><small>مدة العقد</small><bdi>${html(r.start_date)} — ${html(r.end_date)}</bdi><strong>${money(r.value)}</strong></div>
        <div class="bc-actions">${button('profit','الربحية','bc-soft')}${button('review', d ? 'مراجعة' : 'طباعة الملخص')}${d ? button('print', 'معاينة وطباعة', 'bc-soft') : ''}${button('edit', 'تعديل', 'bc-soft')}
        ${r.file_id ? `<a class="bc-button" href="https://drive.google.com/file/d/${encodeURIComponent(r.file_id)}/view" target="_blank" rel="noreferrer">المرفق</a>` : ''}
        ${button('delete', 'حذف', 'bc-link')}</div></article>`;
      })
      .join('');
    if (!visible.length)
      host.innerHTML = `<div class="bc-empty">${icon('contracts')}<h3>${rows.length ? 'لا توجد عقود مطابقة' : 'ابدأ بعقدك الأول'}</h3>${rows.length ? '' : hint('اختر الخدمة والعميل، ثم حدّد مواعيد العمل وراجع بنود العقد.')}</div>`;
  };
  root.addEventListener('input', renderList);
  root.addEventListener('click', async (e) => {
    const key = e.target.closest('[data-do]')?.dataset.do;
    if (!key) return;
    const row = rows[e.target.closest('[data-index]')?.dataset.index];
    if (key === 'profit') return window.navigate('profit',{scope:'c:'+row.id});
    if (key === 'create') return openEditor();
    if (key === 'upload') return prior.open('contracts', {});
    if (key === 'edit') return window.editRecord('contracts', row);
    if (key === 'print') return window.printRecord('contracts', row);
    if (key === 'review') return row.contract_details_json ? openEditor(row, true) : prior.print('contracts', row);
    if (key === 'delete') return window.removeRecord('contracts', row.id, row.version);
    if (key === 'verify') {
      try {
        const p = pending(),
          r = (await window.gs('getContractData', p.id)).record;
        if (JSON.parse(r?.contract_details_json || 'null')?.request_id !== p.token)
          return window.toast('لم يظهر تأكيد الحفظ بعد.', true);
        remember(null);
        e.target.closest('button').remove();
        return openEditor(r, true);
      } catch (err) {
        window.toast(err.message, true);
      }
    }
    if (key === 'csv') {
      const cols = [
        ['contract_no', 'رقم العقد'],
        ['client_name', 'العميل'],
        ['project_name', 'المشروع'],
        ['start_date', 'البداية'],
        ['end_date', 'النهاية'],
        ['value', 'الإجمالي'],
        ['status', 'الحالة'],
      ];
      const a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob([buildCsv(cols, visible)], { type: 'text/csv;charset=utf-8' }));
      a.download = 'Balqees-Contracts.csv';
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    }
  });
  document.querySelector('#page').replaceChildren(root);
  renderList();
}
window.drawEntity = (entity, data) => (entity === 'contracts' ? draw(data) : prior.draw(entity, data));
window.openForm = (entity, row) =>
  entity === 'contracts' && (!row?.id || row.contract_details_json) ? openEditor(row) : prior.open(entity, row);
window.editRecord = (entity, row) =>
  entity === 'contracts' && row.contract_details_json ? openEditor(row) : prior.edit(entity, row);
window.filterCurrent = (query) => {
  const search = document.getElementById('bcSearch');
  if (!search) return prior.filter(query);
  search.value = query;
  search.dispatchEvent(new Event('input', { bubbles: true }));
};

window.printRecord = async (entity, row) => {
  if (entity !== 'contracts' || !row?.contract_details_json) return prior.print(entity, row);
  try {
    const { record: latest } = await window.gs('getContractData', row.id);
    if (!latest || String(row.version) !== String(latest.version))
      throw Error('تغيّر العقد أو حُذف. حدّث السجل ثم راجع النسخة الأخيرة.');
    showContractPrint(latest);
  } catch (e) {
    if (dialog.open) message(e.message, true);
    else window.toast(e.message, true);
  }
};
