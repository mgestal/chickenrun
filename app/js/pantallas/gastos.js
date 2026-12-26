// Pantalla Gastos.
import { api } from '../nucleo/api.js';
import { filtroInicial, htmlFiltroFechas, htmlListaPaginada } from '../nucleo/componentes.js';
import { cargarCategorias, estado } from '../nucleo/estado.js';
import { esc, euros } from '../nucleo/util.js';
import { filaGasto } from '../comun/gastos.js';

export async function vistaGastos(el) {
  const f = estado.filtroGastos ??= { ...filtroInicial(), categoria: '' };
  const [gastos] = await Promise.all([
    api(`gastos.php?desde=${f.desde}&hasta=${f.hasta}${f.categoria ? `&categoria_id=${f.categoria}` : ''}`),
    cargarCategorias(),
  ]);
  const sel = `<label>Categoría <select name="categoria"><option value="">Todas</option>
    ${estado.categorias.map((c) => `<option value="${c.id}" ${String(c.id) === String(f.categoria) ? 'selected' : ''}>${esc(c.nombre)}</option>`).join('')}</select></label>`;
  const total = gastos.reduce((a, g) => a + g.importe_cent, 0);

  el.innerHTML = `
    <div class="cabecera-bloque"><span></span><button class="btn btn-gasto" data-accion="nuevo-gasto">+ Gasto</button></div>
    <section class="tarjeta bloque">${htmlFiltroFechas(f, sel)}</section>
    <section class="tarjeta">
      ${gastos.length ? `${htmlListaPaginada('gastos', `${f.desde}|${f.hasta}|${f.categoria}`, gastos, filaGasto)}
        <div class="totales"><span>${gastos.length} gastos</span><span>Total: <b class="negativo">${euros(total)}</b></span></div>`
        : '<p class="vacio">No hay gastos en este periodo.</p>'}
    </section>`;
}
