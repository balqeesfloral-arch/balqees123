import {
  dayOf,
  minute,
  atMinute,
  dayOK,
  delta,
  hhmm,
  toMin,
  attendance,
  progress,
  modes,
} from '../worker/shift.js';
import { services } from './profit-model.js';
import { labels, reports, internalReport, hotelReport } from './field-reports.js';
import { period } from './report-model.js';

const e = (v) => window.esc(v);
const btn = (action, text, id = '', style = '') =>
  `<button type="button" data-act="${action}" data-id="${e(id)}" class="${style}">${text}</button>`;
const input = (name, title, value = '', type = 'text', attrs = '') =>
  `<label>${title}<input name="${name}" type="${type}" value="${e(value)}" ${attrs}></label>`;
const check = (name, title, checked, v = 'yes') =>
  `<label class="pf-check"><input name="${name}" value="${e(v)}" type="checkbox" ${checked ? 'checked' : ''}>${e(title)}</label>`;
const options = (list, value) =>
  Object.entries(list)
    .map(([k, v]) => `<option value="${e(k)}" ${k === value ? 'selected' : ''}>${e(v)}</option>`)
    .join('');
const select = (name, title, list, value = '') =>
  `<label>${title}<select name="${name}">${options(list, value)}</select></label>`;
const items = (arr, key = 'name') => Object.fromEntries(arr.map((r) => [r.id, r[key]]));
const span = (label, v) => `<div><small>${label}</small><strong>${e(v)}</strong></div>`;
const badge = (v, warn = false) => `<span class="pf-badge ${warn ? 'pf-warn' : ''}">${e(v)}</span>`;
const point = (n) => (n ? hhmm(minute(n)) : '—');
const days = ['الأحد', 'الإثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];
const errors = {
  denied: 'الدخول للإدارة فقط.',
  invalid: 'راجع البيانات المطلوبة والرقم الوظيفي والبريد.',
  retry: 'لم يتأكد الحفظ. حدّث البيانات قبل التكرار.',
  large: 'الملف أو السجل أكبر من الحد المسموح.',
  login: 'سجّل الدخول من جديد.',
  unavailable: 'تعذّر الاتصال بسجل الفريق.',
  exists: 'الرقم أو البريد أو اسم تكلفة العامل مستخدم بالفعل.',
  time: 'راجع وقت البداية والنهاية.',
  order: 'راجع ترتيب الأحداث.',
  clockIn: 'أضف بداية الدوام أولًا.',
  clocked: 'توجد بداية دوام مسجلة.',
  notStarted: 'أضف بداية الزيارة نفسها أولًا.',
  overlap: 'يوجد تداخل في وقت العامل.',
  date: 'راجع تاريخ المهمة ومدة العقد.',
  scope: 'اختر جهة العمل وخدمة مطابقة.',
  assignment: 'المهمة ليست لهذا العامل أو اليوم.',
  plan: 'الزيارة المخططة لا تطابق الجهة أو التاريخ أو الخدمة أو ارتبطت بمهمة أخرى.',
  locked: 'راجع التوزيع أو ألغِ اعتماد زيارات اليوم قبل التعديل. لا يمكن إعادة جدولة مهمة بدأت.',
  stale: 'تغيّرت بيانات الفريق. أغلق النافذة وحدّث السجلات.',
  reason: 'سجّل سببًا واضحًا للتصحيح.',
  incomplete: 'يلزم انتهاء كل عامل من الزيارة بمدة لا تقل عن دقيقة.',
  rate: 'حدّد تكلفة كل عامل لهذا الشهر دون تكرار، وطابق الربط في حسابه.',
  missing: 'سجّل انصراف اليوم السابق.',
};
async function api(body) {
  const r = await fetch('/api/field', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    cache: 'no-store',
    body: JSON.stringify(body),
  });
  const result = await r.json();
  if (!r.ok) throw Error(errors[result.error] || result.error || 'تعذّر تنفيذ العملية.');
  return result;
}
export async function renderField(host) {
  const root = document.createElement('div');
  root.className = 'pf staff';
  root.dir = 'rtl';
  host.replaceChildren(root);
  const $ = (s) => root.querySelector(s);
  let tab = 'dashboard',
    d,
    busy = false,
    filter = {
      period: 'day',
      worker: '',
      scope: '',
      hotel: '',
      state: '',
      from: dayOf(Date.now()),
      to: dayOf(Date.now()),
    },
    view,
    reportType = 'attendance';
  const person = (id) => d.workers.find((w) => w.id === id),
    target = (id) => d.targets.find((t) => t.id === id);
  const image = async (id) => (await api({ action: 'image', id })).photo;
  const hotelKey = (t) => JSON.stringify([t.scope, t.hotel, t.branch]);
  function range() {
    const day = dayOf(d.now),
      k = filter.period;
    if (k === 'day') filter.from = filter.to = day;
    else if (k !== 'custom') {
      [filter.from, filter.to] = period(k, day);
      if (k === 'week') filter.to = delta(filter.from, 6);
      if (k === 'month')
        filter.to = new Date(Date.UTC(+day.slice(0, 4), +day.slice(5, 7), 0)).toISOString().slice(0, 10);
    }
  }
  function collect() {
    const { from, to, worker, scope, hotel, state } = filter;
    if (!dayOK(from) || !dayOK(to) || to < from || Date.parse(to) - Date.parse(from) > 365 * 86400000)
      throw Error('اختر فترة صحيحة حتى سنة واحدة.');
    const days = [],
      jobs = [];
    for (const w of d.workers.filter((w) => !worker || worker === w.id)) {
      const byDay = new Map();
      for (const a of d.log[w.id] || []) {
        if (!byDay.has(a.day)) byDay.set(a.day, []);
        byDay.get(a.day).push(a);
      }
      for (let day = from; day <= to; day = delta(day, 1)) {
        const s = attendance(w, byDay.get(day) || [], day, d.now);
        if (((day >= w.since && (!w.until || day <= w.until)) || s.start) && day <= dayOf(d.now))
          days.push({ w, s });
        for (const task of d.tasks.filter(
          (t) =>
            t.day === day &&
            t.workers.includes(w.id) &&
            (!scope || t.scope === scope) &&
            (!hotel || hotelKey(t) === hotel),
        )) {
          const r = progress(task, s, d.now);
          if (
            state &&
            (state === 'delay' ? !r.late : state === 'pending' ? task.approved || !r.visit : r.status !== state)
          )
            continue;
          jobs.push({ task, w, ...r, scope: target(task.scope)?.label || '' });
        }
      }
    }
    jobs.sort((a, b) => a.task.day.localeCompare(b.task.day) || a.task.time - b.task.time);
    return { days, jobs };
  }
  async function refresh() {
    if (busy) return;
    busy = true;
    try {
      d = await api({ action: 'overview' });
      range();
      draw();
    } catch (err) {
      root.innerHTML = '<p>' + e(err.message) + '</p>' + btn('refresh', 'تحديث');
    } finally {
      busy = false;
    }
  }
  function draw() {
    const tabs = {
      dashboard: 'المتابعة',
      workers: 'العمال',
      tasks: 'جدول الزيارات',
      time: 'الحضور',
      reports: 'التقارير',
      audit: 'سجل التعديلات',
    };
    const create =
      tab === 'workers'
        ? btn('account', '+ إضافة عامل', '', 'pf-main')
        : btn('schedule', '+ جدولة مهام', '', 'pf-main');
    const site = tab === 'tasks' || tab === 'reports' || tab === 'dashboard';
    const list = { '': 'جميع العمال', ...items(d.workers) };
    root.innerHTML = `<header class="pf-head"><nav>${Object.entries(tabs)
      .map(([k, label]) => btn('tab', label, k, k === tab ? 'pf-active' : ''))
      .join('')}</nav></header>
 <section class="pf-body"><div class="pf-bar"><div>${create}${btn('refresh', 'تحديث')}</div>${btn('copy', 'نسخ رابط بوابة العامل')}</div>
 ${
   ['workers', 'audit'].includes(tab)
     ? ''
     : `<form class="pf-filters">
 ${select('period', 'الفترة', { day: 'اليوم', week: 'هذا الأسبوع', month: 'هذا الشهر', previous: 'الشهر الماضي', custom: 'مخصصة' }, filter.period) + input('from', 'من', filter.from, 'date') + input('to', 'إلى', filter.to, 'date') + select('worker', 'العامل', list, filter.worker)}
 ${site ? select('scope', 'العقد والمشروع', { '': 'كل الجهات', ...items(d.targets, 'label') }, filter.scope) + select('hotel', 'الفندق والفرع', { '': 'الكل', ...Object.fromEntries(d.tasks.map((t) => [hotelKey(t), [t.hotel, t.branch, target(t.scope)?.label].filter(Boolean).join(' · ')])) }, filter.hotel) + select('state', 'حالة المهمة', { '': 'جميع الحالات', new: 'جديدة', ongoing: 'جارية', done: 'منجزة', late: 'متأخرة الآن', delay: 'تأخرت عن موعدها', pending: 'تنتظر الاعتماد' }, filter.state) : ''}${btn('clear', 'مسح الفلاتر')}</form>`
 }
 <section id="fieldView"></section></section>`;
    if ($('form')) {
      $('form').onsubmit = (ev) => ev.preventDefault();
      $('form').onchange = (ev) => {
        const { name, value } = ev.target;
        filter[name] = value;
        if (name === 'period') range();
        if (['from', 'to'].includes(name)) filter.period = 'custom';
        draw();
      };
    }
    const area = $('#fieldView');
    try {
      if (tab === 'workers') {
        area.innerHTML =
          '<p class="pf-help">أرسل رابط ' +
          e(location.origin) +
          '/worker/ للعامل. سلّمه كلمة المرور المؤقتة على انفراد.</p><div class="pf-list">' +
          d.workers
            .map(
              (w) =>
                `<article><div><strong>${e(w.name)}</strong><small>${e(w.number)} · ${e(w.phone)}</small><small>${e(w.email || 'بالرقم الوظيفي')}</small></div>${badge(w.active ? 'نشط' : 'معطّل', !w.active)}${span('بداية الدوام', hhmm(w.shift))}${btn('account', 'إدارة', w.id)}${btn('reset', 'إعادة تعيين', w.id)}</article>`,
            )
            .join('') +
          '</div>';
        return;
      }
      if (tab === 'audit') {
        const actions = {
          correct: 'تصحيح حضور',
          schedule: 'جدولة',
          approve: 'اعتماد ساعات',
          undo: 'إلغاء اعتماد',
          create: 'حساب جديد',
          update: 'تحديث حساب',
          reset: 'إعادة تعيين',
          changed: 'تغيير كلمة المرور',
          google: 'ربط Google',
        };
        area.innerHTML =
          '<div class="pf-list">' +
          d.audit
            .map(
              (r) =>
                `<article><div><strong>${e(actions[r.action])} · ${e(person(r.worker)?.name || d.tasks.find((t) => t.id === r.task)?.hotel)}</strong><small>${dayOf(r.at)} · ${point(r.at)} · ${e(r.actor || 'العامل')}</small></div><div>${e(r.reason || '')}${r.before ? ['before', 'after'].map((k) => '<small>' + (k === 'before' ? 'قبل' : 'بعد') + ' · ' + r[k].map(([type, m]) => e(labels[type]) + ' ' + hhmm(m)).join('، ') + '</small>').join('') : ''}</div></article>`,
            )
            .join('') +
          '</div>';
        return;
      }
      view = collect();
      const { days: attendanceRows, jobs } = view;
      const unique = [...new Set(jobs.map((x) => x.task))],
        complete = unique.filter((t) =>
          t.workers.every((k) => d.log[k]?.some((a) => a.task === t.id && a.type === 'finish')),
        ).length;
      const warn = jobs.filter((j) => j.forgot || j.status === 'late').length,
        missing = attendanceRows.filter((r) => r.s.status === 'missing').length;
      const overview = `<div class="pf-hero"><section><small>الزيارات المكتملة</small><strong dir="ltr">${complete} / ${unique.length}</strong><span>متبقي ${unique.length - complete}</span></section>
 ${span('ساعات الحضور', hhmm(attendanceRows.reduce((a, r) => a + r.s.minutes, 0))) + span('تنبيهات المهام', warn) + span('نسيان الانصراف', missing)}</div>`;
      const timeRows = attendanceRows
        .map(
          ({
            w,
            s,
          }) => `<article><div><strong>${e(w.name)}</strong><small>${s.day} · ${point(s.start)} — ${point(s.end)}</small></div>
 ${badge(labels[s.status] + (s.late ? ' · تأخر ' + s.late + ' د' : '') + (s.offline ? ' · دون اتصال' : ''), !!s.late || ['missing', 'absent', 'late'].includes(s.status))}
 ${span('الساعات', hhmm(s.minutes)) + span('راحة', hhmm(s.break)) + span('تنقل / مشترك', hhmm(s.travel) + ' / ' + hhmm(s.shared))}${btn('correct', 'تدقيق', w.id + '|' + s.day)}</article>`,
        )
        .join('');
      const tasks = jobs
        .map(
          ({
            task: t,
            w,
            visit: v,
            status,
            late,
            forgot,
            start,
          }) => `<article><div><strong>${e(t.hotel)} · ${e(t.branch)}</strong><small>${t.day} · ${hhmm(t.time)} · ${e(w.name)}</small><small>${e(target(t.scope)?.label)}</small></div>
 ${badge((forgot ? 'راجع نهاية الزيارة' : labels[status]) + (late && status !== 'late' ? ' · تأخير' : '') + (t.approved ? ' · معتمدة' : ''), late || forgot)}
 ${span('المتوقع / الفعلي', t.duration + ' / ' + (v?.minutes ?? '—') + ' د') + span('البداية', point(start))}
 ${btn('review', 'مراجعة', t.id)}${!start && !t.approved ? btn('schedule', 'تعديل', t.id) : ''}</article>`,
        )
        .join('');
      const section = (title, rows) =>
        `<div class="pf-bar"><h2>${title}</h2></div><div class="pf-list">${rows || '<p class="pf-empty">لا توجد سجلات في الفترة المختارة.</p>'}</div>`;
      if (tab === 'reports') {
        area.innerHTML =
          `<div class="pf-bar">${select('report', 'التقرير', reports, reportType)}${btn('print', 'معاينة وطباعة PDF', '', 'pf-main')}${btn('excel', 'Excel')}</div><p class="pf-help">تقارير الحضور تشمل دوام العامل الكامل. للتقرير الخارجي اختر فندقًا واحدًا وراجع الصور والملاحظات قبل التسليم. تظهر الصور في PDF.</p>` +
          (reportType === 'attendance' ? section('الحضور', timeRows) : section('المهام المطابقة', tasks));
        $('[name=report]').onchange = (ev) => {
          reportType = ev.target.value;
          draw();
        };
        return;
      }
      area.innerHTML =
        overview +
        (warn || missing
          ? '<div class="pf-warning">راجع المهام المتأخرة والزيارات المفتوحة وسجلات الانصراف الناقصة.</div>'
          : '') +
        (tab !== 'time' ? section('الزيارات حسب العامل', tasks) : '') +
        (tab !== 'tasks' ? section('حالة الدوام', timeRows) : '');
    } catch (err) {
      area.textContent = err.message;
    }
  }
  function dialog(title, html, save, caption = 'حفظ') {
    const dlg = document.createElement('dialog');
    dlg.className = 'pf pf-modal staff';
    dlg.dir = 'rtl';
    dlg.innerHTML = `<form><header><h2>${e(title)}</h2>${btn('close', 'إغلاق')}</header><section class="pf-content">${html}</section><footer><p role="alert"></p>${save ? '<button type="submit" class="pf-main">' + caption + '</button>' : ''}</footer></form>`;
    document.body.append(dlg);
    const f = dlg.querySelector('form'),
      alert = f.querySelector('[role=alert]');
    let working = false;
    dlg.oncancel = (ev) => {
      if (working) ev.preventDefault();
    };
    dlg.onclose = () => dlg.remove();
    f.querySelector('[data-act=close]').onclick = () => dlg.close();
    f.onsubmit = async (ev) => {
      ev.preventDefault();
      if (!save || working) return;
      try {
        const req = save(new FormData(f));
        working = true;
        f.inert = true;
        alert.textContent = 'جارٍ الحفظ…';
        const reply = await api({ ...req, revision: d.revision });
        dlg.close();
        if (reply.temporary)
          dialog(
            'كلمة مرور مؤقتة',
            `<p>تظهر مرة واحدة وتنتهي خلال 24 ساعة. سلّمها للعامل على انفراد.</p><code dir="ltr">${e(reply.temporary)}</code><small>رقم الموظف · ${e(req.number)}</small>`,
          );
        else window.toast('تم الحفظ');
        if (['approve', 'undo'].includes(req.action))
          window
            .gs('refreshDashboard')
            .then((x) => (window.APP.dashboard = x))
            .catch(() => {});
        await refresh();
      } catch (err) {
        working = false;
        f.inert = false;
        alert.textContent = err.message;
      }
    };
    dlg.showModal();
    return f;
  }
  function account(id, reset) {
    const w = person(id) || {};
    if (reset)
      return dialog(
        'إعادة تعيين كلمة المرور',
        '<p>إصدار كلمة مؤقتة جديدة للعامل ' + e(w.name) + ' وإنهاء جلساته الحالية؟</p>',
        () => ({ ...w, action: 'account', reset: true }),
        'إعادة تعيين',
      );
    const names = [...new Set(d.rates.map((r) => r.name))];
    dialog(
      w.id ? 'إدارة الحساب' : 'إضافة عامل',
      `<div class="pf-grid">
 ${input('name', 'الاسم', w.name, 'text', 'required maxlength="80"') + input('number', 'الرقم الوظيفي', w.number, 'text', 'required maxlength="32"') + input('email', 'بريد Google المعتمد · اختياري', w.email, 'email') + input('phone', 'الجوال', w.phone, 'tel') + input('shift', 'بداية الدوام', hhmm(w.shift ?? 480), 'time', 'required') + select('rateName', 'ربط تكلفة العامل في الربحية', { '': 'تحديد عند الاعتماد', ...Object.fromEntries(names.map((k) => [k, k])) }, w.rateName)}</div>
 <h3>أيام الدوام</h3><div class="pf-grid">${days.map((k, i) => check('days', k, (w.days || [0, 1, 2, 3, 4, 6]).includes(i), i)).join('')}</div>
 ${check('active', 'الحساب نشط', w.active !== false)}<small>تعطيل الحساب يبقي كل السجلات السابقة. تعديل الحساب ينهي الجلسات الحالية.</small>`,
      (a) => ({
        action: 'account',
        id,
        name: a.get('name'),
        number: a.get('number'),
        email: a.get('email'),
        phone: a.get('phone'),
        shift: toMin(a.get('shift')),
        days: a.getAll('days').map(Number),
        active: a.has('active'),
        rateName: a.get('rateName'),
      }),
    );
  }
  function schedule(id) {
    const t = d.tasks.find((x) => x.id === id) || {},
      base = target(t.scope),
      start = t.day || filter.from;
    const form = dialog(
      'جدولة العمل',
      `<div class="pf-grid">${select('scope', 'الجهة المرتبطة', { '': 'اختر عقدًا أو مشروعًا', ...items(d.targets, 'label') }, t.scope) + select('service', 'نوع العمل', services, t.service) + input('hotel', 'الفندق أو الموقع', t.hotel, 'text', 'required') + input('branch', 'الفرع', t.branch) + input('day', 'اليوم أو أول أيام الجدول', start, 'date', 'required') + input('time', 'الموعد', hhmm(t.time ?? 480), 'time', 'required') + input('duration', 'المدة بالدقائق', t.duration || 60, 'number', 'min="1" required') + select('plan', 'ربط زيارة تقديرية قائمة', { '': 'بدون ربط', ...items(d.plans) }, t.plan)}</div>
 <label>تعليمات المهمة<textarea name="instructions" maxlength="600">${e(t.instructions)}</textarea></label>
 ${id ? '' : '<h3>تكرار خلال سبعة أيام</h3><div class="pf-grid" id="repeat"></div>'}
 <h3>المكلّفون</h3><div class="pf-grid">${
   d.workers
     .filter((w) => w.active)
     .map((w) => check('workers', w.name, t.workers?.includes(w.id), w.id))
     .join('') || 'أضف عاملًا نشطًا أولًا.'
 }</div>`,
      (a) => ({
        action: 'tasks',
        id,
        scope: a.get('scope'),
        service: a.get('service'),
        hotel: a.get('hotel'),
        branch: a.get('branch'),
        time: toMin(a.get('time')),
        duration: Number(a.get('duration')),
        plan: a.get('plan'),
        instructions: a.get('instructions'),
        workers: a.getAll('workers'),
        dates: id ? [a.get('day')] : a.getAll('repeat'),
      }),
    );
    const fields = form.elements;
    function update() {
      const b = target(fields.scope.value);
      fields.service.innerHTML = options(
        b?.service && b.service !== 'mixed' ? { [b.service]: services[b.service] } : services,
        t.service || b?.service,
      );
      if (b) {
        fields.hotel.value = b.hotel;
        fields.branch.value = b.branch;
        fields.duration.value = b.minutes || 60;
      }
    }
    function repeat() {
      if (!id && dayOK(fields.day.value))
        form.querySelector('#repeat').innerHTML = days
          .map((_, i) => {
            const day = delta(fields.day.value, i);
            return check('repeat', days[new Date(day).getUTCDay()] + ' · ' + day.slice(5), i === 0, day);
          })
          .join('');
    }
    fields.scope.onchange = update;
    fields.day.onchange = repeat;
    repeat();
    fields.plan.onchange = () => {
      const plan = d.plans.find((p) => p.id === fields.plan.value);
      if (plan) {
        fields.scope.value = plan.scope;
        update();
        fields.service.value = plan.service;
        fields.day.value = plan.date;
        repeat();
      }
    };
  }
  function correct(id) {
    const [worker, day] = id.split('|'),
      w = person(worker),
      tasks = d.tasks.filter((t) => t.day === day && t.workers.includes(worker));
    const current = (d.log[worker] || []).filter((a) => a.day === day);
    const f = dialog(
      'تدقيق الحضور',
      `<h3>${e(w.name)} · ${day}</h3><small>رتب التسجيلات زمنيًا. تُحفظ النسخة السابقة وسبب التصحيح. إزالة جميع الصفوف تعيد اليوم إلى حالة دون تسجيل.</small>
 <div class="pf-parts"></div>${btn('plus', '+ إضافة تسجيل')}${input('reason', 'سبب التصحيح', '', 'text', 'required minlength="3"')}`,
      (a) => ({
        action: 'correct',
        worker,
        day,
        reason: a.get('reason'),
        events: [...f.querySelectorAll('fieldset')].map((x) => {
          const read = (k) => x.querySelector('[name=' + k + ']').value;
          return {
            type: read('type'),
            time: toMin(read('time')),
            task: read('task'),
            note: read('note'),
            problem: read('problem'),
          };
        }),
      }),
      'حفظ التصحيح',
    );
    const parts = f.querySelector('.pf-parts');
    function add(a = {}) {
      parts.insertAdjacentHTML(
        'beforeend',
        `<fieldset><div class="pf-grid">${select('type', 'الحدث', Object.fromEntries(modes.map((k) => [k, labels[k]])), a.type) + input('time', 'الساعة', a.ts ? point(a.ts) : '', 'time', 'required') + select('task', 'الزيارة', { '': 'اختر الزيارة', ...Object.fromEntries(tasks.map((t) => [t.id, hhmm(t.time) + ' · ' + t.hotel])) }, a.task) + btn('drop', 'إزالة')}</div><div class="notes">${input('note', 'الأعمال', a.note) + input('problem', 'المشكلات', a.problem)}</div></fieldset>`,
      );
      const row = parts.lastElementChild,
        type = row.querySelector('[name=type]');
      type.onchange = () => {
        row.querySelector('.notes').hidden = type.value !== 'finish';
        row.querySelector('[name=task]').parentElement.hidden = !['finish', 'start'].includes(type.value);
      };
      type.onchange();
      row.querySelector('button').onclick = () => row.remove();
    }
    current.forEach(add);
    f.querySelector('[data-act=plus]').onclick = () => add();
  }
  async function review(id) {
    const t = d.tasks.find((t) => t.id === id),
      approved = t.approved;
    let complete = true;
    const cards = t.workers
      .map((k) => {
        const w = person(k),
          s = attendance(w, d.log[k] || [], t.day, d.now),
          { visit: v, status } = progress(t, s, d.now);
        if (!v) complete = false;
        const rateList = d.rates.filter(
          (r) => r.month === t.day.slice(0, 7) && (!w.rateName || r.name === w.rateName),
        );
        const rate = rateList.find((r) => w.rateName === r.name || w.name === r.name || w.number === r.name);
        return `<fieldset><h3>${e(w.name)} · ${labels[status]}</h3>
 ${
   v
     ? `<p><bdi>${point(v.start)} — ${point(v.finish)}</bdi> · عمل ${v.minutes} د · تنقل ${v.travel} د · مشترك ${v.shared} د</p>
 ${v.offline ? badge('سُجل دون اتصال، تحقق من الأوقات', true) : ''}<p>الأعمال · ${e(v.note || '—')}</p><p>المشكلات · ${e(v.problem || '—')}</p>`
     : ''
 }
 <div class="wf-pics">${d.photos
   .filter((p) => p.worker === k && p.task === id)
   .map(
     (p) =>
       `<figure><img alt="صورة الزيارة" data-image="${p.id}"><figcaption>${p.stage === 'before' ? 'قبل' : 'بعد'}</figcaption></figure>`,
   )
   .join('')}</div>
 ${!approved && v ? select('rate-' + k, 'سجل التكلفة لشهر الزيارة', { '': 'اختر تكلفة العامل', ...items(rateList) }, rate?.id) : ''}</fieldset>`;
      })
      .join('');
    const f = dialog(
      'مراجعة الزيارة',
      `<h3>${e(t.hotel)} · ${t.day}</h3><p>${e(t.instructions)}</p>${cards}
 ${approved ? input('reason', 'سبب إلغاء الاعتماد', '', 'text', 'required minlength="3"') : complete ? '<p class="pf-help">يرتبط الاعتماد بتكلفة الشهر في الربحية. لا ينشئ مصروفًا جديدًا. عند غياب العامل من القائمة أضف تكلفته في الربحية أولًا.</p>' : '<p>بانتظار اكتمال زيارة الفريق. يمكن تدقيق السجلات من الحضور.</p>'}`,
      approved
        ? (a) => ({ action: 'undo', id, reason: a.get('reason') })
        : complete
          ? (a) => ({
              action: 'approve',
              id,
              rates: Object.fromEntries(t.workers.map((k) => [k, a.get('rate-' + k)])),
            })
          : null,
      approved ? 'إلغاء الاعتماد' : 'اعتماد وربط الساعات',
    );
    for (const img of f.querySelectorAll('img')) {
      if (!f.isConnected) return;
      try {
        img.src = await image(img.dataset.image);
      } catch {
        img.alt = 'تعذّر تحميل الصورة';
      }
    }
  }
  async function output(excel) {
    const jobs = view.jobs.filter((j) => reportType !== 'hotel' || (j.task.approved && j.visit));
    const when = {
      text: filter.from + ' — ' + filter.to,
      subject: reportType === 'hotel' ? 'خدمة ميدانية' : person(filter.worker)?.name || 'الفريق الميداني',
    };
    if (reportType === 'hotel') {
      if (!jobs.length || new Set(jobs.map((j) => hotelKey(j.task))).size !== 1)
        throw Error('حدّد فندقًا وفرعًا واحدًا له زيارات معتمدة.');
      if (!excel) return hotelReport(jobs, d.photos, image);
    }
    internalReport(reportType, view.days, jobs, when, excel);
  }
  root.onclick = async (ev) => {
    const b = ev.target.closest('[data-act]');
    if (!b || busy) return;
    const { act, id } = b.dataset;
    try {
      if (act === 'copy') {
        const url = location.origin + '/worker/';
        try {
          await navigator.clipboard.writeText(url);
          window.toast('تم نسخ رابط العامل');
        } catch {
          window.prompt('رابط بوابة العامل', url);
        }
      }
      if (act === 'tab') {
        tab = id;
        draw();
      }
      if (act === 'refresh') await refresh();
      if (act === 'clear') {
        filter = { period: 'day', state: '', scope: '', worker: '', hotel: '' };
        range();
        draw();
      }
      if (act === 'account' || act === 'reset') account(id, act === 'reset');
      if (act === 'schedule') schedule(id);
      if (act === 'correct') correct(id);
      if (act === 'review') await review(id);
      if (act === 'print' || act === 'excel') {
        b.disabled = true;
        try {
          await output(act === 'excel');
        } finally {
          b.disabled = false;
        }
      }
    } catch (err) {
      window.toast(err.message, true);
    }
  };
  await refresh();
  const timer = setInterval(() => {
    if (!root.isConnected) {
      clearInterval(timer);
      return;
    }
    if (
      tab === 'dashboard' &&
      !document.hidden &&
      !document.querySelector('dialog[open]') &&
      !root.contains(document.activeElement)
    )
      refresh();
  }, 90000);
}
