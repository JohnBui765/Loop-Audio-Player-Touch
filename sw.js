// Echo Loop+ Touch service worker: keeps the app itself available with no internet.
// Your recordings, play counts and flags live in the app's database, not here.
// Bump the version whenever you upload changed files, so phones pick them up.
// All the apps share one address (johnbui765.github.io), so the cache is named after this repository, and this
// worker deletes only this app's own caches. OWN is an exact pattern, not just "starts with", so an app whose
// name merely begins the same way is never touched.
const PREFIX = 'loop-audio-player-touch-';
const CACHE = PREFIX + 'v13';
const OWN = new RegExp(`^${PREFIX}v\\d+$`);
const OLD = /^elt-v\d+$/;   // the name this app used before; see isOurs()
const SHELL = ['./', './index.html', './worklet.js', './manifest.webmanifest', './icon-180.png', './icon-192.png', './icon-512.png'];

self.addEventListener('install', (event) => {
  // cache: 'reload' = straight from the server, so an update can't mix old and new files
  event.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL.map((u) => new Request(u, { cache: 'reload' })))).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.map(async (k) => {
        if (k !== CACHE && (OWN.test(k) || (OLD.test(k) && await isOurs(k)))) await caches.delete(k);
      })))
      .then(() => self.clients.claim())
  );
});

// A cache with the old name is deleted only if every file in it belongs to this app.
async function isOurs(name) {
  const requests = await (await caches.open(name)).keys();
  return requests.length > 0 && requests.every((r) => r.url.startsWith(self.registration.scope));
}

// Serve from the cache first (instant, works offline), refresh the cache in the background.
self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET' || req.headers.has('range')) return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (!url.pathname.startsWith(new URL(self.registration.scope).pathname)) return;

  let saved = Promise.resolve();
  const network = fetch(req).then((res) => {
    if (res && res.ok && res.type === 'basic' && !res.redirected) {
      const copy = res.clone();
      saved = caches.open(CACHE).then((c) => c.put(req, copy)).catch(() => {});
    }
    return res;
  });
  event.waitUntil(network.then(() => saved, () => {}));
  event.respondWith(
    caches.open(CACHE)
      .then((c) => c.match(req, { ignoreSearch: true }))
      .then((hit) => hit || network.catch(() => (req.mode === 'navigate' ? caches.open(CACHE).then((c) => c.match('./index.html')) : undefined)))
      .then((res) => res || new Response('Offline', { status: 503, statusText: 'Offline' }))
  );
});
