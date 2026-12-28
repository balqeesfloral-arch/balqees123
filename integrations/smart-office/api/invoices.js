import { verifySession } from '../lib/auth.js';
import { loadLedger, plan, approve, ReviewError } from '../lib/invoice-service.js';
export const config = { maxDuration: 60 };
export default async function invoices(req, res) {
  res.setHeader('Cache-Control', 'private, no-store');
  const user = verifySession(req);
  const fail = (status, error) => res.status(status).json({ ok: false, error });
  if (!user) return fail(401, 'سجّل الدخول إلى المكتب.');
  if (
    req.method !== 'POST' ||
    !req.headers['content-type']?.startsWith('application/json') ||
    req.headers['sec-fetch-site'] === 'cross-site'
  )
    return fail(403, 'طلب غير صالح.');
  const { action, fields } = req.body || {};
  try {
    if (
      !['list', 'review', 'approve'].includes(action) ||
      (action !== 'list' && (!fields || typeof fields !== 'object' || Array.isArray(fields)))
    )
      return fail(400, 'طلب غير صالح.');
    const ledger = await loadLedger(action !== 'list');
    if (action === 'list') return res.json(ledger.publicData);
    if (action === 'review') return res.json(plan(ledger, fields, true).review);
    if (action === 'approve')
      return res.json(await approve(ledger, fields, user.email, req.headers['x-drive-access']));
    return fail(400, 'طلب غير معروف.');
  } catch (e) {
    if (e instanceof ReviewError) return fail(409, e.message);
    return fail(
      503,
      action === 'approve'
        ? 'لم نتأكد من الحفظ. حدّث الأرشيف وتحقق من رقم الفاتورة قبل إعادة المحاولة.'
        : 'تعذرت قراءة سجلات المكتب. أعد المحاولة.',
    );
  }
}
