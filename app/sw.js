/* Ponedero — service worker.
   App shell: red primero y, si no hay conexión o el servidor da un error 5xx, la copia en caché.
   /api/: siempre a la red (nunca se cachea). */
'use strict';

const CACHE = 'ponedero-v147';
const SHELL = [
  './',
  'index.html',
  'css/styles.css?v=147',
  'js/curiosidades.js?v=147',
  'js/app.js?v=147',
  'js/arcade.js?v=147',
  'js/arcade-granja.js?v=147',
  'js/matter.min.js?v=147',
  'manifest.webmanifest',
  'icons/icon-2-192.png',
  'icons/icon-2-512.png',
  'icons/favicon-2-48.png',
  'img/banner-ancho.jpg',
  'img/banner-ancho-900.jpg',
  'img/banner-escritorio.jpg',
];

self.addEventListener('install', (ev) => {
  ev.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (ev) => {
  ev.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('ponedero-') && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (ev) => {
  const req = ev.request;
  const url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== self.location.origin) return;
  if (url.pathname.includes('/api/')) return;           // datos: siempre red
  const scope = new URL(self.registration.scope).pathname;
  if (!url.pathname.startsWith(scope)) return;

  ev.respondWith((async () => {
    try {
      const resp = await fetch(req, { cache: 'no-cache' });
      if (resp.ok && resp.type === 'basic') {
        const copia = resp.clone();
        caches.open(CACHE).then((c) => c.put(req.mode === 'navigate' ? 'index.html' : req, copia));
      } else if (resp.status >= 500) {
        // Error momentáneo del hosting (502/503…): mejor la última versión buena que la página de error.
        const c = await caches.open(CACHE);
        const guardada = (await c.match(req, { ignoreSearch: true }))
          || (req.mode === 'navigate' ? await c.match('index.html') : undefined);
        if (guardada) return guardada;
      }
      return resp;
    } catch {
      const c = await caches.open(CACHE);
      return (await c.match(req, { ignoreSearch: true }))
        || (req.mode === 'navigate' ? await c.match('index.html') : undefined)
        || Response.error();
    }
  })());
});
