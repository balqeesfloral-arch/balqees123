// Small, uncompressed ZIP32 package for a single, offline Open XML workbook.
// Only literal strings and numeric cells are supported. No formulas or external links.
const encoder = new TextEncoder();
const crcTable = Uint32Array.from({ length: 256 }, (_, x) => {
  for (let j = 0; j < 8; j++) x = (x >>> 1) ^ (x & 1 ? 0xedb88320 : 0);
  return x;
});
const bytes = (...values) => {
  const buffer = new Uint8Array(values.length * 2);
  const view = new DataView(buffer.buffer);
  values.forEach((n, i) => view.setUint16(i * 2, n, true));
  return buffer;
};
const pair = (n) => [n, n >>> 16];
function pack(files) {
  const body = [],
    directory = [];
  let offset = 0;
  for (const [name, xml] of Object.entries(files)) {
    const path = encoder.encode(name),
      data = encoder.encode(xml);
    let crc = -1;
    for (const octet of data) crc = (crc >>> 8) ^ crcTable[(crc ^ octet) & 255];
    const common = [20, 0, 0, 0, 33, ...pair(~crc), ...pair(data.length), ...pair(data.length), path.length, 0];
    const header = bytes(0x4b50, 0x0403, ...common);
    body.push(header, path, data);
    directory.push(bytes(0x4b50, 0x0201, 20, ...common, 0, 0, 0, 0, 0, ...pair(offset)), path);
    offset += header.length + path.length + data.length;
  }
  const size = directory.reduce((s, a) => s + a.length, 0),
    count = directory.length / 2;
  return new Blob(
    [...body, ...directory, bytes(0x4b50, 0x0605, 0, 0, count, count, ...pair(size), ...pair(offset), 0)],
    { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' },
  );
}
const ns = 'http://schemas.openxmlformats.org/';
const main = ns + 'spreadsheetml/2006/main';
const rel = ns + 'officeDocument/2006/relationships';
const relations = (entries) =>
  '<Relationships xmlns="' +
  ns +
  'package/2006/relationships">' +
  entries
    .map(
      ([type, target], i) =>
        '<Relationship Id="rId' + (i + 1) + '" Type="' + rel + '/' + type + '" Target="' + target + '"/>',
    )
    .join('') +
  '</Relationships>';
const xml = (v) =>
  String(v ?? '')
    .replace(/[\x00-\x08\x0B\x0C\x0E-\x1F]/g, '')
    .replace(/_x[0-9a-f]{4}_/gi, (x) => '_x005F_' + x.slice(1))
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;');
const styles = `<styleSheet xmlns="${main}"><fonts count="2"><font><sz val="11"/><name val="Arial"/></font><font><b/><color rgb="FFFFFFFF"/><sz val="11"/><name val="Arial"/></font></fonts>
<fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF124938"/><bgColor indexed="64"/></patternFill></fill></fills>
<borders count="1"><border/></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
<cellXfs count="3"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0" applyAlignment="1"><alignment wrapText="1" vertical="center"/></xf><xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFill="1" applyFont="1"/><xf numFmtId="4" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/></cellXfs>
<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`;
export function workbook(m) {
  const col = (i) => String.fromCharCode(65 + i);
  const last = col(m.fields.length - 1);
  const rows = [],
    merged = [];
  function add(values, header = false, merge = false) {
    const n = rows.length + 1;
    if (merge) merged.push('<mergeCell ref="A' + n + ':' + last + n + '"/>');
    rows.push(
      '<row r="' +
        n +
        '"' +
        (header ? ' ht="24" customHeight="1"' : '') +
        '>' +
        values
          .map((v, i) => {
            const ref = col(i) + n;
            if (typeof v === 'number' && Number.isFinite(v))
              return '<c r="' + ref + '" s="2"><v>' + v + '</v></c>';
            if (String(v ?? '').length > 32767)
              throw Error('تجاوز أحد النصوص حد Excel. استخدم CSV لحفظ النص كاملًا.');
            return (
              '<c r="' +
              ref +
              '" t="inlineStr" s="' +
              (header ? 1 : 0) +
              '"><is><t xml:space="preserve">' +
              xml(v) +
              '</t></is></c>'
            );
          })
          .join('') +
        '</row>',
    );
  }
  add(['Balqees Floral   |   ' + [m.title, m.subject, m.unit].filter(Boolean).join('   ·   ')], true, true);
  add([[m.periodText, m.details, m.note].filter(Boolean).join('   |   ')], false, true);
  add(
    m.fields.map((c) => c[1]),
    true,
  );
  for (const row of m.rows) add(m.fields.map(([k]) => row[k]));
  const end = rows.length;
  add([m.lang ? 'Summary' : 'الملخص', m.unit], true);
  for (const metric of m.metrics) add(metric);
  const worksheet = `<worksheet xmlns="${main}"><sheetViews><sheetView workbookViewId="0" rightToLeft="${m.lang ? 0 : 1}"><pane ySplit="3" topLeftCell="A4" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>
 <cols>${m.fields.map(([k], i) => '<col min="' + (i + 1) + '" max="' + (i + 1) + '" width="' + (k === 'description' ? 46 : ['type', 'party', 'project'].includes(k) ? 32 : 22) + '" customWidth="1"/>').join('')}</cols>
 <sheetData>${rows.join('')}</sheetData><autoFilter ref="A3:${last}${end}"/><mergeCells count="${merged.length}">${merged.join('')}</mergeCells></worksheet>`;
  const types = 'application/vnd.openxmlformats-officedocument.spreadsheetml.';
  return pack({
    '[Content_Types].xml': `<Types xmlns="${ns}package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="${types}sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="${types}worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="${types}styles+xml"/></Types>`,
    '_rels/.rels': relations([['officeDocument', 'xl/workbook.xml']]),
    'xl/workbook.xml': `<workbook xmlns="${main}" xmlns:r="${rel}"><sheets><sheet name="Balqees" sheetId="1" r:id="rId1"/></sheets></workbook>`,
    'xl/_rels/workbook.xml.rels': relations([
      ['worksheet', 'worksheets/sheet1.xml'],
      ['styles', 'styles.xml'],
    ]),
    'xl/styles.xml': styles,
    'xl/worksheets/sheet1.xml': worksheet,
  });
}
