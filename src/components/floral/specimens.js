// Original SVG studies, painted once at sprite resolution. Coordinates are local to the calyx.
const repeat = (n, fn) => Array.from({ length: n }, (_, i) => fn(i)).join('');
const svg = (content, box = '-128 -128 256 256') =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256" viewBox="${box}">${content}</svg>`;
const ivory = ['#794232', '#c4876e', '#eebf9d', '#ffe6c6', '#fff6e6', '#fffff9'];
const porcelain = ['#956a51', '#c4a588', '#dfccb2', '#f1e4d4', '#fffaf4', '#ffffff'];
const blush = ['#883041', '#ba5362', '#dd8586', '#f9b5af', '#ffdad2', '#fff3e9'];
function wash(id, colors, coords = 'x1=".35" y1="1" x2=".6" y2="0"') {
  return `<linearGradient id="${id}" ${coords}>${colors.map((c, i) => `<stop offset="${i / (colors.length - 1)}" stop-color="${c}"/>`).join('')}</linearGradient>`;
}
const lobes = [
  'M-2 6C-20-2-59-27-59-63C-60-77-49-93-35-92C-17-92-12-105 1-98C18-89 32-102 44-88C74-66 56-20-2 6Z',
  'M0 4C-28-5-64-41-58-66C-56-77-42-99-34-96Q-8-101 0-93C9-101 30-104 37-96C53-97 63-81 59-65Q55-21 0 4Z',
  'M0 4C-20-9-59-33-54-69C-51-93-40-84-26-95Q-11-108 6-98Q21-90 36-94C78-87 56-24 0 4Z',
];
function petals(c) {
  return `<defs>
 ${wash('body', c) + wash('roll', [c[4], c[2], c[4], c[5]], 'x1="0" y1="0" x2="1" y2=".2"') + wash('rib', [c[0], c[2], c[5], c[3]], 'x1=".2" y1=".3" x2="1" y2="0"')}
 <radialGradient id="depth" cy=".86" r=".74"><stop stop-color="${c[0]}" stop-opacity=".85"/><stop offset=".59" stop-color="${c[1]}" stop-opacity=".22"/><stop offset="1" stop-color="${c[4]}" stop-opacity="0"/></radialGradient>
 <radialGradient id="shade"><stop stop-color="#422516" stop-opacity=".42"/><stop offset="1" stop-color="#452117" stop-opacity="0"/></radialGradient>
 ${lobes
   .map(
     (lobe, k) => `<g id="l${k}">
 <path d="${lobe}" fill="url(#body)" stroke="${c[2]}" stroke-width=".62"/>
 <path d="${lobe}" fill="url(#depth)"/>
 <path d="M-1 0Q-50-45-46-82Q-33-52-1 0M2-1Q49-50 43-87Q59-47 2-1" fill="${c[1]}" opacity=".18"/>
 <path d="M-3-4Q-13-43-26-85Q-8-78 0-17Q8-69 23-88Q8-47 4-10" fill="url(#rib)" opacity=".4"/>
 ${repeat(14, (i) => {
   const x = i * 7 - 44;
   return `<path d="M0-3Q${x * 0.86}-49 ${x} ${-86 + Math.abs(x) * 0.32}" stroke="${i % 2 ? c[5] : c[1]}" stroke-width=".5" opacity=".26" fill="none"/>`;
 })}
 <path d="M-50-74Q-34-98-8-91Q12-87 35-95Q49-94 55-76Q40-92 15-83Q-25-97-50-74" fill="url(#roll)" opacity=".8"/>
 </g>`,
   )
   .join('')}
 </defs>`;
}
function bloom(c, simple = false) {
  const tiers = simple
    ? [
        [8, 1, 0.65, 0],
        [6, 0.72, 0.77, 22],
      ]
    : [
        [8, 1.05, 0.84, 14],
        [7, 0.89, 0.9, 31],
        [6, 0.72, 0.95, 9],
        [5, 0.55, 1.07, 36],
        [4, 0.4, 1.23, 1],
        [4, 0.27, 1.34, 48],
      ];
  const layers = tiers
    .map(
      ([count, size, width, angle], layer) => `<g transform="scale(${size}) rotate(${angle})">
 <ellipse cy="9" rx="117" ry="108" fill="url(#shade)"/>
 ${repeat(count, (i) => `<use href="#l${(i + layer) % 3}" transform="rotate(${(i * 360) / count + Math.sin(i * 8) * 4}) translate(0 -4) rotate(${simple ? 4 : 15 + layer * 3}) scale(${width} ${0.915 + 0.09 * Math.sin(i * 5 + layer)})"/>`)}
 </g>`,
    )
    .join('');
  const heart = simple
    ? `<circle r="24" fill="#937035"/>${repeat(57, (i) => `<g transform="rotate(${i * 137.51}) translate(0 ${-4 - 23 * Math.sqrt(i / 57)})"><path d="M0 0v8" stroke="#ad7330" stroke-width="1.4"/><ellipse rx="2.2" ry="3.5" fill="${['#efbf58', '#fff2a5', '#e39932', '#ffe699'][i % 4]}"/></g>`)}`
    : `<g transform="rotate(38)"><circle r="17" fill="${c[1]}"/>${repeat(7, (i) => `<path transform="rotate(${i * 137}) scale(${0.96 - i * 0.109})" d="M-23 2C-24-24 14-32 24-6C16-15-2-4-14-7Q-22-5-23 2" fill="url(#body)"/>`)}</g>`;
  return svg(petals(c) + layers + heart);
}
function petal(c, k) {
  return svg(
    petals(c) +
      `<g transform="rotate(-20) scale(1.7 1.9) translate(0 47)"><use href="#l${k}"/><path d="M-53-76Q-37-55-5-43Q29-30 54-77Q40-26 11-12Q-11-7-53-76" fill="url(#roll)" opacity=".55"/><path d="M-54-77Q10-3 54-77Q16-16-33-52Z" fill="${c[5]}" opacity=".84"/></g>`,
  );
}
function leaf(gold) {
  const c = gold ? ['#8e5f1e', '#bb8b3d', '#f9df99', '#ad7025'] : ['#153f33', '#3e6650', '#98aa75', '#586935'];
  return svg(`<defs>${wash('leaf', c, 'x1="0" x2="1" y1=".62" y2=".28"')}</defs>
 <path d="M-4 116Q-2 44 14-61" stroke="${c[1]}" stroke-width="5" fill="none"/>
 <path d="M0 82C-75 55-50-24 23-118C18-61 100 3 0 82" fill="url(#leaf)"/>
 <path d="M0 82Q-8-8 23-118C18-61 100 3 0 82" fill="${c[0]}" opacity=".43"/>
 <g stroke="${c[2]}" fill="none"><path d="M0 85Q-8-8 23-118" stroke-width="2.2"/>
 ${repeat(10, (i) => `<path d="M${Math.round(i * i * 0.18)} ${76 - i * 16}q-27-20 ${-33 + i * 2} -47m${33 - i * 2} 47q34-14 ${47 - i * 3} -47" opacity=".39"/>`)}
 </g>`);
}

let prepared;
export function specimens() {
  if (prepared) return prepared;
  const sources = [
    bloom(porcelain),
    bloom(blush),
    bloom(ivory),
    bloom(porcelain, true),
    petal(blush, 2),
    petal(porcelain, 1),
    petal(ivory, 0),
    leaf(false),
    leaf(true),
  ];
  let loaded = 0;
  prepared = sources.map((source, i) => {
    const sheet = document.createElement('canvas');
    sheet.width = sheet.height = i < 4 ? 248 : 106;
    const sprite = new Image();
    sprite.onload = () => {
      const ctx = sheet.getContext('2d');
      if (!ctx) return;
      ctx.shadowColor = 'rgba(66,36,9,.26)';
      ctx.shadowBlur = sheet.width * 0.036;
      ctx.shadowOffsetY = sheet.width * 0.035;
      ctx.drawImage(sprite, 0, 0, sheet.width, sheet.height);
      if (++loaded === sources.length) prepared.ready = true;
    };
    sprite.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(source);
    return sheet;
  });
  return prepared;
}
