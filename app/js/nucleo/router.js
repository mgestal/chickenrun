// Router por hash: pinta en #vista la pantalla de la dirección.
import { estado } from './estado.js';
import { dibujarGraficos, GRAF } from './graficas.js';
import { $, $$, aviso, esc } from './util.js';

let renderId = 0;
const rutas = { vistas: {}, atajos: {}, pestanas: {} };   // pestanas: {hash: [pantalla, función que la deja elegida]}

/** Las pantallas y los accesos directos los pone app.js al arrancar: así el router no depende de ninguna pantalla. */
export const configurarRutas = (r) => { Object.assign(rutas, r); };

/** Pinta la pantalla de la dirección (#inicio, #ventas…). La llaman los diálogos después de guardar. */
export async function refrescar() {
  let nombre = (location.hash.slice(1) || 'inicio').split('?')[0];
  if (rutas.pestanas[nombre]) {   // #almacen abre Gastos por su pestaña Almacén; #ranking, Juegos por Ranking…
    const [vista, elegir] = rutas.pestanas[nombre];
    elegir();
    nombre = vista;
    history.replaceState(null, '', `#${vista}`);
  }
  // Accesos directos del icono («Apuntar huevos», «Añadir autoconsumo»): Inicio con su ventana abierta.
  if (rutas.atajos[nombre]) {
    const abrir = rutas.atajos[nombre];
    nombre = 'inicio';
    history.replaceState(null, '', '#inicio');
    abrir().catch((e) => { if (e.status !== 401) aviso(e.message, true); });
  }
  if (rutas.vistas[nombre]?.admin && !estado.admin) {           // solo administradores
    nombre = 'inicio';
    history.replaceState(null, '', '#inicio');
  }
  const v = rutas.vistas[nombre] ?? rutas.vistas.inicio;
  const id = ++renderId;
  const el = $('#vista');
  $('#titulo-vista').textContent = v.titulo;
  document.title = `${v.titulo} · Chicken Run`;
  $$('.menu a').forEach((a) => a.classList.toggle('activo', a.dataset.vista === (rutas.vistas[nombre] ? nombre : 'inicio')));
  if (!el.children.length || el.dataset.vista !== nombre) el.innerHTML = '<p class="cargando">Cargando…</p>';
  const tmp = document.createElement('div');
  GRAF.clear();
  try {
    await v.render(tmp);
    if (id !== renderId) return;           // otra navegación más reciente
    const scroll = el.dataset.vista === nombre ? window.scrollY : 0;
    const scrollVentana = $('[data-ventana-ajustes] .ventana-cuerpo', el)?.scrollTop ?? 0;
    el.replaceChildren(...tmp.childNodes);
    const ventana = $('[data-ventana-ajustes]', el);
    if (ventana) {
      ventana.showModal();
      $('.ventana-cuerpo', ventana).scrollTop = scrollVentana;
      // Cerrarla (✕, Esc o al navegar) la quita del estado; si la retira un repintado, no.
      ventana.addEventListener('close', () => { if (ventana.isConnected) { estado.ajustesVentana = null; ventana.remove(); } });
    }
    el.dataset.vista = nombre;
    dibujarGraficos(el);
    window.scrollTo(0, scroll);
    if (estado.irA) $(estado.irA, el)?.scrollIntoView({ block: 'center' });   // un enlace a una parte de la pantalla
    estado.irA = null;
  } catch (e) {
    if (id !== renderId || e.status === 401) return;
    el.innerHTML = `<div class="tarjeta"><p class="error">${esc(e.message)}</p><button class="btn" data-accion="recargar">Reintentar</button></div>`;
  }
}
