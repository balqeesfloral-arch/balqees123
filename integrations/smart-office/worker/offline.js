// Keep only an encrypted per-worker outbox. The decryption key is obtained
// after authentication and lives only for the active browser tab.
const db = new Promise((resolve, reject) => {
  const r = indexedDB.open('balqees-field', 1);
  r.onupgradeneeded = () => r.result.createObjectStore('events', { keyPath: 'id' });
  r.onsuccess = () => resolve(r.result);
  r.onerror = () => reject(r.error);
});
async function run(op) {
  const t = (await db).transaction('events', 'readwrite'),
    r = op(t.objectStore('events'));
  return new Promise((resolve, reject) => {
    t.oncomplete = () => resolve(r.result);
    t.onabort = () => reject(t.error);
  });
}
async function key(raw) {
  return crypto.subtle.importKey(
    'raw',
    await crypto.subtle.digest('SHA-256', new TextEncoder().encode(raw)),
    'AES-GCM',
    false,
    ['encrypt', 'decrypt'],
  );
}
async function store(id, user, raw, body) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const data = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv, additionalData: new TextEncoder().encode(id) },
    await key(raw),
    new TextEncoder().encode(JSON.stringify(body)),
  );
  await run((s) => s.put({ id, user, iv, data, order: body.order || 0 }));
}
async function read(r, raw) {
  return JSON.parse(
    new TextDecoder().decode(
      await crypto.subtle.decrypt(
        { name: 'AES-GCM', iv: r.iv, additionalData: new TextEncoder().encode(r.id) },
        await key(raw),
        r.data,
      ),
    ),
  );
}
export const remove = (id) => run((s) => s.delete(id));
export async function remember(snapshot) {
  const { offlineKey, worker } = snapshot;
  await store('session-' + worker.id, worker.id, offlineKey, snapshot);
  sessionStorage.setItem(
    'bq-current',
    JSON.stringify({ id: worker.id, key: offlineKey, until: Date.now() + 12 * 3600000 }),
  );
}
export async function restore() {
  const current = JSON.parse(sessionStorage.getItem('bq-current') || 'null');
  if (!current || current.until < Date.now()) return null;
  const r = await run((s) => s.get('session-' + current.id));
  return r ? read(r, current.key) : null;
}
export function forget() {
  sessionStorage.removeItem('bq-current');
}
export async function queue(data, event) {
  await store(event.id, data.worker.id, data.offlineKey, event);
}
export async function pending(data) {
  const rows = (await run((s) => s.getAll()))
    .filter((r) => r.user === data.worker.id && !r.id.startsWith('session-'))
    .sort((a, b) => a.order - b.order);
  return Promise.all(rows.map((r) => read(r, data.offlineKey)));
}
