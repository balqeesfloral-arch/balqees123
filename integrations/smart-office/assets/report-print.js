import { showPrintPreview } from './contract-print.js';
import { display } from './report-model.js';

export function printStatement(m, data, sealed) {
  const e = window.esc,
    co = window.APP.company || {},
    cl = data.client || {};
  const t = (ar, en) => (m.lang ? en : ar);
  const img = (src, cls) =>
    /^data:image\/(png|jpeg|webp);base64,[a-zA-Z0-9+/=]+$/.test(src)
      ? '<img class="' + cls + '" alt="" src="' + src + '">'
      : '';
  const logo = img(window.PDF_BRAND_LOGO || window.BRAND_MARK, 'logo');
  const name =
    (m.lang && co.company_name_en) ||
    co.company_name ||
    t('مؤسسة بلقيس الورد للزهور والنباتات', 'Balqees Floral');
  const ids = [
    co.unified_no && t('الرقم الموحد ', 'Unified No. ') + co.unified_no,
    co.cr_no && t('سجل تجاري ', 'CR ') + co.cr_no,
    co.vat_no && t('الرقم الضريبي ', 'VAT ') + co.vat_no,
  ].filter(Boolean);
  const contact = [co.phone1, co.email1, co.website].filter(Boolean);
  const clientInfo = [
    cl.contact_name || cl.contact_person,
    cl.phone,
    cl.email,
    cl.payment_terms_days && t('مهلة السداد ', 'Terms ') + cl.payment_terms_days + t(' يوم', ' days'),
    data.summary?.creditLimit > 0 && t('حد الائتمان ', 'Credit limit ') + display(data.summary.creditLimit),
  ].filter(Boolean);
  const widths = {
    date: '27mm',
    ref: '24mm',
    description: 'minmax(0,1fr)',
    type: '40mm',
    kind: '30mm',
    due: '27mm',
  };
  const grid = m.columns.map(([key]) => widths[key] || '25mm').join(' ');
  const assets = location.origin + '/assets/';
  const issue = String(m.generatedAt || '')
    .slice(0, 16)
    .replace('T', ' ');
  const lines = (items) => items.map((s) => '<bdi>' + e(s) + '</bdi>').join(' &nbsp; · &nbsp; ');
  const sign = m.account && !m.partial && sealed;
  const source = `<!doctype html><html dir="${m.lang ? 'ltr' : 'rtl'}" lang="${m.lang ? 'en' : 'ar'}"><head>
 <meta charset="utf-8"><title>${e(m.title + ' ' + m.subject)}</title>
 <style>
 @font-face{font-family:Plex;src:url("${assets}office-fonts/plex-arabic.ttf")}
 @font-face{font-family:Plex;src:url("${assets}office-fonts/plex-arabic-semibold.ttf");font-weight:700}
 @font-face{font-family:DM;src:url("${assets}quote-fonts/dm-regular.ttf")}
 @font-face{font-family:DM;src:url("${assets}quote-fonts/dm-semibold.ttf");font-weight:700}
 @page{size:A4;margin:0}
 *{box-sizing:border-box;print-color-adjust:exact;-webkit-print-color-adjust:exact}
 body{margin:0;font:10pt/1.55 DM,Plex,Arial;color:#15372e;overflow-wrap:anywhere}
 article{position:relative;width:210mm;height:296mm;padding:10mm 12mm 8mm;background:white;display:flex;flex-direction:column;break-after:page}
 article:last-child{break-after:auto}
 .mark{position:absolute;inset:0;margin:auto;width:90mm;height:90mm;opacity:.038;pointer-events:none}
 header,footer,.intro,.end,.stats{display:flex;align-items:center;justify-content:space-between;gap:3mm}
 header,footer{flex:none}
 header{border-bottom:1.5pt solid #aa803d;padding-bottom:4mm}
 header strong{font-size:13pt}
 .logo{width:21mm;height:21mm;object-fit:contain}
 .org{flex:1}
 small,footer,.meta{font-size:8.75pt;color:#50655e}
 .sheet{text-align:end}
 h1{font-size:16pt;margin:0 0 1mm}
 .intro{margin:4mm 0 2mm}
 .intro strong{font-size:11pt}
 .right{text-align:end;flex:none}
 .stats{display:grid;grid-template-columns:repeat(${m.metrics.length},1fr);background:#f1f5f0;padding:3mm;margin:3mm 0;gap:1.5mm}
 .stats b{display:block;font-size:11pt}
 .stats>div:last-child{color:#865f22}
 main{flex:1;min-height:0;margin-bottom:3mm}
 .row{display:grid;grid-template-columns:${grid};align-items:center;font-size:9.25pt;border-bottom:.5pt solid #dae3dd;break-inside:avoid}
 .row:nth-child(odd){background:#f8faf8}
 .row>span{padding:2.6mm 1mm;min-width:0;white-space:pre-wrap}
 .row.head{background:#163f35;color:white;font-weight:bold}
 .row>span:last-child{font-weight:700}
 .row>span:not(.description){text-align:center}
 .end{padding:4mm 2mm;border-top:1pt solid #aa803d;margin-top:3mm;font-size:10pt;font-weight:bold}
 .ink img{height:18mm;max-width:25mm;object-fit:contain;margin-inline:2mm}
 footer{border-top:.7pt solid #9bb1a4;padding-top:3mm}
 footer b{color:#163f35;flex:none}
 @media screen{body{background:#dce3df}#pages{margin:auto;padding:12px 0;zoom:var(--scale,1);width:210mm}article{margin-bottom:12px;box-shadow:0 3px 14px #112a2333}}
 </style></head><body>
 <template id="paper"><article>${logo.replace('class="logo"', 'class="mark"')}<header>${logo}<div class="org"><strong>${e(name)}</strong><div class="meta">${lines(ids)}</div></div>
 <div class="sheet"><h1>${e(m.title)}</h1><small>${lines([m.statementNo, issue].filter(Boolean))}</small></div></header>
 <section class="intro"><div><strong>${e(m.subject || t('تقرير داخلي', 'Internal report'))}</strong>
 <div class="meta">${lines(clientInfo)}</div></div>
 <div class="right"><bdi dir="ltr">${e(m.periodText)}</bdi><div class="meta">${m.rows.length} ${t('حركة', 'entries')} · ${m.unit}</div></div></section>
 <div class="meta">${e([m.details, m.note].filter(Boolean).join('  ·  '))}</div>
 <main><div class="row head">${m.columns.map(([k, label]) => '<span class="' + k + '">' + e(label) + '</span>').join('')}</div></main>
 <footer><span>${lines(contact) || 'Balqees Floral'}</span><b dir="ltr" class="folio"></b></footer></article></template>
 <template id="content"><div class="stats">${m.metrics.map(([label, n]) => '<div>' + e(label) + '<b dir="ltr">' + e(display(n)) + '</b></div>').join('')}</div>
 ${m.screenRows.map((row) => '<div class="row">' + row.map((v, i) => '<span class="' + m.columns[i][0] + '"><bdi ' + (typeof v === 'number' || i === 0 ? 'dir="ltr"' : '') + '>' + e(display(v)) + '</bdi></span>').join('') + '</div>').join('')}
 <div class="end"><span>${m.account && !m.partial ? t('الرصيد الختامي', 'Closing balance') + ' &nbsp; <bdi dir="ltr">' + e(display(data.summary.closingBalance)) + ' ' + m.unit + '</bdi>' : t('نهاية الكشف', 'End of statement')}</span>
 ${sign ? '<div class="ink">' + img(window.PDF_SIGNATURE, 'signature') + img(window.PDF_STAMP, 'stamp') + '</div>' : ''}</div></template>
 <div id="pages"></div></body></html>`;
  showPrintPreview(source, layoutStatement, 'الكشف');
}

async function layoutStatement(doc) {
  await Promise.all(['400 9pt Plex', '700 12pt Plex', '400 9pt DM', '700 11pt DM'].map((f) => doc.fonts.load(f)));
  const pages = doc.querySelector('#pages');
  let area;
  function next() {
    const sheet = doc.querySelector('#paper').content.firstElementChild.cloneNode(true);
    pages.append(sheet);
    area = sheet.querySelector('main');
    if (area.clientHeight < 250) throw Error('اختصر بيانات الترويسة أو نص البحث.');
  }
  next();
  const content = doc.querySelector('#content').content;
  area.prepend(content.firstElementChild);
  const fits = () => area.scrollHeight <= area.clientHeight + 1;
  for (const item of [...content.children]) {
    area.append(item);
    if (fits()) continue;
    item.remove();
    if (
      item.matches('.end') &&
      area.lastElementChild.matches('.row:not(.head)') &&
      area.querySelectorAll('.row').length > 2
    ) {
      const previous = area.lastElementChild;
      next();
      area.append(previous);
      area.append(item);
      if (fits()) continue;
      item.remove();
    }
    if (area.children.length > 1) next();
    area.append(item);
    // For a very long memo, repeat neither its amount nor the transaction count.
    while (!fits()) {
      const cell = item.querySelector('.description bdi');
      if (!cell) throw Error('تعذّر توزيع محتوى الكشف على الصفحات.');
      const chars = Array.from(cell.textContent);
      let lo = 0,
        hi = chars.length;
      while (lo < hi) {
        const mid = Math.ceil((lo + hi) / 2);
        cell.textContent = chars.slice(0, mid).join('');
        if (fits()) lo = mid;
        else hi = mid - 1;
      }
      if (!lo) throw Error('هناك حقل طويل يتجاوز مساحة الصفحة.');
      const chunk = item.cloneNode(true);
      chunk.querySelector('.description bdi').textContent = chars.slice(0, lo).join('');
      item.replaceWith(chunk);
      for (const other of item.querySelectorAll('span:not(.description)')) other.textContent = '';
      cell.textContent = chars.slice(lo).join('');
      next();
      area.append(item);
    }
  }
  const count = pages.children.length;
  pages.querySelectorAll('.folio').forEach((el, i) => (el.textContent = i + 1 + ' / ' + count));
  await Promise.all([...doc.images].map((img) => img.decode()));
  return count;
}
