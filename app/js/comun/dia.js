// Ventana de un día del calendario: lo anotado, el stock y el tipo de movimiento.
import { api } from '../nucleo/api.js';
import { estado } from '../nucleo/estado.js';
import { $$, docenas, esc, euros, fmtNum, hoy, htmlDocenas, huevosTxt } from '../nucleo/util.js';
import { motivoDescarte, textoDiario } from './movimientos.js';
import { cargarTiempo, fuenteTiempo, textoTiempo } from './tiempo.js';

const TIPOS_MOV = [['puesta', '↑ Puesta'], ['venta', '← Venta'], ['regalo', '← Regalo'], ['autoconsumo', '← Autoconsumo (para casa)'], ['descarte', '← Descarte'], ['entrada', '→ Huevos recibidos'], ['diario', '📓 Nota del diario']];
const tipoMovPermitido = (k) => k === 'puesta' || k === 'autoconsumo' || estado.admin;   // ventas, recibidos y diario: solo administradores

const abrir = {};

/** Los diálogos de cada tipo de movimiento los pone app.js al arrancar: ellos usan extrasDia() y, si no, habría un ciclo. */
export const registrarDialogosDia = (d) => { Object.assign(abrir, d); };

/** Abre el diálogo de un día del calendario con el tipo de movimiento elegido. */
export function abrirDia(fecha, tipo = 'puesta') {
  if (!tipoMovPermitido(tipo)) tipo = 'puesta';
  if (tipo === 'autoconsumo') return abrir.dialogoAutoconsumo(fecha, true);
  if (tipo === 'venta' || tipo === 'regalo' || tipo === 'descarte') return abrir.dialogoVenta(null, fecha, true, null, tipo === 'venta' ? null : tipo);
  if (tipo === 'entrada') return abrir.dialogoEntrada(null, fecha, true);
  if (tipo === 'diario') return abrir.dialogoNota(null, fecha, true);
  return abrir.dialogoPuesta(fecha, true);
}

/** Stock al final de un día (ventana del día del calendario), con los propios y los recibidos. */
function htmlStockDia(sd) {
  const cuando = sd.fecha === hoy() ? 'ahora' : 'al final del día';
  if (sd.stock < 0) return `<p class="stock-dia pequeno">📦 Stock ${cuando}: <b class="negativo">${fmtNum(sd.stock)}</b> <span class="suave">(revisa puestas y salidas)</span></p>`;
  const p = sd.por_origen;
  return `<p class="stock-dia pequeno">📦 Stock ${cuando}: <b class="en-docenas">${htmlDocenas(sd.stock)}</b>${sd.stock >= 12 ? ` <span class="suave">(${huevosTxt(sd.stock)})</span>` : ''}
    ${sd.stock ? `<span class="stock-dia-origen"><span>🥚 ${fmtNum(p.propios)} ${p.propios === 1 ? 'propio' : 'propios'}</span><span class="c-entrada">🔵 ${fmtNum(p.recibidos)} ${p.recibidos === 1 ? 'recibido' : 'recibidos'}</span></span>` : ''}</p>`;
}

/**
 * Cabecera común de los diálogos abiertos desde el calendario: lo anotado ese día
 * (las ventas y entradas se pueden pulsar para editarlas o borrarlas) y el desplegable de tipo.
 */
export async function extrasDia(fecha, tipo) {
  // Quien no es administrador no ve las ventas, pero sí el autoconsumo (y puede corregir el suyo).
  const [ventas, entradas, recogidas, auto, diario, stockDia] = await Promise.all([
    estado.admin ? api(`ventas.php?desde=${fecha}&hasta=${fecha}`) : [],
    api(`entradas.php?desde=${fecha}&hasta=${fecha}`),
    api(`puestas.php?fecha=${fecha}&detalle=1`),
    estado.admin ? null : api(`autoconsumo.php?fecha=${fecha}`).then((x) => x.dia),
    estado.admin ? api(`diario.php?desde=${fecha}&hasta=${fecha}`).then((x) => x.entradas) : [],
    fecha <= hoy() ? api(`informes.php?tipo=stock&fecha=${fecha}`).catch(() => null) : null,
  ]);
  const pulsable = (mov, id) => `class="mov pulsable" data-mov="${mov}" data-id="${id}" tabindex="0" role="button"`;
  const quien = (x, otro) => (x.autor ? `${esc(x.autor_emoji)} ${esc(x.autor)}` : otro);
  const lapiz = '<i aria-hidden="true">✎</i>';
  const filas = [
    ...recogidas.map((r) => `<li ${pulsable('puesta', r.id)}><span class="c-puesta">↑ ${quien(r, 'Puesta')}${r.nota ? `<small class="nota-mov">📝 ${esc(r.nota)}</small>` : ''}</span><b>${huevosTxt(r.huevos)} ${lapiz}</b></li>`),
    ...entradas.map((e) => `<li ${estado.admin ? pulsable('entrada', e.id) : 'class="mov"'}><span class="c-entrada">→ ${esc(e.origen || 'Recibidos')}</span><b>${huevosTxt(e.huevos)}${estado.admin ? ' ' + lapiz : ''}</b></li>`),
    ...(auto ?? []).map((a) => `<li ${a.propio ? pulsable('autoconsumo', a.id) : 'class="mov"'}><span class="c-venta">← Para casa · ${quien(a, 'sin autor')}${a.nota ? `<small class="nota-mov">📝 ${esc(a.nota)}</small>` : ''}</span><b>${huevosTxt(a.huevos)}${a.propio ? ' ' + lapiz : ''}</b></li>`),
    ...ventas.map((v) => `<li ${pulsable('venta', v.id)}><span class="${v.descarte ? 'c-descarte' : 'c-venta'}">← ${v.descarte ? `🗑️ Descarte (${esc(motivoDescarte(v.motivo).toLowerCase())})` : esc(v.comprador)}${v.nota ? `<small class="nota-mov">📝 ${esc(v.nota)}</small>` : ''}</span><b>${docenas(v.huevos)} · ${v.descarte ? 'descarte' : v.autoconsumo ? 'autoconsumo' : v.gratis ? 'gratis' : euros(v.total_cent)} ${lapiz}</b></li>`),
    ...diario.filter((e) => e.tipo !== 'descarte').map((e, i, l) => `<li ${pulsable('diario', diario.indexOf(e))}><span class="c-diario">${e.tipo === 'nota' ? '📓 ' : ''}${esc(textoDiario(e))}</span><b>${e.tipo === 'revision' ? '' : lapiz}</b></li>`),
  ].join('');
  const totalDia = recogidas.reduce((a, r) => a + r.huevos, 0);
  await cargarTiempo(estado.ubicacion, fecha, fecha);
  const tiempo = estado.tiempo.get(fecha);
  return {
    html: `
      ${tiempo ? `<p class="tiempo-dia">${textoTiempo(tiempo)} <span class="suave">· ${fuenteTiempo(tiempo)}</span></p>` : ''}
      ${filas ? `<ul class="movs">${filas}</ul>` : '<p class="pequeno suave">Sin movimientos anotados este día.</p>'}
      ${recogidas.length > 1 ? `<p class="pequeno suave">Puesta del día: <b class="c-puesta">${huevosTxt(totalDia)}</b></p>` : ''}
      ${stockDia ? htmlStockDia(stockDia) : ''}
      ${filas ? '<p class="pequeno suave">Pulsa un registro para corregirlo o borrarlo.</p>' : ''}
      <label>Tipo de movimiento
        <select name="tipo_mov">${TIPOS_MOV.filter(([k]) => tipoMovPermitido(k)).map(([k, t]) => `<option value="${k}" ${k === tipo ? 'selected' : ''}>${t}</option>`).join('')}</select>
      </label>`,
    alAbrir(form, dlg) {
      form.tipo_mov.addEventListener('change', () => { const t = form.tipo_mov.value; dlg.close(); abrirDia(fecha, t); });
      const abrirMov = (li) => {
        const id = Number(li.dataset.id);
        dlg.close();
        if (li.dataset.mov === 'venta') abrir.dialogoVenta(ventas.find((x) => x.id === id));
        else if (li.dataset.mov === 'autoconsumo') abrir.dialogoAutoconsumo(fecha, false, auto.find((x) => x.id === id));
        else if (li.dataset.mov === 'puesta') abrir.dialogoPuesta(fecha, false, recogidas.find((x) => x.id === id));
        else if (li.dataset.mov === 'diario') abrir.abrirEntradaDiario(diario[id]);
        else abrir.dialogoEntrada(entradas.find((x) => x.id === id));
      };
      $$('[data-mov]', form).forEach((li) => {
        li.addEventListener('click', () => abrirMov(li));
        li.addEventListener('keydown', (ev) => { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); abrirMov(li); } });
      });
    },
  };
}
