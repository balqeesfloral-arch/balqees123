import crypto from 'node:crypto';
import { verifySession } from '../lib/auth.js';
import { batchGetSheets, appendInvoiceBatch } from '../lib/google.js';
import { now, rowsFromValues, buildReceivableAllocation } from '../lib/balqees-db.js';
import { tabs, profitLedger } from '../lib/profit-ledger.js';
import { change } from '../assets/profit-model.js';
export const config = { maxDuration: 60 };
export default async function profit(req, res) {
  res.setHeader('Cache-Control', 'private, no-store');
  const user = verifySession(req),
    fail = (code, error) => res.status(code).json({ error });
  if (!user) return fail(401, 'سجّل الدخول إلى المكتب.');
  if (
    req.method !== 'POST' ||
    !req.headers['content-type']?.startsWith('application/json') ||
    req.headers['sec-fetch-site'] === 'cross-site'
  )
    return fail(403, 'طلب غير صالح.');
  const { action, version, edit } = req.body || {};
  if (!['read', 'save'].includes(action)) return fail(400, 'طلب غير صالح.');
  try {
    const all = await batchGetSheets(tabs),
      d = profitLedger(all, rowsFromValues, buildReceivableAllocation);
    if (action === 'read') return res.json(d);
    if (version !== d.version) return fail(409, 'تغيّرت البيانات. حدّث الصفحة قبل الحفظ.');
    if(edit?.table==='visits'&&(d.state.visits[edit.id]?.externalId?.startsWith('field:')||String(edit.value?.externalId||'').startsWith('field:')))
      return fail(409,'تتم مراجعة هذه الزيارة من إدارة الفريق الميداني.');
    let event;
    try {
      event = change(d, edit);
    } catch (err) {
      return fail(422, err.constructor === Error ? err.message : 'راجع بيانات النموذج.');
    }
    const tab = 'سجل العمليات',
      headers = all[tab]?.[0] || [];
    const row = {
      id: crypto.randomUUID(),
      timestamp: now(),
      user_email: user.email,
      action: 'profit_v1',
      entity: event.table,
      entity_id: event.id,
      summary: 'تحديث تحليل الربحية',
      payload_json: JSON.stringify(event),
    };
    if (!Object.keys(row).every((k) => headers.includes(k))) return fail(409, 'راجع أعمدة سجل العمليات.');
    // One append-only analysis event. No posting to invoices, payments or costs.
    const lock = 'PF_V1_' + crypto.createHash('sha256').update(d.revision).digest('hex');
    await appendInvoiceBatch([{ tab, values: headers.map((k) => row[k] ?? '') }], [lock]);
    all[tab].push(headers.map((k) => row[k] ?? ''));
    return res.json(profitLedger(all, rowsFromValues, buildReceivableAllocation));
  } catch {
    return fail(503, 'تعذّر تأكيد العملية. حدّث البيانات قبل إعادة المحاولة.');
  }
}
