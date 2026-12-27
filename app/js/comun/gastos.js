// Gastos: diálogo y fila (sacos e inmovilizado incluidos).
import { api, ErrorApi } from '../nucleo/api.js';
import { abrirDialogo, autorTxt, filtroInicial, htmlFiltroFechas } from '../nucleo/componentes.js';
import { cargarCategorias, estado } from '../nucleo/estado.js';
import { refrescar } from '../nucleo/router.js';
import {
  $, $$, aviso, deIso, diaMes, esc, euros, eurosPlano, fmtAnios, fmtFecha, fmtFechaCorta, fmtNum, hoy, iso, kgTxt, parseEuros,
} from '../nucleo/util.js';

// En categorías que se reparten (Pienso, Saneamiento) se pide además el día en que se abrió (vacío = en reserva).
// En las que se amortizan (Inmovilizado), los años de vida útil (por defecto, los de la categoría) y la baja.
export async function dialogoGasto(g = null, { categoria = null, apertura = '' } = {}) {
  const [, lugares] = await Promise.all([cargarCategorias(), api('gastos.php?accion=lugares').catch(() => [])]);
  if (!estado.categorias.length) { aviso('Crea primero una categoría en Ajustes', true); return; }
  abrirDialogo({
    titulo: g ? 'Editar gasto' : 'Nuevo gasto',
    tono: 'gasto',
    html: `
      <label>Fecha <input type="date" name="fecha" value="${g ? g.fecha : hoy()}" required></label>
      <label>Categoría
        <select name="categoria" required>
          ${estado.categorias.map((c) => `<option value="${c.id}" data-sacos="${c.sacos ? 1 : 0}" data-amortizable="${c.amortiza ? 1 : 0}" data-vida="${c.vida_anios ?? 5}" ${(g ? c.id === g.categoria_id : c.id === categoria) ? 'selected' : ''}>${esc(c.nombre)}</option>`).join('')}
        </select>
      </label>
      <label data-apertura>📦 Abierto el <input type="date" name="apertura" max="${hoy()}" value="${g ? (g.apertura ?? '') : apertura}"></label>
      <p class="pequeno suave" data-apertura>Vacío = todavía sin abrir (en reserva). Al abrir uno, el anterior de la misma categoría se da por terminado el día antes. Su precio cuenta en el coste por docena según se consume (ver Almacén).</p>
      <label>Descripción <input name="descripcion" maxlength="300" value="${esc(g?.descripcion ?? '')}" placeholder="p. ej. Pienso 25 kg + maíz 10 kg + trigo 10 kg"></label>
      <label data-apertura>⚖️ Peso (kg) <input name="kg" inputmode="decimal" value="${g?.kg != null ? String(g.kg).replace('.', ',') : ''}" placeholder="p. ej. 45" pattern="\\s*\\d+([.,]\\d{1,2})?\\s*(kg)?\\s*"></label>
      <p class="pequeno suave" data-apertura>Todo lo que se compró junto (25 + 10 + 10 = 45). En el pienso, sirve para el índice de conversión (kg por docena).</p>
      <label>🏪 Lugar de compra <input name="lugar" maxlength="80" list="lugares-compra" value="${esc(g?.lugar ?? '')}" autocomplete="off"></label>
      <datalist id="lugares-compra">${lugares.map((l) => `<option value="${esc(l)}">`).join('')}</datalist>
      <label>Importe (€) <input name="importe" inputmode="decimal" required value="${g ? eurosPlano(g.importe_cent) : ''}" placeholder="0,00" pattern="\\s*\\d+([.,]\\d{1,2})?\\s*€?\\s*"></label>
      <label data-amortiza>🏗️ Años de vida útil <input type="number" name="vida" min="0.5" max="50" step="0.5" value="${g?.vida_meses ? g.vida_meses / 12 : ''}"></label>
      <p class="pequeno suave" data-amortiza data-amort-info></p>
      ${g?.amortiza ? `<label data-amortiza>Dado de baja el <input type="date" name="baja" min="${g.fecha}" max="${hoy()}" value="${g.baja ?? ''}"></label>
      <p class="pequeno suave" data-amortiza>Si se rompe o se retira antes de tiempo. Lo que quedaba por amortizar cuenta ese día.</p>` : ''}`,
    alAbrir(form) {
      // Amortización: cuánto cuenta al mes y hasta cuándo, según el importe, la fecha y los años.
      const info = () => {
        const anios = Number(form.vida.value), imp = parseEuros(form.importe.value);
        const p = $('[data-amort-info]', form);
        if (!(anios > 0) || imp === null || !form.fecha.value) { p.textContent = 'Su precio se reparte por igual entre los días de su vida útil (coste por docena y balance según consumo); en caja cuenta el día de la compra.'; return; }
        const fin = deIso(form.fecha.value);
        fin.setMonth(fin.getMonth() + Math.round(anios * 12));
        fin.setDate(fin.getDate() - 1);
        p.textContent = `≈ ${euros(Math.round(imp / (anios * 12)))} al mes (${euros(Math.round(imp / anios))} al año), hasta el ${fmtFecha(iso(fin))}. En caja cuenta el día de la compra.`;
      };
      const sync = (cambio) => {
        const op = form.categoria.selectedOptions[0];
        const sacos = op?.dataset.sacos === '1', amort = op?.dataset.amortizable === '1';
        $$('[data-apertura]', form).forEach((x) => { x.style.display = sacos ? '' : 'none'; });
        $$('[data-amortiza]', form).forEach((x) => { x.style.display = amort ? '' : 'none'; });
        form.vida.required = amort;
        if (amort && (cambio || !form.vida.value)) form.vida.value = op.dataset.vida;
        info();
      };
      form.categoria.addEventListener('change', () => sync(true));
      ['input', 'change'].forEach((t) => ['vida', 'importe', 'fecha'].forEach((n) => form[n].addEventListener(t, info)));
      sync(false);
      if (!g) form.importe.focus();
    },
    async guardar(form) {
      const importe = parseEuros(form.importe.value);
      if (importe === null) throw new ErrorApi('Importe no válido (ej.: 12,50)');
      const sacos = form.categoria.selectedOptions[0]?.dataset.sacos === '1';
      const kgTexto = form.kg.value.replace(/kg/i, '').trim().replace(',', '.');
      const kg = sacos && kgTexto ? Number(kgTexto) : null;
      if (kg !== null && !(kg > 0)) throw new ErrorApi('Peso no válido (ej.: 45 o 22,5)');
      const amort = form.categoria.selectedOptions[0]?.dataset.amortizable === '1';
      const body = {
        fecha: form.fecha.value,
        categoria_id: Number(form.categoria.value),
        descripcion: form.descripcion.value,
        importe_cent: importe,
        apertura: sacos && form.apertura.value ? form.apertura.value : null,
        kg,
        lugar: form.lugar.value,
        ...(amort ? { vida_anios: Number(form.vida.value), baja: form.baja?.value || null } : {}),
      };
      if (g) await api('gastos.php', { method: 'PUT', body: { ...body, id: g.id } });
      else await api('gastos.php', { method: 'POST', body });
      aviso(g ? 'Gasto actualizado' : 'Gasto guardado');
      refrescar();
    },
    borrar: g ? async () => {
      await api(`gastos.php?id=${g.id}`, { method: 'DELETE' });
      aviso('Gasto borrado');
      refrescar();
    } : null,
  });
}

/** Estado de la amortización de un gasto de inmovilizado: años, lo que queda y hasta cuándo. */
function amortTxt(g) {
  const vida = fmtAnios(g.vida_efectiva_meses / 12);
  if (g.baja && g.baja <= g.fin) return `${vida} · dado de baja el ${fmtFechaCorta(g.baja)}`;
  if (!g.pendiente_cent) return `${vida} · amortizado del todo`;
  return `${vida} · quedan ${euros(g.pendiente_cent)} · hasta ${deIso(g.fin).toLocaleDateString('es-ES', { month: 'short', year: 'numeric' }).replace('.', '')}`;
}
export function filaGasto(g) {
  estado.cache.gastos.set(g.id, g);
  return `
    <li class="fila pulsable" data-accion="editar-gasto" data-id="${g.id}" tabindex="0" role="button">
      <div class="princ">
        <strong>${esc(g.descripcion || g.categoria)}</strong>
        <span class="sub">${fmtFechaCorta(g.fecha)} · ${esc(g.categoria)}${g.sacos ? ` · ${g.apertura ? `📦 abierto el ${fmtFechaCorta(g.apertura)}` : '📦 sin abrir'}` : ''}${g.kg ? ` · ⚖️ ${esc(kgTxt(g.kg, g.kg % 1 ? 1 : 0))}` : ''}${g.lugar ? ` · 🏪 ${esc(g.lugar)}` : ''}${autorTxt(g)}</span>
        ${g.amortiza ? `<span class="sub amort">🏗️ ${amortTxt(g)}</span>` : ''}
      </div>
      <div class="der"><span class="importe gasto">${euros(g.importe_cent)}</span></div>
    </li>`;
}

export const emojiSaco = (nombre) => ({ pienso: '🌾', saneamiento: '🧹' }[nombre.toLowerCase()] ?? '📦');

/** Filtro de Gastos: las dos pestañas comparten las fechas; la categoría es solo de Compras. */
export const filtroGastos = () => (estado.filtroGastos ??= { ...filtroInicial(), categoria: '' });

/** Tarjeta «Gasto diario» (Gastos → Almacén): lo que se consume al día, no lo que se compra, con las amortizaciones si se pide. */
export async function tarjetaGastoDiario() {
  const f = filtroGastos();
  return htmlGastoDiario(await api(`informes.php?tipo=gastos&desde=${f.desde}&hasta=${f.hasta}`), f);
}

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
      ${htmlFiltroFechas(f)}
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
