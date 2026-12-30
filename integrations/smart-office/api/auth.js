import { createSession, sessionCookie, verifyGoogleIdentity } from '../lib/auth.js';
import { login, clearWorker } from '../lib/field-auth.js';
import { readStore } from '../lib/field-store.js';
export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'private, no-store');
  if (
    req.method !== 'POST' ||
    !req.headers['content-type']?.startsWith('application/json') ||
    req.headers['sec-fetch-site'] === 'cross-site'
  )
    return res.status(403).json({ ok: false });
  try {
    const user = await verifyGoogleIdentity(req.body.credential);
    if (
      user.email !==
      String(process.env.BALQEES_ALLOWED_EMAIL || '')
        .trim()
        .toLowerCase()
    ) {
      const signed = await login(await readStore(), req, Date.now(), user);
      res.setHeader('Set-Cookie', signed.cookies);
      return res.json(signed.data);
    }
    res.setHeader('Set-Cookie', [sessionCookie(createSession(user.email)), clearWorker()]);
    return res.json({ ok: true, user: { email: user.email, name: user.name, role: 'admin' } });
  } catch {
    return res.status(401).json({ ok: false, error: 'تعذّر الدخول. اختر حساب Google المعتمد.' });
  }
}
