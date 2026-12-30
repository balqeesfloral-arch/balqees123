import { dayOf, minute, hhmm, attendance, progress, shift } from './shift.js';
import { queue, pending, remove, remember, forget, restore } from './offline.js';
const $ = (s) => document.querySelector(s),
  root = $('#team');
const e = (v) =>
  String(v ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
let lang = localStorage.getItem('field-lang') === 'en' ? 'en' : 'ar',
  data,
  items = [],
  busy = false,
  screen = 'today',
  force = false,
  notice = '',
  blocked = false,
  offset = 0;
const t = (ar, en) => (lang === 'en' ? en : ar);
const terms = {
  in: ['بدء الدوام', 'Clock in'],
  out: ['إنهاء الدوام', 'Clock out'],
  break: ['استراحة', 'Break'],
  travel: ['تنقّل', 'Travel'],
  shared: ['وقت مشترك', 'Shared time'],
  resume: ['استئناف العمل', 'Resume work'],
  start: ['بدء الصيانة', 'Start service'],
  finish: ['تم الانتهاء', 'Finish visit'],
  off: ['خارج الدوام', 'Off duty'],
  work: ['على رأس العمل', 'On duty'],
  visit: ['في زيارة', 'On site'],
  done: ['منجزة', 'Completed'],
  new: ['جديدة', 'New'],
  ongoing: ['جارية', 'In progress'],
  late: ['متأخرة', 'Late'],
  today: ['اليوم', 'Today'],
  next: ['القادمة', 'Upcoming'],
  history: ['حضوري', 'My hours'],
  maintenance: ['صيانة النباتات', 'Plant care'],
  flowers: ['توريد الورد', 'Flower supply'],
  trees: ['توريد أشجار', 'Tree supply'],
  landscape: ['تنفيذ حدائق', 'Landscape'],
  mixed: ['خدمات متنوعة', 'Other services'],
  invalidLogin: ['بيانات الدخول غير صحيحة أو انتهت صلاحيتها.', 'Invalid or expired credentials.'],
  limited: ['محاولات كثيرة. حاول بعد 15 دقيقة.', 'Too many attempts. Try again in 15 minutes.'],
  weak: ['استخدم كلمة مختلفة من 12 حرفًا على الأقل.', 'Use a different password of at least 12 characters.'],
  missing: ['دوام سابق غير مكتمل. تواصل مع الإدارة.', 'Previous shift not closed. Contact your manager.'],
  login: ['سجّل الدخول من جديد.', 'Please sign in again.'],
  assignment: ['راجع تكليفك مع الإدارة.', 'Check this assignment with your manager.'],
  overlap: ['أنهِ الزيارة الحالية أولًا.', 'Finish the current visit first.'],
  order: ['راجع ترتيب التسجيلات مع الإدارة.', 'Check event order with your manager.'],
  photoLimit: ['الحد 3 صور لكل مرحلة.', 'Up to three photos per stage.'],
  large: ['اختر صورة أصغر.', 'Select a smaller picture.'],
  time: ['تحقق من ساعة الجهاز وتاريخ الزيارة.', 'Check device time and visit date.'],
  notStarted: ['ابدأ الزيارة قبل تسجيل الانتهاء.', 'Start this visit first.'],
  clockIn: ['سجّل بداية الدوام أولًا.', 'Clock in first.'],
  offline: ['أنت غير متصل. ستتم المزامنة تلقائيًا.', 'Offline. Entries will sync automatically.'],
  unavailable: ['تعذّر الاتصال. حاول مجددًا.', 'Unable to connect. Try again.'],
  retry: ['تجري المزامنة، حاول بعد قليل.', 'Syncing. Try again shortly.'],
  rest: ['راحة', 'Day off'],
  absent: ['غياب', 'Absent'],
  expected: ['لم يبدأ', 'Not started'],
};
const label = (k) =>
  terms[k] ? t(...terms[k]) : t('تعذّر حفظ العملية. راجع الإدارة.', 'Unable to save. Contact your manager.');
const btn = (id, text, cls = '', task = '') =>
  `<button type="button" data-act="${id}" data-task="${e(task)}" class="${cls}">${text}</button>`;
const now = () => Date.now() + offset;
async function request(body, url = '/api/field') {
  const r = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    cache: 'no-store',
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(20000),
  });
  const j = await r.json();
  if (!r.ok) throw Error(url === '/api/auth' ? 'invalidLogin' : j.error || 'unavailable');
  return j;
}
function message(msg = '') {
  notice = msg;
  $('#notice').textContent = msg;
}
function title() {
  document.documentElement.lang = lang;
  document.documentElement.dir = t('rtl', 'ltr');
  $('#brand').textContent = t('فريق بلقيس', 'Balqees Field');
  $('#lang').textContent = t('English', 'عربي');
}
function failure(err) {
  if (err.message === 'login') {
    data = null;
    force = false;
    items = [];
    blocked = false;
    forget();
    auth();
  }
  message(!navigator.onLine ? label('offline') : label(err.message));
}
async function run(fn) {
  if (busy) return;
  busy = true;
  root.classList.add('busy');
  root.inert = true;
  try {
    await fn();
  } catch (err) {
    failure(err);
  } finally {
    root.inert = false;
    busy = false;
    root.classList.remove('busy');
  }
}
async function google() {
  try {
    const { googleClientId } = await (await fetch('/api/config', { cache: 'no-store' })).json();
    if (!googleClientId) return;
    if (!window.google?.accounts?.id)
      await new Promise((resolve, reject) => {
        const script = document.createElement('script');
        script.src = 'https://accounts.google.com/gsi/client';
        script.onload = resolve;
        script.onerror = reject;
        document.head.append(script);
      });
    if (!$('#gis')) return;
    window.google.accounts.id.initialize({
      client_id: googleClientId,
      auto_select: false,
      callback: (r) =>
        run(async () => {
          const j = await request({ credential: r.credential }, '/api/auth');
          if (j.user.role === 'admin') return location.replace('/');
          await load();
        }),
    });
    window.google.accounts.id.renderButton($('#gis'), {
      theme: 'outline',
      size: 'large',
      shape: 'pill',
      locale: lang,
      width: 245,
    });
  } catch {}
}
function auth() {
  title();
  root.innerHTML = `<section class="hero login"><h1>${force ? t('غيّر كلمة المرور المؤقتة', 'Change temporary password') : t('أهلًا بك في فريق بلقيس', 'Welcome to the team')}</h1><small>${force ? t('استخدم 12 حرفًا على الأقل.', 'Use at least 12 characters.') : t('سجّل دخولك لمتابعة جدول عملك.', 'Sign in to view your schedule.')}</small></section>
 <section class="card login"><form>${force ? '' : '<label>' + t('الرقم الوظيفي', 'Employee ID') + '<input name="number" autocomplete="username" dir="ltr" required></label>'}
 <label>${force ? t('كلمة المرور الجديدة', 'New password') : t('كلمة المرور', 'Password')}<input required type="password" name="password" maxlength="128" autocomplete="${force ? 'new' : 'current'}-password"></label>
 ${force ? '<label>' + t('تأكيد كلمة المرور', 'Confirm password') + '<input type="password" name="confirm" autocomplete="new-password" required></label>' : ''}
 <button class="primary">${force ? t('حفظ ومتابعة', 'Save and continue') : t('تسجيل الدخول', 'Sign in')}</button></form>
 ${force ? btn('logout', t('عودة', 'Back')) : '<div id="gis"></div><small>' + t('نسيت كلمة المرور؟ اطلب إعادة تعيينها من الإدارة.', 'Forgot your password? Ask your manager to reset it.') + '</small>'}</section>`;
  if (!force) google();
  root.querySelector('form').onsubmit = (ev) => {
    ev.preventDefault();
    const fields = Object.fromEntries(new FormData(ev.target));
    message();
    if (force && fields.confirm !== fields.password)
      return message(t('كلمتا المرور مختلفتان.', 'Passwords do not match.'));
    run(async () => {
      await request({ action: force ? 'password' : 'login', number: fields.number, password: fields.password });
      await load();
    });
  };
}
async function reload() {
  const fresh = await request({ action: 'me' });
  if (fresh.force) {
    data = null;
    force = true;
    auth();
    return;
  }
  force = false;
  offset = fresh.now - Date.now();
  data = { ...fresh, offset };
  await remember(data);
  items = await pending(data);
}
async function load() {
  message();
  await reload();
  if (data) {
    draw();
    if (items.length) await sync();
  }
}
async function sync() {
  if (!navigator.onLine) {
    message(label('offline'));
    return;
  }
  blocked = false;
  try {
    for (const event of [...items]) {
      await request({ ...event, offline: true });
      await remove(event.id);
      items = items.filter((a) => a.id !== event.id);
    }
    await reload();
    message();
  } catch (err) {
    blocked =
      items.length > 0 &&
      !['retry', 'unavailable', 'login'].includes(err.message) &&
      !(err instanceof TypeError) &&
      err.name !== 'TimeoutError';
    failure(err);
  }
  if (data) draw();
}
async function submit(event) {
  const online = navigator.onLine && !items.length;
  const entry = {
    ...event,
    worker: data.worker.id,
    id: crypto.randomUUID(),
    order: Math.max(Date.now(), (items.at(-1)?.order || 0) + 1),
    ts: now(),
    offline: !online,
  };
  await queue(data, entry);
  items.push(entry);
  if (online) {
    try {
      await request(entry);
      await remove(entry.id);
      items = items.filter((a) => a.id !== entry.id);
      await reload();
      message(t('تم الحفظ', 'Saved'));
    } catch (err) {
      if (
        !['retry', 'unavailable', 'login'].includes(err.message) &&
        err instanceof Error &&
        err.constructor === Error
      ) {
        await remove(entry.id);
        items = items.filter((a) => a.id !== entry.id);
      }
      failure(err);
    }
  } else message(label('offline'));
  if (data) draw();
}
function current() {
  const all = [...data.log];
  for (const x of items)
    if (x.action === 'record' && !all.some((a) => a.id === x.id)) all.push({ ...x, day: dayOf(x.ts) });
  return all;
}
function taskCard(task, s) {
  const p = progress(task, s, now()),
    today = task.day === dayOf(now());
  const uploads = ['before', 'after']
    .map((k) => {
      const count = [...data.photos, ...items].filter((a) => a.task === task.id && a.stage === k).length;
      return `<label class="upload">${k === 'before' ? t('صورة قبل', 'Before photo') : t('صورة بعد', 'After photo')} · ${count}<input hidden type="file" accept="image/*" data-photo="${k}" data-task="${task.id}"></label>`;
    })
    .join('');
  const canStart = today && ['work', 'shared', 'travel'].includes(s.state) && !s.current;
  return `<article class="card ${p.status === 'ongoing' ? 'accent' : ''}"><div class="row"><small><bdi>${task.day} · ${hhmm(task.time)}</bdi> · ${task.duration} ${t('د', 'min')}</small><span class="tag ${p.late ? 'late' : ''}">${label(p.status)}</span></div>
 <h2>${e(task.hotel)}</h2><small>${e(task.branch)} · ${label(task.service)}</small>
 ${task.instructions ? '<p>' + e(task.instructions) + '</p>' : ''}
 ${
   p.visit
     ? `<bdi>${hhmm(minute(p.visit.start))} — ${hhmm(minute(p.visit.finish))}</bdi><small>${e(p.visit.note)}</small>`
     : p.start
       ? `
 <div class="row">${uploads}</div><label>${t('الأعمال المنجزة', 'Work completed')}<textarea id="note" maxlength="600"></textarea></label><label>${t('المشكلات إن وجدت', 'Issues, if any')}<textarea id="problem" maxlength="400"></textarea></label>
 ${btn('finish', label('finish'), 'primary', task.id)}`
       : canStart
         ? btn(
             'start',
             task.service === 'maintenance' ? label('start') : t('بدء المهمة', 'Start task'),
             'primary',
             task.id,
           )
         : ''
 }</article>`;
}
function draw() {
  title();
  const draft = $('#note') ? [$('#note').value, $('#problem').value] : null;
  const day = dayOf(now()),
    w = data.worker;
  let events = current();
  if (items.length) {
    try {
      for (const date of new Set(items.filter((x) => x.action === 'record').map((x) => dayOf(x.ts))))
        shift(
          events.filter((x) => x.day === date),
          now(),
        );
    } catch {
      blocked = true;
      events = data.log;
      message(
        t(
          'تعارض مع سجل المكتب. راجع التسجيلات قبل المتابعة.',
          'Conflict with office records. Review pending actions.',
        ),
      );
    }
  }
  const s = attendance(w, events, day, now()),
    tasks = data.tasks
      .filter((x) => x.day === day)
      .sort((a, b) => Number(b.id === s.current?.task) - Number(a.id === s.current?.task) || a.time - b.time);
  const next = data.tasks
    .filter((x) => x.day > day)
    .sort((a, b) => a.day.localeCompare(b.day) || a.time - b.time);
  const days = Array.from(
    { length: Number(day.slice(-2)) },
    (_, i) => day.slice(0, 8) + String(i + 1).padStart(2, '0'),
  )
    .filter((x) => x >= w.since)
    .map((x) => attendance(w, events, x, now()))
    .reverse();
  const month = days.reduce((a, b) => a + b.minutes, 0);
  const card = `<section class="hero"><div class="row"><div><small>${e(w.number)} · ${day}</small><h1>${e(w.name)}</h1></div><div><span class="timer" dir="ltr" id="hours">${hhmm(s.minutes)}</span><small>${t('ساعات اليوم', 'Hours today')}</small></div></div>
 <div class="status">${s.end ? t('انتهى الدوام', 'Shift complete') : label(s.state)} · ${t('الشهر', 'Month')} <bdi>${hhmm(month)}</bdi></div>
 ${
   !s.start
     ? btn('in', label('in'), 'primary')
     : s.end || s.current
       ? ''
       : `<div class="row">${['break', 'travel', 'shared']
           .filter((k) => s.state !== k)
           .map((k) => btn(k, label(k)))
           .join(
             '',
           )}</div>${s.state === 'work' ? '' : btn('resume', label('resume'), 'primary')}${btn('out', label('out'))}`
 }</section>`;
  root.innerHTML =
    card +
    `<div class="row"><small>${items.length ? t('بانتظار المزامنة', 'Waiting to sync') + ' · ' + items.length : t('محفوظ في المكتب', 'Synced')}</small>${btn('sync', t('تحديث', 'Refresh'))}</div>
 ${blocked ? btn('drop', t('تجاهل أول تسجيل متعارض', 'Discard first conflicting entry'), 'exit') : ''}
 <nav>${['today', 'next', 'history'].map((k) => btn(k, label(k), k === screen ? 'active' : '')).join('')}</nav>` +
    (screen === 'history'
      ? days
          .map(
            (r) =>
              `<article class="card"><div class="row"><bdi>${r.day}</bdi><strong>${hhmm(r.minutes)}</strong></div><small>${r.start ? hhmm(minute(r.start)) + ' — ' + (r.end ? hhmm(minute(r.end)) : '…') : label(r.status)} · ${label('break')} ${hhmm(r.break)} · ${label('travel')} ${hhmm(r.travel)}</small></article>`,
          )
          .join('')
      : (screen === 'next' ? next : tasks).map((x) => taskCard(x, s)).join('') ||
        '<section class="card">' + t('لا توجد مهام في هذا الجدول.', 'No scheduled tasks.') + '</section>') +
    `<details><summary>${t('تثبيت التطبيق', 'Install app')}</summary><small>${t('على الآيفون افتح الرابط في Safari ثم مشاركة وإضافة إلى الشاشة الرئيسية. على أندرويد اختر تثبيت التطبيق من قائمة المتصفح.', 'On iPhone use Safari, Share, Add to Home Screen. On Android choose Install app in the browser menu.')}</small></details>` +
    btn('logout', t('تسجيل الخروج', 'Sign out'), 'exit');
  if (draft && $('#note')) {
    $('#note').value = draft[0];
    $('#problem').value = draft[1];
  }
}
async function picture(file) {
  const img = new Image(),
    url = URL.createObjectURL(file);
  try {
    img.src = url;
    await img.decode();
    const c = document.createElement('canvas'),
      scale = Math.min(1, 1200 / Math.max(img.naturalWidth, img.naturalHeight));
    c.width = img.naturalWidth * scale;
    c.height = img.naturalHeight * scale;
    c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
    for (const q of [0.78, 0.61, 0.46, 0.32]) {
      const jpeg = c.toDataURL('image/jpeg', q);
      if (jpeg.length <= 380000) return jpeg;
    }
    throw Error('large');
  } finally {
    URL.revokeObjectURL(url);
  }
}
root.onchange = (ev) => {
  const input = ev.target;
  if (input.dataset.photo && input.files[0])
    run(async () => {
      message(t('جارٍ تجهيز الصورة…', 'Preparing photo…'));
      await submit({
        action: 'photo',
        stage: input.dataset.photo,
        task: input.dataset.task,
        photo: await picture(input.files[0]),
      });
    });
};
root.onclick = (ev) => {
  const b = ev.target.closest('[data-act]');
  if (!b || busy) return;
  const k = b.dataset.act;
  if (k === 'logout')
    return run(async () => {
      if (items.length && data) return message(t('زامن السجلات أولًا.', 'Sync your records first.'));
      const r = await fetch('/api/logout', { method: 'POST' });
      if (!r.ok) throw Error('unavailable');
      forget();
      location.replace('/worker/');
    });
  if (!data) return;
  if (['today', 'next', 'history'].includes(k)) {
    screen = k;
    return draw();
  }
  if (k === 'sync') return run(sync);
  if (k === 'drop' && items.length && confirm(t('تجاهل هذا التسجيل من الجهاز فقط؟', 'Discard this local entry?')))
    return run(async () => {
      await remove(items[0].id);
      items.shift();
      await sync();
    });
  if (blocked) return message(t('راجع التعارض أولًا.', 'Resolve the conflict first.'));
  if (k === 'out' && !confirm(t('تأكيد نهاية الدوام؟', 'End your shift?'))) return;
  const a = {
    action: 'record',
    type: k,
    task: b.dataset.task,
    note: $('#note')?.value || '',
    problem: $('#problem')?.value || '',
  };
  run(async () => {
    shift([...current().filter((x) => x.day === dayOf(now())), { ...a, ts: now() }], now());
    await submit(a);
  });
};
$('#lang').onclick = () => {
  lang = lang === 'ar' ? 'en' : 'ar';
  localStorage.setItem('field-lang', lang);
  data ? draw() : auth();
  message();
};
window.addEventListener('online', () => {
  if (data) run(sync);
  else run(load);
});
window.addEventListener('offline', () => message(label('offline')));
document.addEventListener('visibilitychange', () => {
  if (!document.hidden && data && navigator.onLine && !$('#note')?.value) run(sync);
});
setInterval(() => {
  if (!data || busy) return;
  if (navigator.onLine && items.length && !blocked) run(sync);
  else if (!root.contains(document.activeElement) && !$('#note')?.value && !$('#problem')?.value) draw();
}, 30000);
setInterval(() => {
  if (
    data &&
    !busy &&
    !document.hidden &&
    navigator.onLine &&
    !items.length &&
    !root.contains(document.activeElement) &&
    !$('#note')?.value &&
    !$('#problem')?.value
  )
    run(sync);
}, 90000);
if ('serviceWorker' in navigator) navigator.serviceWorker.register('/worker/sw.js').catch(() => {});
run(async () => {
  try {
    if (navigator.onLine) {
      const res = await fetch('/api/session', { cache: 'no-store', signal: AbortSignal.timeout(15000) });
      if (!res.ok && res.status !== 401) throw Error('unavailable');
      const who = await res.json();
      if (who.authenticated && who.user?.role !== 'worker') return location.replace('/');
      if (!who.authenticated) {
        forget();
        return auth();
      }
      return await load();
    }
  } catch (err) {
    if (err.message === 'login') throw err;
  }
  data = await restore();
  if (!data) return auth();
  offset = data.offset;
  items = await pending(data);
  draw();
  message(label('offline'));
});
