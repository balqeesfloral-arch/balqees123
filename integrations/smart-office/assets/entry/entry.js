import { canopy, engravings, twig } from './engraving.js';
import { garden } from './garden.js';

const symbol = (d, size = 24) =>
  `<svg aria-hidden="true" viewBox="0 0 ${size} ${size}" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`;
const tower = symbol(
  '<path d="M4 42h40M8 42l2-27h4V9h4v6h4V9h4v6h4V9h4v6h4l2 27M10 20h28M19 42V32q0-4 5-7 5 3 5 7v10M14 25v4m20-4v4M24 8V2l6 2-6 2"/>',
  48,
);
const sprout = symbol(
  '<path d="M24 33c-3-12 0-17 6-23M24 23Q11 12 37 4q0 21-13 19ZM22 30Q6 30 5 12q18 3 17 18ZM13 21l8 8M5 36l7-4 12 3c3 1 2 5-1 5l-8-2m10-1 14-7c4-1 6 2 3 5L26 45 9 42l-4 2"/>',
  48,
);
const arrow = symbol('<path d="M19 12H5m6-6-6 6 6 6"/>');
const bloom = symbol('<path d="M12 12C3-1 21-1 12 12C25 3 25 21 12 12C21 25 3 25 12 12C-1 21-1 3 12 12Z"/>');
const sun = symbol(
  '<circle cx="12" cy="12" r="4.2"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5"/>',
);
const moon = symbol('<path d="M20 15a9 9 0 0 1-11-12 9.4 9.4 0 1 0 11 12Z"/><path d="M17 3v6m-3-3h6"/>');
const brand = `<div class="bq-seal"><svg aria-hidden="true" viewBox="0 0 144 144" stroke="currentColor" fill="none"><g class="bq-draw" stroke-width=".9"><path pathLength="1" d="M66 9A63 63 0 0 0 66 135M78 135A63 63 0 0 0 78 9"/><path pathLength="1" d="M18 40Q-1 72 18 104M126 40Q145 72 126 104"/></g><g fill="currentColor" stroke="none"><path d="M72 1l3 8-3 8-3-8ZM72 127l3 8-3 8-3-8ZM3 72l3-4 3 4-3 4ZM135 72l3-4 3 4-3 4Z"/></g></svg><img src="/assets/entry/balqees.webp" width="540" height="848" fetchpriority="high" alt="بلقيس"></div>`;
const portals = [
  ['بوابة الإدارة', 'إدارة متقنة، ونمو مستدام', tower],
  ['بوابة فريق العمل', 'بأيديكم ينمو الجمال', sprout],
];
const petalRain = Array.from(
  { length: 12 },
  (_, i) =>
    `<i style="--pos:${[6, 12, 26, 35, 70, 76, 82, 92, 95, 20, 68, 16][i]}%;--wait:-${(i * 7) % 23}s;--pace:${17 + (i % 7)}s"></i>`,
).join('');
const portal = (p, i) => {
  const tag = i ? 'a' : 'button';
  return `<${tag} ${i ? 'href="/worker/"' : 'type="button" aria-controls="bq-admin" aria-expanded="false"'} class="bq-door">
 ${twig}<span class="bq-icon">${p[2]}</span><span class="bq-caption"><strong>${p[0]}</strong><small>${p[1]}</small></span>
 <span class="bq-arrow">${arrow}${bloom}</span></${tag}>`;
};
const doors = `<div class="bq-doors">${portals.map(portal).join('')}</div>`;
function mount(host, employee) {
  const en = document.documentElement.lang === 'en',
    tr = (ar, eng) => (en ? eng : ar);
  const stage = document.createElement('div');
  stage.className = 'bq-stage';
  stage.innerHTML = `${engravings}<div class="bq-sky" aria-hidden="true">${canopy}<div class="bq-fall">${petalRain}</div></div>
 <div class="bq-scene" aria-hidden="true">${garden()}</div>
 <button type="button" class="bq-light-switch"></button>
 <div class="bq-center">
 ${brand}
 <h1>${tr('مكتب بلقيس الذكي', 'Balqees Smart Office')}</h1>
 <div class="bq-motto">${tr('من جذور العناية إلى قمم التميّز', 'Rooted in care. Growing in excellence.')}</div>
 ${employee ? '<div class="bq-sign bq-member"></div>' : doors}
 </div>`;
  host.prepend(stage);
  const toggle = stage.querySelector('.bq-light-switch');
  const setTheme = (mode) => {
    stage.dataset.light = mode;
    const night = mode === 'night';
    toggle.innerHTML = night ? sun : moon;
    const text =
      document.documentElement.lang === 'en'
        ? night
          ? 'Day mode'
          : 'Night mode'
        : night
          ? 'الوضع النهاري'
          : 'الوضع الليلي';
    toggle.setAttribute('aria-label', text);
    toggle.title = text;
  };
  let preference;
  try {
    preference = localStorage.getItem('balqees-entry-theme');
  } catch {}
  setTheme(preference === 'day' ? 'day' : 'night');
  toggle.onclick = () => {
    const mode = stage.dataset.light === 'day' ? 'night' : 'day';
    setTheme(mode);
    try {
      localStorage.setItem('balqees-entry-theme', mode);
    } catch {}
  };
  return stage;
}

const gate = document.querySelector('#authGate');
if (gate) {
  const stage = mount(gate, false);
  const admin = document.querySelector('#bq-admin'),
    choices = stage.querySelector('.bq-doors');
  const [management, workers] = choices.children;
  admin.hidden = true;
  stage.querySelector('.bq-center').append(admin);
  const change = (show) => {
    admin.hidden = !show;
    choices.hidden = show;
    management.setAttribute('aria-expanded', String(show));
    stage.classList.toggle('bq-open', show);
    if (show) admin.querySelector('h2').focus({ preventScroll: true });
    else management.focus({ preventScroll: true });
  };
  const choose = (button, next) => {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return next();
    if (choices.querySelector('.bq-picked')) return;
    button.classList.add('bq-picked');
    setTimeout(() => {
      next();
      button.classList.remove('bq-picked');
    }, 310);
  };
  management.onclick = () => choose(management, () => change(true));
  admin.querySelector('.bq-return').onclick = () => change(false);
  gate.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !admin.hidden) change(false);
  });
  workers.addEventListener('click', (ev) => {
    if (
      ev.metaKey ||
      ev.ctrlKey ||
      ev.shiftKey ||
      ev.altKey ||
      matchMedia('(prefers-reduced-motion: reduce)').matches
    )
      return;
    ev.preventDefault();
    choose(workers, () => location.assign(workers.href));
  });
  window.addEventListener('pageshow', () => workers.classList.remove('bq-picked'));
  if (location.hash === '#admin') change(true);
} else {
  // Reuse the existing worker form and handlers, including password reset and language changes.
  const team = document.querySelector('#team'),
    notice = document.querySelector('#notice'),
    lang = document.querySelector('#lang'),
    header = document.querySelector('body>header');
  let stage;
  function sync() {
    const login = team.querySelector('section.login');
    if (!login) {
      if (stage) {
        header.after(notice, team);
        header.append(lang);
        stage.remove();
        stage = null;
        document.body.classList.remove('bq-crew');
      }
      return;
    }
    if (!stage) {
      document.body.classList.add('bq-crew');
      stage = mount(document.body, true);
      const form = stage.querySelector('.bq-member');
      const back = document.createElement('a');
      back.className = 'bq-return';
      back.href = '/';
      form.append(notice, team, back);
      stage.append(lang);
    }
    const en = document.documentElement.lang === 'en';
    const toggle = stage.querySelector('.bq-light-switch'),
      night = stage.dataset.light === 'night';
    toggle.title = en ? (night ? 'Day mode' : 'Night mode') : night ? 'الوضع النهاري' : 'الوضع الليلي';
    toggle.setAttribute('aria-label', toggle.title);
    stage.querySelector('h1').textContent = en ? 'Balqees Smart Office' : 'مكتب بلقيس الذكي';
    stage.querySelector('.bq-motto').textContent = en ? 'Team portal' : 'بوابة فريق العمل';
    const back = stage.querySelector('.bq-return');
    back.textContent = en ? 'Choose a different portal' : 'العودة لاختيار البوابة';
    back.hidden = !!team.querySelector('[name=confirm]');
  }
  new MutationObserver(sync).observe(team, { childList: true });
  sync();
}
