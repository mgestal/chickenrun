// Salidas (venta, regalo, autoconsumo y descarte): diálogos, origen de los huevos y fila.
import { api, ErrorApi } from '../nucleo/api.js';
import { abrirDialogo, autorTxt, campoCantidad, campoFecha, leerCantidad, tituloDia } from '../nucleo/componentes.js';
import { cargarAjustes, cargarCompradores, estado, opcionesPrecioSalida } from '../nucleo/estado.js';
import { refrescar } from '../nucleo/router.js';
import { $, $$, aviso, docenas, esc, euros, fmtFechaCorta, fmtNum, hoy, huevosTxt } from '../nucleo/util.js';
import { extrasDia } from './dia.js';
import { abrirEnlaceHuevera } from './enlace.js';
import { chipFrescura, frescuraSalida, lineaLotesSalida } from './frescura.js';
import { motivoDescarte, MOTIVOS_DESCARTE, origenSalidaTxt } from './movimientos.js';

/** Huevos que comemos en casa (Inicio, calendario y acceso directo «Añadir autoconsumo»): una venta gratis
 *  al comprador de autoconsumo. Lo puede apuntar cualquier usuario (api/autoconsumo.php).
 *  dia: abierto desde el calendario (fecha fija y lo anotado ese día). reg: uno propio para corregirlo o borrarlo.
 *  gastar: origen de los huevos que envejecen (aviso de Inicio): se proponen los más antiguos de ese origen. */
export async function dialogoAutoconsumo(fecha = hoy(), dia = false, reg = null, gastar = null) {
  const [info, extra] = await Promise.all([api('autoconsumo.php'), dia ? extrasDia(fecha, 'autoconsumo') : null]);
  let bloqueaOrigen = false;
  abrirDialogo({
    titulo: reg ? 'Corregir autoconsumo' : dia ? tituloDia(fecha) : '🍳 Huevos para casa',
    tono: 'venta',
    html: `
      ${extra?.html ?? ''}
      ${campoFecha(reg ? reg.fecha : fecha, dia)}
      <label>${reg ? 'Huevos para casa' : '¿Cuántos huevos cogéis para casa?'}
        <div class="contador">
          <button type="button" class="btn" data-paso="-1" aria-label="Uno menos">−</button>
          <input type="number" name="huevos" min="1" max="1000" step="1" inputmode="numeric" value="${reg ? reg.huevos : 1}" required>
          <button type="button" class="btn" data-paso="1" aria-label="Uno más">+</button>
        </div>
      </label>
      ${campoOrigen(reg ? { antiguedad: reg.antiguedad, origen: reg.origen, completar: !!reg.completar, propios: reg.propios_fijos }
        : { antiguedad: gastar ? 'antiguos' : 'recientes', origen: gastar ?? 'propios', completar: false })}
      <p class="aviso-linea" data-stock></p>
      <label>Observaciones
        <textarea name="nota" rows="2" maxlength="300" placeholder="Opcional: para qué, algún huevo roto…">${esc(reg?.nota ?? '')}</textarea></label>
      <p class="pequeno suave">Ahora hay <strong>${info.stock}</strong> huevos en stock${info.hoy ? ` · hoy ya se han apuntado ${info.hoy} para casa` : ''}.
        Se descuentan del stock como autoconsumo (sin cobrar).</p>
      ${reg?.autor ? `<p class="pequeno suave">Apuntado por ${esc(reg.autor_emoji)} ${esc(reg.autor)}.</p>` : ''}`,
    alAbrir(form, dlg) {
      extra?.alAbrir(form, dlg);
      const actualizar = () => {
        const c = comprobarOrigen(form, parseInt(form.huevos.value, 10) || 0, info.por_origen, reg, info.viejos);
        bloqueaOrigen = c.bloquea;
        $('[data-stock]', form).textContent = c.texto;
      };
      $$('[data-paso]', form).forEach((b) => b.addEventListener('click', () => {
        form.huevos.value = Math.max(1, (parseInt(form.huevos.value, 10) || 0) + Number(b.dataset.paso));
        actualizar();
      }));
      form.addEventListener('input', actualizar);
      form.addEventListener('change', actualizar);
      actualizar();
    },
    async guardar(form) {
      const huevos = parseInt(form.huevos.value, 10);
      if (!(huevos > 0)) throw new ErrorApi('Indica al menos 1 huevo');
      if (bloqueaOrigen) throw new ErrorApi($('[data-stock]', form).textContent.replace(/^⚠️ /, ''));
      const origen = origenDeForm(form);
      try {
        return await guardarAutoconsumo(form, huevos, origen);
      } catch (e) { avisoOrigenServidor(form, e); throw e; }
    },
    borrar: reg ? async () => {
      const r = await api(`autoconsumo.php?id=${reg.id}`, { method: 'DELETE' });
      aviso(`Autoconsumo borrado · quedan ${r.stock} en stock`);
      refrescar();
    } : null,
  });

  async function guardarAutoconsumo(form, huevos, origen) {
    if (reg) {
      const r = await api('autoconsumo.php', { method: 'PUT', body: { id: reg.id, fecha: form.fecha.value, huevos, nota: form.nota.value, ...origen } });
      aviso(`Autoconsumo corregido · quedan ${r.stock} en stock`);
      refrescar();
      return;
    }
    const r = await api('autoconsumo.php', { method: 'POST', body: { fecha: form.fecha.value, huevos, nota: form.nota.value, ...origen } });
    aviso(`🍳 ${huevos} ${huevos === 1 ? 'huevo' : 'huevos'} para casa · quedan ${r.stock} en stock`);
    refrescar();
  }
}

/**
 * Fila «Antigüedad · Origen» bajo la cantidad, la casilla «Completar» (visible si falta stock del origen) y,
 * con el origen «Ambos» (mixto), cuántos son propios (el resto, recibidos).
 */
function campoOrigen({ antiguedad, origen, completar, propios = null }) {
  const opc = (lista, sel) => lista.map(([k, t]) => `<option value="${k}" ${k === sel ? 'selected' : ''}>${t}</option>`).join('');
  const mixto = origen === 'mixto';
  return `
      <div class="fila-origen">
        <label>Antigüedad <select name="antiguedad">${opc([['antiguos', 'Más antiguos'], ['recientes', 'Más recientes']], antiguedad)}</select></label>
        <label>Origen <select name="origen">${opc([['propios', 'Propios'], ['recibidos', 'Recibidos'], ['mixto', 'Ambos']], origen || 'propios')}</select></label>
      </div>
      <div class="fila-mixto" data-mixto ${mixto ? '' : 'hidden'}>
        <label>🥚 Propios <input type="number" name="propios" min="1" step="1" inputmode="numeric" value="${mixto && propios ? propios : ''}"></label>
        <span class="mixto-rec">+ 🔵 <b data-mixto-rec>—</b> recibidos</span>
      </div>
      <label class="check" data-completar ${completar ? '' : 'hidden'}><input type="checkbox" name="completar" ${completar ? 'checked' : ''}>
        <span>Si no hay bastantes, completar con huevos <b data-otro>${origen === 'recibidos' ? 'propios' : 'recibidos'}</b></span></label>`;
}

/**
 * Comprueba la cantidad contra el stock del origen elegido (por: {propios, recibidos} de hoy; previo: la salida
 * que se edita, cuyos huevos vuelven al stock). Muestra la casilla «Completar» si faltan y devuelve
 * {texto, bloquea}: el aviso para la ventana y si no se puede guardar.
 */
function comprobarOrigen(form, h, por, previo = null, viejos = null) {
  const c = comprobarOrigenStock(form, h, por, previo);
  const o = form.origen.value;
  const n = viejos?.[o] ?? 0;
  if (!c.bloquea && n > 0 && form.antiguedad.value === 'recientes') {
    c.texto += ` · 💡 Hay ${huevosTxt(n)} ${o} de más de 21 días: con «Más antiguos» salen antes.`;
  }
  return c;
}

/** Datos de origen de una salida para la API: con «Ambos» (mixto), también cuántos son propios. */
function origenDeForm(form) {
  const o = { antiguedad: form.antiguedad.value, origen: form.origen.value, completar: form.completar.checked };
  if (o.origen === 'mixto') { o.propios = parseInt(form.propios.value, 10) || 0; o.completar = false; }
  return o;
}

function comprobarOrigenStock(form, h, por, previo) {
  const o = form.origen.value;
  const otro = o === 'recibidos' ? 'propios' : 'recibidos';
  // Huevos de la salida que se edita que vuelven al stock de cada origen (los de una mixta, según su reparto).
  const devuelve = (k) => {
    if (!previo || previo.fecha > hoy()) return 0;
    if (previo.origen === 'mixto') return k === 'propios' ? previo.propios_fijos : previo.huevos - previo.propios_fijos;
    return previo.origen === k || previo.origen === '' ? previo.huevos : 0;
  };
  const caja = $('[data-mixto]', form);
  caja.hidden = o !== 'mixto';
  if (o === 'mixto') return comprobarMixto(form, h, { propios: Math.max(0, por.propios + devuelve('propios')), recibidos: Math.max(0, por.recibidos + devuelve('recibidos')) });
  const total = por.propios + por.recibidos + (previo && previo.fecha <= hoy() ? previo.huevos : 0);
  $('[data-otro]', form).textContent = otro;
  const hay = Math.max(0, por[o] + devuelve(o));
  const nombre = o === 'propios' ? 'propios' : 'recibidos';
  const falta = h > hay;
  const comp = $('[data-completar]', form);
  if (falta) comp.hidden = false;
  else if (!form.completar.checked) comp.hidden = true;
  const err = form.closest('dialog')?.querySelector('.error');
  if (err && (!falta || form.completar.checked)) err.textContent = '';   // el aviso anterior ya no vale
  if (!falta) return { texto: `Huevos ${nombre} disponibles: ${huevosTxt(hay)} (${docenas(hay)})`, bloquea: false };
  if (form.completar.checked) {
    return { texto: h > total ? `⚠️ Solo hay ${huevosTxt(Math.max(0, total))} en stock entre los dos orígenes.`
      : `Hay ${huevosTxt(hay)} ${nombre}; el resto (${h - hay}) saldrá de los ${otro}.`, bloquea: false };
  }
  return { texto: `⚠️ ${hay ? `Solo hay ${huevosTxt(hay)} ${nombre}` : `No hay huevos ${nombre}`}. Baja la cantidad, cambia el origen o marca «completar».`, bloquea: true };
}

/** Salida mixta («Ambos»): comprueba el reparto (propios del campo; el resto, recibidos) contra lo que hay de cada uno. */
function comprobarMixto(form, h, hay) {
  $('[data-completar]', form).hidden = true;
  form.completar.checked = false;
  const campo = form.propios;
  campo.max = Math.max(1, h - 1);
  // Al elegir el reparto por primera vez: todos los propios que haya (dejando al menos 1 recibido).
  if (campo.value === '' && h >= 2) campo.value = Math.min(Math.max(1, h - 1), Math.max(1, Math.max(hay.propios, h - hay.recibidos)));
  let p = parseInt(campo.value, 10);
  if (p > h - 1 && h >= 2) { p = h - 1; campo.value = p; }
  const rec = h - (p || 0);
  $('[data-mixto-rec]', form).textContent = p > 0 && rec > 0 ? fmtNum(rec) : '—';
  if (h < 2) return { texto: '⚠️ Con propios y recibidos hacen falta al menos 2 huevos.', bloquea: true };
  if (!(p >= 1) || rec < 1) return { texto: `⚠️ Indica cuántos son propios: de 1 a ${h - 1}.`, bloquea: true };
  const faltan = [];
  if (p > hay.propios) faltan.push(hay.propios ? `solo hay ${huevosTxt(hay.propios)} propios` : 'no hay huevos propios');
  if (rec > hay.recibidos) faltan.push(hay.recibidos ? `solo hay ${huevosTxt(hay.recibidos)} recibidos` : 'no hay huevos recibidos');
  if (faltan.length) return { texto: `⚠️ No llega para ese reparto: ${faltan.join(' y ')}.`, bloquea: true };
  return { texto: `Salen ${fmtNum(p)} propios (hay ${fmtNum(hay.propios)}) y ${fmtNum(rec)} recibidos (hay ${fmtNum(hay.recibidos)}).`, bloquea: false };
}

/** Si el servidor dice que falta stock del origen (409), enseña la casilla «Completar». */
function avisoOrigenServidor(form, e) {
  if (e instanceof ErrorApi && e.status === 409 && /Completar con huevos/.test(e.message)) $('[data-completar]', form).hidden = false;
}

// Con `pedido`, la venta entrega ese encargo: comprador y cantidad vienen del encargo.
// `modo` ('regalo' | 'autoconsumo' | 'descarte') abre el mismo formulario ya preparado: regalo = gratis a un comprador normal;
// autoconsumo = al comprador de autoconsumo (si no existe, se crea); descarte = huevos tirados, con motivo y sin comprador.
// `ini`: valores iniciales de una salida nueva ({comprador, huevos, origen, motivo}), p. ej. «Descartar N fuera de fecha preferente» o la ficha del comprador.
export async function dialogoVenta(v = null, fecha = null, dia = false, pedido = null, modo = null, ini = null) {
  const [, , stockHoy, extra] = await Promise.all([cargarAjustes(), cargarCompradores(), api('informes.php?tipo=stock'),
    dia ? extrasDia(fecha, modo === 'regalo' || modo === 'descarte' ? modo : 'venta') : null]);
  // Tipo de salida: venta y regalo se distinguen por el precio («🎁 Gratis (regalo)» es la primera opción del desplegable);
  // el autoconsumo y el descarte son siempre gratis y no muestran precio.
  const tipo = modo ?? (v ? (v.descarte ? 'descarte' : v.autoconsumo ? 'autoconsumo' : v.gratis ? 'regalo' : 'venta') : 'venta');
  const desc = tipo === 'descarte';
  const comps = estado.compradores;
  if (modo === 'autoconsumo' && !comps.some((c) => c.autoconsumo)) {
    const nombre = comps.some((c) => c.nombre.toLowerCase() === 'autoconsumo') ? 'Casa' : 'Autoconsumo';
    const c = await api('compradores.php', { method: 'POST', body: { nombre, precio_docena_cent: 0, autoconsumo: true } });
    comps.push({ ...c, autoconsumo: 1, ventas: 0 });
  }
  const normal = (c) => !c.autoconsumo;
  const ultimoNormal = comps.find((c) => c.id === estado.ultimoComprador && normal(c));
  const compSel = v ? v.comprador_id : pedido ? pedido.comprador_id
    : modo === 'autoconsumo' ? comps.find((c) => c.autoconsumo).id
    : ini?.comprador ? ini.comprador
    : (ultimoNormal ?? comps.find(normal) ?? comps[0])?.id;   // venta o regalo: el último comprador normal (no autoconsumo)
  const precioIni = v ? v.precio_docena_cent : (comps.find((c) => c.id === compSel)?.precio_docena_cent ?? +estado.ajustes.precio_min_cent);
  const origenIni = v ? { antiguedad: v.antiguedad, origen: v.origen, completar: !!v.completar, propios: v.propios_fijos }
    : { antiguedad: tipo === 'autoconsumo' ? 'recientes' : 'antiguos', origen: ini?.origen ?? 'propios', completar: false };
  let bloqueaOrigen = false;

  abrirDialogo({
    titulo: dia ? tituloDia(fecha) : v ? 'Editar salida' : pedido ? `Entregar encargo de ${pedido.comprador}`
      : modo === 'regalo' ? '🎁 Nuevo regalo' : modo === 'autoconsumo' ? '🍳 Nuevo autoconsumo' : desc ? '🗑️ Descartar huevos' : 'Nueva venta',
    tono: desc ? 'gasto' : 'venta',
    textoGuardar: pedido ? 'Entregar' : 'Guardar',
    html: `
      ${extra?.html ?? ''}
      ${pedido ? `<p class="pequeno">📋 Encargado el ${fmtFechaCorta(pedido.fecha)}${pedido.nota ? `: ${esc(pedido.nota)}` : ''}. Al guardar la venta, el encargo queda entregado.</p>` : ''}
      ${v?.encargo_fecha ? `<p class="pequeno">📋 Viene del encargo del ${fmtFechaCorta(v.encargo_fecha)}${v.encargo_nota ? `: ${esc(v.encargo_nota)}` : ''}. Si borras la venta, el encargo vuelve a estar pendiente.</p>` : ''}
      ${campoFecha(v ? v.fecha : fecha ?? hoy(), dia, false)}
      ${desc ? `<input type="hidden" name="comprador" value="">
      <label>Motivo <select name="motivo">${Object.entries(MOTIVOS_DESCARTE).map(([k, t]) =>
        `<option value="${k}" ${k === (v?.motivo || ini?.motivo || 'pasado') ? 'selected' : ''}>${t}</option>`).join('')}</select></label>` : `
      <label>Comprador
        <select name="comprador" required>
          ${comps.map((c) => `<option value="${c.id}" ${c.id === compSel ? 'selected' : ''}>${esc(c.nombre)}</option>`).join('')}
          <option value="nuevo" ${comps.length ? '' : 'selected'}>➕ Añadir nuevo…</option>
        </select>
      </label>`}
      <div class="rejilla" data-nuevo hidden>
        <label>Nombre del nuevo comprador <input name="nuevo_nombre" maxlength="60" autocomplete="off"></label>
        <p class="pequeno suave">El precio elegido abajo será su precio por defecto.</p>
      </div>
      <label>Cantidad ${campoCantidad(v ? v.huevos : pedido ? pedido.huevos : ini?.huevos ?? 12)}</label>
      ${campoOrigen(origenIni)}
      ${v ? lineaLotesSalida(v) : ''}
      ${v && !v.autoconsumo && !v.descarte ? '<button type="button" class="btn btn-peq btn-enlace" data-huevera>🔗 Enlace de la huevera</button>' : ''}
      <label data-precio>Precio <select name="precio">${opcionesPrecioSalida(precioIni, tipo === 'regalo')}</select></label>
      <input type="checkbox" name="gratis" hidden ${tipo === 'regalo' ? 'checked' : ''}>
      <label>Observaciones
        <textarea name="nota" rows="2" maxlength="300" placeholder="${desc ? 'Opcional: qué pasó…' : 'Opcional: para quién, algún huevo roto…'}">${esc(v?.nota ?? '')}</textarea></label>
      ${desc ? '<p class="pequeno suave">Restan del stock, pero no cuentan como venta, regalo ni consumo. Se anota también en el diario.</p>' : ''}
      <div class="resumen-total"><span data-cant></span><span data-total></span></div>
      <p class="aviso-linea" data-stock></p>`,
    alAbrir(form, dlg) {
      extra?.alAbrir(form, dlg);
      $('[data-huevera]', form)?.addEventListener('click', () => abrirEnlaceHuevera(v.id).catch((e) => { if (e.status !== 401) aviso(e.message, true); }));
      const bloqueNuevo = $('[data-nuevo]', form);
      const actualizar = () => {
        const h = leerCantidad(form);
        const auto = !!estado.compradores.find((x) => x.id === Number(form.comprador.value))?.autoconsumo;
        form.gratis.checked = auto || desc || form.precio.value === 'gratis';
        form.precio.disabled = auto || desc;
        const gratis = form.gratis.checked;
        $('[data-precio]', form).hidden = auto || desc;        // autoconsumo y descarte: sin precio
        const total = gratis ? 0 : Math.round(h * Number(form.precio.value) / 12);
        $('[data-cant]', form).textContent = h > 0 ? `${huevosTxt(h)} · ${docenas(h)}` : '—';
        $('[data-total]', form).textContent = desc ? 'Descarte' : auto ? 'Autoconsumo' : gratis ? 'Gratis' : euros(total);
        const c = comprobarOrigen(form, h, stockHoy.por_origen, v, stockHoy.viejos);
        bloqueaOrigen = c.bloquea;
        $('[data-stock]', form).textContent = c.texto;
      };
      const cambioComprador = () => {
        const nuevo = form.comprador.value === 'nuevo';
        bloqueNuevo.hidden = !nuevo;
        form.nuevo_nombre.required = nuevo;
        if (nuevo) { form.nuevo_nombre.focus(); return; }
        const c = estado.compradores.find((x) => x.id === Number(form.comprador.value));
        if (c) { form.precio.innerHTML = opcionesPrecioSalida(c.precio_docena_cent, form.precio.value === 'gratis'); }
        actualizar();
      };
      form.comprador.addEventListener('change', cambioComprador);
      form.addEventListener('input', actualizar);
      form.addEventListener('change', actualizar);
      if (form.comprador.value === 'nuevo') cambioComprador();
      actualizar();
      if (desc && ini) form.cant_n.focus();
    },
    async guardar(form) {
      const huevos = leerCantidad(form);
      if (huevos <= 0) throw new ErrorApi('Indica una cantidad mayor que cero');
      if (bloqueaOrigen) throw new ErrorApi($('[data-stock]', form).textContent.replace(/^⚠️ /, ''));
      // Gratis: sin precio (el servidor guarda el del comprador); para un comprador nuevo, el precio inicial.
      const precio = form.precio.value === 'gratis' ? null : Number(form.precio.value);
      let compradorId = form.comprador.value;
      if (compradorId === 'nuevo') {
        const nombre = form.nuevo_nombre.value.trim();
        if (!nombre) throw new ErrorApi('Escribe el nombre del nuevo comprador');
        const c = await api('compradores.php', { method: 'POST', body: { nombre, precio_docena_cent: precio ?? precioIni } });
        estado.compradores.push({ ...c, ventas: 0 });
        // Si la venta falla después, el comprador ya queda seleccionado y no se duplica.
        form.comprador.insertAdjacentHTML('afterbegin', `<option value="${c.id}">${esc(c.nombre)}</option>`);
        form.comprador.value = String(c.id);
        $('[data-nuevo]', form).hidden = true;
        form.nuevo_nombre.required = false;
        compradorId = c.id;
        aviso(`Comprador «${c.nombre}» añadido`);
      }
      const body = {
        fecha: form.fecha.value,
        comprador_id: Number(compradorId),
        huevos,
        precio_docena_cent: precio,
        gratis: form.gratis.checked,
        nota: form.nota.value,
        ...origenDeForm(form),
      };
      if (pedido) body.pedido_id = pedido.id;
      if (desc) { body.descarte = true; body.motivo = form.motivo.value; delete body.comprador_id; }
      try {
        if (v) await api('ventas.php', { method: 'PUT', body: { ...body, id: v.id } });
        else await api('ventas.php', { method: 'POST', body });
      } catch (e) { avisoOrigenServidor(form, e); throw e; }
      if (!desc) estado.ultimoComprador = Number(compradorId);
      const auto = !!estado.compradores.find((c) => c.id === Number(compradorId))?.autoconsumo;
      aviso(v ? 'Salida actualizada' : pedido ? '📋 Encargo entregado' : desc ? `🗑️ Descartados ${huevosTxt(huevos)}` : auto ? '🍳 Autoconsumo guardado' : body.gratis ? '🎁 Regalo guardado' : 'Venta guardada');
      refrescar();
    },
    borrar: v ? async () => {
      await api(`ventas.php?id=${v.id}`, { method: 'DELETE' });
      aviso('Salida borrada');
      refrescar();
    } : null,
  });
}

const badgeVenta = (v) => (v.descarte ? '<span class="estado descarte">Descarte</span>' : v.autoconsumo ? '<span class="estado auto">Autoconsumo</span>' : v.gratis ? '<span class="estado gratis">Gratis</span>' : '');

export function filaVenta(v) {
  estado.cache.ventas.set(v.id, v);
  return `
    <li class="fila pulsable" data-accion="editar-venta" data-id="${v.id}" tabindex="0" role="button">
      <div class="princ">
        <strong>${v.descarte ? `🗑️ Descarte · ${esc(motivoDescarte(v.motivo))}` : esc(v.comprador)}</strong>
        <span class="sub">${fmtFechaCorta(v.fecha)} · ${docenas(v.huevos)}${v.gratis ? '' : ` · ${euros(v.precio_docena_cent)}/doc.`}${origenSalidaTxt(v)}${autorTxt(v)}${v.nota ? ` · 📝 ${esc(v.nota)}` : ''}</span>
        ${v.encargo_fecha ? `<span class="sub sub-encargo">📋 Encargo del ${fmtFechaCorta(v.encargo_fecha)}${v.encargo_nota ? `: ${esc(v.encargo_nota)}` : ''}</span>` : ''}
        ${chipFrescura(frescuraSalida(v))}
      </div>
      <div class="der">${v.gratis ? badgeVenta(v) : `<span class="importe venta">${euros(v.total_cent)}</span>`}${v.autoconsumo || v.descarte ? '' : `<button type="button" class="btn btn-peq btn-enlace" data-accion="enlace-huevera" data-id="${v.id}" title="Enlace a la huevera, con código QR">🔗 Enlace</button>`}</div>
    </li>`;
}
