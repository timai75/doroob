// يحفظ التطبيق للعمل بلا شبكة. البيانات (packs/ وdata/) تُحفظ عند أول استخدام أو بالتنزيل المسبق.
const SHELL = 'doroob-shell-v8', DATA = 'doroob-data-v1';
const FONTS = ['regular', 'bold', 'italic'].flatMap(f => [0, 1536, 64256, 64512, 65024].map(r => `vendor/fonts/${f}-${r}.bin`));
const CORE = ['./', 'css/app.css', 'vendor/maplibre-gl.css', 'vendor/maplibre-gl.js', 'vendor/rtl-text.js', 'vendor/fonts/readex-pro-arabic-wght-normal.woff2', 'vendor/fonts/readex-pro-latin-wght-normal.woff2', 'js/app.js', 'js/packs.js', 'js/style.js', 'js/icons.js', 'js/util.js', 'js/sos.js', 'js/router-worker.js', 'app.webmanifest', 'icon-192.png', ...FONTS];
const BASE = ['data/manifest.json', 'data/search.json', 'data/regions.json', 'packs/m-0.bin', 'packs/d-0.bin'];
self.addEventListener('install', e => e.waitUntil((async () => {
  await (await caches.open(SHELL)).addAll(CORE.map(u => new Request(u, { cache: 'reload' }))); await (await caches.open(DATA)).addAll(BASE); await self.skipWaiting();
})()));
self.addEventListener('activate', e => e.waitUntil((async () => {
  for (const k of await caches.keys()) if (k.startsWith('doroob-') && k !== SHELL && k !== DATA) await caches.delete(k);
  await self.clients.claim();
})()));
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin) return;
  e.respondWith((async () => {
    const data = /\/(packs|data)\//.test(u.pathname), hit = await caches.match(e.request, { ignoreSearch: true });
    if (hit) return hit;
    const r = await fetch(e.request);
    if (r.ok && r.status === 200) { const c = await caches.open(data ? DATA : SHELL), copy = r.clone(); e.waitUntil(c.put(e.request, copy).catch(() => {})); }
    return r;
  })());
});
