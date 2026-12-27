// Página pública de una huevera (huevera.html?c=código): los huevos de una venta, colocados del más antiguo al más reciente.
import { chipHuevo, htmlCartones } from './comun/cartones.js';
import { edadHuevo, edadTxt } from './comun/frescura.js';
import { $, esc, fmtFecha, huevosTxt } from './nucleo/util.js';

function html({ entrega, hoy, saludo, caduca, lotes }) {
  const viejo = lotes[0][0];
  const dias = edadHuevo(entrega, hoy);
  const hace = dias === 0 ? 'hoy' : dias === 1 ? 'ayer' : `hace ${dias} días`;
  return `
    <section class="tarjeta">
      <p class="hv-gracias">¡Gracias, ${esc(saludo)}!</p>
      <h1>🥚 ${huevosTxt(lotes.reduce((s, [, n]) => s + n, 0))}</h1>
      <p>Entregados el <b>${esc(fmtFecha(entrega))}</b> (${hace}).</p>
      <ul class="hv-resumen">
        <li>${chipHuevo(viejo, entrega)}<span>Al entregarlos, el más antiguo tenía <b>${edadTxt(edadHuevo(viejo, entrega))}</b>.</span></li>
        ${hoy > entrega ? `<li>${chipHuevo(viejo, hoy)}<span>Hoy tiene <b>${edadTxt(edadHuevo(viejo, hoy))}</b>.</span></li>` : ''}
      </ul>
    </section>
    <section class="tarjeta">
      <h2>Dónde está cada uno</h2>
      <p class="pequeno">El más antiguo está <b>arriba a la izquierda</b>; el segundo, debajo; y así, columna a columna, hasta el más reciente. Gasta primero los de la izquierda.</p>
      ${htmlCartones(lotes, hoy, 'hoy')}
    </section>
    ${caduca ? `<p class="pequeno suave hv-caduca">⏳ Esta página estará disponible hasta el ${esc(fmtFecha(caduca))}.</p>` : ''}`;
}

const main = $('#huevera');
const error = (t) => { main.innerHTML = `<section class="tarjeta"><p>${esc(t)}</p></section>`; };
try {
  const r = await fetch(`api/huevera.php?c=${encodeURIComponent(new URLSearchParams(location.search).get('c') ?? '')}`);
  const d = await r.json();
  if (r.ok) main.innerHTML = html(d);
  else error(r.status === 404 ? `🔗 ${d.error}.` : 'No se han podido cargar los huevos. Vuelve a intentarlo en un rato.');
} catch { error('No se han podido cargar los huevos. ¿Tienes conexión?'); }
