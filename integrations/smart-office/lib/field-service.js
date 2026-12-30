import { sign } from './field-store.js';
import crypto from 'node:crypto';
import {
  dayOf,
  minute,
  dayOK,
  atMinute,
  shift,
  attendance,
  delta,
  requireThat as ok,
  fail,
} from '../worker/shift.js';
import { account, safeWorker, clean, session, login, changePassword } from './field-auth.js';
import { targets, change, services } from '../assets/profit-model.js';
import { rowsFromValues, buildReceivableAllocation } from './balqees-db.js';
import { profitLedger, tabs } from './profit-ledger.js';
import { batchGetSheets } from './google.js';

const list = Object.values;
const uid = (s) => typeof s === 'string' && /^[a-f0-9-]{36}$/.test(s);
export async function loadOffice() {
  const all = await batchGetSheets(tabs);
  return { d: profitLedger(all, rowsFromValues, buildReceivableAllocation), headers: all['سجل العمليات'][0] };
}
function visibleTask(t) {
  const { id, day, time, duration, hotel, branch, service, instructions } = t;
  return { id, day, time, duration, hotel, branch, service, instructions };
}
function mine(db, w, now) {
  const day = dayOf(now),
    from = delta(day, -8),
    to = delta(day, 14);
  const { id, name, number, days, shift, since, until, roster } = w;
  return {
    now,
    offlineKey: sign('offline', w.id),
    worker: { id, name, number, days, shift, since, until, roster },
    log: (db.log[w.id] || []).filter((a) => a.day >= from || a.day.startsWith(day.slice(0, 7))),
    tasks: list(db.tasks)
      .filter((t) => t.workers.includes(w.id) && t.day >= from && t.day <= to)
      .map(visibleTask),
    photos: list(db.photos)
      .filter((p) => p.worker === w.id && p.day >= from)
      .map(({ task, stage, id }) => ({ task, stage, id })),
  };
}
function parseActivity(db, w, a, day, now) {
  const ts = a.ts;
  ok(Number.isSafeInteger(ts) && dayOf(ts) === day && ts <= now + 30000, 'time');
  const event = { id: a.id, worker: w.id, day, type: a.type, ts, offline: a.offline === true };
  if (a.type === 'start' || a.type === 'finish') {
    const task = db.tasks[a.task];
    ok(task && task.day === day && task.workers.includes(w.id) && !task.approved, 'assignment');
    event.task = a.task;
    if (a.type === 'finish') {
      event.note = clean(a.note || '', 600);
      event.problem = clean(a.problem || '', 400);
    }
  }
  return event;
}
async function workerAction(db, w, p, now) {
  if (p.action === 'me') return { data: mine(db, w, now) };
  ok(p.worker === w.id && uid(p.id), 'assignment', 403);
  if (db.ids.has(w.id + '|' + p.id)) return { data: { ok: true, duplicate: true } };
  const day = dayOf(now);
  if (p.action === 'photo') {
    const t = db.tasks[p.task];
    ok(t?.id && !t.approved && t.workers.includes(w.id) && ['before', 'after'].includes(p.stage), 'assignment');
    const s = attendance(w, db.log[w.id] || [], t.day, now);
    ok(s.current?.task === p.task || s.visits.some((v) => v.task === p.task), 'notStarted');
    ok(
      list(db.photos).filter((a) => a.task === p.task && a.worker === w.id && a.stage === p.stage).length < 3,
      'photoLimit',
    );
    ok(
      typeof p.photo === 'string' &&
        p.photo.length <= 380000 &&
        /^data:image\/jpeg;base64,\/9j\/[A-Za-z0-9/+]+=*$/.test(p.photo),
      'large',
    );
    await db.commit(
      {
        kind: 'photo',
        value: { id: p.id, task: t.id, worker: w.id, stage: p.stage, day: t.day },
        photo: p.photo,
      },
      now,
    );
    return { data: { ok: true } };
  }
  ok(p.action === 'record', 'denied', 403);
  const ts = p.offline === true ? p.ts : now;
  ok(Number.isSafeInteger(ts) && ts >= now - 7 * 86400000 && ts <= now + 30000, 'time');
  const date = dayOf(ts);
  ok(date >= w.since && date <= day, 'time');
  const history = db.log[w.id] || [];
  ok(!history.length || ts >= history.at(-1).ts, 'order');
  if (history.length && history.at(-1).day !== date) ok(history.at(-1).type === 'out', 'missing');
  const a = parseActivity(db, w, { ...p, ts }, date, now);
  shift([...history.filter((x) => x.day === date), a], now);
  await db.commit({ kind: 'activity', value: a }, now);
  return { data: { ok: true, ts } };
}
function publicData(db, d, now) {
  return {
    now,
    revision: db.revision,
    workers: list(db.workers).map(safeWorker),
    tasks: list(db.tasks),
    log: db.log,
    photos: list(db.photos).map(({ id, worker, stage, task }) => ({ id, worker, stage, task })),
    audit: db.audit.slice(-150).reverse(),
    targets: targets(d)
      .filter((t) => t.active !== false)
      .map((t) => ({
        id: t.id,
        label: t.label,
        branch: t.branch,
        service: t.service,
        minutes: t.minutes,
        hotel: d.clients.find((c) => c.id === t.client)?.name || '',
        start: t.start,
        end: t.end,
      })),
    rates: list(d.state.rates).map(({ id, name, month }) => ({ id, name, month })),
    plans: list(d.state.visits)
      .filter((v) => !v.approved && !v.externalId)
      .map(({ id, scope, service, date, name }) => ({ id, scope, service, date, name })),
  };
}
function assignments(db, p, d) {
  const base = targets(d).find((t) => t.id === p.scope && t.active !== false);
  ok(
    base && Object.hasOwn(services, p.service) && (base.service === 'mixed' || base.service === p.service),
    'scope',
  );
  ok(
    Array.isArray(p.workers) &&
      p.workers.length > 0 &&
      p.workers.length <= 30 &&
      p.workers.every((id) => db.workers[id]?.active) &&
      new Set(p.workers).size === p.workers.length,
  );
  ok(
    Number.isInteger(p.time) &&
      Number.isInteger(p.duration) &&
      p.time >= 0 &&
      p.duration > 0 &&
      p.time + p.duration <= 1440,
    'time',
  );
  ok(Array.isArray(p.dates) && p.dates.length && p.dates.length <= 7 && new Set(p.dates).size === p.dates.length);
  const id = p.id || crypto.randomUUID(),
    old = db.tasks[id];
  if (p.id)
    ok(
      old?.id &&
        !old.approved &&
        old.workers.every((k) => !(db.log[k] || []).some((x) => x.task === id)) &&
        p.dates.length === 1,
      'locked',
    );
  return p.dates.map((day, index) => {
    ok(dayOK(day) && (!base.start || day >= base.start) && (!base.end || day <= base.end), 'date');
    const plan = d.state.visits[p.plan];
    if (p.plan)
      ok(
        plan &&
          !plan.approved &&
          plan.scope === p.scope &&
          plan.service === p.service &&
          plan.date === day &&
          !list(db.tasks).some((t) => t.id !== id && t.plan === p.plan),
        'plan',
      );
    ok(
      !list(db.tasks).some(
        (t) =>
          t.id !== id &&
          t.day === day &&
          t.workers.some((k) => p.workers.includes(k)) &&
          t.time < p.time + p.duration &&
          p.time < t.time + t.duration,
      ),
      'overlap',
    );
    return {
      id: index ? crypto.randomUUID() : id,
      scope: base.id,
      plan: p.plan || '',
      day,
      workers: p.workers,
      hotel: clean(p.hotel, 110, true),
      branch: clean(p.branch || '', 100),
      service: p.service,
      time: p.time,
      duration: p.duration,
      instructions: clean(p.instructions || '', 600),
      approved: false,
    };
  });
}
function correction(db, p, now) {
  const w = db.workers[p.worker];
  ok(w?.id && dayOK(p.day) && p.day <= dayOf(now) && Array.isArray(p.events) && p.events.length <= 36);
  const prior = (db.log[w.id] || []).filter((a) => a.day === p.day);
  ok(!list(db.tasks).some((t) => t.workers.includes(w.id) && t.day === p.day && t.approved), 'locked');
  const events = p.events.map((a) => {
    ok(Number.isInteger(a.time) && a.time >= 0 && a.time < 1440, 'time');
    const ev = parseActivity(
      db,
      w,
      { ...a, ts: atMinute(p.day, a.time), id: crypto.randomUUID(), offline: false },
      p.day,
      now,
    );
    return { ...ev, corrected: true };
  });
  const s = shift(events, now);
  ok(!events.length || s.end || p.day === dayOf(now), 'missing');
  const reason = clean(p.reason, 220, true);
  ok(reason.length >= 3, 'reason');
  return {
    kind: 'correct',
    value: { worker: w.id, day: p.day, events },
    audit: {
      worker: w.id,
      day: p.day,
      action: 'correct',
      reason,
      before: prior.map((a) => [a.type, minute(a.ts), a.task]),
      after: events.map((a) => [a.type, minute(a.ts), a.task]),
    },
  };
}
function publish(db, p, office, now, admin) {
  const { d, headers } = office,
    t = db.tasks[p.id],
    undo = p.action === 'undo';
  ok(t?.id && t.approved === undo, 'locked');
  const id = t.plan || 'field-' + t.id;
  const old = d.state.visits[id];
  const actor = admin.email;
  let value, task;
  if (undo) {
    ok(old?.externalId === 'field:' + t.id && clean(p.reason, 220, true).length >= 3, 'reason');
    value = t.original || null;
    task = { ...t, approved: false };
    delete task.original;
  } else {
    ok(!old || (!old.approved && !old.externalId), 'locked');
    if (t.plan) ok(old && old.scope === t.scope && old.date === t.day && old.service === t.service, 'plan');
    const target = targets(d).find((x) => x.id === t.scope);
    const estimate = target?.units && target?.revenue ? Math.round(target.revenue / target.units) : 0;
    const team = t.workers.map((k) => {
      const w = db.workers[k],
        s = attendance(w, db.log[k] || [], t.day, now);
      const v = s.visits.find((v) => v.task === t.id);
      ok(v && v.minutes > 0, 'incomplete');
      const rate = d.state.rates[p.rates?.[k]];
      ok(rate?.month === t.day.slice(0, 7) && (!w.rateName || w.rateName === rate.name), 'rate');
      for (const other of list(db.tasks).filter((x) => x.approved && x.day.slice(0, 7) === t.day.slice(0, 7))) {
        for (const [person, cost] of Object.entries(other.rates))
          ok((person === k) === (rate.id === cost), 'rate');
      }
      const prior = old?.team.find((a) => a.rate === rate.id);
      return {
        rate: rate.id,
        start: minute(v.start) - v.travel - v.shared,
        minutes: v.minutes,
        travel: v.travel,
        shared: v.shared,
        planned: prior?.planned ?? t.duration,
        planTravel: prior?.planTravel || 0,
        planShared: prior?.planShared || 0,
      };
    });
    value = {
      scope: t.scope,
      date: t.day,
      name: old?.name || t.hotel.slice(0, 80) + ' · ' + t.id.slice(0, 8),
      service: t.service,
      approved: true,
      revenue: old?.revenue ?? estimate,
      budget: old?.budget || 0,
      transport: old?.transport || 0,
      replacement: old?.replacement || 0,
      externalId: 'field:' + t.id,
      team,
    };
    task = {
      ...t,
      approved: true,
      original: old || null,
      rates: Object.fromEntries(t.workers.map((k, i) => [k, team[i].rate])),
    };
  }
  let event;
  try {
    event = change(d, { table: 'visits', id, value });
  } catch (e) {
    fail(e.message);
  }
  if (!undo) event.value.fieldSite = { hotel: t.hotel, branch: t.branch };
  const row = {
    id: crypto.randomUUID(),
    timestamp: new Date(now + 10800000).toISOString().slice(0, 19),
    user_email: actor,
    action: 'profit_v1',
    entity: 'visits',
    entity_id: id,
    summary: 'ساعات البوابة الميدانية',
    payload_json: JSON.stringify(event),
  };
  ok(
    Object.keys(row).every((k) => headers.includes(k)),
    'schema',
  );
  return {
    kind: p.action,
    value: task,
    profit: { row: headers.map((k) => row[k] ?? ''), revision: d.revision },
    audit: { action: p.action, task: t.id, day: t.day, reason: undo ? p.reason : '' },
  };
}
const adminActions = ['overview', 'account', 'tasks', 'correct', 'approve', 'undo', 'image'];
export async function dispatch(db, req, admin, now = Date.now(), load = loadOffice) {
  const p = req.body || {};
  if (p.action === 'login') return login(db, req, now);
  if (adminActions.includes(p.action)) {
    ok(admin, 'denied', 403);
    if (p.action === 'overview') return { data: publicData(db, (await load()).d, now) };
    if (p.action === 'image') {
      const image = db.photos[p.id];
      ok(image?.event, 'assignment');
      return { data: { photo: await db.readPhoto(image) } };
    }
    ok(p.revision === db.revision, 'stale', 409);
    let event, temporary;
    if (p.action === 'account') {
      const result = await account(db, p, now);
      temporary = result.temporary;
      event = {
        kind: 'account',
        value: result.w,
        audit: { action: p.reset ? 'reset' : p.id ? 'update' : 'create', worker: result.w.id },
      };
    } else if (p.action === 'tasks') {
      const tasks = assignments(db, p, (await load()).d);
      event = {
        kind: 'tasks',
        value: tasks,
        audit: { action: 'schedule', task: tasks[0].id, day: tasks[0].day },
      };
    } else if (p.action === 'correct') event = correction(db, p, now);
    else event = publish(db, p, await load(), now, admin);
    event.audit.actor = admin.email;
    await db.commit(event, now);
    return { data: { ok: true, temporary } };
  }
  const auth = session(req, db, now);
  ok(auth, 'login', 401);
  if (p.action === 'password' && auth.force) return changePassword(db, auth.w, p.password, now);
  if (auth.force) {
    ok(p.action === 'me', 'force', 403);
    return { data: { force: true } };
  }
  return workerAction(db, auth.w, p, now);
}
