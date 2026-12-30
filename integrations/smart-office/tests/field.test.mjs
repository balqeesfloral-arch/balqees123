import assert from 'node:assert/strict';
import test from 'node:test';
import crypto from 'node:crypto';
import { fold, seal, open, readStore } from '../lib/field-store.js';
import { session, safeWorker, workerCookie } from '../lib/field-auth.js';
import { dispatch } from '../lib/field-service.js';
import { verifySession, createSession } from '../lib/auth.js';
import { shift, atMinute, attendance, dayOf, delta } from '../worker/shift.js';
import { blank, compute, summarize } from '../assets/profit-model.js';
import accounting from '../api/balqees.js';
import profit from '../api/profit.js';
import invoices from '../api/invoices.js';
import auth from '../api/auth.js';
import getSession from '../api/session.js';
import field from '../api/field.js';
const admin = { email: 'office@example.test' };
process.env.BALQEES_API_SECRET = crypto.randomUUID();
process.env.BALQEES_ALLOWED_EMAIL = admin.email;
process.env.GOOGLE_CLIENT_ID = 'test-client';
const day = dayOf(Date.now() - 86400000),
  time = (m) => atMinute(day, m);
const uid = () => crypto.randomUUID();
const user = (name, number) => ({
  id: uid(),
  number,
  name,
  active: true,
  days: [0, 1, 2, 3, 4, 5, 6],
  shift: 480,
  since: day,
  email: number + '@example.test',
  rateName: '',
  generation: uid(),
});
const cookie = (w) => workerCookie(w, false, time(400)).split(';')[0];
function fixture(workers = []) {
  const events = workers.map((value) => ({ kind: 'account', id: uid(), value }));
  const state = blank();
  const d = {
    clients: [],
    projects: [],
    sources: [],
    targets: ['A', 'B'].map((id) => ({
      id,
      type: 'contract',
      client: id,
      branch: id,
      service: 'maintenance',
      active: true,
      label: 'Hotel ' + id,
    })),
    state,
    revision: 'test',
  };
  const store = () => {
    const db = fold(events);
    db.commit = async (event, at) => {
      events.push({ ...event, at, id: uid() });
      if (event.profit) {
        const edit = JSON.parse(event.profit.row.at(-1));
        assert.equal(edit.table, 'visits');
        if (edit.value) state.visits[edit.id] = edit.value;
        else delete state.visits[edit.id];
      }
    };
    return db;
  };
  const load = async () => ({
    d,
    headers: 'id timestamp user_email action entity entity_id summary payload_json'.split(' '),
  });
  const call = (body, token = '', m = 500, actor = null) =>
    dispatch(store(), { body, headers: { cookie: token } }, actor, time(m), load);
  const manage = (body, m) => call({ ...body, revision: store().revision }, '', m, admin);
  const schedule = (scope, ids, offset = 0) =>
    manage({
      action: 'tasks',
      scope,
      service: 'maintenance',
      hotel: 'Hotel ' + scope,
      workers: ids,
      dates: [day],
      time: 500 + offset,
      duration: 45,
    });
  const record = (w, m, type, task, params = {}) =>
    call({ id: uid(), worker: w.id, action: 'record', type, task, ...params }, cookie(w), m);
  return { events, store, d, manage, call, schedule, record };
}
test('only approved Google emails enter, admin remains isolated, secrets do not cross roles', async (t) => {
  t.mock.method(globalThis, 'fetch', async () =>
    Response.json({
      iss: 'accounts.google.com',
      sub: 'test',
      aud: 'test-client',
      email: admin.email,
      email_verified: true,
      exp: Date.now() / 1000 + 1000,
    }),
  );
  const res = {
    setHeader(k, v) {
      this[k] = v;
    },
    status(s) {
      this.code = s;
      return this;
    },
    json(x) {
      return x;
    },
  };
  const google = await auth(
    { headers: { 'content-type': 'application/json' }, method: 'POST', body: { credential: 'fixture' } },
    res,
  );
  assert.equal(google.user.role, 'admin');
  assert.equal(verifySession({ headers: { cookie: res['Set-Cookie'][0] } }).email, admin.email);
  const w = user('Field worker', '001'),
    other = user('Other private', '002');
  const { schedule, call, store } = fixture([w, other]);
  await schedule('A', [other.id]);
  await schedule('B', [w.id]);
  const { login } = await import('../lib/field-auth.js');
  await assert.rejects(
    login(store(), { body: {} }, time(480), { email: 'unknown@example.test', sub: '123' }),
    /invalidLogin/,
  );
  const signed = await login(store(), { body: {} }, time(480), { email: w.email, sub: 'worker' });
  assert.equal(signed.data.user.role, 'worker');
  const token = signed.cookies[1].split(';')[0],
    me = (await call({ action: 'me' }, token)).data;
  assert.equal(me.tasks.length, 1);
  assert.equal(me.tasks[0].hotel, 'Hotel B');
  assert.doesNotMatch(JSON.stringify(me), /Other private|rateName|salary|hash|generation|profit|Hotel A/);
  for (const action of ['overview', 'account', 'correct', 'tasks', 'approve', 'image', 'undo'])
    await assert.rejects(call({ action }, token), /denied/);
  for (const fn of [profit, invoices, accounting]) {
    await fn(
      {
        method: 'POST',
        headers: { cookie: token, 'content-type': 'application/json' },
        body: { action: 'read' },
      },
      res,
    );
    assert.equal(res.code, 401);
  }
  assert.equal(
    session({ headers: { cookie: 'balqees_session=' + createSession(admin.email) } }, store(), time(500)),
    undefined,
  );
});
test('first login, mandatory change, reset, expiry, throttling and disabling', async () => {
  const { call, manage, store, events } = fixture();
  const p = { action: 'account', name: 'Employee', number: '1', phone: '', days: [0], shift: 480, active: true };
  const {
    data: { temporary },
  } = await manage(p, 400);
  assert.ok(temporary.length >= 20);
  assert.ok(!JSON.stringify(events).includes(temporary));
  const signIn = (password) => call({ action: 'login', number: '1', password });
  const s = await signIn(temporary);
  assert.equal(s.data.user.force, true);
  const token = s.cookies[1].split(';')[0];
  assert.deepEqual((await call({ action: 'me' }, token)).data, { force: true });
  await assert.rejects(call({ action: 'record' }, token), /force/);
  const updated = await call({ action: 'password', password: uid() }, token);
  await assert.rejects(call({ action: 'me' }, token), /login/);
  const me = updated.cookies[1].split(';')[0],
    w = (await call({ action: 'me' }, me)).data.worker;
  const reset = await manage({ ...p, id: w.id, reset: true });
  await assert.rejects(call({ action: 'me' }, me), /login/);
  await assert.rejects(
    call({ action: 'login', number: '1', password: reset.data.temporary }, '', 2001),
    /invalidLogin/,
  );
  await manage({ ...p, id: w.id, active: false });
  assert.equal(store().workers[w.id].active, false);
  assert.ok(events.length > 3);
  const db = store();
  db.attempts = Array.from({ length: 5 }, () => db.attempts.at(-1));
  const { login } = await import('../lib/field-auth.js');
  await assert.rejects(login(db, { headers: {}, body: { number: '1', password: uid() } }, time(2002)), /limited/);
});
test('two hotels, travel, shared time, rest, offline replay, approval and payroll conservation', async () => {
  const w = user('Employee', '1'),
    w2 = user('Another', '2'),
    { store, schedule, record, manage, d } = fixture([w, w2]);
  d.state.rates.r = {
    id: 'r',
    name: 'Employee',
    month: day.slice(0, 7),
    salary: 320000,
    extras: 0,
    capacity: 9600,
  };
  await schedule('A', [w.id]);
  await schedule('B', [w.id], 120);
  const [a, b] = Object.values(store().tasks);
  await record(w, 480, 'in');
  await record(w, 485, 'travel');
  await record(w, 495, 'shared');
  await record(w, 500, 'start', a.id);
  await assert.rejects(record(w2, 501, 'start', a.id), /assignment/);
  await assert.rejects(record(w, 510, 'start', b.id), /overlap/);
  const entry = { id: uid(), ts: time(560), offline: true };
  await record(w, 561, 'finish', a.id, entry);
  assert.ok((await record(w, 562, 'finish', a.id, entry)).data.duplicate);
  await record(w, 570, 'break');
  await record(w, 600, 'resume');
  await record(w, 605, 'travel');
  await record(w, 620, 'start', b.id);
  await record(w, 680, 'finish', b.id);
  await record(w, 690, 'out');
  const log = store().log[w.id],
    s = shift(log, time(691));
  assert.deepEqual([s.visits.length, s.minutes, s.break, s.travel, s.shared], [2, 180, 30, 25, 5]);
  const approve = (t) => manage({ action: 'approve', id: t.id, rates: { [w.id]: 'r' } }, 700);
  assert.equal(compute(d).actual.length, 0);
  await approve(a);
  await approve(b);
  await assert.rejects(approve(a), /locked/);
  assert.equal(summarize(compute(d).actual, 'all')[0].labor, 5000);
  await assert.rejects(
    manage({ action: 'correct', worker: w.id, day, events: [], reason: 'test' }, 701),
    /locked/,
  );
  await manage({ action: 'undo', id: a.id, reason: 'review' }, 702);
  assert.equal(summarize(compute(d).actual, 'all')[0].labor, 2500);
});
test('audited corrections, missing checkout, lateness, preserved history and absences', async () => {
  const w = user('Field', '3'),
    { store, manage, record } = fixture([w]);
  await record(w, 505, 'in');
  const next = atMinute(delta(day, 1), 600);
  assert.equal(attendance(w, store().log[w.id], day, next).status, 'missing');
  const edit = {
    action: 'correct',
    worker: w.id,
    day,
    events: [
      { type: 'in', time: 501 },
      { type: 'out', time: 600 },
    ],
  };
  await assert.rejects(manage(edit, 700));
  await manage({ ...edit, reason: 'missed clock out' }, 700);
  await manage({ ...safeWorker(w), action: 'account', active: false }, 710);
  const db = store(),
    s = attendance(w, db.log[w.id], day, next);
  assert.equal(s.late, 21);
  assert.equal(s.minutes, 99);
  assert.equal(attendance(w, [], day, next).status, 'absent');
  assert.equal(db.audit.find((x) => x.action === 'correct').before.length, 1);
  assert.equal(db.workers[w.id].active, false);
});
test('sealed field rows, photo chunks and compare-and-swap use a single Sheets transaction', async (t) => {
  const env = process.env;
  process.env = {
    ...env,
    GOOGLE_SERVICE_ACCOUNT_JSON: JSON.stringify({
      client_email: admin.email,
      private_key: crypto.generateKeyPairSync('rsa', {
        modulusLength: 2048,
        privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
      }).privateKey,
    }),
    BALQEES_SPREADSHEET_ID: 'fixture',
  };
  t.after(() => (process.env = env));
  const rows = [],
    sheets = [];
  let lock = '';
  t.mock.method(globalThis, 'fetch', async (url, opts) => {
    const u = new URL(url);
    if (u.pathname === '/tokeninfo')
      return Response.json({
        aud: 'test-client',
        iss: 'accounts.google.com',
        sub: 'worker-7',
        email: w.email,
        email_verified: true,
        exp: Date.now() / 1000 + 900,
      });
    if (u.hostname === 'oauth2.googleapis.com') return Response.json({ access_token: 'mock', expires_in: 3600 });
    assert.equal(u.hostname, 'sheets.googleapis.com');
    if (u.pathname.endsWith(':batchUpdate')) {
      const r = JSON.parse(opts.body).requests;
      const first = r[0];
      if (first.addSheet) {
        assert.equal(r[3].addProtectedRange.protectedRange.warningOnly, false);
        sheets.push(first.addSheet);
      } else if (first.deleteNamedRange.namedRangeId !== lock)
        return Response.json({ error: {} }, { status: 400 });
      lock = r[1].addNamedRange.namedRange.namedRangeId;
      rows.push(r[2].appendCells.rows[0].values.map((x) => x.userEnteredValue.stringValue));
      return Response.json({});
    }
    if (u.pathname.includes('!A:A')) return Response.json({ values: rows.map((r) => [r[0]]) });
    if (u.pathname.includes('!B2:P2')) return Response.json({ values: [rows[1].slice(1)] });
    return Response.json({ sheets });
  });
  const w = user('PRIVATE', '7');
  await (await readStore()).commit({ kind: 'account', value: w });
  const current = await readStore(),
    stale = await readStore();
  const photo = 'data:image/jpeg;base64,' + 'A'.repeat(192000),
    id = uid();
  await current.commit({ kind: 'photo', value: { id, worker: w.id }, photo });
  await assert.rejects(stale.commit({ kind: 'account', value: w }), /retry/);
  const saved = await readStore();
  assert.equal(await saved.readPhoto(saved.photos[id]), photo);
  assert.doesNotMatch(JSON.stringify(rows), /PRIVATE|jpeg/);
  assert.throws(() => open(seal('test', 'event/1'), 'event/2'));
  const res = {
    setHeader(k, v) {
      this[k] = v;
    },
    status(code) {
      this.code = code;
      return this;
    },
    json(x) {
      return x;
    },
  };
  const headers = { 'content-type': 'application/json' };
  const google = await auth({ headers, method: 'POST', body: { credential: 'fixture-worker' } }, res);
  assert.equal(google.user.role, 'worker');
  headers.cookie = res['Set-Cookie'][1].split(';')[0];
  assert.equal((await getSession({ headers, method: 'GET' }, res)).user.role, 'worker');
  assert.equal((await field({ method: 'POST', headers, body: { action: 'me' } }, res)).worker.id, w.id);
  await field({ method: 'POST', headers, body: { action: 'overview' } }, res);
  assert.equal(res.code, 403);
  await (await readStore()).commit({ kind: 'account', value: { ...w, active: false } });
  await getSession({ headers, method: 'GET' }, res);
  assert.equal(res.code, 401);
});
test('team visit requires both workers, rejects duplicate payroll and preserves branch across approval', async () => {
  const a = user('Worker A', 'A'),
    b = user('Worker B', 'B'),
    { store, call, record, manage, d } = fixture([a, b]);
  for (const w of [a, b])
    d.state.rates[w.number] = {
      id: w.number,
      name: w.name,
      month: day.slice(0, 7),
      salary: 160000,
      extras: 0,
      capacity: 9600,
    };
  await manage({
    action: 'tasks',
    scope: 'A',
    service: 'maintenance',
    hotel: 'Hotel Palm',
    branch: 'North',
    workers: [a.id, b.id],
    dates: [day],
    time: 500,
    duration: 60,
  });
  const id = Object.keys(store().tasks)[0];
  const approve = (rate) => manage({ action: 'approve', id, rates: { [a.id]: a.number, [b.id]: rate } }, 700);
  for (const w of [a, b]) {
    await record(w, 470, 'in');
    await record(w, 500, 'start', id);
  }
  await record(a, 560, 'finish', id);
  await assert.rejects(approve('B'), /incomplete/);
  await record(b, 530, 'finish', id);
  await assert.rejects(approve('A'), /دقائق/);
  await approve('B');
  const costs = compute(d).actual;
  assert.equal(costs.filter((x) => x.labor).length, 2);
  assert.equal(
    costs.reduce((sum, r) => sum + (r.labor || 0), 0),
    1500,
  );
  assert.ok(costs.every((x) => x.branchLabel === 'Hotel Palm · North'));
  await assert.rejects(
    call({ action: 'photo', worker: b.id, id: uid(), task: id, stage: 'after' }, cookie(a)),
    /assignment/,
  );
});
