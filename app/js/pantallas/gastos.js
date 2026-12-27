// Gastos → Compras: lo comprado en el periodo y su total por categoría.
import { api } from '../nucleo/api.js';
import { htmlFiltroFechas, htmlListaPaginada } from '../nucleo/componentes.js';
import { cargarCategorias, estado } from '../nucleo/estado.js';
import { esc, euros } from '../nucleo/util.js';
import { filaGasto, filtroGastos } from '../comun/gastos.js';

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
  const f = filtroGastos();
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
    <section class="tarjeta bloque">
      ${gastos.length ? `${htmlListaPaginada('gastos', `${f.desde}|${f.hasta}|${f.categoria}`, gastos, filaGasto)}
        <div class="totales"><span>${gastos.length} gastos</span><span>Total: <b class="negativo">${euros(total)}</b></span></div>`
        : '<p class="vacio">No hay gastos en este periodo.</p>'}
    </section>
    ${htmlGastosCategoria(resumen)}`;
}
