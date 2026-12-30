const CACHE = 'balqees-field-shell-v2';
const files = [
  '/assets/entry/entry.css',
  '/assets/entry/entry.js',
  '/assets/entry/garden.js',
  '/assets/entry/engraving.js',
  '/assets/entry/balqees.webp',
  '/assets/quote-fonts/naskh-bold.ttf',
  '/worker/',
  '/worker/index.html',
  '/worker/shift.js',
  '/worker/team.js',
  '/worker/offline.js',
  '/worker/team.css',
  '/worker/field.webmanifest',
  '/assets/app/office-180.png',
  '/assets/office-botanical.svg',
  '/assets/office-fonts/plex-arabic.ttf',
  '/assets/office-fonts/plex-arabic-semibold.ttf',
];
self.addEventListener('install', (event) =>
  event.waitUntil(
    caches
      .open(CACHE)
      .then((c) => c.addAll(files))
      .then(() => self.skipWaiting()),
  ),
);
self.addEventListener('activate', (event) =>
  event.waitUntil(
    (async () => {
      for (const key of await caches.keys())
        if (key.startsWith('balqees-field-shell-') && key !== CACHE) await caches.delete(key);
      await self.clients.claim();
    })(),
  ),
);
self.addEventListener('fetch', (event) => {
  const u = new URL(event.request.url);
  if (event.request.method !== 'GET' || u.origin !== location.origin || !files.includes(u.pathname)) return;
  event.respondWith(
    fetch(event.request)
      .then(async (r) => {
        if (r.ok) await (await caches.open(CACHE)).put(u.pathname, r.clone());
        return r;
      })
      .catch(() => caches.match(u.pathname)),
  );
});
