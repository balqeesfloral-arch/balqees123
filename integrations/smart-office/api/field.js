import { verifySession } from '../lib/auth.js';
import { readStore } from '../lib/field-store.js';
import { dispatch } from '../lib/field-service.js';
export const config = { maxDuration: 60 };
const throttle = new Map();
export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'private, no-store');
  const error = (n, code) => res.status(n).json({ error: code });
  if (
    req.method !== 'POST' ||
    !req.headers['content-type']?.startsWith('application/json') ||
    req.headers['sec-fetch-site'] === 'cross-site'
  )
    return error(403, 'denied');
  const admin = verifySession(req);
  if (req.body?.action === 'login') {
    const key = String(
      req.headers['x-vercel-forwarded-for'] || req.headers['x-real-ip'] || req.socket?.remoteAddress || '',
    ).split(',')[0];
    if (throttle.size > 2000) throttle.clear();
    const attempts = (throttle.get(key) || []).filter((t) => Date.now() - t < 60000);
    if (attempts.length >= 10) return error(429, 'limited');
    throttle.set(key, [...attempts, Date.now()]);
  } else if (!admin && !req.headers.cookie?.includes('__Host-bq_field=')) return error(401, 'login');
  try {
    const { cookies, data } = await dispatch(await readStore(), req, admin);
    if (cookies) res.setHeader('Set-Cookie', cookies);
    return res.json(data);
  } catch (e) {
    return e.field ? error(e.status, e.message) : error(503, 'unavailable');
  }
}
