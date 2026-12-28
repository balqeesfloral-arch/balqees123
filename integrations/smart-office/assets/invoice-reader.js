import { extractInvoice, readQR } from './invoice-model.js';
import { connected, googleOCR } from './invoice-drive.js';

export async function fingerprint(file) {
  const bytes = await file.arrayBuffer();
  if (bytes.byteLength > 25 * 1024 * 1024 || !bytes.byteLength)
    throw Error('اختر ملفًا غير فارغ حتى 25 ميجابايت.');
  const header = new Uint8Array(bytes, 0, Math.min(12, bytes.byteLength));
  const start = String.fromCharCode(...header);
  if (
    !{
      'application/pdf': start.startsWith('%PDF-'),
      'image/png': start.startsWith('\x89PNG'),
      'image/jpeg': header[0] === 255 && header[1] === 216,
      'image/webp': start.startsWith('RIFF') && start.endsWith('WEBP'),
    }[file.type]
  )
    throw Error('صيغة غير مدعومة. استخدم PDF أو JPG أو PNG أو WebP.');
  return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)), (b) =>
    b.toString(16).padStart(2, '0'),
  ).join('');
}
async function renderImage(file) {
  const im = new Image(),
    url = URL.createObjectURL(file);
  try {
    im.src = url;
    await im.decode();
    const c = document.createElement('canvas'),
      ratio = Math.min(1, 2160 / Math.max(im.naturalWidth, im.naturalHeight));
    c.width = im.naturalWidth * ratio;
    c.height = im.naturalHeight * ratio;
    const ctx = c.getContext('2d');
    ctx.fillStyle = 'white';
    ctx.fillRect(0, 0, c.width, c.height);
    ctx.drawImage(im, 0, 0, c.width, c.height);
    return c;
  } finally {
    URL.revokeObjectURL(url);
  }
}
async function pdfFile(file) {
  const pdf = await import('./vendor/pdf.min.mjs');
  pdf.GlobalWorkerOptions.workerSrc = new URL('./vendor/pdf.worker.min.mjs', import.meta.url).href;
  const job = pdf.getDocument({
    data: new Uint8Array(await file.arrayBuffer()),
    isEvalSupported: false,
    enableXfa: false,
    useSystemFonts: true,
    maxImageSize: 25000000,
    wasmUrl: new URL('./vendor/', import.meta.url).href,
  });
  try {
    return await job.promise;
  } catch {
    await job.destroy();
    throw Error('تعذّر فتح PDF. تحقق من الملف وحماية كلمة المرور.');
  }
}
async function renderPage(page) {
  const size = page.getViewport({ scale: 1 }),
    viewport = page.getViewport({ scale: Math.min(3, 2048 / Math.max(size.width, size.height)) });
  const canvas = document.createElement('canvas');
  canvas.width = viewport.width;
  canvas.height = viewport.height;
  await page.render({ canvasContext: canvas.getContext('2d'), viewport, annotationMode: 0 }).promise;
  return canvas;
}
export async function preview(file, number = 1) {
  if (file.type !== 'application/pdf') return { canvas: await renderImage(file), count: 1 };
  const doc = await pdfFile(file);
  try {
    return { canvas: await renderPage(await doc.getPage(number)), count: doc.numPages };
  } finally {
    await doc.destroy();
  }
}
function lines(items) {
  // Some PDF producers position each Arabic glyph independently, left to right.
  // Restore visual runs without reversing the digits of a date or a price.
  const rows = [];
  for (const it of items) {
    const [, , , , x, y] = it.transform;
    if (!it.str) continue;
    let row = rows.at(-1);
    if (!row || Math.abs(row.y - y) > 3 || row.end) {
      row = { y, parts: [] };
      rows.push(row);
    }
    row.parts.push({ x, str: it.str, width: it.width });
    row.end = it.hasEOL;
  }
  return rows
    .map(({ parts }) => {
      const arabic = /[\u0621-\u064a\ufb50-\ufdff\ufe70-\ufefc]/;
      const rtl = parts.some((p) => arabic.test(p.str));
      parts.sort((a, b) => a.x - b.x);
      const runs = [];
      for (const [i, p] of parts.entries()) {
        const prev = parts[i - 1];
        if (prev && p.x - prev.x - prev.width > 2) runs.push({ str: ' ' });
        const numeric = /^[\d٠-٩۰-۹./,:،٫٬%-]+$/.test(p.str);
        if (rtl && numeric && runs.at(-1)?.numeric) runs.at(-1).str += p.str;
        else runs.push({ str: p.str, numeric });
      }
      return (rtl ? runs.reverse() : runs).map((r) => r.str).join('');
    })
    .join('\n');
}
async function scanQR(canvas) {
  const { default: decode } = await import('./vendor/jsqr.min.js');
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  const { width: w, height: h } = canvas;
  const result = decode(ctx.getImageData(0, 0, w, h).data, w, h, { inversionAttempts: 'attemptBoth' });
  return result ? readQR(result.data) || false : null;
}
export async function readFile(file, lang, progress) {
  const doc = file.type === 'application/pdf' ? await pdfFile(file) : null;
  const texts = [],
    warnings = [],
    qrs = [],
    count = doc?.numPages || 1;
  let ocr = false,
    needsDrive = false;
  try {
    for (let i = 1; i <= count; i++) {
      progress('قراءة ' + i + ' / ' + count);
      const page = doc ? await doc.getPage(i) : null;
      let text = page ? lines((await page.getTextContent()).items) : '';
      const canvas = page ? await renderPage(page) : await renderImage(file);
      try {
        const qr = await scanQR(canvas).catch(() => false);
        if (qr) qrs.push(qr);
        if (qr === false) warnings.push('تعذر التحقق من صيغة QR في الصفحة ' + i);
        const hits = extractInvoice(text).fields;
        if (!text.trim() || (!hits.no && !hits.total && !hits.date)) {
          if (connected()) {
            progress('قراءة Google · ' + i + ' / ' + count);
            try {
              const compressed = await new Promise((r) => canvas.toBlob(r, 'image/jpeg', 0.9));
              const result = await googleOCR(compressed, lang);
              text = [text, result].join('\n');
              ocr = true;
            } catch (e) {
              warnings.push(e.message);
              needsDrive = true;
            }
          } else needsDrive = true;
        }
        texts.push(text);
      } finally {
        canvas.width = canvas.height = 1;
        page?.cleanup();
      }
    }
  } finally {
    if (doc) await doc.destroy();
  }
  const raw = texts.join('\n'),
    extracted = extractInvoice(raw),
    qr = qrs[0];
  if (qrs.some((v) => JSON.stringify(v) !== JSON.stringify(qr)))
    throw Error('رموز مختلفة في الملف. افصل كل فاتورة في ملف مستقل.');
  if (qr) for (const k of ['total', 'vat', 'date']) if (!extracted.fields[k]) extracted.fields[k] = qr[k];
  return { ...extracted, raw, qr, ocr, needsDrive, warnings: [...warnings, ...extracted.warnings] };
}
