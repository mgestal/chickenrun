// Página pública de una huevera (huevera.html?c=código): los huevos de una venta, colocados del más antiguo al más reciente.
import { gradoFrescura, edadHuevo, edadTxt, FRESCURA } from './comun/frescura.js';
import { $, deIso, esc, fmtFecha, huevosTxt } from './nucleo/util.js';

const HUEVERA = 12;   // 6 columnas × 2 filas
const corta = (f) => deIso(f).toLocaleDateString('es-ES', { day: 'numeric', month: 'short' });
/** Los días se cuentan desde que el huevo está en casa: el primer grado no puede decir «recién puesto». */
const nombre = (g) => (g === FRESCURA[0] ? 'Recién llegados' : g === FRESCURA[2] ? 'Frescos' : g.txt);

function html({ entrega, hoy, lotes }) {
  const huevos = lotes.flatMap(([f, n]) => Array(n).fill(f));
  const cajas = Array.from({ length: Math.ceil(huevos.length / HUEVERA) }, (_, i) => huevos.slice(i * HUEVERA, (i + 1) * HUEVERA));
  const viejo = huevos[0];
  const chip = (ref) => `<span class="chip-fr ${gradoFrescura(viejo, ref).clase}">${esc(nombre(gradoFrescura(viejo, ref)))}</span>`;
  const cuenta = FRESCURA.map((g) => [g, huevos.filter((f) => gradoFrescura(f, hoy) === g).length]).filter(([, n]) => n);
  // Por columnas: el huevo i va en la columna ⌊i / 2⌋ y la fila i mod 2 (grid-auto-flow: column en el CSS).
  const celda = (f) => (f ? `<li class="${gradoFrescura(f, hoy).clase}" aria-label="${esc(`En casa desde el ${corta(f)}, hoy ${edadTxt(edadHuevo(f, hoy))}: ${nombre(gradoFrescura(f, hoy))}`)}">
        <span class="hv-huevo">${edadHuevo(f, hoy)}</span><span class="hv-fecha">${esc(corta(f))}</span></li>` : '<li class="hv-vacio" aria-hidden="true"></li>');
  return `
    <section class="tarjeta">
      <h1>🥚 ${huevosTxt(huevos.length)}</h1>
      <p>Entregados el <b>${esc(fmtFecha(entrega))}</b>.</p>
      <ul class="hv-resumen">
        <li>Al entregarlos, el más antiguo tenía <b>${edadTxt(edadHuevo(viejo, entrega))}</b> ${chip(entrega)}</li>
        ${hoy > entrega ? `<li>Hoy tiene <b>${edadTxt(edadHuevo(viejo, hoy))}</b> ${chip(hoy)}</li>` : ''}
      </ul>
    </section>
    <section class="tarjeta">
      <h2>Dónde está cada uno</h2>
      <p class="pequeno">El más antiguo está <b>arriba a la izquierda</b>; el segundo, debajo; y así, columna a columna, hasta el más reciente. Gasta primero los de la izquierda.</p>
      ${cajas.map((c, i) => `${cajas.length > 1 ? `<h3>Huevera ${i + 1} de ${cajas.length}</h3>` : ''}
      <ol class="hv-caja">${Array.from({ length: HUEVERA }, (_, k) => celda(c[k])).join('')}</ol>`).join('')}
      <p class="pequeno suave">En cada huevo, los días que tiene hoy. Debajo, el día desde el que está en casa.</p>
      <p class="hv-grados">${cuenta.map(([g, n]) => `<span class="chip-fr ${g.clase}">${n} · ${esc(nombre(g))}</span>`).join(' ')}</p>
      <p class="pequeno suave">Días en casa: 0-3 recién llegados · 4-9 extrafrescos · 10-21 frescos · 22-28 consumir pronto · más de 28 pasados.</p>
    </section>`;
}

const main = $('#huevera');
const error = (t) => { main.innerHTML = `<section class="tarjeta"><p>${esc(t)}</p></section>`; };
try {
  const r = await fetch(`api/huevera.php?c=${encodeURIComponent(new URLSearchParams(location.search).get('c') ?? '')}`);
  const d = await r.json();
  if (r.ok) main.innerHTML = html(d);
  else error(r.status === 404 ? `🔗 ${d.error}.` : 'No se han podido cargar los huevos. Vuelve a intentarlo en un rato.');
} catch { error('No se han podido cargar los huevos. ¿Tienes conexión?'); }
