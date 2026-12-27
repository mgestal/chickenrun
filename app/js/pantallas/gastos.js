// Pantalla Gastos.
import { api } from '../nucleo/api.js';
import { filtroInicial, htmlFiltroFechas, htmlListaPaginada } from '../nucleo/componentes.js';
import { cargarCategorias, estado } from '../nucleo/estado.js';
import { diaMes, esc, euros, fmtNum } from '../nucleo/util.js';
import { filaGasto } from '../comun/gastos.js';

/** Tarjeta «Gasto diario»: lo que se consume al día (no lo que se compra), con las amortizaciones si se pide. */
function htmlGastoDiario({ diario, gallinas_media: gallinas }, f) {
  const conAmort = estado.gastoConAmort;
  const hayAmort = diario.some((c) => c.amortiza);
  const filas = diario.filter((c) => conAmort || !c.amortiza);
  const total = filas.reduce((a, c) => a + c.dia_cent, 0);
  const max = Math.max(1, ...filas.map((c) => c.dia_cent));
  const centimos = (v) => `${v.toLocaleString('es-ES', { maximumFractionDigits: 1 })} cént.`;
  const interruptor = hayAmort || conAmort ? `<label class="interruptor" title="Suma lo que se amortiza al día del inmovilizado (comederos, gallinero, cierre…)">
      <input type="checkbox" role="switch" data-gasto-con-amort ${conAmort ? 'checked' : ''}><span class="pista" aria-hidden="true"></span>Incluir amortizaciones</label>` : '';
  return `<section class="tarjeta bloque gasto-diario">
      <div class="balance-cab"><h2>📆 Gasto diario</h2><div class="interruptores">${interruptor}</div></div>
      ${filas.length ? `<p class="gd-total"><b>${euros(total)}</b> al día</p>
      <p class="pequeno suave">${gallinas ? `${centimos(total / gallinas)} por gallina y día · ` : ''}unos ${euros(total * 30)} cada 30 días</p>
      <table>
        <thead><tr><th>Categoría</th><th>Al día</th><th>En el periodo</th></tr></thead>
        <tbody>${filas.map((c) => `<tr>
          <td>${c.amortiza ? '🏗️ ' : ''}${esc(c.nombre)} <small class="suave">${c.desde > f.desde ? `desde el ${diaMes(c.desde)}, ` : ''}${fmtNum(c.dias)} ${c.dias === 1 ? 'día' : 'días'}</small><div class="barra gasto" style="width:${Math.round(c.dia_cent / max * 100)}%"></div></td>
          <td><b>${euros(c.dia_cent)}</b></td><td>${euros(c.total_cent)}</td></tr>`).join('')}
        </tbody>
      </table>
      <p class="pequeno suave">Es lo consumido, no lo comprado: el precio de cada saco se reparte entre los días que dura${conAmort && hayAmort ? ' y el del inmovilizado, entre los de su vida útil' : ''}. Lo que dura el saco abierto es una previsión. No incluye los demás gastos (medicamentos, otros…).</p>`
    : '<p class="vacio">No hay sacos en uso en este periodo. Al apuntar un gasto de pienso o saneamiento, indica el día en que se abrió.</p>'}
    </section>`;
}

function htmlGastosCategoria({ categorias, total_cent: total }) {
  const max = Math.max(1, ...categorias.map((c) => c.total_cent));
  return `<section class="tarjeta bloque">
      <h2>Gastos por categoría</h2>
      ${categorias.length ? `<div class="tabla-scroll"><table>
        <thead><tr><th>Categoría</th><th>Nº</th><th>Importe</th></tr></thead>
        <tbody>${categorias.map((c) => `<tr>
          <td>${esc(c.categoria)}<div class="barra gasto" style="width:${Math.round(c.total_cent / max * 100)}%"></div></td>
          <td>${c.n}</td><td>${euros(c.total_cent)}</td></tr>`).join('')}
        </tbody>
        <tfoot><tr><td>Total</td><td></td><td class="negativo">${euros(total)}</td></tr></tfoot>
      </table></div>` : '<p class="vacio">Sin gastos en este periodo.</p>'}
    </section>`;
}

export async function vistaGastos(el) {
  const f = estado.filtroGastos ??= { ...filtroInicial(), categoria: '' };
  const [gastos, resumen] = await Promise.all([
    api(`gastos.php?desde=${f.desde}&hasta=${f.hasta}${f.categoria ? `&categoria_id=${f.categoria}` : ''}`),
    api(`informes.php?tipo=gastos&desde=${f.desde}&hasta=${f.hasta}`),
    cargarCategorias(),
  ]);
  const sel = `<label>Categoría <select name="categoria"><option value="">Todas</option>
    ${estado.categorias.map((c) => `<option value="${c.id}" ${String(c.id) === String(f.categoria) ? 'selected' : ''}>${esc(c.nombre)}</option>`).join('')}</select></label>`;
  const total = gastos.reduce((a, g) => a + g.importe_cent, 0);

  el.innerHTML = `
    <div class="cabecera-bloque"><span></span><button class="btn btn-gasto" data-accion="nuevo-gasto">+ Gasto</button></div>
    <section class="tarjeta bloque">${htmlFiltroFechas(f, sel)}</section>
    ${htmlGastoDiario(resumen, f)}
    <section class="tarjeta bloque">
      ${gastos.length ? `${htmlListaPaginada('gastos', `${f.desde}|${f.hasta}|${f.categoria}`, gastos, filaGasto)}
        <div class="totales"><span>${gastos.length} gastos</span><span>Total: <b class="negativo">${euros(total)}</b></span></div>`
        : '<p class="vacio">No hay gastos en este periodo.</p>'}
    </section>
    ${htmlGastosCategoria(resumen)}`;
}
