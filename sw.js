// Guarda la app para que abra sin internet. Con internet siempre pide la versión nueva.
const CACHE = 'primer-jaque-v2';
const FILES = [
  './',
  'index.html',
  'app.css',
  'manifest.webmanifest',
  'app.js',
  'avatars.js',
  'board.js',
  'bots.js',
  'coach.js',
  'content.js',
  'elo.js',
  'engine.js',
  'extra.js',
  'friend.js',
  'match.js',
  'nova.js',
  'play.js',
  'profe.js',
  'ratings.js',
  'relay.js',
  'review.js',
  'strong.js',
  'themes.js',
  'voice.js',
  'worker.js',
  'install.js',
  'study.js',
  'theory.js',
  'icons/apple-180.png',
  'icons/icon-192.png',
  'icons/icon-512.png',
  'icons/maskable-512.png',
];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE)
    .then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' }))))
    .then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));

self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET') return;
  if (url.hostname === 'fonts.googleapis.com' || url.hostname === 'fonts.gstatic.com') e.respondWith(savedFirst(e.request));
  else if (url.href.startsWith(self.registration.scope)) e.respondWith(newestFirst(e));
});

// Las letras no cambian: se usa la copia guardada
async function savedFirst(request) {
  const cache = await caches.open(CACHE);
  const saved = await cache.match(request);
  if (saved) return saved;
  const res = await fetch(request);
  if (res.ok || res.type === 'opaque') cache.put(request, res.clone());
  return res;
}

// Los archivos de la app: primero internet; si falla o tarda mucho, la copia guardada
async function newestFirst(e) {
  const url = new URL(e.request.url);
  const key = url.origin + url.pathname;
  const cache = await caches.open(CACHE);
  const fresh = fetch(url.href, { cache: 'no-cache' }).then(async res => {
    if (res.ok) await cache.put(key, res.clone());
    return res.redirected ? Response.redirect(res.url) : res;
  });
  const saved = await cache.match(key);
  if (!saved) return fresh;
  e.waitUntil(fresh.catch(() => {}));
  const late = new Promise(done => setTimeout(done, 4000, saved.clone()));
  return Promise.race([fresh.then(res => (res.status < 500 ? res : saved.clone()), () => saved.clone()), late]);
}
