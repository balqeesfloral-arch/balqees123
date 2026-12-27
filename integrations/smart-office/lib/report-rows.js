// Read just the requested ledgers. The personal ledger can include automatic
// counterparts of business expenses, so it is opt-in on a combined statement.
export function reportSources(type, includePersonal) {
  const sources = ['receivables', 'transfers', 'purchases', 'expenses'];
  if (type === 'all') return includePersonal === true ? [...sources, 'personal'] : sources;
  if (![...sources, 'personal'].includes(type)) throw Error('نوع الكشف غير معروف.');
  return [type];
}

export function clientMovements(clients, client, recs, transfers) {
  const name = (s) =>
    String(s || '')
      .trim()
      .toLowerCase();
  const matching = clients.filter((c) => name(c.name) === name(client.name));
  const same = (id, label) => {
    if (id) return String(id) === String(client.id);
    if (!name(label) || name(label) !== name(client.name)) return false;
    if (matching.length !== 1)
      throw Error('يوجد أكثر من عميل بنفس الاسم. اربط الحركات غير المحددة برقم العميل أولاً.');
    return true;
  };
  return {
    recs: recs.filter((r) => same(r.client_id, r.client_name)),
    transfers: transfers.filter(
      (t) => (!t.party_type || t.party_type === 'عميل') && same(t.party_id, t.party_name),
    ),
  };
}

const money = (v) => Math.round((Number(v || 0) + Number.EPSILON) * 100) / 100;
export function ledgerRows(kind, records, { from, to, project, client }) {
  const rows = [];
  for (const r of records) {
    const date = String((kind === 'receivables' ? r.invoice_date : r.date) || '').slice(0, 10);
    if ((from && date < from) || (to && date > to) || (project && String(r.project_id) !== String(project)))
      continue;
    if (client && kind === 'receivables' && String(r.client_id) !== String(client)) continue;
    if (
      client &&
      kind === 'transfers' &&
      ((r.party_type && r.party_type !== 'عميل') || String(r.party_id) !== String(client))
    )
      continue;
    const base = { kind, date, project: r.project_name || '', description: r.description || '' };
    if (kind === 'receivables')
      rows.push({
        ...base,
        ref: r.invoice_no || r.receivable_no,
        party: r.client_name,
        due: r.due_date,
        description: r.notes,
        amount: money(r.invoice_total),
      });
    else if (kind === 'transfers')
      rows.push({
        ...base,
        ref: r.transfer_no,
        party: r.party_name,
        type: r.direction,
        method: r.payment_method,
        invoice: r.invoice_no,
        description: r.bank_ref || r.notes,
        amount: money(r.amount),
      });
    else if (kind === 'personal')
      rows.push({ ...base, ref: r.personal_no, type: r.type, amount: money(r.amount) });
    else {
      const purchase = kind === 'purchases',
        vat = money(r.vat_amount),
        subtotal = purchase ? r.subtotal : r.amount_before_vat;
      const total = r.total == null || r.total === '' ? money(money(subtotal) + vat) : money(r.total);
      rows.push({
        ...base,
        ref: purchase ? r.purchase_no : r.expense_no,
        party: r.supplier_name,
        category: r.category,
        status: purchase ? r.document_type : r.accounting_status,
        source: r.payment_source,
        method: r.payment_method,
        net: subtotal == null || subtotal === '' ? money(total - vat) : money(subtotal),
        vat,
        amount: total,
      });
    }
  }
  return rows;
}
