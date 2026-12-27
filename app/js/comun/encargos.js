// Encargos: diálogo, tarjeta, lista completa y aviso de los que están listos.
import { api, ErrorApi } from '../nucleo/api.js';
import {
  abrirDialogo, autorTxt, campoCantidad, htmlListaPaginada, leerCantidad, verMas,
} from '../nucleo/componentes.js';
import { cargarAjustes, cargarCompradores, estado } from '../nucleo/estado.js';
import { refrescar } from '../nucleo/router.js';
import { $, aviso, docenas, esc, fmtFecha, fmtFechaCorta, fmtNum, hoy, huevosTxt, sumarDias } from '../nucleo/util.js';
import { abrirEnlaceHuevera } from './enlace.js';

/**
 * Previsión de un encargo de `huevos` con el stock y el ritmo de pedidos.php: los encargos pendientes anteriores
 * (`antes`, en huevos) van primero. Devuelve el texto (HTML) para la ventana del encargo.
 */
function textoPrevision(pd, huevos, antes, nAntes) {
  if (huevos <= 0) return '';
  const r = pd.ritmo;
  const stock = Math.max(0, pd.stock);
  const solo = huevos - stock;                    // lo que falta para este encargo, sin contar los anteriores
  const total = huevos + antes - stock;           // lo que falta para los anteriores y este
  const previos = nAntes ? `${nAntes === 1 ? 'el encargo anterior' : `los ${nAntes} encargos anteriores`} (${huevosTxt(antes)})` : '';
  if (total <= 0) return `✅ Hay huevos ahora mismo${previos ? `, contando ${previos}` : ''}: hay ${huevosTxt(pd.stock)} en stock.`;
  const semanas = r.dias % 7 ? `los últimos ${r.dias} días` : `las últimas ${r.dias / 7} semanas`;
  const dias = (falta, ritmo) => Math.max(1, Math.ceil(falta / ritmo));
  const enDias = (d) => d === 1 ? 'mañana' : `en ${d} días`;
  const hacia = (d) => esc(fmtFecha(sumarDias(hoy(), d)));
  if (!(r.puestas > 0)) {
    return `⚠️ Faltan ${huevosTxt(solo > 0 ? solo : total)}${solo > 0 || !previos ? '' : ` contando ${previos}`}, y no se puede prever cuándo: en ${semanas} no hubo puestas.`;
  }
  const ritmo = `las puestas de ${semanas} (${fmtNum(r.puestas)} huevos/día)`;
  let txt;
  if (solo > 0) {
    const d = dias(solo, r.puestas);
    txt = `📅 Faltan ${huevosTxt(solo)}. Con ${ritmo} estaría <b>${enDias(d)}</b>, hacia el <b>${hacia(d)}</b>`;
    if (previos) { const dt = dias(total, r.puestas); txt += `; contando ${previos}, <b>${enDias(dt)}</b>, hacia el <b>${hacia(dt)}</b>`; }
  } else {
    const dt = dias(total, r.puestas);
    txt = `📅 Para este solo hay huevos ahora mismo (${huevosTxt(pd.stock)} en stock); contando ${previos}, faltan ${huevosTxt(total)}: con ${ritmo}, <b>${enDias(dt)}</b>, hacia el <b>${hacia(dt)}</b>`;
  }
  const salen = `Descontando el autoconsumo (${fmtNum(r.salen)} huevos/día)`;
  if (!(r.neto > 0)) return `${txt}. ${salen}, no se llegaría: en casa se gastan tantos como se ponen o más.`;
  const fn = (d) => `${d} ${d === 1 ? 'día' : 'días'} (${esc(fmtFecha(sumarDias(hoy(), d)))})`;
  const neta = solo > 0 && previos ? `${fn(dias(solo, r.neto))} solo este y ${fn(dias(total, r.neto))} con los anteriores`
    : `${fn(dias(solo > 0 ? solo : total, r.neto))}${solo > 0 ? '' : ' con los anteriores'}`;
  return `${txt}. ${salen}, tardaría ${neta}.`;
}

export async function dialogoPedido(p = null) {
  const [, , pd] = await Promise.all([cargarAjustes(), cargarCompradores(), api('pedidos.php')]);
  // Encargos que van antes que este: todos los pendientes si es nuevo; si se edita, los anteriores en la cola.
  const cola = pd.pendientes;
  const previos = p ? cola.slice(0, Math.max(0, cola.findIndex((x) => x.id === p.id))) : cola;
  const antes = previos.reduce((a, x) => a + x.huevos, 0);
  const comps = estado.compradores.filter((c) => !c.autoconsumo || c.id === p?.comprador_id);
  const sel = p ? p.comprador_id : comps[0]?.id;
  abrirDialogo({
    titulo: p ? 'Editar encargo' : 'Nuevo encargo',
    tono: 'venta',
    html: `
      <label>¿Quién lo encarga?
        <select name="comprador" required>
          ${comps.map((c) => `<option value="${c.id}" ${c.id === sel ? 'selected' : ''}>${esc(c.nombre)}</option>`).join('')}
          <option value="nuevo" ${comps.length ? '' : 'selected'}>➕ Añadir nuevo…</option>
        </select>
      </label>
      <label data-nuevo hidden>Nombre del nuevo comprador <input name="nuevo_nombre" maxlength="60" autocomplete="off"></label>
      <label>Cantidad ${campoCantidad(p ? p.huevos : 12)}</label>
      <p class="prevision-encargo pequeno" data-prevision aria-live="polite"></p>
      <label>Nota (opcional) <input name="nota" maxlength="200" autocomplete="off" placeholder="Para el sábado…" value="${esc(p?.nota ?? '')}"></label>
      <label>Encargado el <input type="date" name="fecha" value="${p ? p.fecha : hoy()}" max="${hoy()}" required></label>
      <p class="pequeno suave">Cuando haya huevos suficientes en stock te avisará al entrar en la app y en Inicio. Se entrega desde la lista de encargos con «Entregar», que apunta la venta.</p>`,
    alAbrir(form) {
      const cambio = () => {
        const nuevo = form.comprador.value === 'nuevo';
        $('[data-nuevo]', form).hidden = !nuevo;
        form.nuevo_nombre.required = nuevo;
        if (nuevo) form.nuevo_nombre.focus();
      };
      form.comprador.addEventListener('change', cambio);
      cambio();
      const prever = () => { $('[data-prevision]', form).innerHTML = textoPrevision(pd, leerCantidad(form), antes, previos.length); };
      form.cant_n.addEventListener('input', prever);
      form.cant_u.addEventListener('change', prever);
      prever();
    },
    async guardar(form) {
      const huevos = leerCantidad(form);
      if (huevos <= 0) throw new ErrorApi('Indica una cantidad mayor que cero');
      let compradorId = form.comprador.value;
      if (compradorId === 'nuevo') {
        const nombre = form.nuevo_nombre.value.trim();
        if (!nombre) throw new ErrorApi('Escribe el nombre del nuevo comprador');
        const c = await api('compradores.php', { method: 'POST', body: { nombre, precio_docena_cent: +estado.ajustes.precio_min_cent } });
        estado.compradores.push({ ...c, ventas: 0 });
        form.comprador.insertAdjacentHTML('afterbegin', `<option value="${c.id}">${esc(c.nombre)}</option>`);
        form.comprador.value = String(c.id);
        $('[data-nuevo]', form).hidden = true;
        form.nuevo_nombre.required = false;
        compradorId = c.id;
      }
      const body = { fecha: form.fecha.value, comprador_id: Number(compradorId), huevos, nota: form.nota.value };
      if (p) await api('pedidos.php', { method: 'PUT', body: { ...body, id: p.id } });
      else await api('pedidos.php', { method: 'POST', body });
      aviso(p ? 'Encargo actualizado' : '📋 Encargo apuntado');
      refrescar();
    },
    borrar: p ? async () => {
      await api(`pedidos.php?id=${p.id}`, { method: 'DELETE' });
      aviso('Encargo borrado');
      refrescar();
    } : null,
  });
}

function filaPedido(p) {
  estado.cache.pedidos.set(p.id, p);
  return `
    <li class="fila pulsable${p.listo ? ' listo' : ''}" data-accion="editar-pedido" data-id="${p.id}" tabindex="0" role="button">
      <div class="princ">
        <strong>${esc(p.comprador)} · ${docenas(p.huevos)}</strong>
        <span class="sub">Encargado el ${fmtFechaCorta(p.fecha)}${p.nota ? ` · ${esc(p.nota)}` : ''}${autorTxt(p)}</span>
      </div>
      <div class="botones-fila">
        ${p.listo ? '<span class="estado listo">✅ Hay huevos</span>' : `<span class="estado falta"${p.prevision ? ` title="Previsión con el ritmo de puestas de las últimas semanas (contando los encargos anteriores)${p.prevision_neta ? `; descontando el autoconsumo, hacia el ${esc(fmtFechaCorta(p.prevision_neta))}` : ''}"` : ''}>⏳ Faltan ${huevosTxt(p.faltan)}${p.prevision ? ` · hacia el ${esc(fmtFechaCorta(p.prevision))}` : ''}</span>`}
        <button type="button" class="btn btn-peq btn-venta" data-accion="entregar-pedido" data-id="${p.id}">Entregar</button>
      </div>
    </li>`;
}

/** Tarjeta de encargos: en Ventas, con alta y entregados recientes; en Inicio, solo si hay pendientes. */
export function htmlEncargos(pd, inicio = false) {
  if (!pd || (inicio && !pd.pendientes.length)) return '';
  const n = pd.pendientes.length, listos = pd.pendientes.filter((p) => p.listo).length;
  return `
    <section class="tarjeta bloque encargos${listos ? ' con-listos' : ''}${inicio ? '' : ' compacta'}">
      <div class="cabecera-bloque"><h2>📋 Encargos${n ? ` <span class="suave pequeno">${n} ${n === 1 ? 'pendiente' : 'pendientes'}${listos ? ` · ${listos} con huevos` : ''}</span>` : inicio ? '' : ' <span class="suave pequeno">ninguno pendiente</span>'}</h2>
        ${inicio ? '<a href="#ventas">Ver</a>' : '<button class="btn btn-peq btn-venta" data-accion="nuevo-pedido">+ Encargo</button>'}</div>
      ${n ? `<ul class="lista">${pd.pendientes.map(filaPedido).join('')}</ul>` : inicio ? '<p class="vacio">No hay encargos pendientes.</p>' : ''}
      ${!inicio && (pd.n_entregados || pd.pendientes.length) ? `<details class="entregados"><summary class="pequeno">Entregados recientemente</summary>${pd.entregados.length ? `<ul class="lista">${pd.entregados.map(filaEntregado).join('')}</ul>` : ''}
        <p class="ver-todos"><button type="button" class="btn btn-peq" data-accion="todos-pedidos">📋 Ver todos los encargos</button></p></details>` : ''}
    </section>`;
}

function filaEntregado(p) {
  return `
    <li class="fila"><div class="princ"><strong>${esc(p.comprador)} · ${docenas(p.huevos)}</strong>
      <span class="sub">Encargado el ${fmtFechaCorta(p.fecha)} · entregado el ${fmtFechaCorta(p.entregado)}${p.nota ? ` · ${esc(p.nota)}` : ''}${autorTxt(p)}</span></div>
      <div class="der"><span class="estado listo">✅ Entregado</span>${p.venta_id ? `<button type="button" class="btn btn-peq btn-enlace" data-accion="enlace-huevera" data-id="${p.venta_id}">🔗 Enlace</button>` : ''}</div></li>`;
}

/** Ventana con todos los encargos (pendientes y entregados), paginada. */
export async function abrirTodosPedidos() {
  const todos = await api('pedidos.php?accion=todos');
  const pend = todos.filter((p) => !p.entregado).length;
  const fila = (p) => p.entregado ? filaEntregado(p) : `
    <li class="fila pulsable" data-accion="editar-pedido" data-id="${p.id}" tabindex="0" role="button">
      <div class="princ"><strong>${esc(p.comprador)} · ${docenas(p.huevos)}</strong>
        <span class="sub">Encargado el ${fmtFechaCorta(p.fecha)}${p.nota ? ` · ${esc(p.nota)}` : ''}${autorTxt(p)}</span></div>
      <div class="der"><span class="estado falta">⏳ Pendiente</span></div></li>`;
  todos.filter((p) => !p.entregado).forEach((p) => estado.cache.pedidos.set(p.id, p));
  const dlg = document.createElement('dialog');
  dlg.className = 'ventana-ajustes';
  dlg.innerHTML = `
    <div class="ventana-cab"><h2>📋 Todos los encargos</h2>
      <button type="button" class="btn btn-icono" data-s="cerrar" aria-label="Cerrar">✕</button></div>
    <div class="ventana-cuerpo">
      <p class="pequeno suave">${todos.length} ${todos.length === 1 ? 'encargo' : 'encargos'}: ${pend} ${pend === 1 ? 'pendiente' : 'pendientes'} y ${todos.length - pend} ${todos.length - pend === 1 ? 'entregado' : 'entregados'}. Primero los pendientes; luego los entregados, del más reciente al más antiguo.</p>
      ${todos.length ? htmlListaPaginada('todos-pedidos', todos.length + ':' + (todos[0]?.id ?? ''), todos, fila) : '<p class="vacio">Todavía no hay encargos.</p>'}
    </div>`;
  document.body.append(dlg);
  dlg.addEventListener('close', () => dlg.remove());
  // La delegación general solo escucha en #vista: aquí se atienden «Ver más» y abrir un pendiente.
  const pulsar = (b) => {
    if (b.dataset.accion === 'ver-mas') return verMas(b.dataset.lista);
    if (b.dataset.accion === 'enlace-huevera') return abrirEnlaceHuevera(Number(b.dataset.id)).catch((e) => { if (e.status !== 401) aviso(e.message, true); });
    dlg.close();
    dialogoPedido(estado.cache.pedidos.get(Number(b.dataset.id))).catch((e) => { if (e.status !== 401) aviso(e.message, true); });
  };
  dlg.addEventListener('click', (ev) => {
    if (ev.target === dlg || ev.target.closest('[data-s="cerrar"]')) return dlg.close();
    const b = ev.target.closest('[data-accion]');
    if (b) pulsar(b);
  });
  dlg.addEventListener('keydown', (ev) => {
    if ((ev.key === 'Enter' || ev.key === ' ') && ev.target.matches('li[data-accion]')) { ev.preventDefault(); pulsar(ev.target); }
  });
  dlg.showModal();
}

/** Al entrar (administradores): avisa una vez por encargo de los que ya se pueden entregar con el stock actual. */
export async function avisarEncargos() {
  if (!estado.admin || estado.real || $('dialog[open]')) return;
  let pd;
  try { pd = await api('pedidos.php'); } catch { return; }
  const clave = (p) => `ponedero-encargo-listo-${p.id}`;
  const nuevos = pd.pendientes.filter((p) => p.listo && !localStorage.getItem(clave(p)));
  if (!nuevos.length || $('dialog[open]')) return;
  nuevos.forEach((p) => localStorage.setItem(clave(p), '1'));
  await new Promise((fin) => {
    const dlg = abrirDialogo({
      titulo: nuevos.length > 1 ? '📋 ¡Ya hay huevos para estos encargos!' : '📋 ¡Ya hay huevos para un encargo!',
      tono: 'venta',
      textoGuardar: 'Ver encargos',
      html: `
        <p>Con el stock de ahora (${huevosTxt(pd.stock)}) ya se puede entregar:</p>
        <ul class="lista">${nuevos.map((p) => `<li class="fila"><div class="princ"><strong>${esc(p.comprador)} · ${docenas(p.huevos)}</strong>
          <span class="sub">Encargado el ${fmtFechaCorta(p.fecha)}${p.nota ? ` · ${esc(p.nota)}` : ''}</span></div></li>`).join('')}</ul>`,
      guardar() { location.hash = '#ventas'; },
    });
    $('[data-d="cancelar"]', dlg).textContent = 'Cerrar';
    dlg.addEventListener('close', fin);
  });
}
