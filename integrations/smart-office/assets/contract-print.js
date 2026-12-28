import { printOfficeFrame } from './office-print.js';
import { normalizeContract, readContract } from './contract-model.js';
import { titles, periods, scheduleText } from './contract-terms.js';

const escape = (value) =>
  String(value ?? '').replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c],
  );
const valueOf = (n) =>
  n === '' || n == null
    ? 'ـــــــ'
    : Number(n).toLocaleString('en-US', { maximumFractionDigits: 2 }) + ' ريال سعودي';
const joined = (...parts) => parts.filter(Boolean).join(' · ');

// A saved contract is a snapshot. Never substitute current customer data or today's clauses.
export function contractDocument(
  record,
  { changes, logo = '', origin = 'https://balqees-smart-office.vercel.app' } = {},
) {
  if (!changes && !record?.contract_details_json) throw Error('تعذر قراءة العقد المحفوظ.');
  const d = changes ? normalizeContract({ ...changes, status: 'مسودة' }) : readContract(record);
  if (
    !Object.hasOwn(titles, d.kind) ||
    !Array.isArray(d.services) ||
    !Array.isArray(d.official) ||
    !d.official.every((x) => x?.title && x?.body) ||
    !d.company?.name ||
    !d.client?.name ||
    (!changes && (record.status !== d.status || !record.contract_no || !d.status))
  )
    throw Error('بيانات العقد غير مكتملة أو غير متطابقة. حدّث السجل قبل الطباعة.');
  const mark =
    changes || d.status === 'مسودة' ? 'مسودة' : d.status === 'ساري' || d.status === 'لم يبدأ' ? '' : d.status;
  const ref = escape(record?.contract_no || 'دون رقم');
  const image = /^data:image\/(?:png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(logo)
    ? '<img alt="" src="' + logo + '">'
    : '';
  const base = new URL(origin);
  if (!/^https?:$/.test(base.protocol)) throw Error('تعذر تحديد مصدر الخطوط.');
  const fonts = base.origin + '/assets/quote-fonts/';
  const party = (who, p, name, role) => {
    const fields = [
      ['السجل التجاري', p.cr],
      ['الرقم الضريبي', p.vat],
      ['العنوان', p.address],
      ['الهاتف', p.phone],
      ['البريد الإلكتروني', p.email],
      ['الممثل', joined(name, role)],
    ];
    return `<div><h3>${who}</h3><strong>${escape(p.name)}</strong>${fields
      .filter(([, v]) => v)
      .map(
        ([k, v]) =>
          `<div class="field"><span>${k}</span> <bdi ${['الهاتف', 'البريد الإلكتروني'].includes(k) ? 'dir="ltr"' : ''}>${escape(v)}</bdi></div>`,
      )
      .join('')}</div>`;
  };
  const signature = (who, org, name, role) => `<section><h3>${who}</h3><strong>${escape(org)}</strong>
    <p>${escape(joined(name, role) || 'الاسم والصفة ........................................')}</p>
    <div class="ink"><span>التوقيع</span><span>الختم</span></div>
    <p>التاريخ &nbsp; ........ / ........ / ............</p></section>`;
  const clause = (title, body, extra = false) =>
    `<section class="clause${extra ? ' extra' : ''}"><h2>${escape(title)}</h2><p>${escape(body)}</p></section>`;
  const flowers = d.kind === 'flowers';
  const service = flowers ? 'جدول التوريد' : 'جدول الزيارات';
  const scope = flowers ? 'توريد الورد وتنسيق الفازات' : 'الصيانة والرعاية الزراعية';
  const fees = d.vat === 'inclusive' ? 'شامل ضريبة القيمة المضافة' : 'غير شامل ضريبة القيمة المضافة';
  const term = [d.start_date, d.end_date]
    .map((x) => '<bdi dir="ltr">' + escape(x) + '</bdi>')
    .join(' &nbsp; إلى &nbsp; ');
  return `<!DOCTYPE html><html lang="ar" dir="rtl"><head><meta charset="utf-8">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <title>${titles[d.kind]} · ${ref}</title><style>
  @font-face{font-family:Naskh;src:url("${fonts}naskh-regular.ttf") format("truetype");font-weight:400}
  @font-face{font-family:Naskh;src:url("${fonts}naskh-bold.ttf") format("truetype");font-weight:700}
  @font-face{font-family:DM;src:url("${fonts}dm-regular.ttf") format("truetype")}
  @page{size:A4 portrait;margin:0}
  *{box-sizing:border-box;min-width:0}
  :root{--pine:#153e32;--gold:#987032;--rule:#d9c9a6;--stone:#54665d}
  body,h1,h2,h3,p{margin:0}
  body{color:#1b2925;font:12.5pt/1.65 Naskh,serif;-webkit-text-size-adjust:100%;print-color-adjust:exact;-webkit-print-color-adjust:exact}
  #pages{direction:ltr}
  .page{direction:rtl;width:210mm;height:296.5mm;padding:12mm 16mm 10mm;position:relative;display:grid;grid-template-rows:23mm 1fr 11mm;gap:5mm;background:white;break-after:page;overflow-wrap:anywhere}
  .page:last-child{break-after:auto}
  .page:before{content:"";position:absolute;inset:6.5mm;border:.25mm solid #d6c7a4;pointer-events:none}
  header,footer,.brand,.ink{display:flex;align-items:center;justify-content:space-between;gap:4mm}
  header{border-bottom:.5mm solid var(--gold);padding-bottom:2.5mm;color:var(--pine)}
  header img{width:19mm;height:19mm;object-fit:contain}
  .brand{justify-content:start;font-weight:bold;font-size:15pt;line-height:1.45}
  small,.ref,.folio,.field bdi[dir=ltr]{font:9pt/1.5 DM,Naskh,serif}
  .brand small{display:block;letter-spacing:1.6pt;color:var(--gold);text-align:right}
  .id{text-align:left;color:var(--stone);font-size:10pt;line-height:1.55}
  .id b{color:#963f27;margin-inline-start:2mm;border:.22mm solid currentColor;padding:0 2mm;font-size:11pt}
  .ref{display:block;font-size:10pt;color:var(--pine)}
  footer{align-self:end;border-top:.3mm solid var(--rule);padding-top:2mm;color:var(--stone);font-size:10pt}
  .folio{color:var(--pine);white-space:nowrap;letter-spacing:1px}
  main{display:flow-root;min-height:0;position:relative}
  .watermark{position:absolute;inset:0;display:grid;place-items:center;opacity:.046;pointer-events:none}
  .watermark img{width:95mm}
  .title{text-align:center;padding:2mm 0 5mm}
  h1{font-size:22pt;color:var(--pine);line-height:1.5}
  .title p{font-size:11.5pt;color:var(--stone)}
  h2,h3{font-size:14pt;line-height:1.55;color:var(--pine)}
  h3{font-size:12pt;color:var(--gold)}
  .pair,.facts{display:grid;grid-template-columns:1fr 1fr;gap:9mm}
  .pair{padding:4mm 0 5mm;border-block:.3mm solid var(--rule)}
  .pair strong{display:block;margin:1mm 0 2mm;color:var(--pine);font-size:13.5pt;line-height:1.5}
  .field{font-size:11pt;line-height:1.6;margin-top:1mm}
  .field span{color:var(--stone);padding-left:2mm}
  .field bdi{unicode-bidi:isolate;white-space:pre-wrap}
  .facts{padding:4mm 0;row-gap:3.5mm}
  .facts span{display:block;color:var(--stone);font-size:10.5pt}
  .facts b{display:block;font-size:12.5pt;color:var(--pine)}
  .site,.service{border-top:.23mm solid #d8ded7;padding:2mm 0;font-size:11.5pt;white-space:pre-wrap}
  .service{display:grid;grid-template-columns:48mm 1fr;gap:4mm}
  .service strong{color:var(--pine)}
  .scope-title{padding:2mm 0;color:var(--gold)}
  .clause{padding-bottom:4mm}
  .clause h2,.sign h2{border-inline-start:1mm solid #ad8847;padding-inline-start:3mm;margin:0 0 1.6mm}
  .clause p{white-space:pre-wrap;text-align:justify}
  .sign{padding:3mm 0 0}
  .sign .pair{margin-top:3mm;padding-block:3mm}
  .sign p{font-size:11.5pt}
  .ink{align-items:start;height:27mm;border-bottom:.25mm dotted #948b74;font-size:10pt;color:var(--stone);padding:3mm 0 0 12mm;margin-bottom:3mm}
  @media screen{
    body{background:#e7eae5}
    #pages{margin:auto;padding:12px 0;zoom:var(--scale,1);width:210mm}
    .page{box-shadow:0 3px 14px #20332822;margin-bottom:14px}
  }
  </style></head><body>
  <template id="paper"><article class="page">
    <div class="watermark">${image}</div>
    <header><div class="brand">${image}<div>${escape(d.company.name)}<small dir="ltr">BALQEES FLORAL</small></div></div>
    <div class="id">رقم العقد${mark ? '<b>' + escape(mark) + '</b>' : ''}<bdi class="ref" dir="ltr">${ref}</bdi></div></header>
    <main></main>
    <footer><span>${scope}</span><span class="folio" dir="ltr"></span><span>سجل تجاري &nbsp; <bdi>${escape(d.company.cr)}</bdi></span></footer>
  </article></template>
  <template id="content">
  <div class="title"><h1>${titles[d.kind]}</h1><p>مدة العقد &nbsp; من &nbsp; ${term}</p></div>
  <div class="pair">${party('الطرف الأول', d.company, d.signer, d.signerRole)}${party('الطرف الثاني', d.client, d.representative, d.role)}</div>
  ${d.site ? '<div class="site"><strong>موقع التنفيذ &nbsp; </strong>' + escape(d.site) + '</div>' : ''}
  <div class="facts"><div><span>${service}</span><b>${escape(scheduleText(d))}</b>${escape(d.days.join('، '))}</div>
  <div><span>القيمة ${periods[d.billing_cycle]}</span><b>${valueOf(d.amount)}</b></div>
  <div><span>مهلة السداد من إصدار الفاتورة</span><b>${escape(d.payment_days)} يومًا</b></div>
  <div><span>إجمالي العقد</span><b>${valueOf(d.value)}</b>${fees}</div></div>
  ${flowers ? '' : d.services.map(([name, details], i) => `<div>${i ? '' : '<h2 class="scope-title">نطاق الخدمات</h2>'}<div class="service"><strong>${escape(name)}</strong><span>${escape(details)}</span></div></div>`).join('')}
  ${d.official.map(({ title, body }) => clause(title, body)).join('')}
  ${d.extra.map(({ title, body }, i) => clause('البند الإضافي ' + (i + 1) + (title ? ' — ' + title : ''), body, true)).join('')}
  <div class="sign"><h2>توقيع الطرفين وختمهما</h2><div class="pair">
  ${signature('الطرف الأول', d.company.name, d.signer, d.signerRole)}
  ${signature('الطرف الثاني', d.client.name, d.representative, d.role)}
  </div></div></template><div id="pages"></div></body></html>`;
}

// Measure at full print size, after the bundled fonts load. Screen zoom is applied afterwards.
export async function paginate(doc) {
  const pages = doc.querySelector('#pages'),
    template = doc.querySelector('#paper');
  await Promise.all(['400 12pt Naskh', '700 14pt Naskh', '400 9pt DM'].map((font) => doc.fonts.load(font)));
  const next = () => {
    const page = template.content.firstElementChild.cloneNode(true);
    pages.append(page);
    return page.querySelector('main');
  };
  let area = next();
  const fits = () => area.scrollHeight <= area.clientHeight + 1;
  for (let block of Array.from(doc.querySelector('#content').content.children)) {
    area.append(block);
    if (fits()) continue;
    if (area.childElementCount > 1) {
      block.remove();
      area = next();
      area.append(block);
    }
    // An ordinary article stays together. Only split one that exceeds a full page.
    while (!fits()) {
      const paragraph = block.querySelector('p');
      if (!block.matches('.clause') || !paragraph)
        throw Error('تجاوزت بيانات الأطراف مساحة الصفحة. راجع طول الحقول.');
      const chars = Array.from(paragraph.textContent);
      let low = 0,
        high = chars.length;
      while (high - low > 1) {
        const mid = Math.floor((low + high) / 2);
        paragraph.textContent = chars.slice(0, mid).join('');
        if (fits()) low = mid;
        else high = mid;
      }
      if (!low) throw Error('تعذر توزيع نص المادة.');
      let cut = low;
      while (cut > low * 0.8 && !/\s/.test(chars[cut - 1])) cut--;
      if (cut <= low * 0.8) cut = low;
      paragraph.textContent = chars.slice(0, cut).join('');
      block = block.cloneNode(true);
      block.querySelector('p').textContent = chars.slice(cut).join('');
      const title = block.querySelector('h2');
      if (!title.dataset.continued) {
        title.append(' (تابع)');
        title.dataset.continued = 'true';
      }
      area = next();
      area.append(block);
    }
  }
  // Work backwards, preserving the order and keeping the cover and signature block intact.
  const height = (node) =>
    node.lastElementChild.getBoundingClientRect().bottom - node.getBoundingClientRect().top;
  for (let i = pages.children.length - 1; i > 1; i--) {
    area = pages.children[i].querySelector('main');
    const last = pages.children[i - 1].querySelector('main');
    while (last.childElementCount > 1 && last.lastElementChild.matches('.clause')) {
      const item = last.lastElementChild;
      const difference = height(last) - height(area);
      if (difference <= 0) break;
      area.prepend(item);
      if (!fits() || Math.abs(height(last) - height(area)) >= difference) {
        last.append(item);
        break;
      }
    }
  }
  const count = pages.children.length;
  pages.querySelectorAll('.folio').forEach((span, i) => (span.textContent = i + 1 + ' / ' + count));
  await Promise.all([...doc.images].map((img) => img.decode()));
  return count;
}

export function showContractPrint(record, changes) {
  if (document.querySelector('dialog.bc-print[open]')) return;
  const source = contractDocument(record, {
    changes,
    logo: window.PDF_BRAND_LOGO || window.BRAND_MARK,
    origin: location.origin,
  });
  showPrintPreview(source, paginate, 'العقد', changes);
}

export function showPrintPreview(source, layout, label, changes = false) {
  if (document.querySelector('dialog.bc-print[open]')) return;
  const dialog = document.createElement('dialog');
  dialog.className = 'bc-print bc-editor';
  dialog.dir = 'rtl';
  dialog.setAttribute('aria-label', 'معاينة طباعة ' + label);
  dialog.innerHTML = `<div class="bc-preview">
   <div class="bc-head"><h2>معاينة ${label}</h2><button type="button" class="bc-button bc-link" data-close>إغلاق</button></div>
   <div class="bc-print-body"><iframe title="صفحات ${label}" sandbox="allow-same-origin allow-modals"></iframe></div>
   <div class="bc-foot"><div role="status">جارٍ تنسيق الصفحات…</div>
   <button type="button" class="bc-button" data-fit disabled>تكبير</button>
   <button type="button" class="bc-button bc-primary" data-print disabled>طباعة / حفظ PDF</button></div></div>`;
  const frame = dialog.querySelector('iframe'),
    print = dialog.querySelector('[data-print]'),
    fit = dialog.querySelector('[data-fit]'),
    status = dialog.querySelector('[role=status]');
  let zoom = false;
  const resize = () => {
    const content = frame.contentDocument;
    if (!content) return;
    content.documentElement.style.setProperty('--scale', zoom ? 1 : Math.min(1, (frame.clientWidth - 24) / 794));
  };
  const observer = new ResizeObserver(resize);
  dialog.addEventListener(
    'close',
    () => {
      observer.disconnect();
      dialog.remove();
    },
    { once: true },
  );
  dialog.querySelector('[data-close]').onclick = () => dialog.close();
  print.onclick = () => {
    printOfficeFrame(frame);
  };
  fit.onclick = () => {
    zoom = !zoom;
    fit.textContent = zoom ? 'ملاءمة' : 'تكبير';
    resize();
  };
  frame.onload = async () => {
    const target = frame.contentDocument;
    if (!target?.querySelector('#paper, [data-office-document]')) return;
    try {
      const count = await layout(target);
      if (!dialog.open) return;
      target.addEventListener('keydown', handlePrint);
      observer.observe(frame);
      resize();
      status.textContent =
        (count ? count + ' صفحات · ' : '') +
        (navigator.standalone
          ? 'A4 · اختر طباعة من قائمة المشاركة.'
          : 'A4 · اختر مقياس 100% وأوقف رؤوس المتصفح وتذييلاته.') +
        (changes ? ' التعديلات غير محفوظة وستظهر كمسودة.' : '');
      frame.style.visibility = 'visible';
      print.disabled = fit.disabled = false;
    } catch (e) {
      status.textContent =
        'تعذر تجهيز الطباعة. ' +
        (e.name === 'Error' ? e.message : 'تحقق من تحميل الخطوط والشعار ثم أعد المحاولة.');
    }
  };
  // Keep browser print shortcuts inside the document, away from the office dashboard.
  const handlePrint = (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'p') {
      e.preventDefault();
      if (!print.disabled) print.click();
    }
  };
  dialog.addEventListener('keydown', handlePrint);
  frame.srcdoc = source;
  document.body.append(dialog);
  dialog.showModal();
}

// Legacy weekly reports, payment requests and archived records stay in the
// same window so the installed app never navigates to a blank print window.
export function previewOfficePrint(html) {
  const source = html
    .replace(
      '</head>',
      `<style>
 body{overflow-wrap:anywhere}
 @media screen{body{box-sizing:border-box;width:210mm;min-height:296mm;background:white;margin:0 auto;zoom:var(--scale,1)}html{background:#dce3df}}
 @media print{tr{break-inside:avoid}}
 </style></head>`,
    )
    .replace('<body>', '<body data-office-document>');
  showPrintPreview(
    source,
    async (doc) => {
      // Legacy templates may contain empty logo, signature or stamp slots.
      for (const img of [...doc.images]) {
        if (img.getAttribute('src')) continue;
        if (img.closest('header') && window.PDF_BRAND_LOGO) img.src = window.PDF_BRAND_LOGO;
        else img.remove();
      }
      await Promise.all([doc.fonts.ready, ...Array.from(doc.images, (im) => im.decode())]);
      return null;
    },
    'المستند',
  );
}
