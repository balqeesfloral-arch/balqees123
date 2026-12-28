// Lazy, same-origin rendering. No financial document leaves the device to create a PDF.
import './vendor/html2canvas-pro-2.7.0.min.js';

const mm = 96 / 25.4;
const points = 72 / 25.4;

// Each JPEG is a separate PDF image stream. Keep only compressed pages between
// iterations, not a large vertically stitched canvas (iOS canvas memory limit).
function pdf(images) {
  const parts = [],
    offsets = [0];
  let length = 0;
  function append(part) {
    parts.push(part);
    length += typeof part === 'string' ? part.length : part.size;
  }
  function object(n, body) {
    offsets[n] = length;
    append(n + ' 0 obj\n');
    for (const part of body) append(part);
    append('\nendobj\n');
  }
  append('%PDF-1.4\n');
  object(1, ['<< /Type /Catalog /Pages 2 0 R >>']);
  object(2, [
    '<< /Type /Pages /Count ' +
      images.length +
      ' /Kids [' +
      images.map((_, i) => 3 + i * 3 + ' 0 R').join(' ') +
      '] >>',
  ]);
  images.forEach(({ jpeg, width, height, margin, top }, i) => {
    const id = 3 + i * 3;
    const w = (210 - 2 * margin) * points,
      h = (w * height) / width;
    const stream =
      'q ' +
      w.toFixed(3) +
      ' 0 0 ' +
      h.toFixed(3) +
      ' ' +
      (margin * points).toFixed(3) +
      ' ' +
      ((297 - top) * points - h).toFixed(3) +
      ' cm /PageImage Do Q\n';
    object(id, [
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595.276 841.89] /Resources << /XObject << /PageImage ${id + 2} 0 R >> >> /Contents ${id + 1} 0 R >>`,
    ]);
    object(id + 1, ['<< /Length ' + stream.length + ' >>\nstream\n', stream, 'endstream']);
    object(id + 2, [
      `<< /Type /XObject /Subtype /Image /Width ${width} /Height ${height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpeg.size} >>\nstream\n`,
      jpeg,
      '\nendstream',
    ]);
  });
  const xref = length;
  append('xref\n0 ' + offsets.length + '\n0000000000 65535 f \n');
  for (const offset of offsets.slice(1)) append(String(offset).padStart(10, '0') + ' 00000 n \n');
  append('trailer\n<< /Size ' + offsets.length + ' /Root 1 0 R >>\nstartxref\n' + xref + '\n%%EOF\n');
  return parts;
}

// Continuous legacy reports, letters and quotations have no explicit pages.
// Break between rows/blocks where possible, then between lines for long notes.
function slices(doc) {
  const paged = doc.querySelectorAll('#pages > article');
  if (paged.length)
    return Array.from(paged, (element) => ({
      element,
      margin: 0,
      top: 0,
      y: 0,
      height: element.getBoundingClientRect().height,
    }));
  const element = doc.querySelector('[data-print-content]');
  const letter = !!doc.querySelector('.reference-bar'),
    quote = !!doc.querySelector('.document-title');
  const [margin, top, bottom] = letter ? [17, 15, 19] : quote ? [13, 12, 15] : [10, 10, 10];
  const rect = element.getBoundingClientRect(),
    height = Math.ceil(rect.height);
  const limit = Math.floor((297 - top - bottom) * mm);
  const blocks = [];
  function protect(r) {
    if (r.height > 0 && r.height < limit)
      blocks.push([Math.floor(r.top - rect.top), Math.ceil(r.bottom - rect.top)]);
  }
  element
    .querySelectorAll(
      'header,footer,tr,img,.signature-block,.paragraph,.subject,.sign-images,.settlement,.summary,.sig,.closing,.parties,.document-title',
    )
    .forEach((el) => protect(el.getBoundingClientRect()));
  const nodes = doc.createTreeWalker(element, NodeFilter.SHOW_TEXT),
    range = doc.createRange();
  while (nodes.nextNode()) {
    range.selectNodeContents(nodes.currentNode);
    for (const r of range.getClientRects()) protect(r);
  }
  const pages = [];
  for (let y = 0; y < height;) {
    let end = Math.min(y + limit, height);
    if (end < height) {
      let prev;
      do {
        prev = end;
        for (const [a, b] of blocks) if (a > y && a < end && b > end) end = a;
      } while (end < prev);
    }
    pages.push({ element, margin, top, y, height: end - y });
    y = end;
  }
  return pages;
}
function stageDocument(doc, src) {
  const letter = !!src.querySelector('.reference-bar'),
    quote = !!src.querySelector('.document-title');
  doc.documentElement.dir = src.documentElement.dir || 'rtl';
  doc.documentElement.lang = src.documentElement.lang || 'ar';
  for (const tag of src.head.querySelectorAll('style')) doc.head.append(doc.importNode(tag, true));
  const body = doc.importNode(src.body, true);
  body.querySelectorAll('template,script,iframe,.print-actions').forEach((el) => el.remove());
  if (!body.querySelector('#pages')) {
    const content = doc.createElement('div');
    content.setAttribute('data-print-content', '');
    content.append(...body.childNodes);
    body.append(content);
  }
  doc.body.replaceWith(body);
  const style = doc.createElement('style');
  style.textContent = `
 html,body{background:white!important;zoom:1!important;min-height:0!important;-webkit-text-size-adjust:100%;margin:0!important}
 body{width:${src.querySelector('#pages') ? 210 : letter ? 176 : quote ? 184 : 190}mm!important;box-sizing:border-box;display:flow-root}
 #pages{margin:0!important;padding:0!important;zoom:1!important}
 #pages>article,.sheet,.page-content{margin:0!important;box-shadow:none!important}
 .sheet,.page-content{padding:0!important;width:auto!important}
 [data-print-content]{display:flow-root;width:100%}
 body[data-office-document]{padding:0!important}
 body[data-office-document] table{width:100%;table-layout:fixed;overflow-wrap:anywhere}
 `;
  doc.head.append(style);
}
export async function makePrintFile(src, signal, progress) {
  signal.throwIfAborted();
  const frame = document.createElement('iframe');
  frame.tabIndex = -1;
  frame.setAttribute('aria-hidden', 'true');
  frame.style.cssText =
    'position:fixed;top:0;left:-2000px;width:800px;height:1140px;border:0;pointer-events:none';
  document.body.append(frame);
  const remove = () => frame.remove();
  signal.addEventListener('abort', remove, { once: true });
  try {
    const doc = frame.contentDocument;
    stageDocument(doc, src);
    doc.body.getBoundingClientRect();
    await Promise.all([doc.fonts.ready, ...Array.from(doc.images, (im) => im.decode())]);
    signal.throwIfAborted();
    const pages = slices(doc),
      images = [];
    if (!pages.length) throw Error('Empty print document');
    const stack = doc.querySelector('#pages');
    // Each pre-paginated sheet already has its own header, footer and folio.
    // Only clone the sheet being rendered so a long report stays within mobile memory.
    for (const [index, page] of pages.entries()) {
      signal.throwIfAborted();
      progress(index + 1, pages.length);
      const { element, y, height, margin, top } = page;
      if (stack) stack.replaceChildren(element);
      const canvas = await window.html2canvas(element, {
        width: Math.ceil(element.getBoundingClientRect().width),
        height: Math.ceil(height),
        y,
        scale: 2,
        windowWidth: 800,
        windowHeight: 1140,
        scrollX: 0,
        scrollY: 0,
        logging: false,
        backgroundColor: '#fff',
      });
      try {
        const jpeg = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.96));
        if (!jpeg || !jpeg.size || jpeg.type !== 'image/jpeg') throw Error('PDF rendering failed');
        images.push({ jpeg, width: canvas.width, height: canvas.height, margin, top });
      } finally {
        canvas.width = canvas.height = 1;
      }
    }
    const title = (src.title || 'Balqees')
      .replace(/[^\p{L}\p{N}\- ]+/gu, ' ')
      .trim()
      .slice(0, 90);
    return new File(pdf(images), (title || 'Balqees') + '.pdf', { type: 'application/pdf' });
  } finally {
    signal.removeEventListener('abort', remove);
    remove();
  }
}
