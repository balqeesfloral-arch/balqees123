import crypto from 'node:crypto';
import { officeSheets, officeServiceEmail } from './google.js';
import { fail, requireThat } from '../worker/shift.js';
const title = 'Balqees_Field_v1';
const derive = (purpose) => {
  const secret = process.env.BALQEES_API_SECRET;
  if (!secret) throw Error('Missing server configuration');
  return crypto
    .createHmac('sha256', secret)
    .update('field-office/v1/' + purpose)
    .digest();
};
export const sign = (purpose, v) => crypto.createHmac('sha256', derive(purpose)).update(v).digest('base64url');
export function seal(text, aad) {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', derive('storage'), iv);
  cipher.setAAD(Buffer.from(aad));
  return Buffer.concat([iv, cipher.update(text, 'utf8'), cipher.final(), cipher.getAuthTag()]).toString('base64');
}
export function open(text, aad) {
  const raw = Buffer.from(text, 'base64');
  const cipher = crypto.createDecipheriv('aes-256-gcm', derive('storage'), raw.subarray(0, 12));
  cipher.setAAD(Buffer.from(aad));
  cipher.setAuthTag(raw.subarray(-16));
  return Buffer.concat([cipher.update(raw.subarray(12, -16)), cipher.final()]).toString('utf8');
}
export function fold(events) {
  const db = {
    workers: {},
    tasks: {},
    log: {},
    photos: {},
    attempts: [],
    audit: [],
    ids: new Set(),
    revision: 'empty',
  };
  for (const [i, event] of events.entries()) {
    const { kind, value, at, id } = event;
    db.revision = id;
    if (kind === 'account') db.workers[value.id] = value;
    if (kind === 'tasks') for (const task of value) db.tasks[task.id] = task;
    if (kind === 'task' || kind === 'approve' || kind === 'undo') db.tasks[value.id] = value;
    if (kind === 'attempt') db.attempts.push(value);
    if (kind === 'activity') {
      db.ids.add(value.worker + '|' + value.id);
      (db.log[value.worker] ??= []).push(value);
    }
    if (kind === 'correct') {
      db.log[value.worker] = [
        ...(db.log[value.worker] || []).filter((a) => a.day !== value.day),
        ...value.events,
      ].sort((a, b) => a.ts - b.ts);
    }
    if (kind === 'photo') {
      db.photos[value.id] = { ...value, row: i + 1, event: id };
      db.ids.add(value.worker + '|' + value.id);
    }
    if (event.audit) db.audit.push({ ...event.audit, at });
  }
  return db;
}
const cell = (v) => ({
  userEnteredValue: typeof v === 'number' ? { numberValue: v } : { stringValue: String(v ?? '') },
});
function append(sheetId, items) {
  return { appendCells: { sheetId, fields: 'userEnteredValue', rows: [{ values: items.map(cell) }] } };
}
const reserve = (sheetId, namedRangeId) => ({
  addNamedRange: {
    namedRange: {
      namedRangeId,
      name: 'FIELD_' + namedRangeId,
      range: { sheetId, startRowIndex: 0, endRowIndex: 1, startColumnIndex: 0, endColumnIndex: 1 },
    },
  },
});
export async function readStore() {
  const meta = await officeSheets('?fields=sheets(properties(sheetId,title))');
  const tabs = new Map(meta.sheets.map((s) => [s.properties.title, s.properties.sheetId]));
  const exists = tabs.has(title);
  const rows = exists ? (await officeSheets('/values/' + title + '!A:A')).values || [] : [];
  const db = fold(rows.map((r, i) => JSON.parse(open(r[0], 'event/' + (i + 1)))));
  db.readPhoto = async (p) => {
    const r = await officeSheets('/values/' + title + '!B' + p.row + ':P' + p.row);
    return open(r.values[0].join(''), 'photo/' + p.event);
  };
  db.commit = async ({ kind, value, audit, photo, profit }, at = Date.now()) => {
    const id = crypto.randomUUID().replaceAll('-', ''),
      requests = [];
    const sid = exists ? tabs.get(title) : crypto.randomInt(1000000, 2000000000);
    if (!exists) {
      requireThat(kind === 'account', 'login', 401);
      requests.push({
        addSheet: {
          properties: { title, sheetId: sid, hidden: true, gridProperties: { rowCount: 100, columnCount: 16 } },
        },
      });
    } else {
      // Removing the previous unique lock is an optimistic compare-and-swap.
      if (!rows.length) throw Error('Missing field history');
      requests.push({ deleteNamedRange: { namedRangeId: 'wf' + db.revision } });
    }
    requests.push(reserve(sid, 'wf' + id));
    const record = seal(JSON.stringify({ kind, value, audit, at, id }), 'event/' + (rows.length + 1));
    requireThat(record.length < 49000, 'large');
    const fields = [record];
    if (photo) fields.push(...seal(photo, 'photo/' + id).match(/.{1,44000}/g));
    requireThat(fields.length <= 16, 'large');
    requests.push(append(sid, fields));
    if (!exists)
      requests.push({
        addProtectedRange: {
          protectedRange: {
            range: { sheetId: sid },
            description: 'Balqees Field • encrypted history',
            warningOnly: false,
            editors: { users: [officeServiceEmail()] },
          },
        },
      });

    if (profit) {
      const { row, revision } = profit;
      const name = 'PF_V1_' + crypto.createHash('sha256').update(revision).digest('hex');
      requests.push({
        addNamedRange: {
          namedRange: {
            name,
            range: {
              sheetId: tabs.get('المستحقات'),
              startRowIndex: 0,
              endRowIndex: 1,
              startColumnIndex: 0,
              endColumnIndex: 1,
            },
          },
        },
      });
      requests.push(append(tabs.get('سجل العمليات'), row));
    }
    try {
      await officeSheets(':batchUpdate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ requests }),
      });
    } catch {
      fail('retry', 409);
    }
  };
  return db;
}
