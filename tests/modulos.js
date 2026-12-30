// Tests de los módulos de la interfaz (app/js). Uso: node --expose-internals tests/modulos.js [carpeta app]
// php tests/ejecutar.php lo lanza también. Sin dependencias: lee el código con el analizador que trae Node.
// Un nombre sin importar no da error al cargar, solo al pulsar el botón que lo usa: por eso se comprueba aquí.
'use strict';
const fs = require('fs');
const path = require('path');
const acorn = require('internal/deps/acorn/acorn/dist/acorn');

const APP = path.resolve(process.argv[2] ?? path.join(__dirname, '..', 'app'));
const JS = path.join(APP, 'js');
// Lo que cada capa puede importar. A app.js no lo importa nadie: con su ?v=N se cargaría dos veces.
const CAPAS = { nucleo: ['nucleo'], comun: ['nucleo', 'comun'], pantallas: ['nucleo', 'comun'], 'app.js': ['nucleo', 'comun', 'pantallas'], 'huevera.js': ['nucleo', 'comun'] };
const PAGINAS = ['app.js', 'huevera.js'];   // lo que carga cada página HTML
const GLOBALES = new Set([...Object.getOwnPropertyNames(globalThis), 'window', 'document', 'location', 'history', 'navigator', 'screen',
  'localStorage', 'sessionStorage', 'matchMedia', 'innerWidth', 'innerHeight', 'confirm', 'alert', 'getComputedStyle', 'requestAnimationFrame', 'ResizeObserver', 'Image', 'arguments', 'undefined']);
// Son globales también en el navegador, pero casi siempre serían un import olvidado.
['name', 'event', 'status', 'origin', 'parent', 'top', 'global', 'process', 'require', 'module', 'Buffer'].forEach((n) => GLOBALES.delete(n));

const fallos = [];
const falla = (f, que) => fallos.push(`${f}: ${que}`);

/** Nombres que declara un patrón: a, {a, b: c}, [a], a = 1, ...a. */
function nombres(p) {
  if (!p) return [];
  if (p.type === 'Identifier') return [p.name];
  if (p.type === 'ObjectPattern') return p.properties.flatMap((q) => nombres(q.argument ?? q.value));
  if (p.type === 'ArrayPattern') return p.elements.flatMap(nombres);
  return nombres(p.left ?? p.argument);
}
const esFuncion = (n) => /Function/.test(n.type);
const hijos = (n) => Object.entries(n).filter(([k, v]) => v && typeof v === 'object' && !['regex', 'loc'].includes(k)
  && !(k === 'key' && !n.computed) && !(k === 'property' && !n.computed) && k !== 'label').flatMap(([, v]) => v).filter((v) => v?.type);
/** Lo que declara un bloque, sin entrar en las funciones ni en los bloques de dentro. */
const declara = (cuerpo) => cuerpo.flatMap((n) => {
  const d = n.declaration ?? n;
  if (d.type === 'VariableDeclaration') return d.declarations.flatMap((x) => nombres(x.id));
  return /^(Function|Class)Declaration$/.test(d.type) && d.id ? [d.id.name] : [];
});

/** Llama a usa(nombre, línea) con cada nombre que no está declarado en su ámbito. */
function libres(n, ambitos, usa) {
  if (n.type === 'Identifier') { if (!ambitos.some((a) => a.has(n.name))) usa(n.name, n.loc.start.line); return; }
  if (/^(Import|ExportAll)/.test(n.type)) return;
  const propio = new Set();
  if (esFuncion(n)) { if (n.id) propio.add(n.id.name); n.params.flatMap(nombres).forEach((x) => propio.add(x)); }
  if (n.type === 'BlockStatement' || n.type === 'Program') declara(n.body).forEach((x) => propio.add(x));
  if (n.type === 'SwitchStatement') declara(n.cases.flatMap((c) => c.consequent)).forEach((x) => propio.add(x));
  if (n.type === 'CatchClause') nombres(n.param).forEach((x) => propio.add(x));
  if (/^For/.test(n.type)) declara([n.init ?? n.left].filter(Boolean)).forEach((x) => propio.add(x));
  hijos(n).forEach((h) => libres(h, propio.size ? [...ambitos, propio] : ambitos, usa));
}

const ficheros = [...PAGINAS, ...['nucleo', 'comun', 'pantallas'].flatMap((d) => fs.readdirSync(path.join(JS, d)).filter((f) => f.endsWith('.js')).map((f) => `${d}/${f}`))];
const mods = new Map();
for (const f of ficheros) {
  try {
    const ast = acorn.parse(fs.readFileSync(path.join(JS, f), 'utf8'), { ecmaVersion: 'latest', sourceType: 'module', locations: true });
    const exporta = new Set(ast.body.filter((n) => n.type === 'ExportNamedDeclaration').flatMap((n) => (n.declaration ? declara([n]) : n.specifiers.map((s) => s.exported.name))));
    mods.set(f, { ast, exporta, importa: [] });
  } catch (e) { falla(f, e.message); }
}

const usados = new Set();
for (const [f, m] of mods) {
  const capa = CAPAS[f.split('/')[0]];
  const importados = new Set();
  for (const n of m.ast.body.filter((x) => x.type === 'ImportDeclaration')) {
    const g = path.posix.join(path.posix.dirname(f), n.source.value);
    if (!/^\.\.?\//.test(n.source.value) || !mods.has(g)) { falla(f, `importa ${n.source.value}, que no existe`); continue; }
    if (!capa.includes(g.split('/')[0])) falla(f, `no puede importar ${g} (capas)`);
    m.importa.push(g);
    for (const s of n.specifiers) {
      const nombre = s.imported?.name;
      if (!mods.get(g).exporta.has(nombre)) falla(f, `${g} no exporta ${nombre}`);
      usados.add(`${g} ${nombre}`);
      importados.add(s.local.name);
    }
  }
  const vistos = new Set();
  libres(m.ast, [], (nombre, linea) => {
    if (importados.has(nombre)) vistos.add(nombre);
    else if (!GLOBALES.has(nombre)) falla(f, `línea ${linea}: ${nombre} no está declarado ni importado`);
  });
  for (const i of importados) if (!vistos.has(i)) falla(f, `importa ${i} y no lo usa`);
}
for (const [f, m] of mods) for (const e of m.exporta) if (!usados.has(`${f} ${e}`)) falla(f, `exporta ${e} y nadie lo importa`);

// Ciclos.
const estado = new Map();
(function visitar(f, camino) {
  if (estado.get(f) === 'hecho') return;
  if (estado.get(f) === 'abierto') { falla(f, `ciclo: ${[...camino.slice(camino.indexOf(f)), f].join(' → ')}`); return; }
  estado.set(f, 'abierto');
  mods.get(f)?.importa.forEach((g) => visitar(g, [...camino, f]));
  estado.set(f, 'hecho');
})('app.js', []);
estado.set('huevera.js', 'hecho');   // solo importa módulos que ya usa la app
for (const f of mods.keys()) if (!estado.has(f)) falla(f, 'no se carga: nadie lo importa');

// Los ficheros que carga index.html y los que guarda el service worker, con la misma versión.
const html = fs.readFileSync(path.join(APP, 'index.html'), 'utf8');
const sw = fs.readFileSync(path.join(APP, 'sw.js'), 'utf8');
const modulos = [...mods.keys()].filter((f) => !PAGINAS.includes(f)).map((f) => `js/${f}`);
const compara = (donde, lista) => {
  modulos.filter((f) => !lista.includes(f)).forEach((f) => falla(donde, `falta ${f}`));
  lista.filter((f) => !modulos.includes(f)).forEach((f) => falla(donde, `sobra ${f}`));
};
compara('index.html', [...html.matchAll(/<link rel="modulepreload" href="([^"]+)">/g)].map((x) => x[1]));
compara('sw.js', [...sw.matchAll(/'(js\/(?:nucleo|comun|pantallas)\/[^']+)'/g)].map((x) => x[1]));
const publica = fs.readFileSync(path.join(APP, 'huevera.html'), 'utf8');
const versiones = new Set([...html.matchAll(/\?v=(\d+)/g), ...publica.matchAll(/\?v=(\d+)/g), ...sw.matchAll(/\?v=(\d+)|ponedero-v(\d+)/g)].map((x) => x[1] ?? x[2]));
if (versiones.size !== 1) falla('index.html, huevera.html y sw.js', `versiones distintas: ${[...versiones].join(', ')}`);
for (const [, f] of sw.matchAll(/^ {2}'([^'?]+)(?:\?v=\d+)?',$/gm)) if (!fs.existsSync(path.join(APP, f))) falla('sw.js', `no existe ${f}`);

// B9: el service worker no se queda con una respuesta que no es la pedida (la página anti-bots del hosting en vez de un JS).
(async () => {
  const vm = require('vm');
  const guardado = new Map();
  // Como la Cache API: guarda el cuerpo y cada match() da una respuesta nueva.
  const clave = (r) => (typeof r === 'string' ? r : r.url);
  const cache = {
    match: async (r) => { const g = guardado.get(clave(r)) ?? guardado.get(clave(r).replace(/\?.*/, '')); return g && new Response(g.cuerpo, { headers: g.cabeceras }); },
    put: async (r, resp) => { guardado.set(clave(r), { cuerpo: await resp.text(), cabeceras: Object.fromEntries(resp.headers) }); },
    addAll: async () => {},
  };
  const resp = (cuerpo, status, tipo) => new Response(cuerpo, { status, headers: { 'content-type': tipo } });
  const BASE = 'https://granja.test/app/';
  let red = null, oyentes = {};
  const ctx = {
    self: { location: new URL(BASE + 'sw.js'), registration: { scope: BASE }, addEventListener: (t, f) => { oyentes[t] = f; }, skipWaiting() {}, clients: { claim() {} } },
    caches: { open: async () => cache, keys: async () => [], delete: async () => true },
    fetch: async () => { if (red instanceof Error) throw red; return red; },
    URL, Response, Promise, console,
  };
  ctx.self.caches = ctx.caches;
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(path.join(APP, 'sw.js'), 'utf8'), ctx);
  const pide = async (url, mode = 'cors') => {
    let r;
    oyentes.fetch({ request: { url: BASE + url, method: 'GET', mode }, respondWith: (p) => { r = p; } });
    const x = await r;
    await new Promise((ok) => setTimeout(ok, 5));   // la copia en caché se guarda sin esperar
    return x;
  };
  const tipoDe = (x) => x && Object.defineProperty(x, 'type', { value: 'basic' });
  const ANTIBOTS = '<html><script src="/aes.js"></script><script>location.href="?i=1"</script></html>';   // como la anti-bots de InfinityFree
  const APPHTML = '<!DOCTYPE html><div id="arranque"></div>';
  const caso = async (nombre, prueba) => { try { if (!(await prueba())) falla('sw.js (B9)', nombre); } catch (e) { falla('sw.js (B9)', `${nombre}: ${e.message}`); } };

  red = tipoDe(resp('export const a = 1;', 200, 'text/javascript'));
  await caso('un módulo bueno se guarda', async () => (await (await pide('js/nucleo/util.js')).text()).includes('export') && guardado.has(BASE + 'js/nucleo/util.js'));
  red = tipoDe(resp(ANTIBOTS, 200, 'text/html'));
  await caso('la página anti-bots en vez de un módulo da la copia buena', async () => (await (await pide('js/nucleo/util.js')).text()).includes('export'));
  await caso('la página anti-bots no sustituye a la copia buena', async () => guardado.get(BASE + 'js/nucleo/util.js').cuerpo.includes('export'));
  red = tipoDe(resp('Too many requests', 429, 'text/html'));
  await caso('un 429 da la copia buena', async () => (await (await pide('js/nucleo/util.js')).text()).includes('export'));
  red = tipoDe(resp(APPHTML, 200, 'text/html'));
  await caso('la página de la app se guarda como index.html', async () => (await pide('', 'navigate')).ok && guardado.has('index.html'));
  red = tipoDe(resp(ANTIBOTS, 200, 'text/html'));
  await caso('la página anti-bots en una navegación llega al navegador, para que renueve la cookie', async () => (await (await pide('', 'navigate')).text()).includes('aes.js'));
  await caso('la página anti-bots no se guarda como index.html', async () => guardado.get('index.html').cuerpo.includes('arranque'));
  red = new Error('sin conexión');
  await caso('sin conexión, la copia buena', async () => (await (await pide('js/nucleo/util.js')).text()).includes('export'));

  fallos.forEach((x) => console.log(`FALLA ${x}`));
  console.log(`módulos: ${mods.size} ficheros, ${fallos.length} fallos\n`);
  process.exit(fallos.length ? 1 : 0);
})();
