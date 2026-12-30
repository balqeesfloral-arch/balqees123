import { readStore } from '../lib/field-store.js';
import { session } from '../lib/field-auth.js';
import { verifySession } from '../lib/auth.js';

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store, max-age=0');
  if (req.method !== 'GET') return res.status(405).json({ authenticated: false });
  const user = verifySession(req);
  if (!user && req.headers.cookie?.includes('__Host-bq_field=')) {
    try {
      const auth = session(req, await readStore(), Date.now());
      if (auth) return res.json({ authenticated: true, user: { role: 'worker' } });
    } catch {
      return res.status(503).json({ authenticated: false });
    }
  }
  if (!user) return res.status(401).json({ authenticated: false });
  return res.status(200).json({ authenticated: true, user });
}
