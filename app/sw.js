/* Ponedero — service worker.
   App shell: red primero. La copia en caché, si no hay conexión, si el servidor da un error (4xx o 5xx) o si responde
   otra cosa: en InfinityFree, su página anti-bots en HTML con un 200 en vez del módulo JS pedido (B9).
   /api/: siempre a la red (nunca se cachea). */
'use strict';

const CACHE = 'ponedero-v216';
const SHELL = [
  './',
  'index.html',
  'css/styles.css?v=216',
  'js/app.js?v=216',
  'js/nucleo/api.js',
  'js/nucleo/componentes.js',
  'js/nucleo/estadistica.js',
  'js/nucleo/estado.js',
  'js/nucleo/graficas.js',
  'js/nucleo/qr.js',
  'js/nucleo/router.js',
  'js/nucleo/sesion.js',
  'js/nucleo/util.js',
  'js/comun/anio.js',
  'js/comun/apuestas.js',
  'js/comun/arcade.js',
  'js/comun/celebraciones.js',
  'js/comun/clima.js',
  'js/comun/comprador.js',
  'js/comun/curiosidades.js',
  'js/comun/dia.js',
  'js/comun/diario.js',
  'js/comun/control.js',
  'js/comun/diasemana.js',
  'js/comun/hitos.js',
  'js/comun/reparto.js',
  'js/comun/cresta.js',
  'js/comun/violin.js',
  'js/comun/tendencia.js',
  'js/comun/velas.js',
  'js/comun/resultados.js',
  'js/comun/dispersion.js',
  'js/comun/encargos.js',
  'js/comun/cartones.js',
  'js/comun/enlace.js',
  'js/comun/etiqueta.js',
  'js/comun/flujo.js',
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
  'js/comun/salud.js',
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
  'js/arcade.js?v=216',
  'js/arcade-granja.js?v=216',
  'js/matter.min.js?v=216',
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
    let resp;
    try {
      resp = await fetch(req, { cache: 'no-cache' });
    } catch {
      return (await guardada(req)) || Response.error();
    }
    if (await esLaPedida(req, resp)) {
      const copia = resp.clone();
      caches.open(CACHE).then((c) => c.put(req.mode === 'navigate' ? 'index.html' : req, copia));
      return resp;
    }
    // La página anti-bots en una navegación se entrega tal cual (sin guardarla): su script renueva la cookie y recarga.
    if (req.mode === 'navigate' && resp.ok) return resp;
    // Un error o una respuesta que no es la pedida: mejor la última versión buena.
    return (await guardada(req)) || resp;
  })());
});

/** La copia buena en caché de esta petición, o undefined. */
async function guardada(req) {
  const c = await caches.open(CACHE);
  return (await c.match(req, { ignoreSearch: true }))
    || (req.mode === 'navigate' ? await c.match('index.html') : undefined);
}

/** ¿La respuesta es de verdad lo pedido? Un 200 del hosting puede ser su página anti-bots (HTML) en vez de un JS o un CSS. */
async function esLaPedida(req, resp) {
  if (!resp.ok || resp.type !== 'basic') return false;
  const tipo = (resp.headers.get('content-type') || '').toLowerCase();
  const ruta = new URL(req.url).pathname;
  if (/\.m?js$/.test(ruta)) return /javascript|ecmascript/.test(tipo);
  if (/\.css$/.test(ruta)) return tipo.includes('text/css');
  if (req.mode === 'navigate') return tipo.includes('text/html') && (await resp.clone().text()).includes('id="arranque"');
  return true;
}
