export function fail(code, status = 422) {
  throw Object.assign(Error(code), { field: true, status });
}
export function requireThat(v, code = 'invalid', status) {
  if (!v) fail(code, status);
}
export const dayOf = (ts) => new Date(ts + 10800000).toISOString().slice(0, 10);
export const minute = (ts) => Math.floor((ts + 10800000) / 60000) % 1440;
export const atMinute = (day, n) => Date.parse(day + 'T00:00:00+03:00') + 60000 * n;
export const dayOK = (v) =>
  typeof v === 'string' &&
  /^20\d\d-\d\d-\d\d$/.test(v) &&
  Number.isFinite(Date.parse(v)) &&
  dayOf(atMinute(v, 0)) === v;
export const hhmm = (m) =>
  m == null ? '—' : String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0');
export const toMin = (s) =>
  /^([01]\d|2[0-3]):[0-5]\d$/.test(s) ? Number(s.slice(0, 2)) * 60 + Number(s.slice(3)) : -1;
export const delta = (day, i) => dayOf(atMinute(day, i * 1440));
export const span = (a, b) => Math.floor(b / 60000) - Math.floor(a / 60000);
export const modes = ['in', 'break', 'travel', 'shared', 'resume', 'start', 'finish', 'out'];
export function shift(events, now = Date.now()) {
  let state = 'off',
    last,
    start,
    end,
    current,
    travel = 0,
    shared = 0;
  const visits = [],
    totals = { work: 0, travel: 0, shared: 0, break: 0, visit: 0 };
  const count = (ts) => {
    if (last != null && state !== 'off') {
      const m = span(last, ts);
      totals[state] += m;
      if (state === 'travel') travel += m;
      if (state === 'shared') shared += m;
    }
  };
  for (const a of events) {
    requireThat(Number.isSafeInteger(a.ts) && a.ts >= (last ?? 0) && modes.includes(a.type), 'order');
    count(a.ts);
    const type = a.type;
    if (type === 'in') {
      requireThat(state === 'off' && !start, 'clocked');
      state = 'work';
      start = a.ts;
    } else if (type === 'finish') {
      requireThat(state === 'visit' && current.task === a.task, 'notStarted');
      visits.push({
        ...current,
        finish: a.ts,
        minutes: span(current.start, a.ts),
        note: a.note,
        problem: a.problem,
        offline: a.offline || current.offline,
      });
      current = null;
      state = 'work';
    } else {
      requireThat(state !== 'off', 'clockIn');
      requireThat(state !== 'visit', 'overlap');
      if (type === 'out') {
        state = 'off';
        end = a.ts;
      } else if (type === 'start') {
        requireThat(state !== 'break' && !visits.some((v) => v.task === a.task), 'overlap');
        current = { task: a.task, start: a.ts, travel, shared, offline: a.offline };
        state = 'visit';
        travel = 0;
        shared = 0;
      } else if (type === 'resume') {
        requireThat(state !== 'work', 'order');
        state = 'work';
      } else {
        requireThat(type !== state, 'order');
        state = type;
      }
    }
    last = a.ts;
  }
  count(Math.max(last || 0, now));
  return {
    start,
    end,
    current,
    state,
    visits,
    last,
    ...totals,
    minutes: totals.work + totals.travel + totals.shared + totals.visit,
  };
}
export function attendance(w, events, day, now = Date.now()) {
  const log = events.filter((a) => a.day === day);
  const s = shift(log, Math.min(now, atMinute(day, 1440)));
  const rule = w.roster?.filter((r) => r.date <= day).at(-1) || w;
  const scheduled =
    (rule === w || rule.active) &&
    rule.days.includes(new Date(day).getUTCDay()) &&
    day >= w.since &&
    (!w.until || day <= w.until);
  const late = s.start && scheduled ? Math.max(0, minute(s.start) - rule.shift) : 0;
  const status = s.start
    ? s.end
      ? 'out'
      : day < dayOf(now)
        ? 'missing'
        : s.state
    : !scheduled
      ? 'rest'
      : day < dayOf(now)
        ? 'absent'
        : now > atMinute(day, rule.shift)
          ? 'late'
          : 'expected';
  return {
    ...s,
    day,
    late,
    status,
    offline: log.some((a) => a.offline),
    minutes: status === 'missing' ? 0 : s.minutes,
  };
}
export function progress(task, s, now = Date.now()) {
  const visit = s.visits.find((v) => v.task === task.id);
  const delay = atMinute(task.day, task.time);
  const start = visit?.start || (s.current?.task === task.id ? s.current.start : 0);
  return {
    visit,
    start,
    late: (start || now) > delay + 59999,
    status: visit ? 'done' : start ? 'ongoing' : now > delay + 59999 ? 'late' : 'new',
    forgot: !!start && !visit && now > start + 60000 * (task.duration + 30),
  };
}
