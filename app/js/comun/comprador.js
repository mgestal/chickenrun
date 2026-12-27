// Compradores: ficha (sus entregas, encargos, enlaces y notas) y diálogo para darlos de alta o cambiarlos (F17).
import { api } from '../nucleo/api.js';
import { abrirDialogo, abrirVentana, htmlListaPaginada, verMas } from '../nucleo/componentes.js';
import { cargarAjustes, cargarCompradores, estado, opcionesPrecio } from '../nucleo/estado.js';
import { refrescar } from '../nucleo/router.js';
import { $, $$, aviso, cadaDias, diaMes, docenas, esc, euros, fmtFecha, fmtFechaCorta, huevosTxt } from '../nucleo/util.js';
import { dialogoPedido } from './encargos.js';
import { abrirEnlaceHuevera } from './enlace.js';
import { dialogoVenta, filaVenta } from './salidas.js';

/** Alta o cambio de un comprador (c: el de compradores.php). */
export async function dialogoComprador(c = null) {
  await cargarAjustes();
  abrirDialogo({
    titulo: c ? 'Editar comprador' : 'Nuevo comprador',
    tono: 'venta',
    html: `
      <label>Nombre <input name="nombre" maxlength="60" required value="${esc(c?.nombre ?? '')}" autocomplete="off"></label>
      <label>Precio por defecto <select name="precio">${opcionesPrecio(c ? c.precio_docena_cent : +estado.ajustes.precio_min_cent)}</select></label>
      <label class="check"><input type="checkbox" name="autoconsumo" ${c?.autoconsumo ? 'checked' : ''}> Autoconsumo (los huevos que comemos nosotros)</label>
      <p class="pequeno suave">Sus «ventas» no generan ingresos y en los informes cuentan como autoconsumo.</p>
      <label>Notas <textarea name="nota" rows="3" maxlength="300" placeholder="Opcional: cuándo le viene bien, quién los recoge…">${esc(c?.nota ?? '')}</textarea></label>
      <p class="pequeno suave">Solo las ven los administradores.</p>`,
    async guardar(form) {
      const body = { nombre: form.nombre.value, precio_docena_cent: Number(form.precio.value), autoconsumo: form.autoconsumo.checked, nota: form.nota.value.trim() };
      if (c) await api('compradores.php', { method: 'PUT', body: { ...body, id: c.id } });
      else await api('compradores.php', { method: 'POST', body });
      aviso('Comprador guardado');
      refrescar();
    },
    borrar: c && !c.ventas ? async () => {
      await api(`compradores.php?id=${c.id}`, { method: 'DELETE' });
      aviso('Comprador borrado');
      refrescar();
    } : null,
  });
}

function htmlFicha({ comprador: c, resumen: r, pendientes, enlaces }, ventas) {
  const cifra = (etq, val, det = '') => `<div class="tarjeta cifra"><div class="etq">${etq}</div><div class="val">${val}</div><div class="det">${det}</div></div>`;
  const regalo = r.ultima_gratis === 1;
  return `
    <div class="enlace-botones">
      ${c.autoconsumo ? '' : `<button type="button" class="btn btn-venta" data-f="venta" data-modo="${regalo ? 'regalo' : ''}">+ ${regalo ? 'Regalo' : 'Venta'}</button>
      <button type="button" class="btn btn-venta-sec" data-f="encargo">+ Encargo</button>`}
      <button type="button" class="btn" data-f="editar">✏️ Editar</button>
    </div>
    ${c.nota ? `<p class="ficha-nota">📝 ${esc(c.nota)}</p>` : ''}
    ${r.entregas ? `<div class="cifras">
      ${cifra('Suele llevarse', r.habitual, `huevos, lo más repetido de sus ${r.entregas < 6 ? '' : '6 '}últimas entregas`)}
      ${cifra('Cada', cadaDias(r.frecuencia_dias), `última: ${fmtFechaCorta(r.ultima)}`)}
      ${cifra('En total', docenas(r.huevos), `${r.entregas} ${r.entregas === 1 ? 'entrega' : 'entregas'} desde el ${fmtFecha(r.primera)}${r.huevos_gratis && !c.autoconsumo ? ` · 🎁 ${docenas(r.huevos_gratis)} gratis` : ''}`)}
      ${c.autoconsumo ? '' : cifra('Ingresos', euros(r.ingresos_cent), `precio por defecto: ${euros(c.precio_docena_cent)}/doc.`)}
    </div>` : '<p class="vacio">Todavía no se ha llevado huevos.</p>'}
    ${pendientes.length ? `<h3>Encargos pendientes</h3>
    <ul class="lista">${pendientes.map((p) => `<li class="fila"><div class="princ"><strong>${docenas(p.huevos)}</strong>
        <span class="sub">Encargado el ${fmtFechaCorta(p.fecha)}${p.nota ? ` · ${esc(p.nota)}` : ''}</span></div>
      <div class="botones-fila"><button type="button" class="btn btn-peq" data-f="pedido" data-id="${p.id}">Editar</button>
        <button type="button" class="btn btn-peq btn-venta" data-f="entregar" data-id="${p.id}">Entregar</button></div></li>`).join('')}</ul>` : ''}
    ${enlaces.length ? `<h3>Enlaces en vigor</h3>
    <ul class="lista">${enlaces.map((e) => `<li class="fila"><div class="princ"><strong>Del ${diaMes(e.fecha)}</strong>
        <span class="sub">${huevosTxt(e.huevos)} · ${e.caduca ? `funciona hasta el ${fmtFecha(e.caduca)}` : 'no caduca'}</span></div>
      <div class="der"><button type="button" class="btn btn-peq btn-enlace" data-accion="enlace-huevera" data-id="${e.venta_id}">🔗 Enlace</button></div></li>`).join('')}</ul>` : ''}
    ${ventas.length ? `<h3>Entregas</h3>
    ${htmlListaPaginada('ficha-comprador', `${c.id}|${ventas.length}|${ventas[0].id}`, ventas, filaVenta)}` : ''}`;
}

/** Ficha de un comprador. Se actualiza sola al cerrar cualquier ventana abierta desde ella. */
export async function abrirFichaComprador(id) {
  const pedir = () => Promise.all([api(`compradores.php?ficha=${id}`), api(`ventas.php?comprador_id=${id}&desde=2000-01-01`)]);
  let [ficha, ventas] = await pedir();
  const dlg = abrirVentana({ titulo: ficha.comprador.nombre, html: '<div data-ficha></div>' });
  dlg.classList.add('ficha');
  const caja = $('[data-ficha]', dlg);
  const pintar = () => { $('h2', dlg).textContent = `👤 ${ficha.comprador.nombre}`; caja.innerHTML = htmlFicha(ficha, ventas); };
  pintar();
  const repintar = async () => {
    if (!dlg.open) return;
    try { [ficha, ventas] = await pedir(); pintar(); } catch (e) {
      if (e.status === 404) dlg.close();   // se ha borrado el comprador
      else if (e.status !== 401) aviso(e.message, true);
    }
  };
  const abrir = async (b) => {
    const { habitual } = ficha.resumen;
    const pedido = ficha.pendientes.find((p) => p.id === Number(b.dataset.id));
    const ini = { comprador: id, ...(habitual ? { huevos: habitual } : {}) };
    switch (b.dataset.f ?? b.dataset.accion) {
      case 'venta': return dialogoVenta(null, null, false, null, b.dataset.modo || null, ini);
      case 'encargo': return dialogoPedido(null, ini);
      case 'pedido': return dialogoPedido(pedido);
      case 'entregar': return dialogoVenta(null, null, false, pedido);
      case 'editar': await cargarCompradores(); return dialogoComprador(estado.compradores.find((c) => c.id === id));
      case 'editar-venta': return dialogoVenta(estado.cache.ventas.get(Number(b.dataset.id)));
      case 'enlace-huevera': return abrirEnlaceHuevera(Number(b.dataset.id));
    }
  };
  const pulsar = async (b) => {
    if (b.dataset.accion === 'ver-mas') return verMas(b.dataset.lista);
    b.disabled = true;
    try {
      await abrir(b);
      const nueva = $$('dialog[open]').at(-1);
      if (nueva !== dlg) nueva.addEventListener('close', repintar, { once: true });
    } catch (e) { if (e.status !== 401) aviso(e.message, true); } finally { b.disabled = false; }
  };
  caja.addEventListener('click', (ev) => { const b = ev.target.closest('[data-f], [data-accion]'); if (b) pulsar(b); });
  caja.addEventListener('keydown', (ev) => {
    if ((ev.key === 'Enter' || ev.key === ' ') && ev.target.matches('li[data-accion]')) { ev.preventDefault(); pulsar(ev.target); }
  });
}
