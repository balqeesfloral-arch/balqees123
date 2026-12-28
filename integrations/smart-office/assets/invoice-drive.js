// Per-file consent belongs to the signed-in owner. Never persist the access token.
const base = 'https://www.googleapis.com/drive/v3/';
let token = '',
  expiry = 0,
  owner = '',
  usage = null,
  gis;
export const connected = () => Date.now() < expiry && !!token;
export const quota = () => usage;
export function prepare() {
  if (!gis)
    gis = fetch('/api/config', { cache: 'no-store' })
      .then((r) => r.json())
      .then(async (c) => {
        if (!c.googleClientId) throw Error('إعداد الدخول غير متوفر.');
        if (!window.google?.accounts?.oauth2)
          await new Promise((resolve, reject) => {
            const script = document.createElement('script');
            script.src = 'https://accounts.google.com/gsi/client';
            script.onload = resolve;
            script.onerror = () => reject(Error('تعذر تحميل اتصال Google.'));
            document.head.append(script);
          });
        return c.googleClientId;
      })
      .catch((e) => {
        gis = null;
        throw e;
      });
  return gis;
}
async function call(path, options = {}, as = 'json', access = token) {
  if (!access) throw Error('اربط Google Drive بحساب المكتب أولًا.');
  const r = await fetch(path.startsWith('upload/') ? 'https://www.googleapis.com/' + path : base + path, {
    ...options,
    headers: { ...options.headers, Authorization: 'Bearer ' + access },
    cache: 'no-store',
    referrerPolicy: 'no-referrer',
  });
  if (!r.ok) {
    if (r.status === 401) {
      expiry = 0;
      token = '';
    }
    const reason = (await r.json().catch(() => null))?.error?.errors?.[0]?.reason;
    throw Error(
      reason === 'storageQuotaExceeded'
        ? 'مساحة Drive غير كافية.'
        : r.status === 403
          ? 'تعذر الوصول. تحقّق من تفعيل Google Drive API والسماح بملفات التطبيق.'
          : r.status === 429
            ? 'بلغت حد Google المؤقت. حاول لاحقًا.'
            : 'تعذّر الاتصال بـ Drive. أعد الربط ثم حاول من جديد.',
    );
  }
  return r.status === 204 ? null : r[as]();
}
export async function connect(email) {
  const id = await prepare();
  const access = await new Promise((resolve, reject) => {
    const fail = () => reject(Error('لم يكتمل الإذن. اسمح بنافذة Google واختر حساب المكتب.'));
    window.google.accounts.oauth2
      .initTokenClient({
        client_id: id,
        scope: 'https://www.googleapis.com/auth/drive.file',
        include_granted_scopes: false,
        hint: email,
        callback: (r) => (r.access_token ? resolve(r) : fail()),
        error_callback: fail,
      })
      .requestAccessToken({ prompt: '' });
  });
  const about = await call('about?fields=user(emailAddress),storageQuota', {}, 'json', access.access_token);
  if (!email || about.user?.emailAddress?.toLowerCase() !== email.toLowerCase())
    throw Error('اختر حساب Google نفسه المسجل في المكتب.');
  token = access.access_token;
  expiry = Date.now() + (Number(access.expires_in) - 90) * 1000;
  owner = email;
  usage = about.storageQuota;
}
function privateFile(file) {
  if (
    !file.ownedByMe ||
    file.permissions?.length !== 1 ||
    file.permissions[0].role !== 'owner' ||
    file.owners?.[0]?.emailAddress?.toLowerCase() !== owner.toLowerCase()
  )
    throw Error('الوجهة مشتركة أو غير مملوكة لحساب المكتب. اختر مجلدًا خاصًا.');
  return file;
}
const meta =
  'id,ownedByMe,owners(emailAddress),permissions(type,role),sha256Checksum,appProperties,parents,mimeType';
async function upload(blob, metadata, language = '') {
  const boundary = 'bq' + crypto.randomUUID();
  const body = new Blob([
    '--' + boundary + '\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n',
    JSON.stringify(metadata),
    '\r\n--' + boundary + '\r\nContent-Type: ' + blob.type + '\r\n\r\n',
    blob,
    '\r\n--' + boundary + '--\r\n',
  ]);
  return call(
    'upload/drive/v3/files?uploadType=multipart&fields=' +
      encodeURIComponent(meta) +
      (language ? '&ocrLanguage=' + language : ''),
    { method: 'POST', headers: { 'Content-Type': 'multipart/related; boundary=' + boundary }, body },
  );
}
export async function googleOCR(blob, lang) {
  const doc = await upload(
    blob,
    { name: 'قراءة مؤقتة ' + crypto.randomUUID(), mimeType: 'application/vnd.google-apps.document' },
    lang,
  );
  try {
    privateFile(doc);
    return await call('files/' + doc.id + '/export?mimeType=text%2Fplain', {}, 'text');
  } finally {
    try {
      await call('files/' + doc.id, { method: 'DELETE' });
    } catch {
      throw Error('راجع مستند «قراءة مؤقتة» في Drive. لم يتمكن المكتب من تنظيفه.');
    }
  }
}
async function find(q) {
  const resp = await call(
    'files?' +
      new URLSearchParams({
        q: 'trashed=false and ' + q,
        fields: 'files(' + meta + ')',
        pageSize: '2',
        spaces: 'drive',
      }),
  );
  if (resp.files.length > 1) throw Error('توجد ملفات أو مجلدات متطابقة في Drive. راجعها قبل المتابعة.');
  return resp.files.length ? privateFile(resp.files[0]) : null;
}
const escapeQ = (s) => s.replaceAll('\\', '\\\\').replaceAll("'", "\\'");
async function folder(parent, name) {
  const mimeType = 'application/vnd.google-apps.folder';
  const found = await find(
    "'" + parent + "' in parents and name='" + escapeQ(name) + "' and mimeType='" + mimeType + "'",
  );
  if (found) return found.id;
  return privateFile(
    await call('files?fields=' + encodeURIComponent(meta), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name, mimeType, parents: [parent] }),
    }),
  ).id;
}
export async function archiveOriginal(file, f, client) {
  let parent = 'root';
  for (const part of [
    'فواتير بلقيس',
    f.date.slice(0, 4),
    f.date.slice(5, 7),
    [client.name, client.client_no || client.id].join(' - '),
  ]) {
    parent = await folder(parent, part.replace(/[\\/]/g, '-').slice(0, 180));
  }
  const old = await find("appProperties has { key='fingerprint' and value='" + f.hash + "' }");
  if (old && !old.parents.includes(parent))
    throw Error('هذا الملف مؤرشف بمسار مختلف. راجع العميل والتاريخ في Drive.');
  const original =
    old ||
    privateFile(
      await upload(file, {
        name: f.no.replace(/[\\/]/g, '-') + ' - ' + file.name.slice(-130),
        parents: [parent],
        appProperties: { balqees: 'original', fingerprint: f.hash },
      }),
    );
  if (original.sha256Checksum !== f.hash) throw Error('لم تتطابق بصمة الأصل المرفوع.');
  return original.id;
}
export async function downloadOriginal(id) {
  if (!/^[\w-]{10,160}$/.test(id)) throw Error('مرجع غير صالح.');
  return call('files/' + id + '?alt=media', {}, 'blob');
}
export async function request(action, fields) {
  const r = await fetch('/api/invoices', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(action === 'approve' ? { 'X-Drive-Access': token } : {}) },
    body: JSON.stringify({ action, fields }),
    cache: 'no-store',
  });
  const data = await r.json();
  if (!r.ok) throw Error(data.error || 'تعذر الوصول إلى سجل الفواتير.');
  return data;
}
