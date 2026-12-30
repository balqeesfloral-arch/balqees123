// A low garden elevation. Reuse botanical studies at different scales for each planting layer.
const each = (n, f) => Array.from({ length: n }, (_, i) => f(i)).join('');
const path = (d, c, extra = '') => `<path d="${d}" fill="${c}" ${extra}/>`;
const line = (d, c, w = 1) => path(d, 'none', `stroke="${c}" stroke-width="${w}" stroke-linecap="round"`);
const dot = (x, y, r, c, ry = r) => `<ellipse cx="${x}" cy="${y}" rx="${r}" ry="${ry}" fill="${c}"/>`;
const use = (id, x, y, s = 1, a = 0, h = s) =>
  `<use href="#bg-${id}" transform="translate(${x} ${y}) rotate(${a}) scale(${s} ${h})"/>`;
const grad = (id, colors, vertical = true) =>
  `<linearGradient id="bg-${id}" x2="${vertical ? 0 : 1}" y2="${vertical ? 1 : 0}">${colors.map((c, i) => `<stop offset="${i / (colors.length - 1)}" stop-color="${c}"/>`).join('')}</linearGradient>`;
const paint = (id) => 'url(#bg-' + id + ')';
const colors =
  grad('palm', ['#253e25', '#78864a', '#c7b66a'], false) +
  grad('wood', ['#201f15', '#605235', '#aa8452', '#4f3826'], false) +
  grad('lawn', ['#637440', '#89a04e', '#536e30', '#223821']) +
  grad('bank', ['#889549', '#364c22', '#0e291f']) +
  grad('sand', ['#a99667', '#dbc594', '#716048']) +
  grad('linen', ['#876443', '#ead7a3', '#b89d6c'], false) +
  grad('uniform', ['#102e28', '#40614b', '#17382d'], false) +
  grad('grass', ['#bbba6e', '#63702f', '#132d20']) +
  grad('rose', ['#ffdbb9', '#d67861', '#7f3135']) +
  `
<radialGradient id="bg-glow"><stop stop-color="#fffcbe"/><stop offset=".08" stop-color="#ffda78" stop-opacity=".96"/><stop offset=".32" stop-color="#ffb442" stop-opacity=".47"/><stop offset="1" stop-color="#ffbc40" stop-opacity="0"/></radialGradient>
<g id="bg-light"><path d="M-2 0L-3-25H3L2 0Z" fill="#1b271c"/><path d="M-2-24H2V-17H-2Z" fill="#fff9b2"/><g class="bq-light">${dot(0, 0, 32, paint('glow'), 9) + dot(0, -20, 26, paint('glow'))}</g></g>`;
function plants(r) {
  const leaves = each(90, (i) => {
    const x = r(76) - 38,
      y = (-Math.sqrt(1400 - x * x * 0.83) * r(100)) / 100;
    return `M${x} ${Math.round(y)}q${r(8) - 5} -4 ${r(11) - 6} -7q3 6 0 8Z`;
  });
  const cluster = each(45, (i) => {
    const x = r(76) - 38,
      y = -Math.sqrt(1400 - x * x * 0.83) * (0.66 + r(34) / 100);
    return `M${x} ${Math.round(y)}q3 -5 6 -4q-1 5 -6 4`;
  });
  const palms = each(31, (i) => {
    const x = i * 4,
      y = Math.round(0.009 * x * x - 0.72 * x);
    return `M${x} ${y}q${9 + r(10)} 9 ${Math.round(17 - i * 0.45)} ${9 + Math.round(Math.sin(i * 0.105) * 25) + r(8)}Q${x + 8} ${y + 8} ${x + 4} ${y + 1}Z`;
  });
  const crown = [
    [-53, 0.74],
    [-33, 0.99],
    [-16, 1],
    [10, 0.96],
    [30, 0.85],
    [55, 0.65],
    [-61, 0.59],
    [-42, 0.82],
    [-5, 0.84],
    [18, 0.8],
    [43, 0.69],
    [77, 0.56],
  ];
  return `<g id="bg-bush">${path('M-37-2C-42-15-27-37-5-36Q29-40 37-6L33 2Q-6 10-37-2Z', paint('bank')) + path(leaves, '#415831') + path(cluster, '#87954a') + path(leaves, '#879c45', 'transform="translate(3 -2) scale(.87)" opacity=".49"') + path(cluster, '#ced488', 'opacity=".55" transform="scale(.86) translate(-5 -7)"')}</g>
<g id="bg-spray">${each(25, (i) => {
    const x = i * 2 - 24,
      y = -r(19) - 15;
    return path(
      `M0 2Q${Math.round(x * 0.32)} ${y} ${x} ${y + r(14)}Q${Math.round(x * 0.54)} ${y} ${r(10) - 5} 3Z`,
      paint('grass'),
    );
  })}</g>
<g id="bg-flowers">${
    use('bush', 0, 0, 1, 0, 0.57) +
    path(cluster, '#7e873d', 'transform="scale(1 .55) translate(0 28)"') +
    each(36, (i) => {
      const x = r(72) - 36,
        y = r(18) - 21 + Math.round((x * x) / 152),
        c = ['#efb689', '#db7767', '#efdcc0', '#aa4c44', '#eaa19a'][r(5)];
      return dot(x, y, 1 + r(3), c, 1.9) + dot(x - 1, y - 1, 1.25, '#ffe0b7', 0.75);
    })
  }</g>
<g id="bg-frond">${path('M0 0Q55-44 131 60Q63-41 0 4Z', 'currentColor') + path(palms, 'currentColor')}</g>
<g id="bg-date">
${path('M-13 0Q0-100-6-208L6-208Q15-106 10 0Z', paint('wood'))}
${each(30, (i) => line(`M${-11 + Math.round(7 * Math.sin(i * 0.081))} ${-i * 6 - 4}l9 -4 10 2`, '#271d16', 1.55))}
<g transform="translate(0 -202)" class="bq-tips">${crown.map(([a, s], i) => `<g color="${['#2c4826', '#5d7334', '#233f26', '#889348', '#516936', '#91a04b'][i % 6]}">${use('frond', 0, 0, i < 6 ? s : -s, i < 6 ? a : -a, s)}</g>`).join('')}
${each(5, (i) => use('spray', -1, -3, 0.55, i * 35 - 77))}</g></g>
<g id="bg-tree">
${path('M-19 0Q-2-44-12-85Q-17-110-74-145Q-33-129-14-110L-33-165L-1-104Q4-140 29-162L10-121Q27-121 68-160Q53-129 18-115Q9-103 6-82Q6-31 19 0Z', paint('wood'))}
${line('M1-19Q-9-96 52-118M-14-56Q15-115-41-130M-1-102L-77-117M-4-62Q-22-100-60-111', '#3b331e', 4)}
${[
  [-68, -119, 1],
  [-24, -141, 1.38],
  [37, -123, 1.37],
  [77, -129, 0.84],
  [4, -159, 0.99],
  [-42, -106, 0.86],
  [26, -108, 0.86],
  [65, -110, 0.75],
  [-86, -101, 0.71],
  [-59, -141, 0.7],
  [52, -147, 0.68],
  [4, -130, 0.97],
]
  .map(([x, y, s]) => use('bush', x, y, s, 0, s * 0.83))
  .join('')}</g>`;
}
// Workwear studies in side and three-quarter views. The cutting hand and both blades share a pivot.
const skin = '#a46a43',
  shade = '#65442c',
  cloth = paint('linen'),
  boot = '#231f18',
  green = paint('uniform');
const boots =
  path('M-17-10L-8-10L-4-4Q0 0-5 0H-18ZM10-11L18-10Q20-5 27-4L28-1H9Z', boot) +
  line('M-18-1H-4M10-2H27', '#967145', 1.4);
const legs =
  boots +
  path('M-11-57L8-59L13-36L17-29L19-8L8-8L4-27L-2-39L-7-27L-6-8L-18-8L-16-31Z', green) +
  path('M-14-34L-8-47L-2-44L-6-30Z M6-42L12-36L16-28L10-31Z', '#233c2e') +
  line('M-11-29L-10-11M-15-36L-9-33M12-23L16-11', '#6e7651', 1.05);
const cap =
  path('M-5-4L-6 8L-9 12L-2 17L2 9L6 9L8 1L6-6Z', skin) +
  path('M-7-2L0-3L-2 5L-6 6Z', boot) +
  path('M-8-2Q-7-12 3-10Q8-9 9-3L15-1Q9 0 6-1L-7 0Z', green) +
  line('M-6-7Q0-13 6-7M5-2L13-1', '#aaa46a', 0.95);
const water = `<g id="bg-watering">
${line('M-125-1Q-84-6-56-1T-16-9Q-16-27 11-41L30-61', '#1e3822', 3)}
${legs}
${path('M6-80L14-67L17-63L29-62L30-56L13-55L2-68Z', shade)}
${path('M-11-53L-11-77Q-12-86-6-88L4-91L12-82L10-66L13-53L5-50L-1-54Z', cloth)}
<g transform="translate(2 -96) rotate(8)">${cap}</g>
${path('M-10-87L-4-91L4-84L0-78Z', '#c8be8e') + path('M-12-58Q-14-68-7-75L-6-87L-3-86L-2-76L7-77L10-84L12-78L10-61L13-50L-12-50Z', green)}
${line('M-10-57L10-55M-8-72Q-6-62 2-62L8-63', '#92a276', 1.1)}
${path('M-4-77L-1-62L6-54L21-58L27-61L29-57L25-53L6-47Q2-46-3-53L-10-63L-12-77Z', skin)}
${path('M-10-84Q-16-79-13-69L-10-62L0-65L-2-82Z', cloth) + line('M-11-66L-2-68M-12-73L-7-69', '#f8e5b3', 1.5)}
<g class="bq-irrigate">${path('M19-61L28-64L31-61L26-55L20-55Z', '#c1a46a') + path('M26-64L32-61L36-62L40-58L37-55L27-59Z', '#273835')}
<g class="bq-stream">${each(11, (i) => line(`M39 -57Q${65 + i * 2} ${-55 - i * 2} ${78 + i * 3} -15`, '#c5e9dd', 0.78))}</g></g></g>`;
const trim = `<g id="bg-trim">
${legs}
<g transform="translate(-2 -52) rotate(28) translate(2 52)">
${path('M6-78L19-56L29-61L35-55L17-48L4-65Z', shade) + path('M-13-50L-12-74Q-10-86-2-88L6-90L15-79L12-63L15-53Z', cloth)}
<g transform="translate(4 -94) rotate(14)">${cap}</g>
${path('M-10-85L-6-88L9-75L13-80L13-63L16-51L-12-48L-10-60L3-73Z', green)}
${line('M-10-56L13-58M-10-54L12-56', '#abc091', 1)}
</g>
${path('M2-78L11-75L8-56L22-51L30-53L32-48L25-44L4-49Q0-50 0-54Z', skin)}
${path('M2-82Q10-86 14-78L12-64L0-63L-2-73Z', cloth) + line('M0-66L12-67M2-69L10-70', '#f9edcc', 1.2)}
${line('M22-51L65-39', '#d9d4b5', 2) + line('M22-51L39-46', '#784129', 4)}
<g class="bq-shears">${line('M25-35L66-50', '#dedfcf', 2) + line('M25-35L41-41', '#844b2f', 4) + path('M26-39L34-37L35-31L24-31L14-40L16-45Z', '#c7aa69')}</g>
${dot(45, -44, 2, '#332d23') + path('M21-53L29-54L33-49L30-45L20-46Z', '#c3ac76')}</g>`;

// Saw-tooth parapets and triangular openings recall the mud-brick elevations of Diriyah.
function village(r) {
  return each(15, (i) => {
    const x = i * 59 - 428,
      y = -r(31) - 23 - (i === 9 || i === 5 ? 31 : 0),
      width = 44 + r(29);
    return `<g transform="translate(${x} ${y})">
 ${path('M0 4L' + width + ' 4L' + (width + 6) + ' 105H-5Z', 'currentColor')}
 ${each(8, (j) => path(`M${(j * width) / 8} 5l${width / 16}-6 ${width / 16} 6Z`, 'currentColor'))}
 ${path(`M${width} 4l13 6 8 78h-16Z`, '#182f23', 'opacity=".65"')}
 ${each(4, (j) => path(`M${9 + j * 10} 14l2-4 2 4Z`, '#ffdfa3'))}
 ${each(3, (j) => path(`M${11 + j * 12} 27v-7h3v7Z`, r(3) ? '#3c402c' : '#fee3a7'))}
 </g>`;
  });
}
function borders(r) {
  return each(24, (i) => {
    const x = i * 33 + 3;
    return use('bush', x, 0, (47 + r(66)) / 100, 0, (25 + r(76)) / 100);
  });
}
export function garden() {
  let seed = 580;
  const r = (n) => Math.floor(((seed = (seed * 16807) % 2147483647) * n) / 2147483647);
  const grass = each(400, (i) => {
    const x = r(1600),
      y = 244 + r(93);
    return `M${x} ${y}l${r(7) + 2} -1 -4 2Z`;
  });
  const thyme = each(180, (i) => {
    const x = r(172),
      y = r(40),
      a = r(6) - 3;
    return `M${x} ${y}q${a} -4 ${a + 1} -6l1 6Z`;
  });
  const pathWay =
    'M815 235C651 246 902 250 791 266S653 310 734 360H1050C823 324 736 307 876 275C961 250 749 247 834 235Z';
  const bed = each(11, (i) => use('flowers', i * 57, 4 - r(11), 0.68 + r(46) / 100, r(12) - 5));
  const front = each(22, (i) => use('spray', i * 29, 2 + r(11), 0.58 + r(87) / 100, r(37) - 18));
  const side = (x, sign) => `<g transform="translate(${x} 0) scale(${sign} 1)">
 ${use('tree', 340, 235, 0.61) + use('date', 276, 238, 0.77) + use('tree', 56, 240, 0.87)}
 ${use('date', 191, 255, 0.81) + use('date', 110, 266, 0.99, -4)}
 ${path('M0 223Q162 218 308 242T486 271Q404 300 164 301L0 341Z', '#354d26')}
 <g transform="translate(-63 258) scale(.82 1.09)">${borders(r)}</g>
 ${use('tree', -17, 282, 1.17) + use('tree', 263, 252, 0.57) + use('bush', 382, 261, 1.27)}
 ${use('light', 366, 283, 1.08) + use('light', 224, 269, 0.92)}
 <g transform="translate(-62 305) scale(.65 1.33)">${borders(r)}</g>
 ${path('M0 277Q364 248 460 303T655 362H0Z', '#203e21')}
 <g transform="translate(0 316)">${bed}</g>
 ${path('M0 275Q147 284 291 311T625 351L651 366H0Z', '#142e1d')}
 <g transform="translate(-34 358) rotate(-2)" class="bq-grasses">${front}</g>
 ${use('spray', 32, 340, 2.35) + use('bush', 82, 332, 1.56) + use('flowers', 143, 322, 1.5) + use('spray', 200, 342, 1.99) + use('spray', 318, 338, 1.45) + use('flowers', 412, 345, 1.12) + use('spray', 480, 365, 1.78)}
 ${each(4, (i) => path(thyme, '#9ba04d', `transform="translate(${i * 148} ${307 + i * 5})" opacity=".56"`))}
 ${use('light', 316, 324, 1.45)}
 </g>`;
  return `<svg class="bq-garden" viewBox="0 0 1600 350" aria-hidden="true" fill="none" xmlns="http://www.w3.org/2000/svg">
 <defs>${colors + plants(r)}</defs>
 <g class="bq-mountains" fill="currentColor">
 <path opacity=".38" d="M0 146L215 66L378 149L455 122L589 175L651 149L736 184L831 160L875 177L976 125L1031 152L1180 99L1226 114L1391 74L1600 136V265H0Z"/>
 <path opacity=".56" d="M0 190L186 113L357 176L411 162L489 181L522 159L612 181L688 171L772 212L918 170L951 182L1080 154L1110 166L1315 78L1496 118L1600 107V260H0Z"/></g>
 <g class="bq-fort" transform="translate(800 227)">${village(r)}</g>
 <g opacity=".62">${each(18, (i) => use('date', r(1550), 232, (14 + r(24)) / 100, r(12) - 6))}</g>
 <g transform="translate(0 234) scale(1 .66)">${borders(r)}${'<g transform="translate(800 0)">' + borders(r) + '</g>'}</g>
 ${path('M0 211Q683 252 1600 211V360H0Z', paint('lawn'))}
 ${path(grass, '#d8d286', 'opacity=".38"')}
 ${path(pathWay, paint('sand'), 'stroke="#d3b77e" stroke-width="1.7"')}
 <clipPath id="bg-pave">${path(pathWay, 'white')}</clipPath>
 <g clip-path="url(#bg-pave)" opacity=".7">${line('M778 270Q820 272 870 274M735 280Q793 282 830 287M706 304Q768 301 819 303M720 334Q820 326 901 331M812 263L904 264', '#716147', 1.4)}</g>
 ${use('light', 760, 252, 0.58) + use('light', 877, 247, 0.44) + use('light', 906, 272, 0.72) + use('light', 679, 290, 0.98) + use('light', 943, 326, 1.2)}
 ${path('M271 244Q525 215 744 252Q702 266 626 266L574 312L407 319Z M971 246Q1060 224 1318 237L1102 285L938 300L905 283Z', '#405422')}
 ${dot(627, 255, 123, '#2a401d', 11) + dot(968, 257, 68, '#354821', 11)}
 ${use('bush', 945, 250, 0.85) + use('bush', 992, 243, 1.7) + use('flowers', 969, 256, 1.01) + use('bush', 652, 253, 0.64) + use('flowers', 710, 252, 0.73)}
 ${use('bush', 690, 255, 0.58) + use('spray', 646, 259, 0.74) + use('spray', 677, 262, 0.53) + use('spray', 728, 257, 0.44) + use('spray', 935, 259, 0.69)}
 ${side(0, 1) + side(1600, -1)}
 <g class="bq-inset">${use('date', 416, 247, 0.85, -6) + use('tree', 347, 266, 0.83) + use('date', 1192, 246, 0.78, 4) + use('tree', 1246, 271, 0.83) + use('bush', 1164, 263, 1.42) + use('flowers', 1194, 289, 1.32) + use('flowers', 414, 294, 1.62)}</g>
 ${dot(558, 298, 96, '#2e4122', 11) + dot(1012, 298, 102, '#2a4019', 9)}
 <g class="bq-left-bed">${use('bush', 613, 296, 0.98, 0, 0.79) + use('flowers', 583, 298, 0.91) + use('spray', 634, 293, 0.86)}
 ${use('spray', 559, 305, 0.65) + use('spray', 623, 306, 0.56) + use('bush', 579, 305, 0.73, 0, 0.34) + use('flowers', 604, 304, 0.49)}
 ${dot(507, 295, 54, '#203b20', 5) + `<g transform="translate(515 294) scale(.86)">${water}</g>`}
 </g>
 <g class="bq-right-bed">
 ${use('bush', 987, 294, 1.27, 0, 0.97) + use('bush', 940, 285, 0.6) + use('flowers', 945, 296, 0.84)}
 ${use('spray', 913, 299, 0.83) + use('spray', 979, 304, 0.55) + use('flowers', 1004, 299, 0.38)}
 ${dot(1070, 295, 58, '#203b20', 5) + `<g transform="translate(1070 293) scale(-.96 .96)">${trim}</g>`}
 </g>
 ${use('light', 454, 313, 1.18) + use('light', 1154, 313, 1.18)}
 ${path('M0 308Q294 300 525 325T724 366H0ZM942 366Q1003 334 1121 324T1600 320V360Z', '#152e1f')}
 ${each(8, (i) => use('spray', 530 + i * 22, 355 + r(11), 0.7 + r(65) / 100) + use('spray', 1040 + i * 21, 357 + r(10), 0.92 + r(54) / 100))}
 ${each(11, (i) => use('spray', i * 51, 355, 1 + r(61) / 100) + use('spray', 1090 + i * 49, 358, 1.13 + r(77) / 100))}
 ${use('flowers', 613, 359, 1.35) + use('flowers', 1037, 358, 1.41) + use('spray', 35, 370, 2.15) + use('spray', 1553, 366, 2.3)}
 </svg>`;
}
