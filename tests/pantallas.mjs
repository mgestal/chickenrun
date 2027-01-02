// Escenarios que dependen del navegador, en Chromium sin ventana, a 400 px y las pantallas también a 1100. Lo lanza ejecutar.php. Uso: node --experimental-websocket tests/pantallas.mjs CARPETA CHROMIUM
// CARPETA: copia temporal de app/ sin datos. Sin dependencias (protocolo de Chrome) y sin red: Open-Meteo está bloqueado.
// Cuatro hilos en paralelo: las pantallas de Ana (administradora) en el móvil y en el ordenador, sus Escenarios y Leo. Dentro de cada uno, los tests van seguidos y en orden.
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import path from 'node:path';

const [, , DIR, CHROMIUM] = process.argv;
if (!DIR?.includes('/ponedero-tests-') || !CHROMIUM) { console.log('Usa: php tests/ejecutar.php'); process.exit(1); }
const CAPTURAS = process.env.CAPTURAS;   // carpeta donde guardar una imagen de cada pantalla, para mirarlas
const aqui = import.meta.dirname;
const pausa = (ms) => new Promise((r) => setTimeout(r, ms));
const libre = () => new Promise((r) => { const s = createServer().listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => r(port)); }); });
const D = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };

const datos = spawnSync('php', [path.join(aqui, 'pantallas_datos.php'), DIR], { encoding: 'utf8' });
if (datos.status !== 0 || !datos.stdout.startsWith('{')) { console.log(`FALLA datos de las pantallas: ${datos.stdout}${datos.stderr}`); process.exit(1); }
const ID = JSON.parse(datos.stdout);

const [web, cdp] = [await libre(), await libre()];
const BASE = `http://127.0.0.1:${web}/`;
const hijos = [
  spawn('php', ['-d', 'display_errors=0', '-d', 'log_errors=1', '-d', `error_log=${DIR}/errores`, '-S', `127.0.0.1:${web}`, '-t', DIR], { stdio: 'ignore', env: { ...process.env, PHP_CLI_SERVER_WORKERS: '3' }, detached: true }),
  spawn(CHROMIUM, ['--headless=new', '--disable-gpu', '--password-store=basic', '--no-first-run', '--disable-extensions', '--disable-background-networking', `--remote-debugging-port=${cdp}`, `--user-data-dir=${DIR}/perfil`], { stdio: 'ignore', detached: true }),
];
const cerrar = async () => {
  for (const h of hijos) { try { process.kill(-h.pid, 'SIGKILL'); } catch { /* ya había terminado */ } }   // con sus procesos hijos
  await pausa(200);   // que suelten la carpeta antes de borrarla
};
let ok = 0, mal = 0;

async function hasta(f, que, ms = 6000) {
  for (const fin = Date.now() + ms; Date.now() < fin; await pausa(30)) { const v = await f(); if (v) return v; }
  throw new Error(`no llega: ${que}`);
}
const conecta = async (url) => { try { const r = await fetch(url); return r.ok; } catch { return false; } };

/** Una página con su propia sesión. */
async function pagina(usuario) {
  const info = await (await fetch(`http://127.0.0.1:${cdp}/json/version`)).json();
  const nav = await enlazar(info.webSocketDebuggerUrl);
  const { browserContextId } = await nav.c('Target.createBrowserContext');
  const { targetId } = await nav.c('Target.createTarget', { url: 'about:blank', browserContextId });
  const { c, oye } = await enlazar(`ws://127.0.0.1:${cdp}/devtools/page/${targetId}`);
  const errores = [];
  oye((m) => {
    if (m.method === 'Runtime.exceptionThrown') errores.push(m.params.exceptionDetails.exception?.description ?? m.params.exceptionDetails.text);
    if (m.method === 'Log.entryAdded' && m.params.entry.level === 'error' && !/open-meteo/.test(m.params.entry.url ?? '')) errores.push(`${m.params.entry.text} ${m.params.entry.url ?? ''}`);
  });
  for (const d of ['Runtime', 'Log', 'Page', 'Network']) await c(`${d}.enable`);
  await c('Network.setBypassServiceWorker', { bypass: true });
  await c('Network.setBlockedURLs', { urls: ['*open-meteo.com*'] });
  await c('Emulation.setDeviceMetricsOverride', { width: 400, height: 900, deviceScaleFactor: 1, mobile: true });
  await c('Page.addScriptToEvaluateOnNewDocument', { source: `
    window.confirm = (t) => { window.pregunta = t; return false; };
    window.print = () => { const i = document.querySelector('.impresion'); window.impreso = { texto: i.textContent, imagenes: i.querySelectorAll('img').length, graficas: i.querySelectorAll('svg').length }; dispatchEvent(new Event('afterprint')); };` });
  const ev = async (x) => {
    const r = await c('Runtime.evaluate', { expression: x, awaitPromise: true, returnByValue: true });
    if (r.exceptionDetails) throw new Error(`${r.exceptionDetails.exception?.description ?? r.exceptionDetails.text} en ${x.slice(0, 90)}`);
    return r.result.value;
  };
  const js = JSON.stringify;
  const p = {
    ev, errores,
    espera: (x, que = x) => hasta(() => ev(`!!(${x})`), que),
    hay: (sel) => ev(`!!document.querySelector(${js(sel)})`),
    n: (sel) => ev(`document.querySelectorAll(${js(sel)}).length`),
    texto: (sel) => ev(`document.querySelector(${js(sel)})?.innerText.replace(/\\s+/g, ' ').trim() ?? ''`),
    textos: (sel) => ev(`[...document.querySelectorAll(${js(sel)})].map((e) => e.innerText.replace(/\\s+/g, ' ').trim())`),
    pulsa: async (sel) => { if (!await ev(`(() => { const b = document.querySelector(${js(sel)}); b?.click(); return !!b; })()`)) throw new Error(`no está ${sel}`); },
    /** Pulsa algo que repinta la pantalla y espera a que lo haga. */
    repinta: async (hacer) => {
      await ev(`document.querySelectorAll('#vista > *').forEach((e) => e.setAttribute('data-viejo', ''))`);
      await hacer();
      await p.espera(`document.querySelector('#vista > :not(.cargando)') && !document.querySelector('#vista > [data-viejo], #vista > .cargando')`, 'la pantalla');
      const error = await p.texto('#vista > .tarjeta > .error');
      if (error) throw new Error(error);
    },
    ir: (hash) => p.repinta(() => ev(`location.hash === ${js(`#${hash}`)} ? void dispatchEvent(new Event('hashchange')) : void (location.hash = ${js(hash)})`)),
    /** Inicio con otros avisos de stock (stock_avisos()) en la respuesta. */
    inicioCon: async (avisos) => {
      await ev(`void (() => { const de = window.fetch; window.fetchDe = de;
        window.fetch = async (...a) => { const x = await de(...a); return String(a[0]).includes('tipo=resumen')
          ? new Response(JSON.stringify({ ...await x.json(), avisos_stock: ${js(avisos)} }), { status: 200, headers: { 'Content-Type': 'application/json' } }) : x; }; })()`);
      try { await p.ir('inicio'); } finally { await ev('void (window.fetch = window.fetchDe)'); }
    },
    /** Una pantalla con todo el periodo: «Este mes», el día 1, solo tiene un día. */
    irTodo: async (hash) => { await p.ir(hash); await p.repinta(() => p.pulsa('[data-preset="todo"]')); },
    /** Cierra las ventanas y espera a su evento close, que llega después: con él la app las quita. */
    cierra: () => ev(`Promise.all([...document.querySelectorAll('dialog[open]')].map((d) => new Promise((r) => { d.addEventListener('close', () => r(), { once: true }); d.close(); }))).then(() => true)`),
    /** Ancho de la ventana: 400, el móvil; 1100, el ordenador. */
    ancho: (width) => c('Emulation.setDeviceMetricsOverride', { width, height: 900, deviceScaleFactor: 1, mobile: width < 820 }),
    /** Ni errores ni nada que se salga a lo ancho, en la página o en la ventana abierta. */
    sana: async (que) => {
      if (CAPTURAS) {
        const alto = await ev(`document.querySelector('dialog[open]') ? 900 : Math.min(9000, document.documentElement.scrollHeight)`);
        const { data } = await c('Page.captureScreenshot', { format: 'png', captureBeyondViewport: true, clip: { x: 0, y: 0, width: await ev('innerWidth'), height: alto, scale: 1 } });
        writeFileSync(path.join(CAPTURAS, `${usuario ?? 'publica'}-${que.replace(/[^\p{L}\d]+/gu, '-')}.png`), Buffer.from(data, 'base64'));
      }
      igual([], errores.splice(0), `${que}: errores`);
      const sobra = await ev(`[document.documentElement, ...document.querySelectorAll('.pestanas, .pestanas .chip, dialog[open], dialog[open] .sg-cuerpo, dialog[open] .ventana-cuerpo')].filter((e) => e.scrollWidth > e.clientWidth + 1).map((e) => \`\${e.tagName}.\${e.className} \${e.scrollWidth} > \${e.clientWidth}\`)`);
      igual([], sobra, `${que}: se sale a lo ancho`);
    },
    api: (metodo, ruta, cuerpo) => ev(`fetch('api/${ruta}', { method: '${metodo}', headers: { 'X-Ponedero': '1', 'Content-Type': 'application/json' }${cuerpo ? `, body: ${js(js(cuerpo))}` : ''} }).then((r) => r.json())`),
    /** Carga la app desde cero en una pantalla. Entra por un acceso directo, que no abre los avisos de bienvenida. */
    arranca: async (hash = 'inicio') => {
      await p.abre('index.html#apuntar');
      await p.espera(`window.ponederoListo && document.querySelector('dialog[open] form')`, 'la app');
      await p.cierra();
      await p.espera(`document.querySelector('#vista').dataset.vista === 'inicio'`, 'Inicio');
      if (hash !== 'inicio') await p.ir(hash);
    },
    abre: async (url) => { await c('Page.navigate', { url: 'about:blank' }); await c('Page.navigate', { url: BASE + url }); },
  };
  if (usuario) {
    await p.abre('manifest.webmanifest');
    await p.espera(`location.href.startsWith('${BASE}') && document.readyState === 'complete'`);
    contiene(JSON.stringify(await p.api('POST', 'auth.php?accion=login', { usuario, password: 'prueba' })), usuario);
    await p.arranca();
  }
  return p;
}
/** Conexión con el navegador: c(método, parámetros) y oye(función) para sus avisos. */
async function enlazar(url) {
  const ws = new WebSocket(url);
  await new Promise((r, f) => { ws.onopen = r; ws.onerror = () => f(new Error('Chromium no responde')); });
  let id = 0;
  const esperan = new Map(), oyen = [];
  ws.onmessage = (e) => {
    const m = JSON.parse(e.data);
    if (!m.id) { oyen.forEach((f) => f(m)); return; }
    const [r, f] = esperan.get(m.id);
    esperan.delete(m.id);
    m.error ? f(new Error(m.error.message)) : r(m.result);
  };
  return { oye: (f) => oyen.push(f), c: (method, params = {}) => new Promise((r, f) => { esperan.set(++id, [r, f]); ws.send(JSON.stringify({ id, method, params })); }) };
}

function igual(esperado, real, que = '') {
  const [a, b] = [JSON.stringify(esperado), JSON.stringify(real)];
  if (a !== b) throw new Error(`${que ? `${que}: ` : ''}esperado ${a}, sale ${b}`);
}
const contiene = (texto, ...trozos) => { for (const t of trozos) if (!texto.includes(t)) throw new Error(`falta «${t}» en «${texto.slice(0, 400)}»`); };
async function prueba(nombre, f, p) {
  try { await f(); ok++; console.log(`ok    ${nombre}`); } catch (e) {
    mal++;
    console.log(`FALLA ${nombre}\n      ${e.message}`);
    p?.errores.splice(0);
  }
  await p?.cierra().catch(() => {});
}

// ---------------------------------------------------------------- Ana, administradora

const TITULOS = '#vista h2';
const PANTALLAS = ['inicio', 'calendario', 'diario', 'notas', 'puestas', 'ventas', 'compras', 'almacen', 'dinero', 'huevos', 'gallinas', 'resumenes', 'apuestas', 'arcade', 'ranking', 'ajustes'];
async function anaPantallas(donde, ancho) {
  const p = await pagina('Ana');
  await p.ancho(ancho);
  for (const h of PANTALLAS) await prueba(`Pantalla ${h} (administradora, ${donde}): sin errores y sin salirse a lo ancho`, async () => { await p.ir(h); await pausa(60); await p.sana(`${h} ${donde}`); }, p);
}

async function ana() {
  const p = await pagina('Ana');
  const t = (nombre, f) => prueba(nombre, f, p);
  await t('F16-S1 Almacén dentro de Gastos', async () => {
    await p.ir('gastos');
    igual(['🏪 Almacén', '🧾 Compras'], await p.textos('.pestanas a'));
    igual('🏪 Almacén', await p.texto('.pestanas .activo'));
    await p.repinta(() => p.pulsa('[data-preset="anio"]'));
    await p.ir('compras');
    igual('Este año', await p.texto('.presets .activo'));
    await p.repinta(() => p.pulsa('[data-preset="mes"]'));
    igual(['Inicio', 'Calendario', 'Puestas', 'Salidas', 'Gastos', 'Informes', 'Juegos', 'Ajustes'], await p.textos('.menu a span:last-child'));
    for (const abrir of [() => p.pulsa('.pestanas a[href="#almacen"]'), () => p.ev(`location.hash = 'sacos'`)]) {
      await p.repinta(abrir);
      contiene((await p.textos(TITULOS)).join(), 'Gasto diario', 'Pienso: en uso');
      igual(['Gastos', '#gastos', '🏪 Almacén'], [await p.texto('.menu a.activo span:last-child'), await p.ev('location.hash'), await p.texto('.pestanas .activo')]);
      await p.repinta(() => p.pulsa('.pestanas a[href="#compras"]'));
      igual(['Gastos por categoría'], await p.textos(TITULOS));
    }
  });
  await t('F16-S2 Diario dentro de Calendario', async () => {
    await p.ir('calendario');
    await p.repinta(() => p.pulsa('[data-modo="mes"]'));
    const hoy = (await p.texto('.cal-nav h2')).toLowerCase();
    await p.repinta(() => p.pulsa('.cal-nav [data-dir="-1"]'));
    const mes = (await p.texto('.cal-nav h2')).toLowerCase();
    if (mes === hoy) throw new Error('el calendario no cambia de mes');
    await p.repinta(() => p.pulsa('[data-modo="diario"]'));
    igual([mes, 'Calendario'], [(await p.texto('.libreta h2')).toLowerCase(), await p.texto('.menu a.activo span:last-child')]);
    await p.repinta(() => p.pulsa('[data-modo="mes"]'));
    igual(mes, (await p.texto('.cal-nav h2')).toLowerCase());
    await p.repinta(() => p.pulsa('[data-modo="diario"]'));
    await p.repinta(() => p.pulsa('.libreta [data-dir="1"]'));
    await p.repinta(() => p.pulsa('[data-modo="mes"]'));
    igual(hoy, (await p.texto('.cal-nav h2')).toLowerCase());
  });
  await t('F20-S5 Notas dentro de Calendario', async () => {
    await p.ir('calendario');
    await p.repinta(() => p.pulsa('[data-modo="notas"]'));
    await p.pulsa('[data-accion="nuevo-apunte"]');
    await p.ev(`(() => { const f = document.querySelector('dialog[open] form'); f.titulo.value = 'Germinar semillas'; f.texto.value = '1. Remojar 12 horas\\n2. Escurrir'; })()`);
    await p.sana('nota-dialogo');
    await p.repinta(() => p.pulsa('dialog[open] [type="submit"]'));
    igual(['Germinar semillas', true], [await p.texto('.apunte summary'), await p.ev(`document.querySelector('.apunte').open`)]);
    contiene(await p.texto('.apunte-texto'), 'Remojar', 'Escurrir');
    await p.sana('nota');
    await p.pulsa('.apunte summary');
    igual(false, await p.ev(`document.querySelector('.apunte').open`));
    await p.pulsa('[data-accion="editar-apunte"]');
    await p.ev('window.confirm = () => true');
    await p.repinta(() => p.pulsa('dialog[open] [data-d="borrar"]'));
    igual(['Mezcla de pienso'], await p.textos('.apunte summary'));
    await p.repinta(() => p.pulsa('[data-modo="mes"]'));
  });
  await t('F16-S4 Dinero, Autoconsumo y Gallinas', async () => {
    const titulos = async (h) => { await p.ir(h); return (await p.textos(TITULOS)).join(); };
    const dinero = await titulos('dinero');
    contiene(dinero, 'Balance', 'Acumulado del año', 'Coste huevos propios por docena', 'supermercado');
    igual([false, false], [dinero.includes('Autoconsumo'), dinero.includes('conversión')]);
    await p.repinta(() => p.pulsa('[data-preset="mes"], [data-preset]'));
    const fechas = await p.ev(`[...document.querySelectorAll('.filtro-informes input[type="date"]')].map((i) => i.value).join()`);
    const huevos = await titulos('huevos');
    contiene(huevos, 'Autoconsumo');
    igual(false, huevos.includes('Balance'));
    contiene(await titulos('gallinas'), 'Edad de las gallinas', 'Índice de conversión');
    igual(['💶 Dinero', '🍳 Autoconsumo', '🐔 Gallinas', '🎉 Resúmenes'], await p.textos('.pestanas a'));
    igual(fechas, await p.ev(`[...document.querySelectorAll('.filtro-informes input[type="date"]')].map((i) => i.value).join()`));
  });
  await t('F16-S7 Los últimos 30 días', async () => {
    const fila = () => p.ev(`(() => { const c = [...document.querySelectorAll('#vista .presets .chip')], r = c.map((e) => e.getBoundingClientRect()), s = document.querySelector('#vista .presets').closest('section').getBoundingClientRect();
      return [c.length, new Set(r.map((x) => Math.round(x.top))).size, Math.max(...r.map((x) => x.right)) <= s.right - 8, c.every((e) => e.scrollWidth <= e.clientWidth + 1)]; })()`);
    for (const a of [360, 400, 440, 500, 560, 700, 850]) {
      await p.ancho(a);
      for (const h of ['puestas', 'ventas', 'compras', 'dinero']) { await p.ir(h); igual([5, 1, true, true], await fila(), `${h} a ${a}`); }
      if (a === 360) await p.sana('periodos a 360');
    }
    await p.ancho(400);
    await p.ir('puestas');
    await p.repinta(() => p.pulsa('#vista [data-preset="30"]'));
    igual([D(-29), D(0), '30 días'], [...await p.ev(`['desde', 'hasta'].map((n) => document.querySelector('[data-filtro]')[n].value)`), await p.texto('#vista .presets .activo')]);
    await p.sana('30 días');
    await p.repinta(() => p.pulsa('#vista [data-preset="mes"]'));
  });
  await t('F07-S6 Ver las revisiones anteriores', async () => {   // y F06-S5: el botón de la tarea
    await p.ir('inicio');
    await p.ev(`document.querySelectorAll('.tareas details').forEach((d) => { d.open = true; })`);
    const { por_origen: hay } = await p.api('GET', 'informes.php?tipo=stock');
    await p.pulsa('[data-tarea="stock"]');
    await p.espera(`document.querySelector('dialog[open] [name="propios"]')`, 'la ventana para contar');
    await p.ev(`(() => { const f = document.querySelector('dialog[open] form'); f.propios.value = ${hay.propios}; f.recibidos.value = ${hay.recibidos}; f.dispatchEvent(new Event('input')); })()`);
    contiene(await p.texto('dialog[open]'), 'Cuadra con la app');
    await p.repinta(() => p.ev(`document.querySelector('dialog[open] form').requestSubmit()`));
    contiene(await p.ev(`document.querySelector('[data-tarea="stock"]').closest('li').textContent`), 'última: hoy');
    igual(false, await p.ev(`document.querySelector('[data-tarea="stock"]').closest('ul').parentElement.tagName === 'SECTION'`), 'está al día');
    await p.ir('diario');
    await p.pulsa('.lin.revision');
    await p.espera(`document.querySelector('dialog[open] .revisiones')`, 'las revisiones');
    contiene(await p.texto('dialog[open]'), 'Ana', 'Cuadraba', '1 revisión');
    await p.sana('revisiones de stock');
    await p.cierra();
  });
  await t('F23-S1 El resumen del mes y el del año, juntos', async () => {
    await p.ir('resumenes');
    igual(['📅 Resumen del mes', '🎉 Vuestro año'], (await p.textos(TITULOS)).slice(0, 2));
    contiene((await p.textos(TITULOS)).join(), 'Adónde fueron los huevos', 'Dinero', 'El gallinero', 'La familia');
    contiene((await p.texto('.anio-resumen')).toLowerCase(), 'mejor', 'peor', 'día', 'semana', 'mes');
    igual(3, await p.n('.anio-extremos tbody tr'));
    igual(1, await p.n('.anio-destino .destino-barra'));   // aún no ha salido ningún recibido
    igual(false, (await p.texto('#vista')).includes('del diario'));
    contiene((await p.texto('#vista')).toLowerCase(), 'quien más compró', 'quién recogió más', 'quién ganó más apuestas');
    for (const a of [360, 400]) {
      await p.ancho(a);
      await p.espera(`document.querySelector('.anio-resumen [data-grafico] svg').clientWidth <= document.querySelector('.anio-resumen [data-grafico]').clientWidth && innerWidth === ${a}`, 'el redibujado');   // tarda 150 ms
      await p.sana(`resúmenes a ${a}`);
      // La etiqueta del máximo, dentro de la gráfica también si es el último mes.
      const fuera = await p.ev(`(async () => {
        const { dibujarGraficos, GRAF } = await import('./js/nucleo/graficas.js');
        const c = document.querySelector('.anio-resumen [data-grafico]'), g = GRAF.get(c.dataset.grafico), antes = g.puntos;
        g.puntos = antes.map((x, i) => ({ ...x, valor: i === 11 ? 1139 : 10 }));
        dibujarGraficos(c.parentElement);
        const r = c.querySelector('.g-val').getBoundingClientRect().right - c.getBoundingClientRect().right;
        g.puntos = antes; dibujarGraficos(c.parentElement);
        return r; })()`);
      if (fuera > 0.5) throw new Error(`a ${a} px, la etiqueta del máximo se sale ${fuera} px`);
    }
    igual(false, await p.hay('.filtro-informes'));
    await p.pulsa('[data-accion="resumen"]');
    await p.espera(`document.querySelector('dialog.resumen[open]')`, 'el resumen del mes');
    await p.sana('resumen del mes');
    await p.cierra();
    await p.ir('ranking');
    igual(false, (await p.textos(TITULOS)).join().includes('Resumen'));
  });
  await t('F23-S10 El resumen del mes, hasta el primer mes con huevos', async () => {
    await p.ir('resumenes');
    await p.pulsa('[data-accion="resumen"]');
    const titulo = () => p.texto('dialog.resumen[open] h2');
    const mes = (f) => p.ev(`(() => { const [a, m] = '${f}'.split('-'); return new Date(a, m - 1, 1).toLocaleDateString('es-ES', { month: 'long', year: 'numeric' }); })()`);
    const recorre = async (r) => {
      await p.espera(`document.querySelector('dialog.resumen[open]')`, 'el resumen del mes');
      while (!await p.hay(`dialog.resumen[open] [data-r="${r}"][disabled]`)) {
        const antes = await titulo();
        await p.pulsa(`dialog.resumen[open] [data-r="${r}"]`);
        await p.espera(`document.querySelector('dialog.resumen[open] h2') && document.querySelector('dialog.resumen[open] h2').innerText.replace(/\\s+/g, ' ').trim() !== ${JSON.stringify(antes)}`, 'otro mes');
      }
      return (await titulo()).toLowerCase();
    };
    contiene(await recorre('ant'), await mes(D(-60)));
    contiene(await recorre('sig'), await mes(D(0)), 'en curso');
  });
  await t('F23-S15 Un mes terminado, frente al anterior', async () => {
    const mes = D(0).slice(0, 7), COMP = {
      antes: { desde: '2025-02-01', hasta: '2025-02-28', huevos: 1400, media: 50, tasa: 0.8, salidas: { vendidos: 1200, autoconsumo: 24 }, dinero: { ingresos_cent: 123456, gastos_cent: 100000, balance_cent: 23456, inmovilizado: false } },
      ahora: { desde: '2025-03-01', hasta: '2025-03-31', huevos: 1550, media: 50, tasa: 0.7, salidas: { vendidos: 1300, autoconsumo: 24 }, dinero: { ingresos_cent: 133456, gastos_cent: 120000, balance_cent: 13456, inmovilizado: true } },
    };
    // Con una respuesta fija: las cifras del servidor las prueba api.php, y la fecha de hoy no cambia el resultado.
    const abre = async (c) => {
      await p.ev(`(async () => {
        const de = window.fetch;
        window.fetch = async (...a) => { const r = await de(...a); if (!String(a[0]).includes('accion=resumen')) return r;
          const j = await r.json(); j.comparacion = ${JSON.stringify(c)}; return new Response(JSON.stringify(j), { status: 200, headers: { 'Content-Type': 'application/json' } }); };
        try { await (await import('./js/comun/resumen.js')).abrirResumen('${mes}'); } finally { window.fetch = de; } })()`);
      await p.espera(`document.querySelector('dialog.resumen[open]')`, 'el resumen del mes');
    };
    const filas = () => p.textos('.res-comparado tbody td:first-child');
    await p.ir('resumenes');
    for (const a of [360, 400]) {
      await p.ancho(a);
      await p.espera('document.documentElement.scrollWidth <= document.documentElement.clientWidth', `la gráfica del año, redibujada a ${a}`);   // la app espera un poco tras el cambio de ancho
      await abre({ entero: true, completo: true, datos_desde: '2025-02-01', ...COMP });
      igual(['Huevos', 'Al día', 'Por gallina y día', 'Vendidos', 'Comidos en casa', 'Ingresos', 'Gastos', 'Balance'], await filas());
      contiene(await p.texto('.res-comparado'), 'Frente a febrero', 'Los dos meses enteros', 'sin el inmovilizado', '▲ 11 %', '▼ 100,00 €');
      igual(true, await p.ev(`(() => { const c = document.querySelector('dialog.resumen .res-cuerpo'); return c.scrollWidth <= c.clientWidth; })()`), `cabe a ${a}`);
      await p.sana(`resumen del mes comparado a ${a}`);
      await p.cierra();
    }
    await abre({ entero: false, completo: true, datos_desde: '2025-02-01', antes: { ...COMP.antes, hasta: '2025-02-10', dinero: undefined }, ahora: { ...COMP.ahora, hasta: '2025-03-10', dinero: undefined } });
    contiene(await p.texto('.res-comparado'), 'Del 1 al 10 de marzo, frente a los días 1 al 10 de febrero');
    igual(5, (await filas()).length);
    await p.cierra();
    await abre({ entero: true, completo: false, datos_desde: '2025-02-09', ...COMP });
    contiene(await p.texto('.res-comparado'), 'desde el 9 feb', 'solo se comparan las medias');
    igual(['Al día', 'Por gallina y día'], await filas());
    await p.cierra();
    await abre(null);
    igual(false, await p.hay('.res-comparado'));
    await p.cierra();
  });
  await t('F23-S3 Cambiar de año', async () => {
    await p.ir('resumenes');
    const anio = Number(await p.texto('.anio-resumen .nav-anio b'));
    const mueve = (d) => p.repinta(() => p.pulsa(`[data-accion="anio-mover"][data-d="${d}"]`));
    await mueve(-1);
    igual(String(anio - 1), await p.texto('.anio-resumen .nav-anio b'));
    await p.sana('año anterior');
    while (!await p.hay('[data-accion="anio-mover"][data-d="-1"][disabled]')) await mueve(-1);
    igual(String(Number(D(-400).slice(0, 4))), await p.texto('.anio-resumen .nav-anio b'));   // el primer gasto
    while (!await p.hay('[data-accion="anio-mover"][data-d="1"][disabled]')) await mueve(1);
    igual(D(0).slice(0, 4), await p.texto('.anio-resumen .nav-anio b'));
    while (Number(await p.texto('.anio-resumen .nav-anio b')) > anio) await mueve(-1);
  });
  await t('F23-S6 El día más frío, el más caluroso y el más lluvioso', async () => {
    await p.ir('resumenes');
    await p.espera(`document.querySelector('[data-anio-tiempo] .res-item')`, 'el tiempo');
    contiene((await p.texto('[data-anio-tiempo]')).toLowerCase(), 'el día más frío', 'mínima de 3°', 'el día más caluroso', 'máxima de 20°', 'el día más lluvioso', '12,4 mm', 'estación');
  });
  const dinero = () => p.ev(`[...document.querySelectorAll('.anio-dinero .cifra')].map((c) => Number(c.querySelector('.val').innerText.replace(/[^\\d,-]/g, '').replace(',', '.')))`);
  await t('F23-S12 Incluir o no el inmovilizado', async () => {
    await p.ir('resumenes');
    const a = await p.texto('.anio-resumen .nav-anio b');
    const b = await p.api('GET', `informes.php?tipo=balance&desde=${a}-01-01&hasta=${a}-12-31`);
    igual(true, b.amortizacion_cent > 0);
    const docena = (c) => Math.round(c * 12 / b.puestos) / 100;
    const [compra, sw] = [b.inmovilizado_compras_cent, '[data-anio-con-inmov]'];
    igual(false, await p.ev(`document.querySelector('${sw}').checked`));
    igual([b.ingresos_cent / 100, (b.gastos_cent - compra) / 100, (b.balance_cent + compra) / 100, docena(b.coste_cent - b.amortizacion_cent)], await dinero());
    await p.repinta(() => p.pulsa(sw));
    const con = [b.ingresos_cent / 100, b.gastos_cent / 100, b.balance_cent / 100, b.coste_docena_cent / 100];
    igual(con, await dinero());
    await p.sana('dinero con inmovilizado');
    await p.arranca('resumenes');
    igual(con, await dinero(), 'se recuerda');
    await p.repinta(() => p.pulsa(sw));
  });
  await t('F23-S13 Ventas de huevos propios y de recibidos', async () => {
    const v = await p.api('POST', 'ventas.php', { fecha: D(0), comprador_id: ID.carmen, huevos: 6, origen: 'recibidos', precio_docena_cent: 300 });
    try {
      await p.ir('resumenes');
      while (!await p.hay('[data-accion="anio-mover"][data-d="1"][disabled]')) await p.repinta(() => p.pulsa('[data-accion="anio-mover"][data-d="1"]'));
      const [propios, recibidos] = await p.ev(`[...document.querySelectorAll('.anio-dinero .cifra')][0].querySelector('.det').innerText.match(/[\\d.]+,\\d\\d/g).map((x) => Number(x.replace('.', '').replace(',', '.')))`);
      igual([1.5, true], [recibidos, Math.abs(propios + recibidos - (await dinero())[0]) < 0.001]);
      igual(['Todos', '🥚 Solo los propios'], await p.textos('.anio-destino .origen-etq span:first-child'));
      await p.sana('dinero por origen');
    } finally { await p.api('DELETE', `ventas.php?id=${v.id}`); }
  });
  await t('F18-S4 La tarjeta en Informes', async () => {
    await p.ir('gallinas');
    const x = await p.texto('.edad-gallinas');
    contiene(x, 'Compra del', '1 año y 1 mes', '57 semanas', '8 semanas');
    igual(2, await p.n('.edad-gallinas tbody tr'));
  });
  await t('F08-S13 Las dos gráficas en el móvil', async () => {
    await p.ir('puestas');
    igual([1, 1, 30], [await p.n('.control-puesta path.c-banda'), await p.n('.control-puesta path.c-centro'), await p.n('.control-puesta circle.c-dia')]);
    contiene(await p.texto('.control-puesta .control-estado'), 'Vuestras gallinas ponen', 'huevos al día', 'Lo normal con 8 gallinas, de');
    igual(1, await p.n('.reparto-puesta path.r-curva'));
    if (await p.n('.reparto-puesta path.g-bar') < 3) throw new Error('faltan barras');
    contiene(await p.texto('.reparto-puesta'), 'N(', 'Parecido con la curva', 'Jarque-Bera');
    for (const g of ['.control-puesta', '.reparto-puesta']) {
      await p.ev(`(() => { const s = document.querySelector('${g} svg'), r = s.getBoundingClientRect(); s.dispatchEvent(new PointerEvent('pointermove', { clientX: r.left + r.width * .8, clientY: r.top + 60, bubbles: true })); })()`);
      contiene(await p.texto(`${g} .g-tip`), g === '.reparto-puesta' ? 'con las 8 gallinas de ahora' : 'gallinas');
    }
    await p.sana('control y reparto');
  });
  await t('F08-S18 Ver el reparto por meses y cambiar el color', async () => {
    await p.espera(`document.querySelector('[data-cresta-color]')`, 'los meses');
    igual(true, await p.ev(`document.querySelector('[data-reparto="meses"]').hidden`));
    await p.pulsa('[data-reparto-vista="meses"]');
    igual([true, false], await p.ev(`['conjunto', 'meses'].map((v) => document.querySelector('[data-reparto="' + v + '"]').hidden)`));
    const porMes = {};
    for (let n = -60; n < 0; n++) { const k = D(n).slice(0, 7); porMes[k] = (porMes[k] ?? 0) + 1; }
    const n = Object.values(porMes);
    igual([n.length, n.filter((x) => x >= 8).length, n.filter((x) => x < 8).reduce((a, b) => a + b, 0)],
      [await p.n('.cresta svg .v-nombre'), await p.n('.cresta path.cresta-mes'), await p.n('.cresta circle.cresta-dia')]);
    const ancho = await p.ev(`[document.querySelector('.cresta svg').clientWidth, document.querySelector('.cresta').clientWidth]`);
    igual(ancho[1], ancho[0]);
    await p.ev(`(() => { const s = document.querySelector('.cresta svg'), r = s.getBoundingClientRect(); s.dispatchEvent(new PointerEvent('pointermove', { clientX: r.left + 90, clientY: r.top + 60, bubbles: true })); })()`);
    contiene(await p.texto('.cresta .g-tip'), 'Mediana', 'Con las 8 de ahora', 'Temperatura media');
    contiene(await p.ev(`document.querySelector('.cresta svg').textContent`), '°');
    await p.pulsa('[data-cresta-color="luz"]');
    igual(['☀️ Horas de luz'], await p.textos('[data-cresta-color].activo'));
    contiene(await p.texto('[data-cresta-ley]'), '9 h o menos');
    await p.sana('reparto por meses');
  });
  await t('F11-S17 Un grupo con pocos días no tiene violín', async () => {
    await p.irTodo('puestas');   // «Este mes», el día 1, no tiene tiempo: la tarjeta no sale
    await p.espera(`document.querySelector('[data-violines] svg')`, 'los violines');
    igual([1, 60, 1], [await p.n('.violines path.v-forma'), await p.n('.violines circle.v-punto'), await p.n('.violines line.v-mediana')]);
    contiene(await p.ev(`document.querySelector('.violines svg').textContent`), 'Secos', '59 días', 'sin días', 'Lluvia fuerte', '1 día');
    contiene(await p.texto('[data-violin-pie]'), 'Con menos de 8 días (Lluvia fuerte)');
    await p.ev(`(() => { const s = document.querySelector('.violines svg'), r = s.getBoundingClientRect(); s.dispatchEvent(new PointerEvent('pointermove', { clientX: r.left + 60, clientY: r.top + 60, bubbles: true })); })()`);
    contiene(await p.texto('.violines .g-tip'), 'Secos · 59 días', 'Mediana');
    await p.pulsa('[data-violin-retraso="1"]');   // la lluvia de ayer va con la puesta de hoy, que no ha terminado
    igual([1, 59], [await p.n('.violines path.v-forma'), await p.n('.violines circle.v-punto')]);
    await p.pulsa('[data-violin-retraso="0"]');
  });
  await t('F11-S18 Elegir entre lluvia y temperatura', async () => {
    await p.ev(`(() => { const s = document.querySelector('[data-violin-factor]'); s.value = 'temperatura'; s.dispatchEvent(new Event('change', { bubbles: true })); })()`);
    igual(['Con helada', 'Templados', 'Calor'], await p.ev(`[...document.querySelectorAll('.violines .v-nombre')].map((e) => e.textContent)`));
    contiene(await p.texto('[data-violin-pie]'), 'los de menos luz');
    await p.sana('violines');
  });
  await t('F08-S23 La escalera en el móvil', async () => {
    contiene(await p.texto('.tendencia'), 'Estable: sin cambios desde el', 'con las 8 gallinas', 'Todavía no hay ningún escalón');
    igual([1, 0], [await p.n('.tendencia line.t-nivel'), await p.n('.tendencia line.t-sube, .tendencia line.t-baja')]);
    // Con dos escalones puestos a mano en la respuesta: los datos de prueba son estables.
    await p.ev(`void (() => { const de = window.fetch; window.fetchDe = de;
      window.fetch = async (...a) => { const x = await de(...a); if (!String(a[0]).includes('gallinas.php?desde')) return x;
        const j = await x.json(), t = j.tendencia, e = (i, sentido, de, a) => ({ fecha: t.dias[i].fecha, sentido, de, a });
        t.escalones = [e(25, 'sube', .5, .75), e(50, 'baja', .75, .5)]; t.estado = { sentido: 'baja', desde: t.dias[50].fecha };
        t.dias.forEach((d, i) => { if (d.nivel !== null) d.nivel = i >= 25 && i < 50 ? .75 : .5; });
        return new Response(JSON.stringify(j), { status: 200, headers: { 'Content-Type': 'application/json' } }); }; })()`);
    try {
      await p.ir('inicio');
      await p.ir('puestas');
    } finally { await p.ev('void (window.fetch = window.fetchDe)'); }
    igual([3, 1, 1, 2, 2], [await p.n('.tendencia line.t-nivel'), await p.n('.tendencia line.t-sube'), await p.n('.tendencia line.t-baja'), await p.n('.tendencia .t-fecha'), await p.n('.tendencia-lista li')]);
    contiene(await p.texto('.tendencia'), 'Bajando desde el', 'de 6 a 4 huevos al día', 'de 4 a 6 huevos al día');
    await p.ev(`(() => { const s = document.querySelector('.tendencia svg'), l = s.querySelector('.t-sube').getBoundingClientRect(); s.dispatchEvent(new PointerEvent('pointermove', { clientX: l.left + 2, clientY: l.top, bubbles: true })); })()`);
    contiene(await p.texto('.tendencia .g-tip'), 'Media de 14 días', 'Tendencia', '▲');
    await p.sana('tendencia');
  });
  await t('F08-S26 Cambiar entre barras y velas', async () => {
    await p.irTodo('puestas');
    await p.espera(`document.querySelector('.velas')`, 'las velas');
    await p.pulsa('[data-semana-vista="velas"]');
    igual([true, false], await p.ev(`['barras', 'velas'].map((v) => document.querySelector('[data-semana="' + v + '"]').hidden)`));
    let completas = 0;
    for (let n = -60; n <= -7; n++) if (new Date(`${D(n)}T12:00`).getDay() === 1) completas++;
    igual([completas - 1, completas - 1, completas - 1], [await p.n('.velas g.vela'), await p.n('.velas .ve-temp'), await p.n('.velas .ve-luz')]);
    contiene(await p.texto('[data-semana="velas"]'), 'Semana del', 'huevos al día, frente a', 'con las 8 gallinas de ahora');
    await p.ev(`(() => { const s = document.querySelector('.velas svg'), r = s.getBoundingClientRect(); s.dispatchEvent(new PointerEvent('pointermove', { clientX: r.left + 50, clientY: r.top + 60, bubbles: true })); })()`);
    contiene(await p.texto('.velas .g-tip'), 'La anterior', 'Peor y mejor día', '🌡️ media', 'de luz');
    await p.sana('velas');
    await p.pulsa('[data-semana-vista="barras"]');
    igual(false, await p.ev(`document.querySelector('[data-semana="barras"]').hidden`));
  });
  await t('F08-S15 Las cifras se leen en huevos', async () => {
    const d = (await p.api('GET', `gallinas.php?desde=${D(-5)}&hasta=${D(0)}`)).control.dias.at(-1);
    const n = (v) => v.toLocaleString('es-ES', { maximumFractionDigits: 1 });
    await p.ev(`(() => { const s = document.querySelector('.control-puesta svg'), r = s.getBoundingClientRect(); s.dispatchEvent(new PointerEvent('pointermove', { clientX: r.right - 12, clientY: r.top + 60, bubbles: true })); })()`);
    contiene(await p.texto('.control-puesta .g-tip'), `Media de 3 días: ${n(d.media3 * 8)} huevos al día`, `Lo normal con 8 gallinas, de ${n(d.bajo * 8)} a ${n(d.alto * 8)}`, `(${n(d.media3 * 10)} por cada 10 gallinas)`);
  });
  await t('F19-S6 Del formulario a las tarjetas', async () => {
    await p.ir('puestas');
    await p.pulsa('[data-accion="nuevo-gallo"]');
    await p.espera(`document.querySelector('dialog[open] [name="nombre"]')`);
    await p.ev(`document.querySelector('dialog[open] [name="nombre"]').value = 'Bruno'`);
    await p.repinta(() => p.pulsa('dialog[open] [type="submit"]'));
    contiene(await p.texto('.gallos'), 'Bruno', 'Desde hoy');
    await p.sana('gallo');
    await p.ir('gallinas');
    contiene(await p.texto('.edad-gallinas'), 'Bruno', 'gallo');
    await p.sana('gallo-edad');
    await p.ir('puestas');
    await p.pulsa('[data-accion="editar-gallo"]');
    await p.espera(`document.querySelector('dialog[open] [name="motivo_baja"]')`);
    igual(true, await p.ev(`document.querySelector('dialog[open] [data-baja]').hidden`));
    await p.sana('gallo-dialogo');
    await p.ev('window.confirm = () => true');
    await p.repinta(() => p.pulsa('dialog[open] [data-d="borrar"]'));
    igual(false, (await p.texto('.gallinas')).includes('Bruno'));
  });
  await t('F16-S5 Imprimir los informes', async () => {
    await p.ir('huevos');
    await p.pulsa('[data-accion="imprimir"]');
    await p.espera('window.impreso', 'la impresión');
    const { texto, graficas } = await p.ev('window.impreso');
    contiene(texto, 'Balance', 'Acumulado del año', 'Autoconsumo', 'Índice de conversión');
    igual([true, 0, false], [graficas >= 1, await p.n('.impresion, .vista.fuera'), await p.ev(`document.body.classList.contains('imprimiendo')`)]);
    await p.sana('imprimir');
  });
  await t('F02-S5 Las explicaciones están plegadas', async () => {
    const visibles = () => p.ev(`[...document.querySelectorAll('.coste-docena .explica, .coste-docena .explica-det')].filter((e) => e.offsetParent).length`);
    await p.ir('dinero');
    igual(0, await visibles());
    await p.pulsa('[data-accion="coste-explica"]');
    if (!await visibles()) throw new Error('no se despliegan');
    await p.arranca('dinero');
    if (!await visibles()) throw new Error('no se recuerda');
  });
  await t('F02-S27 El coste de lo que no se vende no se llama autoconsumo', async () => {
    await p.ir('dinero');
    const x = await p.texto('.coste-docena');
    contiene(x.toLowerCase(), 'coste de no vendido', 'solo autoconsumo');
    igual(false, /costes? (de )?autoconsumo/i.test(x));
  });
  await t('F02-S20 El semáforo no depende de las fechas elegidas', async () => {
    await p.ir('dinero');
    const antes = await p.texto('.salud');
    contiene(antes.toLowerCase(), 'salud financiera', 'últimos 30 días', 'habéis cobrado');
    igual(new Date().getDate() < 5 ? 1 : 2, await p.n('.salud-luz'));
    igual(true, (await p.textos('.salud-luz .det b')).every((x) => ['Ganáis dinero', 'Quedáis a la par', 'Perdéis dinero'].includes(x)));
    await p.repinta(() => p.pulsa('.filtro-informes [data-preset="todo"]'));
    igual(antes, await p.texto('.salud'));
    await p.sana('salud');
  });
  await t('F02-S25 Cambiar entre meses y semanas', async () => {
    await p.ir('dinero');
    const r = await p.api('GET', 'informes.php?tipo=resultados');
    const cuantos = async () => [await p.n('.resultados path.re-neto'), await p.n('.resultados .re-cifra')];
    igual([r.meses.length, r.meses.length], await cuantos());
    contiene(await p.texto('[data-resultados-resumen]'), 'Este mes, hasta hoy', 'cobrado', 'gastado');
    await p.sana('ingresos por meses');
    await p.pulsa('[data-resultados-vista="semanas"]');
    igual([r.semanas.length, r.semanas.length], await cuantos());
    const antes = await p.texto('.resultados');
    contiene(antes, 'Esta semana, hasta hoy', 'Semana del');
    await p.ev(`(() => { const s = document.querySelector('.resultados svg'), b = s.getBoundingClientRect(); s.dispatchEvent(new PointerEvent('pointermove', { clientX: b.left + 60, clientY: b.top + 60, bubbles: true })); })()`);
    contiene(await p.texto('.resultados .g-tip'), 'Cobrado', 'Gastado');
    await p.sana('ingresos por semanas');
    await p.repinta(() => p.pulsa('.filtro-informes [data-preset="todo"]'));
    igual(antes, await p.texto('.resultados'));
    await p.pulsa('[data-resultados-vista="meses"]');
  });
  await t('F02-S22 El semáforo del mes sale desde el día 5', async () => {
    const sale = (dia) => p.ev(`(async () => {
      const x = { desde: '2026-12-01', hasta: '2026-12-${dia}', ingresos_cent: 900, coste_cent: 500, resultado_cent: 400, color: 'ambar', antes: null };
      const c = document.createElement('div'); c.innerHTML = (await import('./js/comun/salud.js')).htmlSalud({ mes: x, dias30: x });
      return [[...c.querySelectorAll('.salud-luz .etq')].map((e) => e.textContent).join(), c.textContent.includes('a partir del día 5'), c.textContent.includes('Quedáis a la par')]; })()`);
    igual(['Últimos 30 días', true, true], await sale('04'));
    igual(['Este mes,Últimos 30 días', false, true], await sale('05'));
  });
  await t('F02-S21 El margen por huevo, junto al de la docena', async () => {
    const [a, b] = await p.ev(`[...document.querySelectorAll('.filtro-informes input[type="date"]')].map((i) => i.value)`);
    const x = await p.api('GET', `informes.php?tipo=balance&desde=${a}&hasta=${b}`);
    const sin = await p.ev(`!!document.querySelector('[data-coste-sin-amort]')?.checked`);
    const m = (x.ingresos_propios_cent - x.coste_cent + (sin ? x.amortizacion_cent : 0)) / x.puestos;
    contiene(await p.texto('.margen-huevo'), 'Margen neto por huevo', `${m < 0 ? '− ' : ''}${Math.abs(Math.round(m * 10) / 10).toLocaleString('es-ES')} cént.`);
    await p.repinta(() => p.pulsa('.filtro-informes [data-preset="mes"]'));
  });
  await t('F02-S17 El equilibrio se explica en dos bloques', async () => {
    await p.ir('dinero');
    const b = await p.textos('.acum-bloque');
    igual(2, b.length);
    contiene(b[0], 'Con las ventas reales', 'Hasta hoy faltan');
    contiene(b[1], 'Si se vendieran todos los huevos', 'Hasta hoy faltarían');
    if (new Date().getMonth() || new Date().getDate() > 8) for (const x of b) contiene(x, 'Al ritmo de los últimos', 'no se alcanza');   // con menos de 7 días de año no hay ritmo
  });
  await t('F02-S26 El acumulado empieza con los últimos 365 días', async () => {
    await p.arranca('dinero');
    const nav = () => p.ev(`[document.querySelector('.acumulado .nav-anio b').textContent, ...[...document.querySelectorAll('.acumulado .nav-anio button')].map((b) => b.disabled)]`);
    const ve = async (flecha, titulo) => {
      await p.pulsa(`.acumulado [aria-label="${flecha}"]`);
      await p.espera(`document.querySelector('.acumulado .nav-anio b').textContent === '${titulo}'`, titulo);
    };
    const y = new Date().getFullYear();
    igual(['Últimos 365 días', false, true], await nav());
    await p.sana('acumulado-365');
    await ve('Periodo anterior', y);
    igual(false, (await nav())[2]);
    await p.sana('acumulado-anio');
    await ve('Periodo siguiente', 'Últimos 365 días');
  });
  await t('F11-S3 Abrir la gráfica de cada factor', async () => {
    await p.irTodo('puestas');
    await p.espera(`document.querySelector('[data-factor]')`, 'los factores');
    const dias = Number((await p.texto('[data-clima]')).match(/(\d+) días/)[1]);
    await p.pulsa('[data-clima-tramo]:not([hidden]) [data-factor]');
    await p.espera(`document.querySelector('dialog.dispersion .d-punto')`);
    igual([dias, 1], [await p.n('dialog.dispersion circle.d-punto'), await p.n('dialog.dispersion line.d-recta')]);
    contiene(await p.texto('dialog.dispersion'), 'R de Pearson', 'R²');
    await p.sana('dispersión');
  });
  await t('F11-S11 La lluvia en el calendario', async () => {
    const dia = async (d) => {
      await p.ir('inicio');
      await p.ir('calendario');
      if (!await p.hay(`[data-t="${d}"]`)) await p.repinta(() => p.pulsa('.cal-nav [data-dir="-1"]'));
      await p.espera(`document.querySelector('[data-t="${d}"]').dataset.tiempo`, 'el tiempo');
      return p.ev(`document.querySelector('[data-t="${d}"]').dataset.tiempo`);
    };
    contiene(await dia(D(-1)), '🌧️ 12,4 mm');
    igual(false, (await dia(D(-2))).includes('🌧️'));
  });
  await t('F11-S13 El origen de las temperaturas en el calendario', async () => {
    for (const [n, origen] of [[-1, '🐔 Sensor del gallinero'], [-2, '🐔📡 Sensor del gallinero 20 h, estación exterior 4 h'], [-3, '📡 Estación exterior'], [-4, '📡 Estación del gallinero']]) {
      const celda = `[data-t="${D(n)}"]`;
      await p.ir('inicio');
      await p.ir('calendario');
      if (!await p.hay(celda)) await p.repinta(() => p.pulsa('.cal-nav [data-dir="-1"]'));
      await p.espera(`document.querySelector('${celda}').dataset.tiempo`, 'el tiempo');
      igual(origen, (await p.ev(`document.querySelector('${celda}').dataset.tiempo`)).split('\n').at(-1));
      await p.pulsa(celda);
      await p.espera(`document.querySelector('dialog[open] .tiempo-dia')`, 'la ficha del día');
      igual(`· ${origen}`, await p.texto('dialog[open] .tiempo-dia .suave'));
      if (n === -2) await p.sana('origen del tiempo');
      await p.ev(`document.querySelector('dialog[open]').close()`);
    }
  });
  const cifra = (etq) => p.ev(`(() => { const c = [...document.querySelectorAll('.cifra')].find((x) => x.querySelector('.etq').textContent.trim().startsWith('${etq}')); return ['.val', '.det'].map((s) => c.querySelector(s).innerText.replace(/\\s+/g, ' ').trim()); })()`);
  await t('F21-S2 Los totales de Inicio', async () => {
    const r = await p.api('GET', 'informes.php?tipo=resumen');
    await p.ir('inicio');
    const [val, det] = await cifra('Stock');
    const doc = (h) => `${Math.floor(h / 12)}${h % 12 === 6 ? '½' : ''} doc.${h % 12 && h % 12 !== 6 ? ` + ${h % 12}` : ''}`;
    igual(true, r.stock > 24 && r.reservados.huevos === 12);
    igual(doc(r.stock), val.replace(' 🥚', ''));
    contiene(det, `${r.stock} huevos`, `1 doc. para encargos · ${doc(r.stock - 12)} libres`);
    // El total más largo de cada tamaño, en una línea y sin ensanchar su tarjeta (la de «Hoy» mide lo mismo).
    for (const [h, ancho] of [[99 * 12 + 11, 360], [113 * 12 + 11, 360], [99 * 12 + 11, 400], [113 * 12 + 11, 400], [99 * 12 + 11, 1100], [113 * 12 + 11, 1100]]) {
      await p.ancho(ancho);
      const [cabe, hay, hoy, tarjeta] = await p.ev(`(async () => {
        const { claseDocenas, htmlDocenas } = await import('./js/nucleo/util.js');
        const v = document.querySelector('.cifra .val-doc'), g = document.createRange();
        v.className = claseDocenas(${h}); v.innerHTML = htmlDocenas(${h}); g.selectNodeContents(v);
        return [v.getBoundingClientRect(), g.getBoundingClientRect(), document.querySelector('.cifra').getBoundingClientRect(), v.closest('.cifra').getBoundingClientRect()].map((r) => Math.round(r.width)); })()`);
      if (hay > cabe || Math.abs(hoy - tarjeta) > 1) throw new Error(`${h} huevos a ${ancho} px: el total mide ${hay} y caben ${cabe}; tarjetas de ${hoy} y ${tarjeta}`);
    }
    await p.ancho(400);
    await p.pulsa('[data-accion="ver-stock"]');
    await p.espera(`document.querySelector('dialog.stock-graf[open]')`);
    contiene(await p.texto('dialog.stock-graf h2'), doc(r.stock));
    await p.sana('stock');
    await p.ev(`document.querySelector('dialog.stock-graf').close()`);
  });
  await t('F21-S3 Hoy y el mejor día', async () => {
    await p.ir('inicio');
    igual([true, 'huevos'], ((c) => [/^\d+$/.test(c[0]), c[1]])(await cifra('Hoy')));
    await p.irTodo('puestas');
    for (const e of ['Media diaria', 'Media semanal', 'Mejor día']) igual(false, (await cifra(e))[0].includes('doc.'));
    contiene((await cifra('Total'))[0], 'doc.');
  });
  await t('F22-S1 Vendidos propios y recibidos', async () => {
    await p.ir('ventas');
    const [desde, hastaF] = await p.ev(`['desde', 'hasta'].map((n) => document.querySelector('.' + 'tarjeta input[name="' + n + '"]').value)`);
    const b = await p.api('GET', `informes.php?tipo=balance&desde=${desde}&hasta=${hastaF}`);
    for (const [o, etq] of [['propios', '🥚 Propios vendidos'], ['recibidos', '🔵 Recibidos vendidos']]) {
      const v = b.salidas_origen.vendidos[o], salidos = ['vendidos', 'regalados', 'autoconsumo', 'descartados'].reduce((a, k) => a + b.salidas_origen[k][o], 0);
      const total = b.stock_ini_origen[o] + (o === 'propios' ? b.puestos : b.recibidos);
      const [val, det] = await cifra(etq);
      igual(`${Math.round(v * 100 / total)} %`, val);
      contiene(det, salidos ? `${Math.round(v * 100 / salidos)} % de los que han salido` : 'no ha salido ninguno');
    }
    const titulos = await p.textos('#vista section h2');
    const [d, e] = ['Destino de los huevos', 'Evolución'].map((x) => titulos.findIndex((y) => y.includes(x)));
    igual(true, d >= 0 && d < e);
    await p.sana('vendidos');
  });
  const flujo = () => p.ev(`[0, 1, 2].map((c) => [...document.querySelectorAll('.flujo .f-num[data-col="' + c + '"]')].map((e) => Number(e.dataset.n)))`);
  await t('F22-S3 El flujo de los huevos', async () => {
    await p.ir('ventas');
    await p.repinta(() => p.pulsa('[data-preset="todo"]'));
    const suma = (l) => l.reduce((a, n) => a + n, 0), [ent, ori, des] = await flujo();
    igual([suma(ent), suma(ent)], [suma(ori), suma(des)]);
    igual(2, ori.length);
    contiene(await p.ev(`[...document.querySelectorAll('.flujo .f-txt')].map((e) => e.textContent).join()`), 'Puestos', 'Recibidos', 'Propios', 'Vendidos', 'Regalados', 'Autoconsumo', 'Siguen en casa');
    igual(true, await p.n('.destino .destino-barra') >= 1);   // las barras siguen
    await p.ev(`document.querySelector('.flujo .f-vendidos').dispatchEvent(new PointerEvent('pointermove', { clientX: 200, clientY: 300, bubbles: true }))`);
    contiene(await p.texto('.flujo .g-tip'), 'Propios → Vendidos', 'huevos', '% de los propios');
    await p.sana('flujo');
    await p.repinta(() => p.pulsa('[data-preset="mes"]'));
  });
  await t('F22-S2 Un periodo sin huevos recibidos', async () => {
    await p.ir('ventas');
    const pon = (a, b) => p.repinta(() => p.ev(`(() => { const f = document.querySelector('[data-filtro]'); f.desde.value = '${a}'; f.hasta.value = '${b}'; f.requestSubmit(); })()`));
    await pon(D(-40), D(-10));
    igual(1, await p.n('.destino .cifra'));
    contiene(await p.texto('.destino .cifra'), '%');
  });
  await t('F22-S4 El flujo sin huevos recibidos', async () => {
    const [ent, ori, des] = await flujo();   // el mismo periodo
    igual([2, 1, 0], [ent.length, ori.length, await p.n('.flujo .f-rec, .flujo .f-n-recibidos')]);
    igual(ent[0] + ent[1], des.reduce((a, n) => a + n, 0));
    await p.repinta(() => p.pulsa('[data-preset="mes"]'));
  });
  await t('F13-S6 La app recuerda el interruptor', async () => {
    await p.ir('almacen');
    igual(false, await p.ev(`document.querySelector('[data-gasto-con-amort]').checked`));
    await p.repinta(() => p.pulsa('[data-gasto-con-amort]'));
    await p.arranca('almacen');
    igual(true, await p.ev(`document.querySelector('[data-gasto-con-amort]').checked`));
    contiene(await p.texto('.gasto-diario'), 'Inmovilizado');
  });
  await t('F13-S7 Gastos por categoría en Compras', async () => {
    await p.ir('compras');
    await p.repinta(() => p.ev(`(() => { const f = document.querySelector('[data-filtro]'); f.desde.value = '${D(-60)}'; f.hasta.value = '${D(0)}'; f.requestSubmit(); })()`));
    const tarjeta = await p.ev(`[...document.querySelectorAll('#vista section')].find((s) => s.innerText.includes('Gastos por categoría')).innerText.replace(/\\s+/g, ' ')`);
    contiene(tarjeta, 'Pienso 2 41,00', 'Medicamentos 1 9,00');
    for (const h of ['dinero', 'huevos', 'gallinas']) { await p.ir(h); igual(false, (await p.textos(TITULOS)).includes('Gastos por categoría')); }
  });
  await t('F15-S2 La tarjeta Encargos solo tiene los pendientes', async () => {
    await p.ir('ventas');
    igual(1, await p.n('.encargos .fila'));
    contiene(await p.texto('.encargos'), 'Sin prisa');
    await p.pulsa('[data-accion="todos-pedidos"]');
    await p.espera(`document.querySelector('dialog[open] .fila')`);
    igual(2, await p.n('dialog[open] .fila'));
    await p.sana('encargos');
  });

  const enlace = '[data-enlace]';
  await t('F14-S14 Abrir el enlace desde el listado de Salidas', async () => {
    await p.irTodo('ventas');
    for (const k of ['regalo', 'autoconsumo']) await p.repinta(() => p.pulsa(`[data-tipo-salida="${k}"]`));
    const boton = (id) => `li[data-id="${id}"] [data-accion="enlace-huevera"]`;
    igual([true, true, true, false], [await p.hay(boton(ID.hoy)), await p.hay(boton(ID.regalo)), await p.hay(`li[data-id="${ID.casa}"]`), await p.hay(boton(ID.casa))]);
    await p.pulsa(boton(ID.hoy));
    await p.espera(`document.querySelector('${enlace} button')`);
    igual([1, false], [await p.n('dialog[open]'), await p.hay('dialog[open] form')]);
  });
  await t('F14-S16 Los días que tenían al entregarlos', async () => {
    const { entrega, lotes } = await p.api('GET', `enlaces.php?venta_id=${ID.hace3}&huevera=1`);
    igual(D(-3), entrega);
    await p.irTodo('ventas');
    await p.pulsa(`li[data-id="${ID.hace3}"] [data-accion="enlace-huevera"]`);
    await p.espera(`document.querySelector('${enlace} [data-e="entregada"]')`);
    await p.pulsa(`${enlace} [data-e="entregada"]`);
    await p.espera(`document.querySelector('.hv-caja')`);
    const esperados = lotes.flatMap(([f, n]) => Array(n).fill(String(Math.round((Date.parse(entrega) - Date.parse(f)) / 864e5))));
    igual(esperados.toSorted(), (await p.textos('.hv-huevo')).toSorted());
    await p.sana('entregada');
  });
  await t('F14-S13 El QR de una venta', async () => {
    await p.ir('ventas');
    await p.pulsa(`li[data-id="${ID.hoy}"] [data-accion="enlace-huevera"]`);
    await p.espera(`document.querySelector('${enlace} [data-e="crear"]')`);
    await p.pulsa(`${enlace} [data-e="crear"]`);
    await p.espera(`document.querySelector('.enlace-qr svg')`);
    const url = await p.ev(`document.querySelector('.enlace-url').value`);
    igual(true, url.startsWith(`${BASE}huevera.html?c=`));
    igual(true, await p.ev(`import('./js/comun/etiqueta.js').then((m) => { const d = document.createElement('div'); d.innerHTML = m.svgQr(${JSON.stringify(url)}); return d.innerHTML === document.querySelector('.enlace-qr').innerHTML; })`));
    igual(true, await p.hay(`${enlace} [data-e="qr"]`));
    contiene(await p.texto(enlace), 'escribe en cada huevera su número');   // F14-S26
    await p.sana('enlace');
  });
  await t('F14-S25 Imprimir la etiqueta de una venta', async () => {
    await p.ir('ventas');
    await p.pulsa(`li[data-id="${ID.hoy}"] [data-accion="enlace-huevera"]`);
    await p.espera(`document.querySelector('${enlace} [data-e="etiqueta"]')`);
    await p.ev(`(() => { window.escrito = []; const f = CanvasRenderingContext2D.prototype.fillText; CanvasRenderingContext2D.prototype.fillText = function (t, ...r) { window.escrito.push(t); return f.call(this, t, ...r); }; })()`);
    await p.pulsa(`${enlace} [data-e="etiqueta"]`);
    await p.espera(`document.querySelector('img.etiqueta')?.naturalWidth === 840`, 'la etiqueta');
    contiene((await p.ev('window.escrito')).join(' | '), '¡Gracias, Carmen!', '18 huevos', 'Entregados el', 'Funciona hasta el');
    igual('2', await p.ev(`document.querySelector('[name="copias"]').value`));
    await p.sana('etiqueta');
    await p.ev(`document.querySelector('[name="copias"]').value = 3; window.impreso = null`);
    await p.pulsa('[data-t="imprimir"]');
    await p.espera('window.impreso');
    igual([3, true], [await p.ev('window.impreso.imagenes'), await p.hay('[data-t="png"]')]);
  });
  await t('F14-S23 Confirmar antes de anular', async () => {
    await p.ir('ajustes');
    await p.repinta(() => p.pulsa('[data-ventana="ventas"]'));
    igual(['Elige un comprador', 'Todos los compradores (1)', 'Carmen Pérez (1)'], await p.textos('[data-form="enlaces-anular"] option'));
    await p.ev(`(() => { const f = document.querySelector('[data-form="enlaces-anular"]'); f.comprador.value = '${ID.carmen}'; f.requestSubmit(); })()`);
    await p.espera('window.pregunta');
    contiene(await p.ev('window.pregunta'), 'Carmen Pérez');
    igual(1, (await p.api('GET', 'enlaces.php?resumen=1')).compradores.length);
    await p.sana('ajustes de ventas');
    await p.pulsa('[data-accion="ajustes-cerrar"]');
  });
  await t('F01-S10 La gráfica, desde la ventana de Stock', async () => {
    await p.ir('inicio');
    await p.pulsa('[data-accion="ver-stock"]');
    await p.espera(`document.querySelector('[data-s="evolucion"]')`, 'la ventana de Stock');
    await p.sana('ventana de stock');
    await p.repinta(() => p.pulsa('[data-s="evolucion"]'));
    igual(['#ventas', false], [await p.ev('location.hash'), await p.hay('dialog[open]')]);
    await p.espera(`(() => { const r = document.querySelector('#stock-diario .grafico').getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight; })()`, 'la gráfica, a la vista');
    const s = await p.api('GET', 'informes.php?tipo=stock');
    const linea = await p.texto('#stock-diario p');
    contiene(linea, `Hoy ${s.stock} ·`, 'máximo', 'mínimo', 'media');
    igual('Propios Recibidos', (await p.texto('#stock-diario .g-leyenda')).replace(/\s+/g, ' '));
    igual([1, 1], [await p.n('#stock-diario .g-bar'), await p.n('#stock-diario .g-bar2')]);
    // El último día, al tocarlo.
    await p.ev(`(() => { const g = document.querySelector('#stock-diario .grafico svg'), r = g.getBoundingClientRect(); g.dispatchEvent(new PointerEvent('pointerdown', { clientX: r.right - 12, clientY: r.top + 60, bubbles: true })); })()`);
    contiene(await p.texto('#stock-diario .g-tip'), `Propios: ${s.por_origen.propios} huevos`, `Recibidos: ${s.por_origen.recibidos} huevos`, `Total: ${s.stock} huevos`);
    await p.sana('salidas con el stock diario');
    await p.repinta(() => p.pulsa('[data-preset="anio"]'));
    await p.sana('stock diario de todo el año');
  });
  await t('F01-S11 Las hueveras del stock, numeradas', async () => {
    await p.ir('inicio');
    await p.pulsa('[data-accion="ver-stock"]');
    await p.espera(`document.querySelector('.stock-graf[open] .huevera')`, 'la ventana de Stock');
    const nums = await p.textos('.stock-graf .num-caja');
    igual(await p.n('.stock-graf .huevera, .stock-graf .carton'), nums.length);
    igual(nums.map((_, i) => String(i + 1)), nums);
    igual([true, true, true], [await p.hay('.propios .huevera .num-caja'), await p.hay('.propios .carton .num-caja'), await p.hay('.recibidos .num-caja')]);
    contiene(await p.texto('.stock-graf .sg-cab'), `${nums.length} hueveras`);
    await p.ev(`document.querySelector('.stock-graf .recibidos').scrollIntoView({ block: 'end' })`);
    await p.sana('hueveras numeradas');
    await p.cierra();
    // Una sola, con una respuesta fija.
    await p.ev(`(async () => { const de = window.fetch;
      window.fetch = async (...a) => { const x = await de(...a); if (!String(a[0]).includes('tipo=stock')) return x;
        const j = { ...await x.json(), stock: 10, por_origen: { propios: 10, recibidos: 0 }, lotes: [{ fecha: '${D(-1)}', huevos: 10, origen: 'propios' }] };
        return new Response(JSON.stringify(j), { status: 200, headers: { 'Content-Type': 'application/json' } }); };
      try { await (await import('./js/comun/stock.js')).abrirStock(); } finally { window.fetch = de; } })()`);
    igual([1, 0], [await p.n('.stock-graf[open] .carton'), await p.n('.stock-graf[open] .num-caja')]);
    contiene(await p.texto('.stock-graf[open] .sg-cab'), '1 huevera');
  });
  await t('F01-S13 El aviso abre la salida con los huevos más antiguos', async () => {
    await p.inicioCon([{ grado: 'proximos', huevos: 6, limite: D(3), origen: 'recibidos' }]);
    contiene(await p.texto('.aviso-stock'), '6 huevos a punto de pasar a «consumir pronto»');
    igual(['Ver stock', '+ Salida'], await p.textos('.aviso-stock .btn'));
    await p.sana('aviso de stock');
    await p.pulsa('.aviso-stock [data-accion="nueva-venta"]');
    await p.espera(`document.querySelector('dialog[open] [name="antiguedad"]')`, 'la venta');
    igual(['antiguos', 'recibidos'], await p.ev(`['antiguedad', 'origen'].map((n) => document.querySelector('dialog[open] [name="' + n + '"]').value)`));
    await p.cierra();
    await p.inicioCon([]);
    igual(false, await p.hay('.aviso-stock'));
  });
  await t('F01-S14 Huevos fuera de fecha preferente', async () => {
    await p.inicioCon([{ grado: 'pasados', huevos: 3, limite: D(-2), origen: 'propios' }, { grado: 'pronto', huevos: 4, limite: D(5), origen: 'propios' }]);
    igual([2, true], [await p.n('.aviso-stock p'), await p.hay('.aviso-stock.pasados')]);
    igual(['Ver stock'], await p.textos('.aviso-stock .btn'));
    await p.sana('aviso de stock fuera de fecha');
    await p.pulsa('.aviso-stock [data-accion="ver-stock"]');
    await p.espera(`document.querySelector('.stock-graf[open]')`, 'la ventana de Stock');
    await p.cierra();
  });
  await t('F24-S1 Comprobar la ubicación en Ajustes', async () => {
    const mapa = '[data-mapa-enlace]', en = (q) => `https://www.google.com/maps/search/?api=1&query=${q}`;
    const pon = (campo, v) => p.ev(`(() => { const i = document.querySelector('[data-form="ubicacion"]')[${JSON.stringify(campo)}]; i.value = '${v}'; i.dispatchEvent(new Event('input', { bubbles: true })); })()`);
    const enlace = () => p.ev(`(() => { const a = document.querySelector('${mapa}'); return a.offsetParent ? a.getAttribute('href') : null; })()`);
    await p.ir('ajustes');
    await p.repinta(() => p.pulsa('[data-ventana="gallinero"]'));
    igual([en('40.4168,-3.7038'), '_blank'], [await enlace(), await p.ev(`document.querySelector('${mapa}').target`)]);
    await p.ev(`document.querySelector('${mapa}').scrollIntoView({ block: 'center' })`);
    await p.sana('ajustes del gallinero');
    await pon('lat', '41,5');
    igual(en('41.5,-3.7038'), await enlace());
    for (const v of ['', '95', 'norte']) { await pon('lat', v); igual(null, await enlace(), `latitud «${v}»`); }
    await p.pulsa('[data-accion="ajustes-cerrar"]');
  });
  await t('F17-S6 Venta y encargo ya rellenados', async () => {
    await p.ir('ventas');
    await p.pulsa(`[data-accion="ficha-comprador"][data-id="${ID.carmen}"]`);
    await p.espera(`document.querySelector('[data-ficha] .cifras')`);
    contiene((await p.texto('[data-ficha]')).toLowerCase(), 'suele llevarse 12 huevos', 'enlaces en vigor');
    igual(3, await p.n('[data-ficha] li[data-accion="editar-venta"]'));
    await p.sana('ficha');
    await p.ancho(1100);
    await p.sana('ficha ancha');
    await p.ancho(400);
    const relleno = () => p.ev(`(() => { const f = [...document.querySelectorAll('dialog[open] form')].at(-1); return [Number(f.comprador.value), f.cant_n.value * f.cant_u.value]; })()`);
    const cancela = () => p.pulsa('dialog[open] [data-d="cancelar"]');
    await p.pulsa('[data-f="venta"]');
    await p.espera(`document.querySelector('dialog[open] form')`);
    igual([ID.carmen, 12], await relleno());
    await cancela();
    await p.espera(`!document.querySelector('dialog[open] form')`);
    await p.pulsa('[data-f="encargo"]');
    await p.espera(`document.querySelector('dialog[open] form')`);
    igual([ID.carmen, 12], await relleno());
    await p.ev(`document.querySelector('dialog[open] form').requestSubmit()`);
    await p.espera(`document.querySelector('[data-ficha] [data-f="entregar"]')`, 'el encargo nuevo en la ficha');
  });

  // Los enlaces de tres ventas, vistos por quien los recibe, sin usuario.
  const codigo = {};
  for (const k of ['hace3', 'ayer', 'hoy']) codigo[k] = (await p.api('POST', 'enlaces.php', { venta_id: ID[k] })).codigo;
  const lotes = (await p.api('GET', `enlaces.php?venta_id=${ID.hace3}&huevera=1`)).lotes;
  await publica(codigo, lotes);
}

// ---------------------------------------------------------------- La página del enlace, sin usuario

async function publica(codigo, lotes) {
  const p = await pagina(null);
  const t = (nombre, f) => prueba(nombre, f, p);
  const abre = async (k) => { await p.abre(`huevera.html?c=${codigo[k]}`); await p.espera(`document.querySelector('.hv-caja')`, 'la huevera'); };
  const edades = lotes.flatMap(([f, n]) => Array(n).fill(Math.round((Date.parse(D(0)) - Date.parse(f)) / 864e5)));
  await t('F14-S10 Una docena en la huevera', async () => {
    await abre('hace3');
    // Por posición en la pantalla: de izquierda a derecha y, en cada columna, de arriba abajo.
    const orden = await p.ev(`[...document.querySelectorAll('.hv-huevo')].map((e) => { const r = e.getBoundingClientRect(); return [Math.round(r.left), Math.round(r.top), Number(e.innerText)]; }).sort((a, b) => a[0] - b[0] || a[1] - b[1]).map((x) => x[2])`);
    igual(edades, orden);
    igual(true, edades[0] > edades.at(-1));
    await p.sana('enlace público');
  });
  await t('F14-S26 Una venta de 18 huevos', async () => {
    igual(0, await p.n('.num-caja'));   // la de 12, ya abierta
    await abre('hoy');
    igual([['1', '2'], ['1 Huevera 1 de 2', '2 Huevera 2 de 2']], [await p.textos('.num-caja'), await p.textos('.hv-num')]);
    const dias = await p.ev(`[...document.querySelectorAll('.hv-caja')].map((c) => [...c.querySelectorAll('.hv-huevo')].map((h) => Number(h.innerText)))`);
    igual([12, 6, true], [dias[0].length, dias[1].length, Math.min(...dias[0]) >= Math.max(...dias[1])]);
    await p.sana('enlace con dos hueveras');
    await abre('hace3');
  });
  await t('F14-S11 Frescura de cada huevo', async () => {
    const grado = (d) => (d <= 2 ? 'Extrafrescos (recién puestos)' : d <= 9 ? 'Extrafrescos' : d <= 21 ? 'Frescos estándar' : d <= 28 ? 'Consumir pronto' : 'Fuera de fecha preferente');
    const etiquetas = await p.ev(`[...document.querySelectorAll('.hv-caja li[aria-label]')].map((e) => e.getAttribute('aria-label').split(': ')[1])`);
    igual(edades.map((d) => grado(d).toLowerCase()).toSorted(), etiquetas.map((x) => x.toLowerCase()).toSorted());
    igual(edades.map(String).toSorted(), (await p.textos('.hv-caja li[aria-label]')).toSorted(), 'solo los días');
    // La etiqueta y su frase, en la misma línea.
    igual(true, await p.ev(`[...document.querySelectorAll('.hv-resumen li')].every((l) => { const [a, b] = [...l.children].map((e) => e.getBoundingClientRect()); return a.right <= b.left && a.top < b.bottom && b.top < a.bottom; })`));
  });
  await t('F14-S18 Qué significa cada etiqueta', async () => {
    igual(['0-2', '3-9', '10-21', '22-28', 'más de 28'], await p.textos('.hv-leyenda td:nth-child(2)'));
    await p.ev(`document.querySelector('.hv-norma').open = true`);
    contiene(await p.texto('.hv-norma'), '9 días', '21 días', '28 días', '2023/2465');
  });
  await t('F14-S24 Cuándo se entregaron', async () => {
    for (const [k, x] of [['hace3', '(hace 3 días)'], ['ayer', '(ayer)'], ['hoy', '(hoy)']]) { await abre(k); contiene(await p.texto('main'), 'Entregados el', x); }
  });
}

// ---------------------------------------------------------------- Leo, sin permisos de administrador

async function leo() {
  const p = await pagina('Leo');
  const t = (nombre, f) => prueba(nombre, f, p);
  for (const h of ['inicio', 'calendario', 'puestas', 'resumenes', 'apuestas', 'arcade', 'ranking', 'ajustes']) await t(`Pantalla ${h} (sin ser administrador): sin errores y sin salirse a lo ancho`, async () => { await p.ir(h); await pausa(60); await p.sana(h); });
  await t('F16-S3 Quien no es administrador', async () => {
    await p.ir('inicio');
    await p.ir('diario');
    igual([['Mes', 'Semana', '📌 Notas'], false, true], [await p.textos('[data-accion="cal-modo"]'), await p.hay('.libreta'), await p.hay('.cal.mes')]);
    await p.ir('notas');
    contiene(await p.texto('main'), 'Mezcla de pienso');
    igual(false, await p.hay('[data-accion="nuevo-apunte"], [data-accion="editar-apunte"]'));
    await p.ir('almacen');
    igual(['#inicio', false], [await p.ev('location.hash'), await p.hay('.pestanas')]);
    for (const h of ['informes', 'dinero', 'gallinas']) {   // de Informes, solo los resúmenes
      await p.ir(h);
      igual([false, false, true], [await p.hay('.pestanas'), /€|Dinero|del diario|más compró/.test(await p.texto('#vista')), await p.hay('.anio-resumen')]);
    }
    contiene((await p.textos('.menu a:not([hidden]) span:last-child')).join(), 'Informes');
  });
  await t('F01-S13 El aviso de Leo, para casa', async () => {
    await p.inicioCon([{ grado: 'pronto', huevos: 6, limite: D(3), origen: 'recibidos' }]);
    igual(['Ver stock', '🍳 Para casa'], await p.textos('.aviso-stock .btn'));
    await p.sana('aviso de stock');
    await p.pulsa('.aviso-stock [data-accion="para-casa"]');
    await p.espera(`document.querySelector('dialog[open] [name="antiguedad"]')`, 'para casa');
    igual(['antiguos', 'recibidos'], await p.ev(`['antiguedad', 'origen'].map((n) => document.querySelector('dialog[open] [name="' + n + '"]').value)`));
    await p.cierra();
  });
  await t('F24-S2 Ver el mapa desde el calendario', async () => {
    await p.ir('calendario');
    await p.repinta(() => p.pulsa('[data-accion="cal-modo"][data-modo="mes"]'));   // otra prueba lo deja en Notas
    igual(['🗺️ Ver el gallinero en el mapa'], await p.textos('#vista [data-mapa-enlace]'));
    contiene(await p.ev(`document.querySelector('#vista [data-mapa-enlace]').href`), 'query=40.4168,-3.7038');
  });
  await t('F16-S6 La temperatura y la luz, para toda la familia', async () => {
    await p.irTodo('puestas');
    await p.espera(`document.querySelector('[data-clima] [data-factor]')`, 'los factores');
    igual([1, 1, 1], [await p.n('.clima-max'), await p.n('.clima-media'), await p.n('.clima-min')]);
    contiene(await p.texto('.grafico-clima + .g-leyenda'), 'Máxima Media Mínima');
  });
}

try {
  if (CAPTURAS) mkdirSync(CAPTURAS, { recursive: true });
  await hasta(() => conecta(`${BASE}huevera.html`), 'el servidor de PHP');
  await hasta(() => conecta(`http://127.0.0.1:${cdp}/json/version`), 'Chromium', 20000);
  for (const r of await Promise.allSettled([anaPantallas('móvil', 400), anaPantallas('ordenador', 1100), ana(), leo()])) if (r.status === 'rejected') { mal++; console.log(`FALLA pantallas: ${r.reason.stack}`); }
} catch (e) { mal++; console.log(`FALLA pantallas: ${e.message}`); }
await cerrar();
if (existsSync(`${DIR}/errores`)) { mal++; console.log(`FALLA errores de PHP:\n${readFileSync(`${DIR}/errores`, 'utf8').slice(0, 1500)}`); }
console.log(`Pantallas: ${ok + mal} tests, ${mal} fallos\n`);
process.exit(mal ? 1 : 0);
