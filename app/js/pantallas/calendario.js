// Pantalla Calendario, con el tiempo de cada día como mapa de calor.
import { api } from '../nucleo/api.js';
import { estado } from '../nucleo/estado.js';
import {
  $$, deIso, docenas, esc, finMes, fmtFecha, hoy, huevosTxt, inicioMes, lunesDe, sumarDias, urlMapa,
} from '../nucleo/util.js';
import { textoDiario } from '../comun/movimientos.js';
import { cargarTiempo, fmtLuz, fuenteTiempo, ITH_ALERTA, textoIth, textoLluvia, textoTemp, textoTiempo } from '../comun/tiempo.js';

/**
 * Color de mapa de calor para una temperatura máxima: blanco hacia los 15°, azul cada vez más intenso hacia 0° y
 * naranja-rojo hacia 30° (los extremos se quedan en el último color). Tonos claros para que se lean los números.
 */
const CALOR_CENTRO = 18, CALOR_RANGO = 14;

function colorCalor(t) {
  const x = Math.max(-1, Math.min(1, (t - CALOR_CENTRO) / CALOR_RANGO));
  const k = Math.sqrt(Math.abs(x));   // raíz: las diferencias pequeñas ya se notan
  return x < 0
    ? `hsl(212 ${Math.round(k * 80)}% ${Math.round(97 - k * 18)}%)`
    : `hsl(${Math.round(45 - k * 41)} ${Math.round(k * 90)}% ${Math.round(97 - k * 20)}%)`;
}

/**
 * Color de la franja inferior (temperatura mínima): la misma escala que el fondo, pero lineal (para que 3° y 11° se
 * distingan) y más intenso, para que se vea en una franja fina sobre el fondo.
 */
function colorFranja(t) {
  const x = Math.max(-1, Math.min(1, (t - CALOR_CENTRO) / CALOR_RANGO));
  const k = Math.abs(x);
  return x < 0
    ? `hsl(212 ${Math.round(10 + k * 80)}% ${Math.round(80 - k * 30)}%)`
    : `hsl(${Math.round(45 - k * 41)} ${Math.round(10 + k * 80)}% ${Math.round(80 - k * 27)}%)`;
}

const escalaCalor = (f = colorCalor) => `linear-gradient(to right, ${[-1, -0.75, -0.5, -0.25, -0.05, 0, 0.05, 0.25, 0.5, 0.75, 1].map((x) => f(CALOR_CENTRO + x * CALOR_RANGO)).join(', ')})`;

/** Calendario: cada día con tiempo se tiñe según su máxima, con una franja abajo según su mínima; los datos, en la ventanita del día. */
async function pintarTiempo(el, desde, hasta) {
  const celdas = $$('[data-t]', el);       // antes de esperar: la vista se pinta aparte y luego se mueve a la página
  await cargarTiempo(estado.ubicacion, desde, hasta);
  celdas.forEach((b) => {
    const t = estado.tiempo.get(b.dataset.t);
    if (!t) return;
    b.classList.add('calor');
    b.style.setProperty('--calor', colorCalor(t.max));
    b.style.setProperty('--franja', colorFranja(t.min));
    b.dataset.tiempo = `${textoTemp(t)}${textoLluvia(t) ? `\n${textoLluvia(t)}` : ''}\n☀️ ${fmtLuz(t.luz)} de luz${t.ith != null ? `\n${textoIth(t)}` : ''}\n${fuenteTiempo(t)}`;
    if (t.ith != null && t.ith >= ITH_ALERTA) b.classList.add('estres-calor');
    b.setAttribute('aria-label', `${b.getAttribute('aria-label')}. ${textoTiempo(t)}`);
    if (!notasDia.has(b)) activarTipTiempo(b);   // con notas, ya la tiene
  });
}

// Ventanita de un día, con su tiempo y sus notas del diario (estas, solo para administradores): con ratón, al dejarlo encima un momento; con el dedo, al mantenerlo pulsado
// (y entonces no se abre el día al soltar).
let tipTiempo = null;
const notasDia = new WeakMap();   // casilla del día → textos de sus notas

function mostrarTipTiempo(b) {
  tipTiempo ??= Object.assign(document.createElement('div'), { className: 'tip-tiempo', role: 'tooltip' });
  if (!tipTiempo.isConnected) document.body.append(tipTiempo);
  const fecha = deIso(b.dataset.fecha).toLocaleDateString('es-ES', { weekday: 'long', day: 'numeric', month: 'long' });
  tipTiempo.innerHTML = `<b>${esc(fecha.charAt(0).toUpperCase() + fecha.slice(1))}</b>${(b.dataset.tiempo?.split('\n') ?? []).map((l) => `<span>${esc(l)}</span>`).join('')}${(notasDia.get(b) ?? []).map((n) => `<span class="nota">${esc(n)}</span>`).join('')}`;
  tipTiempo.hidden = false;
  const r = b.getBoundingClientRect();
  const w = tipTiempo.offsetWidth, h = tipTiempo.offsetHeight;
  const x = Math.max(6, Math.min(innerWidth - w - 6, r.left + r.width / 2 - w / 2));
  const y = r.top - h - 8 >= 6 ? r.top - h - 8 : r.bottom + 8;
  tipTiempo.style.left = `${x}px`;
  tipTiempo.style.top = `${y}px`;
}

const ocultarTipTiempo = () => { if (tipTiempo) tipTiempo.hidden = true; };

function activarTipTiempo(b) {
  let reloj = null, largo = false, x0 = 0, y0 = 0;
  const cancelar = () => { clearTimeout(reloj); reloj = null; };
  b.addEventListener('pointerenter', (ev) => {
    if (ev.pointerType !== 'mouse') return;
    cancelar();
    reloj = setTimeout(() => mostrarTipTiempo(b), 350);
  });
  b.addEventListener('pointerleave', (ev) => { if (ev.pointerType === 'mouse') { cancelar(); ocultarTipTiempo(); } });
  b.addEventListener('pointerdown', (ev) => {
    if (ev.pointerType === 'mouse') return;
    largo = false; x0 = ev.clientX; y0 = ev.clientY;
    cancelar();
    reloj = setTimeout(() => { largo = true; mostrarTipTiempo(b); }, 450);
  });
  b.addEventListener('pointermove', (ev) => {
    if (ev.pointerType !== 'mouse' && reloj && Math.hypot(ev.clientX - x0, ev.clientY - y0) > 10) cancelar();   // está desplazando
  });
  const soltar = (ev) => {
    if (ev.pointerType === 'mouse') return;
    cancelar();
    if (largo) setTimeout(ocultarTipTiempo, notasDia.has(b) ? 4000 : 1800);   // las notas llevan más rato de lectura
  };
  b.addEventListener('pointerup', soltar);
  b.addEventListener('pointercancel', soltar);
  b.addEventListener('contextmenu', (ev) => ev.preventDefault());   // sin el menú del navegador al mantener
  b.addEventListener('click', (ev) => {                              // tras mantener, soltar no abre el día
    if (largo) { largo = false; ev.preventDefault(); ev.stopImmediatePropagation(); }
    else ocultarTipTiempo();
  }, true);
}

/** Mes o semana. La tercera vista, Diario, es otra pantalla: las junta app.js. */
export async function vistaCalendario(el) {
  const c = estado.cal;
  let desde, hasta, titulo;
  if (c.modo === 'mes') {
    desde = inicioMes(c.ref); hasta = finMes(c.ref);
    titulo = deIso(desde).toLocaleDateString('es-ES', { month: 'long', year: 'numeric' });
  } else {
    desde = lunesDe(c.ref); hasta = sumarDias(desde, 6);
    const f = (s, o) => deIso(s).toLocaleDateString('es-ES', o);
    titulo = `${f(desde, { day: 'numeric', month: 'short' })} – ${f(hasta, { day: 'numeric', month: 'short', year: 'numeric' })}`;
  }
  titulo = titulo.charAt(0).toUpperCase() + titulo.slice(1);
  const datos = await api(`informes.php?tipo=calendario&desde=${desde}&hasta=${hasta}`);
  const hoyS = hoy();
  const inicio = lunesDe(desde);
  const fin = sumarDias(lunesDe(hasta), 6);
  const celdas = [];
  const conNotas = new Map();   // fecha → textos del diario
  for (let d = inicio; d <= fin; d = sumarDias(d, 1)) {
    if (d < desde || d > hasta) { celdas.push('<span class="dia relleno"></span>'); continue; }
    const h = datos.dias[d] ?? 0;
    const v = datos.ventas[d] ?? 0;
    const e = datos.entradas[d] ?? 0;
    const cls = ['dia', h ? 'con' : '', d === hoyS ? 'hoy' : ''].join(' ');
    const notas = (datos.diario[d] ?? []).map((n) => (n.tipo === 'nota' ? `📓 ${textoDiario(n)}` : textoDiario(n)));
    const det = [h && `${h} puestos`, e && `${e} recibidos`, v && `${v} salidas`, notas.length && `diario: ${notas.join('; ')}`].filter(Boolean).join(', ') || 'sin datos';
    celdas.push(`<button class="${cls}" data-accion="dia" data-fecha="${d}" data-t="${d}" ${d > hoyS ? 'disabled' : ''} aria-label="${esc(`${fmtFecha(d)}: ${det}`)}">
      <span class="n">${deIso(d).getDate()}</span>
      <span class="h">${h ? `<i>↑</i>${h}` : ''}</span>
      <span class="e">${e ? `<i>→</i>${e}` : ''}</span>
      <span class="v">${v ? `<i>←</i>${v}` : ''}</span>${notas.length ? '<span class="nd" aria-hidden="true">📓</span>' : ''}</button>`);
    if (notas.length) conNotas.set(d, notas);
  }
  const diasTranscurridos = Math.max(1, Math.min(Math.round((deIso(hasta < hoyS ? hasta : hoyS) - deIso(desde)) / 864e5) + 1,
    Math.round((deIso(hasta) - deIso(desde)) / 864e5) + 1));
  const media = desde > hoyS ? 0 : datos.total / diasTranscurridos;
  // Solo se puede ir hacia atrás o adelante mientras haya puestas registradas (de la primera a la última).
  const hayAntes = !!datos.primera_puesta && desde > datos.primera_puesta;
  const hayDespues = !!datos.ultima_puesta && hasta < datos.ultima_puesta;

  el.innerHTML = `
    <div class="tarjeta">
      <div class="cal-nav">
        <button class="btn btn-icono" data-accion="cal-mover" data-dir="-1" aria-label="Anterior" ${hayAntes ? '' : 'disabled title="No hay puestas anteriores"'}>‹</button>
        <h2>${esc(titulo)}</h2>
        <button class="btn btn-icono" data-accion="cal-mover" data-dir="1" aria-label="Siguiente" ${hayDespues ? '' : 'disabled title="No hay puestas posteriores"'}>›</button>
      </div>
      <div class="cal ${c.modo}">
        ${['lun', 'mar', 'mié', 'jue', 'vie', 'sáb', 'dom'].map((d) => `<span class="dsem">${d}</span>`).join('')}
        ${celdas.join('')}
      </div>
      <div class="totales">
        <span class="ley-puesta"><i>↑</i> Puestos: <b>${huevosTxt(datos.total)}</b> (${docenas(datos.total)})</span>
        ${datos.total_entradas ? `<span class="ley-entrada"><i>→</i> Recibidos: <b>${huevosTxt(datos.total_entradas)}</b></span>` : ''}
        <span class="ley-venta"><i>←</i> Salidas: <b>${huevosTxt(datos.total_ventas)}</b> (${docenas(datos.total_ventas)})</span>
        <span>Media: <b>${media.toLocaleString('es-ES', { maximumFractionDigits: 1 })}</b> huevos/día</span>
      </div>
    </div>
    <p class="pequeno suave">↑ puestos · → recibidos · ← salidas (vendidos, regalados, autoconsumo y descartes)${estado.admin ? ' · 📓 notas del <a href="#diario">diario</a> (deja el ratón o mantén el dedo sobre el día para leerlas)' : ''}. Pulsa un día para ver, anotar o corregir sus movimientos.</p>
    ${datos.ubicacion ? `<div class="pequeno suave ley-calor">
        <span class="ley-calor-fila">Fondo: temperatura <b>máxima</b>
          <span class="escala-calor"><span class="barra" style="background:${escalaCalor()}"></span><span class="marcas"><span>${CALOR_CENTRO - CALOR_RANGO}°</span><span>${CALOR_CENTRO}°</span><span>${CALOR_CENTRO + CALOR_RANGO}°</span></span></span></span>
        <span class="ley-calor-fila">Franja de abajo: <b>mínima</b>
          <span class="escala-calor"><span class="barra franja" style="background:${escalaCalor(colorFranja)}"></span><span class="marcas"><span>${CALOR_CENTRO - CALOR_RANGO}°</span><span>${CALOR_CENTRO}°</span><span>${CALOR_CENTRO + CALOR_RANGO}°</span></span></span></span>
        <p>Mantén el dedo (o deja el ratón) sobre un día para ver las temperaturas máxima, media y mínima, las horas de luz y el ITH (índice de temperatura y humedad). La última línea dice de dónde salen: 🐔 el sensor de dentro del gallinero, 📡 la estación meteorológica o, los días sin ellos, 🌐 Open-Meteo. 🥵 = día con estrés por calor (ITH de ${ITH_ALERTA} o más).</p>
        <p><a href="${esc(urlMapa(datos.ubicacion.lat, datos.ubicacion.lon))}" target="_blank" rel="noopener noreferrer" data-mapa-enlace>🗺️ Ver el gallinero en el mapa</a></p></div>`
      : estado.admin ? '<p class="pequeno suave">Para ver la temperatura y las horas de luz de cada día, indica la ubicación del gallinero en <a href="#ajustes">Ajustes</a>.</p>' : ''}`;
  $$('[data-t]', el).forEach((b) => {
    if (!conNotas.has(b.dataset.t)) return;
    notasDia.set(b, conNotas.get(b.dataset.t));
    activarTipTiempo(b);
  });
  estado.ubicacion = datos.ubicacion;
  if (datos.ubicacion) pintarTiempo(el, desde, hasta);
}
