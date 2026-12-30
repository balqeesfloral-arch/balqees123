import { showPrintPreview } from './contract-print.js';
import { printStatement } from './report-print.js';
import { workbook } from './report-xlsx.js';
import { services } from './profit-model.js';
import { minute, hhmm } from '../worker/shift.js';
export const labels = {
  work: 'على رأس العمل',
  off: 'خارج الدوام',
  late: 'متأخر',
  missing: 'انصراف مفقود',
  expected: 'لم يبدأ',
  absent: 'غائب',
  rest: 'راحة',
  in: 'حضور',
  out: 'انصراف',
  break: 'استراحة',
  travel: 'تنقل',
  shared: 'مشترك',
  visit: 'في زيارة',
  resume: 'استئناف',
  start: 'بدء زيارة',
  finish: 'إنهاء زيارة',
  done: 'منجزة',
  ongoing: 'جارية',
  new: 'جديدة',
};
export const reports = {
  attendance: 'الحضور والانصراف',
  hours: 'الساعات حسب الفندق والعقد',
  visits: 'الزيارات الميدانية',
  tasks: 'المهام والتأخير',
  hotel: 'تقرير صيانة للفندق',
};
const e = (v) => window.esc(v);
const time = (n) => (n ? hhmm(minute(n)) : '—');
function model(type, days, jobs, when) {
  let rows, fields;
  if (type === 'attendance') {
    fields = [
      ['date', 'اليوم'],
      ['description', 'العامل والحالة'],
      ['start', 'حضور'],
      ['end', 'انصراف'],
      ['break', 'راحة'],
      ['travel', 'تنقل'],
      ['hours', 'الساعات'],
    ];
    rows = days.map(({ w, s }) => ({
      date: s.day,
      description: w.name + ' · ' + labels[s.status] + (s.late ? ' · تأخير ' + s.late + ' د' : ''),
      start: time(s.start),
      end: time(s.end),
      break: hhmm(s.break),
      travel: hhmm(s.travel),
      hours: hhmm(s.minutes),
      shared: hhmm(s.shared),
      late: s.late,
      minutes: s.minutes,
    }));
  } else if (type === 'hours') {
    fields = [
      ['description', 'الفندق والفرع والعقد'],
      ['jobs', 'زيارات'],
      ['hours', 'ميداني'],
      ['travel', 'تنقل'],
      ['shared', 'مشترك'],
      ['sum', 'الإجمالي'],
    ];
    const groups = new Map();
    for (const { task: t, visit: v, scope } of jobs.filter((j) => j.task.approved && j.visit)) {
      const key = JSON.stringify([t.scope, t.hotel, t.branch]),
        g = groups.get(key) || {
          description: [t.hotel, t.branch, scope].filter(Boolean).join(' · '),
          jobs: 0,
          minutes: 0,
          road: 0,
          joint: 0,
        };
      (g.tasks ??= new Set()).add(t.id);
      g.jobs = g.tasks.size;
      g.minutes += v.minutes;
      g.road += v.travel;
      g.joint += v.shared;
      groups.set(key, g);
    }
    rows = [...groups.values()].map((r) => ({
      ...r,
      hours: hhmm(r.minutes),
      travel: hhmm(r.road),
      shared: hhmm(r.joint),
      sum: hhmm(r.minutes + r.road + r.joint),
    }));
  } else if (type === 'hotel') {
    fields = [
      ['date', 'اليوم'],
      ['description', 'الفندق والفرع'],
      ['service', 'الخدمة'],
      ['start', 'بداية'],
      ['end', 'نهاية'],
      ['note', 'العمل المنجز'],
      ['problem', 'الملاحظات'],
    ];
    rows = jobs
      .filter((j) => j.task.approved && j.visit)
      .map(({ task: t, visit: v }) => ({
        date: t.day,
        description: [t.hotel, t.branch].filter(Boolean).join(' · '),
        service: services[t.service],
        start: time(v.start),
        end: time(v.finish),
        note: v.note,
        problem: v.problem,
      }));
  } else {
    fields = [
      ['date', 'اليوم'],
      ['description', 'الفندق والعامل'],
      ['planned', 'الموعد'],
      ['duration', 'المتوقع'],
      ['hours', 'الفعلي'],
      ['state', 'الحالة'],
    ];
    rows = jobs
      .filter((j) => type === 'tasks' || j.start)
      .map(({ task: t, w, visit: v, status, late, scope, start }) => ({
        date: t.day,
        description: [t.hotel, t.branch, w.name, scope].filter(Boolean).join(' · '),
        planned: hhmm(t.time),
        duration: hhmm(t.duration),
        hours: v ? hhmm(v.minutes) : '—',
        state: labels[status] + (late && status !== 'late' ? ' · تأخير' : '') + (t.approved ? ' · معتمد' : ''),
        start: time(start),
        end: time(v?.finish),
        note: v?.note,
        problem: v?.problem,
      }));
  }
  if (!rows.length) throw Error('لا توجد بيانات مطابقة لهذا التقرير.');
  const extra =
    type === 'attendance'
      ? [
          ['shared', 'وقت مشترك'],
          ['late', 'تأخير بالدقائق'],
          ['minutes', 'إجمالي الدقائق'],
        ]
      : ['visits', 'tasks'].includes(type)
        ? [
            ['start', 'بدء'],
            ['end', 'نهاية'],
            ['note', 'الأعمال'],
            ['problem', 'المشكلات'],
          ]
        : [];
  const metrics = [['عدد السجلات', rows.length]];
  if (type === 'attendance')
    metrics.push(
      ['إجمالي الساعات', hhmm(rows.reduce((a, r) => a + r.minutes, 0))],
      ['أيام الغياب', days.filter((a) => a.s.status === 'absent').length],
    );
  if (type === 'hours')
    metrics.push(['ساعات معتمدة', hhmm(rows.reduce((a, r) => a + r.minutes + r.road + r.joint, 0))]);
  if (['visits', 'tasks'].includes(type))
    metrics.push(
      ['المنجزة', jobs.filter((j) => j.visit).length],
      ['التأخير', jobs.filter((j) => j.late && (type === 'tasks' || j.start)).length],
    );
  return {
    title: reports[type],
    subject: when.subject,
    unit: 'ساعة ودقيقة',
    periodText: when.text,
    generatedAt: new Date(Date.now() + 10800000).toISOString(),
    metrics,
    fields: [...fields, ...extra],
    columns: fields,
    rows,
    screenRows: rows.map((r) => fields.map(([key]) => r[key])),
    note:
      type === 'hours'
        ? 'ساعات الفريق المعتمدة فقط'
        : type === 'attendance'
          ? 'الساعات تستبعد الاستراحات. الانصراف المفقود يتطلب تصحيحًا.'
          : '',
  };
}
export function internalReport(type, days, jobs, when, excel) {
  const m = model(type, days, jobs, when);
  if (!excel) return printStatement(m, {}, false);
  const href = URL.createObjectURL(workbook(m)),
    a = document.createElement('a');
  a.href = href;
  a.download = 'Balqees-' + type + '-' + when.text.slice(0, 10) + '.xlsx';
  a.click();
  setTimeout(() => URL.revokeObjectURL(href), 30000);
}
// The hotel document is built from a small allowlist. No account or
// internal cost object is serialized into the print frame.
export async function hotelReport(jobs, images, fetchImage) {
  const approved = jobs.filter((j) => j.task.approved && j.visit);
  if (!approved.length) throw Error('اعتمد زيارة أولًا.');
  if (new Set(approved.map((j) => JSON.stringify([j.task.scope, j.task.hotel, j.task.branch]))).size !== 1)
    throw Error('اختر فندقًا وفرعًا وعقدًا واحدًا.');
  const pages = [];
  const logo = window.PDF_BRAND_LOGO || window.BRAND_MARK;
  const company = window.APP.company?.company_name || 'مؤسسة بلقيس الورد للزهور والنباتات';
  for (const { task: t, visit: v, w } of approved) {
    const photos = images
      .filter((p) => p.task === t.id && p.worker === w.id)
      .sort((a, b) => b.stage.localeCompare(a.stage));
    const fig = [];
    for (const p of photos) {
      const src = await fetchImage(p.id);
      if (!/^data:image\/jpeg;base64,[a-zA-Z0-9+/=]+$/.test(src)) throw Error('تعذّر تجهيز الصور.');
      fig.push(
        `<figure><img src="${src}"><figcaption>${p.stage === 'before' ? 'قبل العمل' : 'بعد العمل'}</figcaption></figure>`,
      );
    }
    const html = `<header><img src="${e(logo)}"><div><strong>${e(company)}</strong><small>تقارير الخدمة الميدانية</small></div><bdi>${e(t.day)}</bdi></header>
 <h1>تقرير صيانة ميدانية</h1><h2>${e([t.hotel, t.branch].filter(Boolean).join(' · '))}</h2>
 <section>${e(services[t.service])} &nbsp; · &nbsp; <bdi>${time(v.start)} — ${time(v.finish)}</bdi> &nbsp; · &nbsp; ${v.minutes} دقيقة</section>`;
    pages.push(
      html +
        `<h3>الأعمال المنجزة</h3><p>${e(v.note || 'تمت الزيارة الميدانية.')}</p><h3>الملاحظات</h3><p>${e(v.problem || 'لا توجد ملاحظات مسجلة.')}</p><div class="sign"><span>مسؤول الصيانة</span><span>ممثل الفندق</span></div>`,
    );
    for (let i = 0; i < fig.length; i += 2)
      pages.push(html + '<div class="photos">' + fig.slice(i, i + 2).join('') + '</div>');
  }
  const source = `<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><title>تقرير صيانة بلقيس</title><style>
 @font-face{font-family:Plex;src:url("${location.origin}/assets/office-fonts/plex-arabic.ttf")}@font-face{font-family:Plex;font-weight:700;src:url("${location.origin}/assets/office-fonts/plex-arabic-semibold.ttf")}
 @page{size:A4;margin:0}*{box-sizing:border-box;print-color-adjust:exact;-webkit-print-color-adjust:exact}body{margin:0;font:11pt/1.65 Plex,Arial;color:#173f34;overflow-wrap:anywhere}article{width:210mm;height:296mm;padding:14mm 15mm;position:relative;display:flex;flex-direction:column;break-after:page;background:white}article:last-child{break-after:auto}header,footer{display:flex;align-items:center;gap:5mm;border-bottom:1.5pt solid #b99253;padding-bottom:5mm}header img{width:22mm;height:22mm;object-fit:contain}header div{flex:1;font-size:13pt}small{display:block;font-size:10pt}h1{font-size:21pt;margin:8mm 0 0}h2{font-size:15pt;margin:0 0 3mm}h3{margin-bottom:0;color:#876328}section{background:#eff4ed;padding:3mm}p{margin:2mm 0;white-space:normal}.photos{display:grid;gap:4mm;margin-top:5mm}figure{margin:0;text-align:center}figure img{height:70mm;width:100%;object-fit:contain}.sign{margin-top:auto;display:flex;justify-content:space-around;padding:8mm 0 16mm;color:#876328}.sign+footer{margin-top:0}footer{margin-top:auto;justify-content:space-between;padding:4mm 0 0;border:0;border-top:1pt solid #b99253;font-size:9pt}
 @media screen{body{background:#dce1da}#pages{zoom:var(--scale,1)}article{margin:4mm auto}}</style></head><body data-office-document><div id="pages">${pages.map((p, i) => '<article>' + p + '<footer><span>Balqees Floral</span><bdi>' + (i + 1) + ' / ' + pages.length + '</bdi></footer></article>').join('')}</div></body></html>`;
  showPrintPreview(
    source,
    async (doc) => {
      await doc.fonts.ready;
      await Promise.all([...doc.images].map((img) => img.decode()));
      for (const x of doc.querySelectorAll('article'))
        if (x.scrollHeight > x.clientHeight + 2) throw Error('راجع طول الملاحظات قبل الطباعة.');
      return pages.length;
    },
    'تقرير الفندق',
  );
}
