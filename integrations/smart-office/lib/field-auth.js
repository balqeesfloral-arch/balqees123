import crypto from 'node:crypto';
import { promisify } from 'node:util';
import { parseCookies, clearSessionCookie } from './auth.js';
import { sign } from './field-store.js';
import { dayOf, requireThat, fail } from '../worker/shift.js';

const derive = promisify(crypto.scrypt);
const same = (a, b) => a.length === b.length && crypto.timingSafeEqual(a, b);
const invalid = () => fail('invalidLogin', 401);
export const codeOf = (v) =>
  String(v || '')
    .trim()
    .toUpperCase()
    .replace(/[٠-٩۰-۹]/g, (c) => String(c.charCodeAt(0) & 15));
const validCode = (n) => /^[A-Z0-9_-]{1,32}$/.test(n);
export function clean(s, max, required = false) {
  requireThat(
    typeof s === 'string' &&
      s.length <= max &&
      (!required || s.trim()) &&
      !/[\x00-\x08\x0b\x0c\x0e-\x1f]/.test(s),
  );
  return s.trim();
}
async function key(password, salt) {
  return derive(password, salt, 32, { N: 131072, r: 8, p: 1, maxmem: 160 * 1024 * 1024 });
}
export async function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('base64url');
  return salt + '.' + (await key(password, salt)).toString('base64url');
}
async function match(w, password) {
  const [salt, hash] = (w?.hash || 'none.none').split('.');
  const derived = await key(password, salt);
  return same(derived, Buffer.from(hash, 'base64url'));
}
export const safeWorker = ({
  id,
  name,
  number,
  email,
  phone,
  active,
  days,
  shift,
  since,
  until,
  forced,
  rateName,
  roster,
}) => ({ id, name, number, email, phone, active, days, shift, since, until, forced, rateName, roster });
export async function account(db, p, now) {
  const old = p.id ? db.workers[p.id] : null;
  requireThat(!p.id || old?.id);
  const email = clean(p.email || '', 150).toLowerCase(),
    number = codeOf(p.number),
    rateName = clean(p.rateName || '', 80);
  requireThat(
    validCode(number) &&
      (!email || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) &&
      email !==
        String(process.env.BALQEES_ALLOWED_EMAIL || '')
          .trim()
          .toLowerCase(),
  );
  requireThat(
    !Object.values(db.workers).some(
      (w) =>
        w.id !== p.id &&
        (w.number === number || (email && w.email === email) || (rateName && w.rateName === rateName)),
    ),
    'exists',
  );
  requireThat(
    Number.isInteger(p.shift) &&
      p.shift >= 0 &&
      p.shift < 1440 &&
      Array.isArray(p.days) &&
      p.days.length <= 7 &&
      p.days.every((v) => Number.isInteger(v) && v >= 0 && v <= 6) &&
      typeof p.active === 'boolean',
  );
  const w = {
    ...old,
    id: old?.id || crypto.randomUUID(),
    name: clean(p.name, 80, true),
    phone: clean(p.phone || '', 32),
    number,
    email,
    rateName,
    active: p.active,
    days: p.days,
    shift: p.shift,
    since: old?.since || dayOf(now),
    until: p.active ? '' : old?.until || dayOf(now),
    generation: crypto.randomUUID(),
  };
  const date = dayOf(now);
  if (!old || old.active !== w.active || old.shift !== w.shift || String(old.days) !== String(w.days)) {
    w.roster = [
      ...(old?.roster || []).filter((s) => s.date !== date),
      { date, days: w.days, shift: w.shift, active: w.active },
    ];
  }
  let temporary;
  if (!old || p.reset) {
    temporary = crypto.randomBytes(16).toString('base64url');
    w.hash = await hashPassword(temporary);
    w.forced = true;
    w.expires = now + 86400000;
  }
  if (old?.email !== email) delete w.googleId;
  return { w, temporary };
}
const cookie = (v, seconds) =>
  '__Host-bq_field=' + v + '; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=' + seconds;
export const clearWorker = () => cookie('', 0);
export function workerCookie(w, force, now) {
  const ttl = force ? 900 : 43200;
  const body = Buffer.from(JSON.stringify({ id: w.id, g: w.generation, force, exp: now + ttl * 1000 })).toString(
    'base64url',
  );
  return cookie(body + '.' + sign('session', body), ttl);
}
export function session(req, db, now) {
  try {
    const [body, sig] = parseCookies(req)['__Host-bq_field'].split('.');
    if (!same(Buffer.from(sign('session', body)), Buffer.from(sig))) return;
    const a = JSON.parse(Buffer.from(body, 'base64url')),
      w = db.workers[a.id];
    if (a.exp > now && w?.active && w.generation === a.g && (!a.force || w.expires > now))
      return { w, force: a.force };
  } catch {}
}
export async function login(db, req, now, identity) {
  const { password, number } = req.body || {};
  const code = codeOf(number);
  const w = Object.values(db.workers).find((x) =>
    identity ? x.email && x.email === identity.email : x.number === code,
  );
  if (identity) {
    if (!w?.active || !identity.sub || (w.googleId && w.googleId !== identity.sub)) invalid();
    if (!w.googleId) {
      w.googleId = identity.sub;
      await db.commit({ kind: 'account', value: w, audit: { action: 'google', worker: w.id } }, now);
    }
  } else {
    if (
      !validCode(code) ||
      typeof password !== 'string' ||
      password.length > 256 ||
      !password ||
      db.revision === 'empty'
    )
      invalid();
    const ip = String(
      req.headers['x-vercel-forwarded-for'] || req.headers['x-real-ip'] || req.socket?.remoteAddress || 'local',
    ).split(',')[0];
    const address = sign('limiter', ip),
      account = sign('limiter', code);
    const recent = db.attempts.filter((a) => a.at > now - 900000);
    if (
      recent.filter((a) => a.address === address).length >= 24 ||
      recent.filter((a) => a.account === account).length >= 5
    )
      fail('limited', 429);
    if (!(await match(w, password)) || !w?.active || (w.forced && w.expires <= now)) {
      await db.commit({ kind: 'attempt', value: { at: now, account, address } }, now);
      invalid();
    }
    // Serialize successful logins against simultaneous attempts and account revocations as well.
    await db.commit({ kind: 'signin', value: { worker: w.id } }, now);
  }
  return signedIn(w, !identity && w.forced, now);
}
export function signedIn(w, force, now) {
  return {
    cookies: [clearSessionCookie(), workerCookie(w, force, now)],
    data: { ok: true, user: { role: 'worker', id: w.id, force } },
  };
}
export async function changePassword(db, w, password, now) {
  requireThat(
    typeof password === 'string' &&
      password.length >= 12 &&
      password.length <= 128 &&
      password.trim().length >= 12 &&
      !(await match(w, password)),
    'weak',
  );
  const updated = {
    ...w,
    forced: false,
    expires: 0,
    generation: crypto.randomUUID(),
    hash: await hashPassword(password),
  };
  await db.commit({ kind: 'account', value: updated, audit: { action: 'changed', worker: w.id } }, now);
  return signedIn(updated, false, now);
}
