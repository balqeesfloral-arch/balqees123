// Original copperplate studies. Each leaf has a curved spine and offset pairs of veins.
const times = (n, fn) => Array.from({ length: n }, (_, i) => fn(i)).join('');
const use = (id, x, y, a = 0, s = 1, sy = s) =>
  `<use href="#bq-${id}" transform="translate(${x} ${y}) rotate(${a}) scale(${s} ${sy})"/>`;
const leaf = `<g id="bq-leaf" stroke-linecap="round">
<path d="M0 0C-27-44 16-58 12-114C41-74 45-26 0 0Z" fill="currentColor" fill-opacity=".065" stroke-width="1.3"/>
<path d="M-2 7C17-43 25-57 12-112M3-6Q4-18-6-30M6-15Q7-32-5-45M10-26Q11-43 1-58M14-38Q15-53 6-68M17-51Q18-68 10-83M18-67L13-96M3-9Q20-16 27-32M7-20Q28-31 33-48M12-31Q26-41 33-61M15-44Q27-54 30-76M18-58Q23-68 24-87M18-73L18-97" stroke-width=".78"/>
</g>
<g id="bq-lance"><path d="M0 0Q-13-38 11-71C9-52 25-32 0 0Z" fill="currentColor" fill-opacity=".3" stroke-width=".8"/><path d="M0 2Q9-44 11-68" stroke-width=".65"/></g>`;
const rose = `<g id="bq-rose" stroke-linejoin="round" stroke-linecap="round">
<g stroke-width="1.65" fill="var(--petal)">
<path d="M-57-60Q-52-92-25-89C-7-91 6-105 24-89C56-91 68-69 71-51C99-40 92-23 99-11C110 9 92 26 81 31C77 58 62 67 39 72C24 98-25 93-43 71C-70 66-87 48-85 25C-113 3-97-23-89-39Q-86-64-57-60Z"/>
<path d="M-87 23Q-95-20-69-40Q-73-69-44-67Q-35-86-9-78Q39-85 49-54Q78-55 79-28Q92 12 50 47Q12 82-39 53Q-68 42-87 23Z"/>
<path d="M-66-38Q-53-61-19-55Q3-87 37-58Q59-42 53-11Q63 27 22 39Q-42 64-60 6Z"/>
<path d="M-43-33Q-18-59 9-36Q34-23 34 3Q46-16 36-35Q55-24 50 7Q40 46-13 46Q-64 39-68-5Z"/>
<path d="M-21 14Q-32-22-7-32Q25-45 31-9Q33 24-9 27Q-37 28-46 1Q-38 14-21 14Z"/>
<path d="M-9 11C-24 8-21-17-3-20C12-24 23-11 19 3Q18-11 2-9Q-11-6-9 11Z"/>
<path d="M-6 10Q10-3 19 3Q14 17-6 10Z"/>
<path d="M-39 2Q-52-24-74-24Q-68 42-13 46Q-36 22-39 2Z"/>
<path d="M-96-5Q-71-19-50 9Q-7 57 33 37Q42 35 60 19Q34 71-35 60Q-82 49-96-5Z"/>
<path d="M-83 30Q-45 59 1 55Q63 49 84-1Q85 47 50 61Q-32 98-83 30Z"/>
</g>
<g stroke-width=".8" opacity=".88" fill="none">
<path d="M-75-45Q-95-22-91-15M-56-66Q-49-82-34-81M-48-61Q-35-73-16-66M-63-32Q-51-47-27-44M-56-32Q-43-40-32-38M-41-21Q-38-31-26-35M-29-18Q-25-38 0-40M-12-54Q18-72 41-43M-4-51Q14-59 27-51M7-76Q34-83 51-61M33-83Q63-80 66-50M58-43Q81-41 75-12M56-38Q71-31 66-8M55-30Q61-17 56-4M87-24Q91-4 80 13M80-41Q91-34 89-21"/>
<path d="M-81 6Q-56 38-32 42M-76 1Q-57 25-44 30M-65 5L-44 24M-13 50Q27 54 46 36M-55 50Q-20 73 13 64M-38 62Q-19 72 4 69M14 61Q55 54 70 29M37 59Q58 49 63 44M-27 74Q-3 89 28 74M-52-4Q-47 12-29 24M-16 18Q19 30 27-2M10 33Q42 24 47 3M-5 38Q12 39 28 31"/>
</g></g>`;
const bud = `<g id="bq-bud" stroke-width="1.5"><path d="M0 0Q-36-27-21-59Q-19-78-2-72Q14-82 23-60Q32-20 0 0Z" fill="var(--petal)"/><path d="M-24-51Q-12-56-6-67Q24-68 13-40Q4-20 0 0M-18-65Q4-56 7-39M-20-36Q3-26 1 1M0 1Q8-35 34-46Q17-13 0 1Q-27-13-34-38Q-7-24 0 1M-13-43Q-1-35 2-31M-4-58L8-43"/></g>`;
const sprig = `<g id="bq-sprig"><path d="M0 0Q26-87 1-180" stroke-width="1.6"/>
${times(5, (i) => use('lance', 7 + i * 1.2, -8 - i * 29, i % 2 === 0 ? -56 : 48, 0.92 - i * 0.07))}${use('lance', 4, -165, -16, 0.77)}</g>`;
export const engravings = `<svg width="0" height="0" style="position:absolute" aria-hidden="true"><defs>
<linearGradient id="bq-ink" x1="0" y1="0" x2=".7" y2="1"><stop stop-color="var(--gilt)"/><stop offset=".55" stop-color="var(--gold)"/><stop offset="1" stop-color="var(--gilt)"/></linearGradient>
${leaf + rose + bud + sprig}
<g id="bq-vine" fill="none" stroke="currentColor">
<path d="M-15-21C137 44 174 88 207 183C245 287 167 345 97 377Q24 413 25 532M-37 87Q85 64 132 147M84 380Q190 269 139 182M43 433Q48 362-8 323M-30-13Q136 20 242 45Q334 68 380 140M190 33Q249 47 318 11Q370-17 430 13" stroke-width="1.6"/>
<path d="M-24 3Q108 17 208 153T114 380M30 461Q41 386 99 350M153 49Q248 62 285 95T393 164" stroke-width=".73"/>
${use('sprig', 94, 30, 56, 0.83)}${use('sprig', 181, 97, 101, 0.93)}${use('sprig', 97, 373, 33, 0.94)}${use('sprig', 40, 426, 176, 0.72)}
${use('leaf', 98, 97, -56, 0.88)}${use('leaf', 155, 94, 35, 0.9)}${use('leaf', 214, 180, 57, 1.05)}${use('leaf', 207, 181, 109, 1.18)}
${use('leaf', 163, 333, 85, 1)}${use('leaf', 101, 372, -23, 1.12)}${use('leaf', 71, 392, -49, 0.99)}${use('leaf', 39, 456, 111, 0.94)}${use('leaf', 25, 507, 148, 0.78)}
${use('leaf', 260, 51, 59, 1)}${use('leaf', 310, 80, 97, 0.8)}${use('leaf', 350, 0, 91, 0.86)}${use('leaf', 209, 295, 122, 0.75)}
${use('bud', 371, 130, 136, 0.72)}${use('bud', 42, 377, -18, 0.76)}${use('bud', 44, 450, 62, 0.67)}
${use('rose', 216, 287, 24, 0.54)}${use('rose', 116, 173, -27, 1.02)}
</g></defs></svg>`;
export const canopy = `<svg aria-hidden="true" class="bq-frond bq-west" viewBox="0 0 480 620"><use href="#bq-vine"/></svg>
<svg aria-hidden="true" class="bq-frond bq-east" viewBox="0 0 480 620"><g transform="translate(480 0) scale(-1 1)"><use href="#bq-vine" transform="translate(-14 -22) scale(1.04)"/>${'<g stroke="currentColor" fill="none">' + use('sprig', 163, 35, 100, 0.81) + '</g>'}</g></svg>`;
export const twig = `<svg aria-hidden="true" class="bq-twig" viewBox="0 0 134 78"><g stroke="currentColor" fill="none">
${use('sprig', -8, 80, 72, 0.59)}${use('leaf', 1, 82, 32, 0.67)}${use('leaf', 32, 79, 45, 0.53)}${use('bud', 60, 63, 60, 0.4)}${use('leaf', 75, 81, 60, 0.5)}
</g></svg>`;
