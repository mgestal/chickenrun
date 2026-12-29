/* Ponedero — service worker.
   App shell: red primero y, si no hay conexión o el servidor da un error 5xx, la copia en caché.
   /api/: siempre a la red (nunca se cachea). */
'use strict';

const CACHE = 'ponedero-v192';
const SHELL = [
  './',
  'index.html',
  'css/styles.css?v=192',
  'js/app.js?v=192',
  'js/nucleo/api.js',
  'js/nucleo/componentes.js',
  'js/nucleo/estadistica.js',
  'js/nucleo/estado.js',
  'js/nucleo/graficas.js',
  'js/nucleo/qr.js',
  'js/nucleo/router.js',
  'js/nucleo/sesion.js',
  'js/nucleo/util.js',
  'js/comun/apuestas.js',
  'js/comun/arcade.js',
  'js/comun/celebraciones.js',
  'js/comun/clima.js',
  'js/comun/comprador.js',
  'js/comun/curiosidades.js',
  'js/comun/dia.js',
  'js/comun/diario.js',
  'js/comun/diasemana.js',
  'js/comun/dispersion.js',
  'js/comun/encargos.js',
  'js/comun/cartones.js',
  'js/comun/enlace.js',
  'js/comun/etiqueta.js',
  'js/comun/frescura.js',
  'js/comun/gallinas.js',
  'js/comun/gallos.js',
  'js/comun/gastos.js',
  'js/comun/movimientos.js',
  'js/comun/recibidos.js',
  'js/comun/participantes.js',
  'js/comun/recogidas.js',
  'js/comun/records.js',
  'js/comun/resumen.js',
  'js/comun/revision.js',
  'js/comun/salidas.js',
  'js/comun/stock.js',
  'js/comun/tareas.js',
  'js/comun/tiempo.js',
  'js/pantallas/ajustes.js',
  'js/pantallas/almacen.js',
  'js/pantallas/calendario.js',
  'js/pantallas/diario.js',
  'js/pantallas/notas.js',
  'js/pantallas/gastos.js',
  'js/pantallas/informes.js',
  'js/pantallas/inicio.js',
  'js/pantallas/juegos.js',
  'js/pantallas/puestas.js',
  'js/pantallas/salidas.js',
  'js/arcade.js?v=192',
  'js/arcade-granja.js?v=192',
  'js/matter.min.js?v=192',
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
  if (url.pathname.endsWith('/huevera.html')) return;   // página pública: no es la app ni debe guardarse como index.html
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
