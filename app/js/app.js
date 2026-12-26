/* Ponedero — aplicación (JavaScript sin dependencias) */
'use strict';

// ======================================================================
// Utilidades
// ======================================================================
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];

const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const pad = (n) => String(n).padStart(2, '0');
const iso = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const deIso = (s) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
const hoy = () => iso(new Date());
const sumarDias = (s, n) => { const d = deIso(s); d.setDate(d.getDate() + n); return iso(d); };
const sumarMeses = (s, n) => { const d = deIso(s); return iso(new Date(d.getFullYear(), d.getMonth() + n, 1)); };
const inicioMes = (s) => s.slice(0, 8) + '01';
const finMes = (s) => { const d = deIso(s); return iso(new Date(d.getFullYear(), d.getMonth() + 1, 0)); };
const lunesDe = (s) => { const d = deIso(s); d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); return iso(d); };

const fmtFecha = (s) => deIso(s).toLocaleDateString('es-ES', { day: 'numeric', month: 'short', year: 'numeric' });
const diaMes = (s) => deIso(s).toLocaleDateString('es-ES', { day: 'numeric', month: 'short' });
const fmtFechaCorta = (s) => deIso(s).toLocaleDateString('es-ES', { weekday: 'short', day: 'numeric', month: 'short' });
const fmtNum = (n) => Number(n).toLocaleString('es-ES');

const euros = (c) => (Number(c) / 100).toLocaleString('es-ES', { style: 'currency', currency: 'EUR' });
const eurosPlano = (c) => (Number(c) / 100).toLocaleString('es-ES', { minimumFractionDigits: 2, maximumFractionDigits: 2, useGrouping: false });

/** "12,50" | "12.5" | "12" | "1.234,50" → céntimos (int) o null. */
function parseEuros(texto) {
  let s = String(texto).trim().replace(/[\s€]/g, '');
  if (s.includes(',') && s.includes('.')) s = s.replace(/\./g, '');
  s = s.replace(',', '.');
  if (!/^\d+(\.\d{1,2})?$/.test(s)) return null;
  return Math.round(parseFloat(s) * 100);
}

/** Huevos → texto en docenas: 12 → "1 doc.", 6 → "½ doc.", 18 → "1½ doc.", 15 → "1 doc. + 3". */
function docenas(h) {
  h = Number(h);
  const d = Math.floor(h / 12), r = h % 12;
  if (r === 0) return `${d} doc.`;
  if (r === 6) return `${d > 0 ? d : ''}½ doc.`;
  if (d === 0) return `${r} ${r === 1 ? 'huevo' : 'huevos'}`;
  return `${d} doc. + ${r}`;
}
const huevosTxt = (h) => `${fmtNum(h)} ${Number(h) === 1 ? 'huevo' : 'huevos'}`;

function aviso(msg, mal = false) {
  const el = document.createElement('div');
  el.className = 'aviso' + (mal ? ' mal' : '');
  el.textContent = msg;
  $('#avisos').append(el);
  setTimeout(() => el.remove(), mal ? 5000 : 2600);
}

// ======================================================================
// API
// ======================================================================
class ErrorApi extends Error {
  constructor(msg, status) { super(msg); this.status = status; }
}

// Como mucho MAX_PETICIONES a la vez: el hosting gratuito limita los procesos PHP simultáneos por cuenta y,
// si se pasan, el proxy responde 502/503. Las demás esperan turno.
const MAX_PETICIONES = 2;
let peticionesActivas = 0;
const colaPeticiones = [];
async function turnoPeticion() {
  if (peticionesActivas >= MAX_PETICIONES) await new Promise((ok) => colaPeticiones.push(ok));
  peticionesActivas++;
}
function finPeticion() {
  peticionesActivas--;
  colaPeticiones.shift()?.();
}

async function api(ruta, { method = 'GET', body } = {}, intento = 1) {
  const opts = { method, credentials: 'same-origin', cache: 'no-store', headers: { Accept: 'application/json' } };
  if (method !== 'GET') opts.headers['X-Ponedero'] = '1';
  if (body instanceof FormData) opts.body = body;          // subida de ficheros (multipart)
  else if (body !== undefined) {
    opts.headers['Content-Type'] = 'application/json';
    opts.body = JSON.stringify(body);
  }
  let r, texto;
  await turnoPeticion();
  try {
    r = await fetch('api/' + ruta, opts);
    texto = await r.text();
  } catch {
    throw new ErrorApi('No hay conexión con el servidor', 0);
  } finally {
    finPeticion();
  }
  // El proxy de InfinityFree (openresty) da 502/503/504 cuando el PHP tarda o hay demasiadas peticiones a la vez.
  // Las lecturas se reintentan hasta 2 veces con una pequeña espera; las escrituras no (podrían duplicarse).
  if ([502, 503, 504].includes(r.status) && method === 'GET' && intento < 3) {
    await new Promise((ok) => setTimeout(ok, 700 * intento));
    return api(ruta, { method, body }, intento + 1);
  }
  let datos = null;
  try { datos = JSON.parse(texto); } catch {
    // Respuesta que no es JSON. En InfinityFree suele ser su página anti-bots (aes.js / __test):
    // se recarga la página una vez para que el navegador la pase. Si no, se enseña el principio para diagnosticar.
    if (/aes\.js|__test|slowAES/i.test(texto) && !sessionStorage.getItem('ponedero-recarga-antibots')) {
      sessionStorage.setItem('ponedero-recarga-antibots', '1');
      location.reload();
      await new Promise(() => {});                       // no seguir: la página se está recargando
    }
    const trozo = texto.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 160);
    throw new ErrorApi(`Respuesta inesperada del servidor (${r.status}) en ${ruta.split('?')[0]}: ${trozo || 'vacía'}`, r.status);
  }
  sessionStorage.removeItem('ponedero-recarga-antibots');
  if (r.status === 401 && !ruta.startsWith('auth.php')) {
    mostrarLogin('La sesión ha caducado. Vuelve a entrar.');
    throw new ErrorApi('Sesión caducada', 401);
  }
  if (!r.ok) throw new ErrorApi(datos?.error || `Error ${r.status}`, r.status);
  return datos;
}

// ======================================================================
// Estado y datos maestros
// ======================================================================
const estado = {
  usuario: null,
  emoji: '',
  admin: false,
  real: null,          // administrador real cuando se ha «entrado como» otro usuario
  tokenNuevo: null,    // token de copia externa recién creado (se enseña una sola vez en Ajustes → Copias)
  avatares: [],
  rankingModo: 'semana',
  juegosTab: 'apuestas',   // Juegos: pestaña abierta (apuestas | arcade | ranking)
  rankingDesp: 0,   // periodos hacia atrás en el ranking (0 = el actual; ‹ › en el podio)
  ajustes: null,
  compradores: [],
  categorias: [],
  cal: { modo: 'mes', ref: hoy() },
  filtroVentas: null,
  filtroGastos: null,
  filtroInformes: null,
  filtroPuestas: null,
  ventasMedida: 'docenas',
  climaTramo: 'anual',      // Puestas → temperatura y luz: tramo de las barras de relación ('anual' o 'periodo')
  acumSoloPropios: localStorage.getItem('ponedero-acum-propios') === '1',   // Informes → Acumulado del año: solo huevos propios
  balanceSoloPropios: localStorage.getItem('ponedero-balance-propios') === '1',   // Informes → Balance: solo huevos propios
  acumSinAmort: localStorage.getItem('ponedero-acum-sin-amort') === '1',   // Informes → Acumulado del año: sin la amortización
  costeSinAmort: localStorage.getItem('ponedero-coste-sin-amort') === '1',
  superSinAmort: localStorage.getItem('ponedero-super-sin-amort') === '1',   // Informes → Frente al supermercado: sin la amortización
  balanceSinAmort: localStorage.getItem('ponedero-balance-sin-amort') === '1',   // Informes → Balance: sin el inmovilizado
  costeExplica: localStorage.getItem('ponedero-coste-explica') === '1',   // Informes → Coste por docena: explicaciones desplegadas   // Informes → Coste por docena: sin la amortización
  salidasTipos: { venta: true, regalo: false, autoconsumo: false, descarte: false },   // qué salidas se ven en el listado de Salidas
  tiempo: new Map(),       // fecha → {max, min, luz, ith, estres, estresDesde, estresHasta, fuente} (estación u Open-Meteo), según se va pidiendo
  ubicacion: null,         // {lat, lon} del gallinero (viene con el calendario)
  mapaUsuario: '',         // mapa de calor: '' = todos, o id de persona
  personas: null,          // [{id, nombre, emoji}] para el selector del mapa  // gráfica de docenas: añadir las regaladas como segunda barra
  cache: { ventas: new Map(), gastos: new Map(), entradas: new Map(), pedidos: new Map(), gallinas: new Map(), diario: [] },
  diarioMes: inicioMes(hoy()),   // página (mes) del diario que se está viendo
  listas: {},          // listas con «Ver más»: {clave: {firma, n, items, fila}}
};

async function cargarAjustes(forzar = false) {
  if (!estado.ajustes || forzar) estado.ajustes = await api('ajustes.php');
  return estado.ajustes;
}
async function cargarCompradores() {
  estado.compradores = await api('compradores.php');
  return estado.compradores;
}
async function cargarCategorias() {
  estado.categorias = await api('categorias.php');
  return estado.categorias;
}

function preciosPosibles(incluir = null) {
  const a = estado.ajustes;
  const min = +a.precio_min_cent, max = +a.precio_max_cent, paso = Math.max(1, +a.precio_paso_cent);
  const ops = [];
  for (let p = min; p <= max; p += paso) ops.push(p);
  if (incluir != null && !ops.includes(+incluir)) ops.push(+incluir);
  return ops.sort((x, y) => x - y);
}
const opcionesPrecio = (sel) => preciosPosibles(sel).map((p) => `<option value="${p}" ${p === +sel ? 'selected' : ''}>${euros(p)} / docena</option>`).join('');
/** Precios de una salida: primero «Gratis (regalo)» (valor 'gratis'), luego los precios por docena. */
const opcionesPrecioSalida = (sel, gratis) => `<option value="gratis" ${gratis ? 'selected' : ''}>🎁 Gratis (regalo)</option>`
  + preciosPosibles(sel).map((p) => `<option value="${p}" ${!gratis && p === +sel ? 'selected' : ''}>${euros(p)} / docena</option>`).join('');

// ======================================================================
// Diálogos genéricos
// ======================================================================
/**
 * Abre un diálogo con formulario. `guardar(form, dlg)` puede lanzar; el error se muestra dentro.
 * `borrar` (opcional) muestra un botón de borrar con confirmación.
 * `tono`: puesta | venta | entrada | gasto → color del botón Guardar.
 */
function abrirDialogo({ titulo, html, guardar, borrar, alAbrir, textoGuardar = 'Guardar', tono = null }) {
  const dlg = document.createElement('dialog');
  dlg.innerHTML = `
    <form novalidate>
      <h2>${esc(titulo)}</h2>
      ${html}
      <p class="error" role="alert"></p>
      <div class="pie-dialogo">
        ${borrar ? '<button type="button" class="btn btn-peligro izq" data-d="borrar">Borrar</button>' : ''}
        <button type="button" class="btn" data-d="cancelar">Cancelar</button>
        <button type="submit" class="btn ${tono ? 'btn-' + tono : 'btn-primario'}">${esc(textoGuardar)}</button>
      </div>
    </form>`;
  document.body.append(dlg);
  const form = $('form', dlg);
  const err = $('.error', dlg);
  const ocupado = (si) => $$('button', dlg).forEach((b) => { b.disabled = si; });

  dlg.addEventListener('close', () => dlg.remove());
  $('[data-d="cancelar"]', dlg).addEventListener('click', () => dlg.close());

  form.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    err.textContent = '';
    if (!form.reportValidity()) return;
    ocupado(true);
    try {
      const ok = await guardar(form, dlg);
      if (ok !== false) dlg.close();
    } catch (e) {
      if (e.status !== 401) err.textContent = e.message;
    } finally {
      ocupado(false);
    }
  });

  if (borrar) {
    $('[data-d="borrar"]', dlg).addEventListener('click', async () => {
      if (!confirm('¿Seguro que quieres borrarlo?')) return;
      ocupado(true);
      try {
        await borrar();
        dlg.close();
      } catch (e) {
        if (e.status !== 401) err.textContent = e.message;
      } finally {
        ocupado(false);
      }
    });
  }

  dlg.showModal();
  if (alAbrir) alAbrir(form, dlg);
  return dlg;
}

/** Campo de cantidad: número + unidad (huevos, media docena, docena). */
function campoCantidad(huevos = 12) {
  let n = huevos, u = 1;
  if (huevos && huevos % 12 === 0) { n = huevos / 12; u = 12; }
  else if (huevos && huevos % 6 === 0) { n = huevos / 6; u = 6; }
  return `
    <div class="cantidad">
      <input type="number" name="cant_n" min="1" max="10000" step="1" inputmode="numeric" value="${n}" required aria-label="Cantidad">
      <select name="cant_u" aria-label="Unidad">
        <option value="1" ${u === 1 ? 'selected' : ''}>huevos</option>
        <option value="6" ${u === 6 ? 'selected' : ''}>medias docenas</option>
        <option value="12" ${u === 12 ? 'selected' : ''}>docenas</option>
      </select>
    </div>`;
}
const leerCantidad = (form) => (parseInt(form.cant_n.value, 10) || 0) * parseInt(form.cant_u.value, 10);

/** « · 🦊 Ana» si el registro tiene autor. */
const autorTxt = (x) => (x?.autor ? ` · ${esc(x.autor_emoji)} ${esc(x.autor)}` : '');

// ---------------------------------------------------------------- Listas con «Ver más»
/** Elementos por página de las listas (Ajustes → Administración; llega con la sesión). */
const porPagina = () => estado.porPagina || 30;
/** Lista que muestra los porPagina() primeros elementos y «Ver más» añade otros tantos. Vuelve al principio si cambia la firma (el filtro). */
/** Lista paginada con «Ver más»; `envolver` recibe el HTML de las filas (por defecto, una <ul class="lista">). */
function htmlListaPaginada(clave, firma, items, fila, envolver = (h) => `<ul class="lista">${h}</ul>`) {
  const prev = estado.listas[clave];
  const n = prev && prev.firma === firma ? prev.n : porPagina();
  estado.listas[clave] = { firma, n, items, fila, envolver };
  return htmlLista(clave);
}
function htmlLista(clave) {
  const { n, items, fila, envolver } = estado.listas[clave];
  const quedan = items.length - n;
  return `<div data-lista="${clave}">${envolver(items.slice(0, n).map(fila).join(''))}${quedan > 0
    ? `<div class="ver-mas"><button type="button" class="btn" data-accion="ver-mas" data-lista="${clave}">Ver más</button>
        <span class="pequeno suave">${n} de ${items.length}</span></div>` : ''}</div>`;
}
function verMas(clave) {
  const l = estado.listas[clave];
  const caja = $(`[data-lista="${clave}"]`);
  if (!l || !caja) return;
  l.n += porPagina();
  caja.outerHTML = htmlLista(clave);
}

/** Agrupa las recogidas (de la más reciente a la más antigua) por día: [{fecha, huevos, recogidas}]. */
function recogidasPorDia(recogidas) {
  const dias = [];
  for (const r of recogidas) {
    let d = dias.at(-1);
    if (d?.fecha !== r.fecha) dias.push(d = { fecha: r.fecha, huevos: 0, recogidas: [] });
    d.huevos += r.huevos;
    d.recogidas.push(r);
  }
  for (const d of dias) d.recogidas.reverse();   // dentro del día, en el orden en que se apuntaron
  return dias;
}

/** Un día de la lista de recogidas: fecha (n recogidas), la puesta del día y, debajo, cada recogida con quién, huevos, hora y nota. */
function filaRecogida(d) {
  const hora = (r) => (r.creado && r.creado.slice(0, 10) === r.fecha ? r.creado.slice(11, 16) : '');
  const varias = d.recogidas.length > 1;   // con una sola, sus huevos ya son el total del día
  return `
    <li class="fila pulsable fila-dia-recogidas" data-accion="dia" data-fecha="${d.fecha}" tabindex="0" role="button">
      <div class="princ">
        <strong>${tituloDia(d.fecha)}${varias ? ` <span class="sub n-recogidas">(${d.recogidas.length} recogidas)</span>` : ''}</strong>
        <ul class="recogidas-dia">${d.recogidas.map((r) => `<li>
          <span class="sub">${r.autor ? `${esc(r.autor_emoji)} ${esc(r.autor)}` : 'Sin autor'}${varias ? ` · <b class="c-puesta">${huevosTxt(r.huevos)}</b>` : ''}${hora(r) ? ` · ${hora(r)}` : ''}${r.oro ? ' · 🌟' : ''}${r.nota ? ` · 📝 ${esc(r.nota)}` : ''}</span></li>`).join('')}</ul>
      </div>
      <div class="der"><span class="importe c-puesta">${huevosTxt(d.huevos)}</span></div>
    </li>`;
}

// ---------------------------------------------------------------- Día (desde el calendario)
const TIPOS_MOV = [['puesta', '↑ Puesta'], ['venta', '← Venta'], ['regalo', '← Regalo'], ['autoconsumo', '← Autoconsumo (para casa)'], ['descarte', '← Descarte'], ['entrada', '→ Huevos recibidos'], ['diario', '📓 Nota del diario']];
const tipoMovPermitido = (k) => k === 'puesta' || k === 'autoconsumo' || estado.admin;   // ventas, recibidos y diario: solo administradores
const tituloDia = (f) => { const t = fmtFechaCorta(f); return t.charAt(0).toUpperCase() + t.slice(1); };
const campoFecha = (f, dia, max = true) => (dia
  ? `<input type="hidden" name="fecha" value="${f}">`
  : `<label>Fecha <input type="date" name="fecha" value="${f}" ${max ? `max="${hoy()}"` : ''} required></label>`);

/** Abre el diálogo de un día del calendario con el tipo de movimiento elegido. */
function abrirDia(fecha, tipo = 'puesta') {
  if (!tipoMovPermitido(tipo)) tipo = 'puesta';
  if (tipo === 'autoconsumo') return dialogoAutoconsumo(fecha, true);
  if (tipo === 'venta' || tipo === 'regalo' || tipo === 'descarte') return dialogoVenta(null, fecha, true, null, tipo === 'venta' ? null : tipo);
  if (tipo === 'entrada') return dialogoEntrada(null, fecha, true);
  if (tipo === 'diario') return dialogoNota(null, fecha, true);
  return dialogoPuesta(fecha, true);
}

/**
 * Cabecera común de los diálogos abiertos desde el calendario: lo anotado ese día
 * (las ventas y entradas se pueden pulsar para editarlas o borrarlas) y el desplegable de tipo.
 */
/** Stock al final de un día (ventana del día del calendario), con los propios y los recibidos. */
function htmlStockDia(sd) {
  const cuando = sd.fecha === hoy() ? 'ahora' : 'al final del día';
  if (sd.stock < 0) return `<p class="stock-dia pequeno">📦 Stock ${cuando}: <b class="negativo">${fmtNum(sd.stock)}</b> <span class="suave">(revisa puestas y salidas)</span></p>`;
  const p = sd.por_origen;
  return `<p class="stock-dia pequeno">📦 Stock ${cuando}: <b>${huevosTxt(sd.stock)}</b>${sd.stock ? ` <span class="suave">(${docenas(sd.stock)})</span>` : ''}
    ${sd.stock ? `<span class="stock-dia-origen"><span>🥚 ${fmtNum(p.propios)} ${p.propios === 1 ? 'propio' : 'propios'}</span><span class="c-entrada">🔵 ${fmtNum(p.recibidos)} ${p.recibidos === 1 ? 'recibido' : 'recibidos'}</span></span>` : ''}</p>`;
}

async function extrasDia(fecha, tipo) {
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
    ...diario.filter((e) => e.tipo !== 'descarte').map((e, i, l) => `<li ${pulsable('diario', diario.indexOf(e))}><span class="c-diario">${e.tipo === 'nota' ? '📓 ' : ''}${esc(textoDiario(e))}</span><b>${lapiz}</b></li>`),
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
        if (li.dataset.mov === 'venta') dialogoVenta(ventas.find((x) => x.id === id));
        else if (li.dataset.mov === 'autoconsumo') dialogoAutoconsumo(fecha, false, auto.find((x) => x.id === id));
        else if (li.dataset.mov === 'puesta') dialogoPuesta(fecha, false, recogidas.find((x) => x.id === id));
        else if (li.dataset.mov === 'diario') abrirEntradaDiario(diario[id]);
        else dialogoEntrada(entradas.find((x) => x.id === id));
      };
      $$('[data-mov]', form).forEach((li) => {
        li.addEventListener('click', () => abrirMov(li));
        li.addEventListener('keydown', (ev) => { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); abrirMov(li); } });
      });
    },
  };
}

// ---------------------------------------------------------------- Puesta (recogida de una persona)
/**
 * Cada persona apunta los huevos que ha recogido; la puesta del día es la suma.
 * r: recogida existente para corregirla o borrarla (conserva su autor).
 */
/** Huevos que comemos en casa (Inicio, calendario y acceso directo «Añadir autoconsumo»): una venta gratis
 *  al comprador de autoconsumo. Lo puede apuntar cualquier usuario (api/autoconsumo.php).
 *  dia: abierto desde el calendario (fecha fija y lo anotado ese día). reg: uno propio para corregirlo o borrarlo. */
async function dialogoAutoconsumo(fecha = hoy(), dia = false, reg = null) {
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
        : { antiguedad: 'recientes', origen: 'propios', completar: false })}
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

async function dialogoPuesta(fecha = hoy(), dia = false, r = null) {
  const extra = dia ? await extrasDia(fecha, 'puesta') : null;
  const nota = r
    ? (r.autor ? `Recogida de ${esc(r.autor_emoji)} ${esc(r.autor)}.` : 'Registro anterior a los usuarios: no cuenta en el ranking.')
    : `Se apuntan a tu nombre (${esc(estado.emoji)} ${esc(estado.usuario)}) y se suman a la puesta del día.`;
  abrirDialogo({
    titulo: r ? 'Corregir recogida' : dia ? tituloDia(fecha) : 'Huevos recogidos',
    tono: 'puesta',
    html: `
      ${extra?.html ?? ''}
      ${campoFecha(r ? r.fecha : fecha, dia)}
      <label>${r ? 'Huevos de esta recogida' : '¿Cuántos huevos has recogido?'}
        <div class="contador">
          <button type="button" class="btn" data-paso="-1" aria-label="Uno menos">−</button>
          <input type="number" name="huevos" min="1" max="10000" step="1" inputmode="numeric" value="${r ? r.huevos : 1}" required>
          <button type="button" class="btn" data-paso="1" aria-label="Uno más">+</button>
        </div>
      </label>
      <label>Observaciones
        <textarea name="nota" rows="2" maxlength="300" placeholder="Opcional: algún huevo roto, una gallina clueca…">${esc(r?.nota ?? '')}</textarea></label>
      <p class="pequeno suave">${nota}</p>`,
    alAbrir(form, dlg) {
      extra?.alAbrir(form, dlg);
      $$('[data-paso]', form).forEach((b) => b.addEventListener('click', () => {
        form.huevos.value = Math.max(1, (parseInt(form.huevos.value, 10) || 0) + Number(b.dataset.paso));
      }));
    },
    async guardar(form) {
      const huevos = parseInt(form.huevos.value, 10);
      if (!(huevos > 0)) throw new ErrorApi('Indica al menos 1 huevo');
      if (r) {
        await api('puestas.php', { method: 'PUT', body: { id: r.id, fecha: form.fecha.value, huevos, nota: form.nota.value } });
        aviso('Recogida corregida');
        refrescar();
        return;
      }
      const res = await api('puestas.php', { method: 'POST', body: { fecha: form.fecha.value, huevos, nota: form.nota.value } });
      refrescar();
      setTimeout(() => celebrarRecogida(huevos, res.juego), 50);
    },
    borrar: r ? async () => {
      await api(`puestas.php?id=${r.id}`, { method: 'DELETE' });
      aviso('Recogida borrada');
      refrescar();
    } : null,
  });
}

// ---------------------------------------------------------------- Celebraciones
const CONFETI = ['🥚', '🐣', '🎉', '✨', '🐔', '🌟', '🎊'];

/** Ventana de celebración con confeti. Devuelve una promesa que se resuelve al cerrarla. */
function celebracion({ emoji, titulo, lineas = [], boton = '¡Bien!', confeti = CONFETI, clase = '' }) {
  return new Promise((resolve) => {
    const dlg = document.createElement('dialog');
    dlg.className = `celebracion ${clase}`;
    const lluvia = matchMedia('(prefers-reduced-motion: reduce)').matches ? '' : Array.from({ length: 28 }, (_, i) =>
      `<span style="left:${(i * 37) % 100}%;animation-delay:${((i * 0.17) % 1.6).toFixed(2)}s;animation-duration:${(2.2 + (i % 5) * 0.35).toFixed(2)}s">${confeti[i % confeti.length]}</span>`).join('');
    dlg.innerHTML = `
      <div class="confeti" aria-hidden="true">${lluvia}</div>
      <div class="celebra-cuerpo">
        <div class="celebra-emoji" aria-hidden="true">${emoji}</div>
        <h2>${titulo}</h2>
        ${lineas.filter(Boolean).map((l) => `<p>${l}</p>`).join('')}
        <button type="button" class="btn btn-puesta btn-grande">${esc(boton)}</button>
      </div>`;
    document.body.append(dlg);
    dlg.addEventListener('close', () => { dlg.remove(); resolve(); });
    $('button', dlg).addEventListener('click', () => dlg.close());
    dlg.showModal();
  });
}

function verCreditos() {
  const v = $('script[src*="app.js"]')?.src.match(/v=(\d+)/)?.[1];
  return celebracion({
    emoji: '<img src="icons/icon-2-192.png" width="96" height="96" alt="">',
    titulo: '🐔 Hecho con cariño (y mucho maíz)',
    clase: 'creditos',
    lineas: [
      'Chicken Run lo programó <b>Claude</b>, una inteligencia artificial de Anthropic que nunca ha visto una gallina pero se sabe de memoria cómo calcular el stock. Del lado humano, la implementación corrió a cargo de <b>Marcos Gestal</b> y de <b>Raúl</b>, que aún no sabe programar pero tiene grandes ideas. Los dos sí las ven, las alimentan y recogen sus huevos cada mañana.',
      'Claude puso el código; ellos, las ideas, las pruebas y la paciencia. Las gallinas no participaron, pero cobran en pienso.',
      '<i>Ningún huevo ni gallina resultaron dañados durante el desarrollo.</i>',
      '<a class="btn btn-peq" href="https://github.com/mgestal/chickenrun" target="_blank" rel="noopener">Ver el código en GitHub</a>',
      v ? `<span class="pequeno suave">Chicken Run · v${v}</span>` : '',
    ],
    boton: '¡Pío pío!',
    confeti: ['🥚', '🐔', '🐣', '💛', '🌽', '✨'],
  });
}
{
  let toques = 0, tToques;
  document.addEventListener('click', (ev) => {
    if (!ev.target.closest('.marca')) return;
    clearTimeout(tToques);
    tToques = setTimeout(() => { toques = 0; }, 3000);
    toques++;
    if (toques >= 7) { toques = 0; verCreditos(); }
    else if (toques >= 4) aviso(`🥚 ${7 - toques} más…`);
  });
}

const fmtPuesto = (j) => {
  if (j.puesto === 1) return j.empatados ? `🤝 Compartes el primer puesto de la semana con <b>${huevosTxt(j.huevos_semana)}</b>.` : `👑 ¡Vas líder de la semana con <b>${huevosTxt(j.huevos_semana)}</b>!`;
  const tras = j.delante ? `, a ${huevosTxt(j.delante.diferencia)} de ${esc(j.delante.emoji)} ${esc(j.delante.nombre)}` : '';
  return `Vas en el puesto <b>${j.puesto}</b> de la semana con ${huevosTxt(j.huevos_semana)}${tras}.`;
};

function celebrarRecogida(huevos, j) {
  const medallas = j?.medallas_nuevas ?? [];
  const oro = !!j?.oro;
  const cent = j?.centenarios ?? [];
  return celebracion({
    emoji: oro ? '<span class="oro-ico">🥚</span>' : medallas[0]?.emoji ?? estado.emoji ?? '🥚',
    titulo: oro ? '¡HUEVO DE ORO!' : `¡+${huevosTxt(huevos)}!`,
    clase: oro ? 'oro' : '',
    lineas: [
      oro ? `✨ Entre tus ${huevosTxt(huevos)} había uno <b>de oro</b>. ¡Ya brilla en tu vitrina del ranking!` : '',
      j?.esta_semana && j.puesto ? fmtPuesto(j) : '',
      j?.racha >= 2 ? `🔥 Llevas <b>${j.racha}</b> días seguidos recogiendo.` : '',
      ...medallas.map((m) => `<span class="medalla-nueva">${m.emoji} ¡Nueva medalla: <b>${esc(m.nombre)}</b>!</span>`),
      ...cent.map((n) => `<span class="medalla-nueva">🎖️ ¡Has recogido el huevo número <b>${n}</b> del gallinero!</span>`),
    ],
    boton: oro ? '¡Qué suerte!' : medallas.length || cent.length ? '¡Genial!' : '¡Bien!',
    confeti: oro ? ['✨', '🌟', '💛', '⭐', '🎉'] : medallas.length || cent.length ? [...medallas.map((m) => m.emoji), ...(cent.length ? ['🎖️', '💯'] : []), '🎉', '✨'] : CONFETI,
  });
}

/** Ventana del campeón: el periodo anterior (semana y mes), una vez por dispositivo. */
async function comprobarCampeones() {
  let j;
  try { j = await api('juego.php'); } catch { return null; }
  const avisos = [
    ['mes', j.mes_pasado, '🏆', (d) => deIso(d).toLocaleDateString('es-ES', { month: 'long', year: 'numeric' })],
    ['semana', j.semana_pasada, '🏅', (d, h) => `semana del ${fmtFecha(d)} al ${fmtFecha(h)}`],
  ];
  for (const [tipo, c, trofeo, periodo] of avisos) {
    if (!c) continue;
    const clave = `ponedero-campeon-${tipo}-${c.desde}`;
    if (localStorage.getItem(clave)) continue;
    localStorage.setItem(clave, '1');
    const varios = c.ganadores.length > 1;
    await celebracion({
      emoji: trofeo,
      titulo: `¡${varios ? 'Campeones' : 'Campeón'} ${tipo === 'mes' ? 'del mes' : 'de la semana'}!`,
      lineas: [
        `<span class="ganadores">${c.ganadores.map((g) => `<span>${esc(g.emoji)} <b>${esc(g.nombre)}</b></span>`).join('')}</span>`,
        `${varios ? 'Empatados con' : 'Con'} <b>${huevosTxt(c.huevos)}</b> recogidos · ${esc(periodo(c.desde, c.hasta))}`,
      ],
      boton: '¡Enhorabuena!',
      confeti: [trofeo, '🎉', '✨', '🥚', '🌟'],
    });
  }
  return j;
}

/** Ganadores de un día resuelto de «adivina»: los de más puntos o, si nadie puntuó, los que más se acercaron. */
// ---------------------------------------------------------------- Gallina-bot (juego_lib.php: bot_prediccion)
const dec = (x, n = 1) => Number(x).toLocaleString('es-ES', { maximumFractionDigits: n });
/** Cómo calculó el bot su apuesta: «0,52 huevos por gallina y día × 8 gallinas · luz +3 min → 4,3». */
function textoRazonBot(r) {
  if (!r) return '';
  const base = r.gallinas ? `${dec(r.por_gallina, 2)} huevos por gallina y día × ${r.gallinas} ${r.gallinas === 1 ? 'gallina' : 'gallinas'}`
    : `media de ${dec(r.media7)} huevos al día (última semana) y ${dec(r.media14)} (dos semanas)`;
  const luz = r.luz_min ? ` · luz ${r.luz_min > 0 ? '+' : '−'}${Math.abs(r.luz_min)} min que hace una semana` : '';
  return `${base}${luz} → ${dec(r.estimacion)}`;
}
/** Familia contra el bot en un día resuelto: quién quedó más cerca (la mejor apuesta de la familia). */
function dueloBot(u) {
  const b = u.apuestas.find((p) => p.bot);
  const fam = u.apuestas.filter((p) => !p.bot);
  if (!b || !fam.length) return '';
  const db = Math.abs(b.huevos - u.total);
  const df = Math.min(...fam.map((p) => Math.abs(p.huevos - u.total)));
  return df < db ? `👪 ¡La familia gana a ${esc(b.nombre)}!` : df > db ? `🤖 ${esc(b.nombre)} os ha ganado a todos` : `🤝 Empate entre la familia y ${esc(b.nombre)}`;
}

function ganadoresAdivina(u) {
  const max = Math.max(...u.apuestas.map((p) => p.puntos));
  if (max > 0) return { personas: u.apuestas.filter((p) => p.puntos === max), puntos: max, dif: null };
  const dif = Math.min(...u.apuestas.map((p) => Math.abs(p.huevos - u.total)));
  return { personas: u.apuestas.filter((p) => Math.abs(p.huevos - u.total) === dif), puntos: 0, dif };
}

/**
 * Al entrar en la app: anuncia (una vez por día resuelto) cuántos huevos hubo y quién ganó la apuesta,
 * con tu resultado y, si es tu primer acierto exacto, la medalla 🎯. No se anuncia al estar «como» otra persona.
 */
async function anunciarAdivina(j) {
  const a = j?.adivina, u = a?.ultimo;
  if (!u || !u.apuestas.length || (estado.real && estado.real.id !== estado.id) || $('dialog[open]')) return;
  const clave = `ponedero-adivina-visto-${estado.id}`;
  if ((localStorage.getItem(clave) ?? '') >= u.fecha) return;
  localStorage.setItem(clave, u.fecha);
  const g = ganadoresAdivina(u);
  const exacto = g.puntos === a.reglas.exacto;
  const quien = (p) => `${esc(p.emoji)} <b>${esc(p.nombre)}</b>`;
  const nombres = g.personas.map((p) => esc(p.nombre)).join(' y ');
  const fd = deIso(u.fecha).toLocaleDateString('es-ES', { weekday: 'long', day: 'numeric', month: 'long' });
  const yo = u.apuestas.find((p) => p.id === estado.id);
  const misExactos = a.puntos.find((p) => p.id === estado.id)?.exactos ?? 0;
  const medalla = yo && yo.puntos === a.reglas.exacto && misExactos === 1;
  await celebracion({
    emoji: g.puntos ? (exacto ? '🎯' : '🔮') : '🥚',
    titulo: g.puntos ? `¡${g.personas.length > 1 ? 'Ganan' : 'Gana'} ${nombres}!` : 'Nadie acertó',
    lineas: [
      `El ${esc(fd)} hubo <b>${huevosTxt(u.total)}</b>.`,
      g.puntos
        ? `${g.personas.map((p) => `${quien(p)} dijo ${p.huevos}`).join(' · ')} → <b>+${g.puntos} ${g.puntos === 1 ? 'punto' : 'puntos'}</b>${exacto ? ' ¡exacto!' : ''}`
        : `Lo más cerca: ${g.personas.map((p) => `${quien(p)} dijo ${p.huevos}`).join(' · ')} (a ${g.dif} de distancia).`,
      yo ? (yo.puntos ? `Tú dijiste ${yo.huevos}: <b class="positivo">+${yo.puntos} ${yo.puntos === 1 ? 'punto' : 'puntos'}</b> 🎉`
        : `Tú dijiste ${yo.huevos}. ¡La próxima seguro! 🍀`) : 'Tú no apostaste. ¡Prueba hoy! 🔮',
      medalla ? '🎯 <b>¡Nueva medalla: Adivino!</b>' : '',
      dueloBot(u) ? `<b>${dueloBot(u)}</b>` : '',
    ],
    boton: g.puntos ? '¡Bravo!' : '¡Vale!',
    confeti: g.puntos ? ['🔮', '🎯', '🥚', '✨', '🎉'] : ['🥚', '🔮', '✨'],
  });
}

/**
 * Al entrar en la app: si aún no has apostado por mañana, te lo pregunta.
 * «Cancelar» no vuelve a preguntar hasta que se abra la app otra vez; «No preguntar de nuevo hoy», hasta mañana.
 * No se pregunta al estar «como» otra persona.
 */
// ---------------------------------------------------------------- Curiosidad del día (js/curiosidades.js)
/**
 * La misma para toda la familia cada día. La lista se recorre en un orden barajado fijo (semilla fija), así que
 * no se repite ninguna hasta haber salido todas. Añadir curiosidades cambia el orden, pero sigue sin repetir.
 */
function curiosidadDelDia(f = hoy()) {
  const lista = typeof CURIOSIDADES !== 'undefined' ? CURIOSIDADES : [];
  if (!lista.length) return null;
  let sem = 20261212;
  const azar = () => {                                    // mulberry32: el mismo resultado en todos los navegadores
    sem = (sem + 0x6D2B79F5) | 0;
    let t = Math.imul(sem ^ (sem >>> 15), 1 | sem);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const orden = lista.map((_, i) => i);
  for (let i = orden.length - 1; i > 0; i--) { const j = Math.floor(azar() * (i + 1)); [orden[i], orden[j]] = [orden[j], orden[i]]; }
  const dia = Math.round((deIso(f) - deIso('2026-01-01')) / 864e5);
  return lista[orden[((dia % lista.length) + lista.length) % lista.length]];
}
const htmlCuriosidad = (clase = '') => { const c = curiosidadDelDia(); return c ? `<p class="curiosidad ${clase}">🐔 <b>¿Sabías que…?</b> ${esc(c)}</p>` : ''; };

function preguntarApuesta(j) {
  const a = j?.adivina;
  if (!a || !a.objetivo || a.mia !== null || (estado.real && estado.real.id !== estado.id) || $('dialog[open]')) return;
  const h = a.objetivo;                                   // «hoy» = esta apuesta (la del día abierto)
  const clave = `ponedero-apuesta-no-${estado.id}`;
  if (localStorage.getItem(clave) === h || sessionStorage.getItem(clave) === h) return;
  sessionStorage.setItem(clave, h);
  const esHoy = a.objetivo === hoy();
  const fd = deIso(a.objetivo).toLocaleDateString('es-ES', { weekday: 'long', day: 'numeric', month: 'long' });
  abrirDialogo({
    titulo: `🔮 ¿Cuántos huevos habrá ${esHoy ? 'hoy' : 'mañana'}?`,
    tono: 'puesta',
    textoGuardar: 'Aceptar',
    html: `
      <p>¿Cuántos huevos recogeremos entre todos el <b>${esc(fd)}</b>?</p>
      <label>Tu apuesta <input type="number" name="huevos" min="0" max="1000" inputmode="numeric" required placeholder="¿?"></label>
      ${a.apostado.length ? `<p class="pequeno suave">Ya han apostado: <span class="caras">${a.apostado.map((p) => `<span title="${esc(p.nombre)}">${esc(p.emoji)}</span>`).join(' ')}</span></p>` : ''}
      ${htmlCuriosidad()}
      <p class="pequeno suave">Solo puedes apostar una vez y no se puede cambiar. Ganadores a las ${a.reglas.resultado} de ese día. ${textoPuntos(a.reglas)}. Los puntos se ven en Ranking → Adivinos.</p>`,
    alAbrir(form, dlg) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'btn izq';
      b.textContent = 'No preguntar de nuevo hoy';
      b.addEventListener('click', () => { localStorage.setItem(clave, h); dlg.close(); });
      $('.pie-dialogo', dlg).prepend(b);
      form.huevos.focus();
    },
    async guardar(form) {
      await api('juego.php?accion=adivina', { method: 'POST', body: { huevos: Number(form.huevos.value) } });
      aviso('🔮 ¡Apuesta guardada!');
      refrescar();
    },
  });
}

// ---------------------------------------------------------------- Entrada (huevos que nos dan)
async function dialogoEntrada(e = null, fecha = null, dia = false) {
  const [extra, origenes] = await Promise.all([dia ? extrasDia(fecha, 'entrada') : null, api('entradas.php?accion=origenes')]);
  // Origen seleccionado: el de la entrada que se edita o, en una nueva, el último usado (o el primero).
  const sel = e ? e.origen : (origenes.includes(estado.ultimoOrigen) ? estado.ultimoOrigen : origenes[0] ?? '');
  const opciones = [
    ...origenes.map((o) => `<option value="${esc(o)}" ${o === sel ? 'selected' : ''}>${esc(o)}</option>`),
    `<option value="" ${sel === '' ? 'selected' : ''}>Sin indicar</option>`,
    '<option value="__nuevo">➕ Añadir nuevo…</option>',
  ].join('');
  abrirDialogo({
    titulo: dia ? tituloDia(fecha) : e ? 'Editar huevos recibidos' : 'Huevos recibidos',
    tono: 'entrada',
    alAbrir(form, dlg) {
      extra?.alAbrir(form, dlg);
      const bloque = $('[data-nuevo-origen]', form);
      form.origen.addEventListener('change', () => {
        const nuevo = form.origen.value === '__nuevo';
        bloque.hidden = !nuevo;
        form.origen_nuevo.required = nuevo;
        if (nuevo) form.origen_nuevo.focus();
      });
    },
    html: `
      ${extra?.html ?? ''}
      ${campoFecha(e ? e.fecha : fecha ?? hoy(), dia)}
      <label>Cantidad ${campoCantidad(e ? e.huevos : 12)}</label>
      <label>¿Quién los da? <select name="origen">${opciones}</select></label>
      <label data-nuevo-origen hidden>Nombre de quien los da <input name="origen_nuevo" maxlength="120" autocomplete="off"></label>
      <p class="pequeno suave">Suman al stock, pero no cuentan como puesta ni en el coste por docena.</p>`,
    async guardar(form) {
      const huevos = leerCantidad(form);
      if (huevos <= 0) throw new ErrorApi('Indica una cantidad mayor que cero');
      let origen = form.origen.value === '__nuevo' ? form.origen_nuevo.value.trim() : form.origen.value;
      if (form.origen.value === '__nuevo' && !origen) throw new ErrorApi('Escribe quién da los huevos');
      // Si el «nuevo» ya existe con otras mayúsculas, se reutiliza el existente.
      origen = origenes.find((o) => o.toLowerCase() === origen.toLowerCase()) ?? origen;
      const body = { fecha: form.fecha.value, huevos, origen };
      estado.ultimoOrigen = origen;
      if (e) await api('entradas.php', { method: 'PUT', body: { ...body, id: e.id } });
      else await api('entradas.php', { method: 'POST', body });
      aviso(e ? 'Entrada actualizada' : `Anotados ${huevosTxt(huevos)} recibidos`);
      refrescar();
    },
    borrar: e ? async () => {
      await api(`entradas.php?id=${e.id}`, { method: 'DELETE' });
      aviso('Entrada borrada');
      refrescar();
    } : null,
  });
}

// ---------------------------------------------------------------- Antigüedad y origen de una salida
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

/** Texto del origen de una salida para las listas: « · 🔵 recibidos», « · 🥚 8 + 🔵 4» o nada (propios). */
function origenSalidaTxt(v) {
  if (v.origen === 'mixto' && v.propios_fijos != null) return ` · 🥚 ${fmtNum(v.propios_fijos)} + 🔵 ${fmtNum(v.huevos - v.propios_fijos)}`;
  return v.origen === 'recibidos' ? ' · 🔵 recibidos' : '';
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

// ---------------------------------------------------------------- Venta
// Con `pedido`, la venta entrega ese encargo: comprador y cantidad vienen del encargo.
// `modo` ('regalo' | 'autoconsumo' | 'descarte') abre el mismo formulario ya preparado: regalo = gratis a un comprador normal;
// autoconsumo = al comprador de autoconsumo (si no existe, se crea); descarte = huevos tirados, con motivo y sin comprador.
// `ini`: valores iniciales de una salida nueva ({huevos, origen, motivo}), p. ej. «Descartar los pasados».
async function dialogoVenta(v = null, fecha = null, dia = false, pedido = null, modo = null, ini = null) {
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
      <label data-precio>Precio <select name="precio">${opcionesPrecioSalida(precioIni, tipo === 'regalo')}</select></label>
      <input type="checkbox" name="gratis" hidden ${tipo === 'regalo' ? 'checked' : ''}>
      <label>Observaciones
        <textarea name="nota" rows="2" maxlength="300" placeholder="${desc ? 'Opcional: qué pasó…' : 'Opcional: para quién, algún huevo roto…'}">${esc(v?.nota ?? '')}</textarea></label>
      ${desc ? '<p class="pequeno suave">Restan del stock, pero no cuentan como venta, regalo ni consumo. Se anota también en el diario.</p>' : ''}
      <div class="resumen-total"><span data-cant></span><span data-total></span></div>
      <p class="aviso-linea" data-stock></p>`,
    alAbrir(form, dlg) {
      extra?.alAbrir(form, dlg);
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

// ---------------------------------------------------------------- Encargos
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

async function dialogoPedido(p = null) {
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
function htmlEncargos(pd, inicio = false) {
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
      <div class="der"><span class="estado listo">✅ Entregado</span></div></li>`;
}

/** Ventana con todos los encargos (pendientes y entregados), paginada. */
async function abrirTodosPedidos() {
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
async function avisarEncargos() {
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

// ---------------------------------------------------------------- Gasto
// En categorías que se reparten (Pienso, Saneamiento) se pide además el día en que se abrió (vacío = en reserva).
// En las que se amortizan (Inmovilizado), los años de vida útil (por defecto, los de la categoría) y la baja.
async function dialogoGasto(g = null, { categoria = null, apertura = '' } = {}) {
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

// ---------------------------------------------------------------- Comprador
async function dialogoComprador(c = null) {
  await cargarAjustes();
  abrirDialogo({
    titulo: c ? 'Editar comprador' : 'Nuevo comprador',
    tono: 'venta',
    html: `
      <label>Nombre <input name="nombre" maxlength="60" required value="${esc(c?.nombre ?? '')}" autocomplete="off"></label>
      <label>Precio por defecto <select name="precio">${opcionesPrecio(c ? c.precio_docena_cent : +estado.ajustes.precio_min_cent)}</select></label>
      <label class="check"><input type="checkbox" name="autoconsumo" ${c?.autoconsumo ? 'checked' : ''}> Autoconsumo (los huevos que comemos nosotros)</label>
      <p class="pequeno suave">Sus «ventas» no generan ingresos y en los informes cuentan como autoconsumo.</p>`,
    async guardar(form) {
      const body = { nombre: form.nombre.value, precio_docena_cent: Number(form.precio.value), autoconsumo: form.autoconsumo.checked };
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

// ---------------------------------------------------------------- Gallinas (censo: altas y bajas)
/** Alta o baja de gallinas (solo administradores). m: movimiento existente para corregirlo o borrarlo. */
async function dialogoGallinas(m = null, tipo = 'alta') {
  if (m) tipo = m.cantidad > 0 ? 'alta' : 'baja';
  const info = await api('gallinas.php');
  const alta = tipo === 'alta';
  // «Censo inicial» solo para el primer movimiento (o el que ya lo es).
  const motivos = Object.entries(info.motivos[tipo]).filter(([k]) => k !== 'inicial' || m?.motivo === 'inicial' || !info.movimientos.length);
  const sel = m ? m.motivo : alta ? (info.movimientos.length ? 'compra' : 'inicial') : 'muerte';
  abrirDialogo({
    titulo: m ? `Corregir ${alta ? 'alta' : 'baja'} de gallinas` : alta ? '🐔 Alta de gallinas' : '🐔 Baja de gallinas',
    tono: alta ? 'puesta' : 'gasto',
    html: `
      <label>Fecha <input type="date" name="fecha" value="${m ? m.fecha : hoy()}" max="${hoy()}" required></label>
      <label>${alta ? 'Gallinas que entran' : 'Gallinas que salen'}
        <input type="number" name="cantidad" min="1" max="10000" step="1" inputmode="numeric" required value="${m ? Math.abs(m.cantidad) : 1}"></label>
      <label>Motivo <select name="motivo">${motivos.map(([k, t]) => `<option value="${k}" ${k === sel ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select></label>
      <label data-importe>Importe de la compra (€)
        <input name="importe" inputmode="decimal" value="${m?.importe_cent != null ? eurosPlano(m.importe_cent) : ''}" placeholder="Opcional" pattern="\\s*\\d+([.,]\\d{1,2})?\\s*€?\\s*"></label>
      <p class="pequeno suave" data-importe>Si lo indicas, se apunta como gasto en la categoría «Gallinas».</p>
      <label>Descripción <input name="descripcion" maxlength="300" value="${esc(m?.descripcion ?? '')}" autocomplete="off"
        placeholder="${alta ? 'Opcional: raza, de dónde vienen…' : 'Opcional: cuál, qué pasó…'}"></label>
      <p class="pequeno suave">Ahora hay <b>${fmtNum(info.hoy)}</b> ${info.hoy === 1 ? 'gallina' : 'gallinas'}. Se anota también en el diario.</p>
      ${m?.autor ? `<p class="pequeno suave">Apuntado por ${esc(m.autor_emoji)} ${esc(m.autor)}.</p>` : ''}`,
    alAbrir(form) {
      const sync = () => $$('[data-importe]', form).forEach((x) => { x.hidden = !(alta && form.motivo.value === 'compra'); });
      form.motivo.addEventListener('change', sync);
      sync();
    },
    async guardar(form) {
      const cantidad = parseInt(form.cantidad.value, 10);
      if (!(cantidad > 0)) throw new ErrorApi('Indica al menos 1 gallina');
      let importe = null;
      if (alta && form.motivo.value === 'compra' && form.importe.value.trim()) {
        importe = parseEuros(form.importe.value);
        if (importe === null) throw new ErrorApi('Importe no válido (ej.: 12,50)');
      }
      const body = { fecha: form.fecha.value, tipo, cantidad, motivo: form.motivo.value, descripcion: form.descripcion.value, importe_cent: importe };
      const r = m ? await api('gallinas.php', { method: 'PUT', body: { ...body, id: m.id } })
        : await api('gallinas.php', { method: 'POST', body });
      aviso(`🐔 Ahora hay ${fmtNum(r.hoy)} ${r.hoy === 1 ? 'gallina' : 'gallinas'}`);
      refrescar();
    },
    borrar: m ? async () => {
      const r = await api(`gallinas.php?id=${m.id}`, { method: 'DELETE' });
      aviso(`Borrado · ahora hay ${fmtNum(r.hoy)} ${r.hoy === 1 ? 'gallina' : 'gallinas'}`);
      refrescar();
    } : null,
  });
}

function filaGallinas(m) {
  const n = Math.abs(m.cantidad);
  const attrs = estado.admin ? `class="fila pulsable" data-accion="editar-gallinas" data-id="${m.id}" tabindex="0" role="button"` : 'class="fila"';
  return `
    <li ${attrs}>
      <div class="princ">
        <strong>${m.cantidad > 0 ? 'Alta' : 'Baja'} · ${esc(m.motivo_txt)}</strong>
        <span class="sub">${fmtFecha(m.fecha)}${m.descripcion ? ` · ${esc(m.descripcion)}` : ''}${autorTxt(m)}</span>
      </div>
      <div class="der"><span class="importe ${m.cantidad > 0 ? 'c-puesta' : 'c-gasto'}">${m.cantidad > 0 ? '+' : '−'}${fmtNum(n)} 🐔</span>
        ${estado.admin && m.importe_cent != null ? `<span class="sub">${euros(m.importe_cent)}</span>` : ''}</div>
    </li>`;
}

/** Tarjeta «Gallinas» de Puestas: cuántas hay, tasa de puesta del periodo y altas y bajas. */
function htmlGallinas(g) {
  estado.cache.gallinas = new Map(g.movimientos.map((m) => [m.id, m]));
  const t = g.tasa;
  const pct = t && t.gallina_dias ? t.puestos / t.gallina_dias : null;
  const dec = (x, n = 1) => x.toLocaleString('es-ES', { maximumFractionDigits: n });
  // Tiempo medio en juntar una docena con las puestas del periodo (días ÷ docenas puestas); en horas si es menos de un día.
  const docena = t && t.puestos ? t.dias * 12 / t.puestos : null;
  const docenaTxt = docena === null ? '—' : docena < 1 ? `${Math.round(docena * 24)} h` : `${dec(docena)} ${docena === 1 ? 'día' : 'días'}`;
  return `
    <section class="tarjeta bloque gallinas">
      <div class="cabecera-bloque"><h2>🐔 Gallinas</h2>${estado.admin ? `<span class="botonera">
        <button class="btn btn-peq btn-puesta" data-accion="gallinas-alta">+ Alta</button>
        <button class="btn btn-peq btn-gasto" data-accion="gallinas-baja">− Baja</button></span>` : ''}</div>
      ${g.movimientos.length ? `
      <div class="cifras">
        <div class="tarjeta cifra destacada"><div class="etq">Hoy</div><div class="val">${fmtNum(g.hoy)}</div><div class="det">${g.hoy === 1 ? 'gallina' : 'gallinas'}</div></div>
        <div class="tarjeta cifra"><div class="etq">Tasa de puesta</div><div class="val">${pct === null ? '—' : `${dec(pct * 100, 0)} %`}</div>
          <div class="det">${pct === null ? 'sin gallinas en el periodo' : `${dec(pct, 2)} huevos por gallina y día`}</div></div>
        <div class="tarjeta cifra"><div class="etq">Por gallina</div><div class="val">${t && t.media_gallinas ? dec(t.puestos / t.media_gallinas) : '—'}</div>
          <div class="det">${t && t.media_gallinas ? `huevos en ${fmtDias(t.dias)} (media de ${dec(t.media_gallinas)} gallinas)` : ''}</div></div>
        <div class="tarjeta cifra" title="Días del periodo ÷ docenas puestas (sin los recibidos)"><div class="etq">🥚 Docena cada</div><div class="val">${docenaTxt}</div>
          <div class="det">${docena === null ? 'sin puestas en el periodo' : `${docenas(t.puestos)} en ${fmtDias(t.dias)}`}</div></div>
      </div>
      <details class="gallinas-hist">
        <summary>Altas y bajas (${g.movimientos.length})</summary>
        ${htmlListaPaginada('gallinas', 'todo', g.movimientos, filaGallinas)}
      </details>`
      : `<p class="vacio">Aún no hay gallinas apuntadas.${estado.admin ? ' Pulsa «+ Alta» y apunta las que tenéis.' : ''}</p>`}
    </section>`;
}

// ---------------------------------------------------------------- Diario del gallinero (solo administradores)
/** Texto de una entrada del diario: nota a mano o automática (gallinas, sacos abiertos). */
/** Las líneas del cierre de mes en el diario (la primera es también su texto corto, p. ej. en el calendario). */
function lineasCierre(e) {
  const mes = nombreMes(e.mes + '-01').split(' ')[0];
  const doc = (h) => `${docenas(h)}`;
  const v = e.vendidos, i = e.ingresos_cent;
  const personas = e.personas.map((p) => `${p.nombre ? `${p.emoji} ${p.nombre}` : 'sin autor'} ${fmtNum(p.huevos)}`).join(' · ');
  return [
    `📊 Cierre de ${mes}: ${huevosTxt(e.huevos)} recogidos${e.huevos >= 12 ? ` (${doc(e.huevos)})` : ''}`,
    ...(personas ? [`👥 ${personas}`] : []),
    `💶 Vendidas ${doc(v.propios + v.recibidos)} (${doc(v.propios)} propias + ${doc(v.recibidos)} recibidas) · ingresado ${euros(i.propios + i.recibidos)} (${euros(i.propios)} propios + ${euros(i.recibidos)} recibidos)`,
    `🧾 Gastos: ${euros(e.coste_cent)} según consumo · ${euros(e.gastos_cent)} en total`,
  ];
}

function textoDiario(e) {
  if (e.tipo === 'nota') return e.texto;
  if (e.tipo === 'mes') return lineasCierre(e)[0];
  if (e.tipo === 'gallinas') {
    const m = e.mov;
    const n = Math.abs(m.cantidad);
    const g = `${fmtNum(n)} ${n === 1 ? 'gallina' : 'gallinas'}`;
    const desc = m.descripcion ? `: ${m.descripcion}` : '';
    if (m.motivo === 'inicial' && m.cantidad > 0) return `🐔 Censo inicial: ${g}${m.descripcion ? ` · ${m.descripcion}` : ''}`;
    return `🐔 ${m.cantidad > 0 ? 'Alta' : 'Baja'} de ${g} (${m.motivo_txt.toLowerCase()})${desc}`;
  }
  if (e.tipo === 'descarte') {
    const v = e.venta;
    return `🗑️ Descartados ${huevosTxt(v.huevos)}${v.origen === 'recibidos' ? ' recibidos' : v.origen === 'mixto' && v.propios_fijos != null ? ` (${fmtNum(v.propios_fijos)} propios y ${fmtNum(v.huevos - v.propios_fijos)} recibidos)` : ''} (${e.motivo_txt.toLowerCase()})${v.nota ? `: ${v.nota}` : ''}`;
  }
  const g = e.gasto;
  const desc = g.descripcion ? `: ${g.descripcion}` : '';
  return e.saneamiento ? `🧽 Saneamiento del gallinero${desc}` : `🌾 Abierto un saco de ${g.categoria.toLowerCase()}${desc}`;
}
/** Abre lo que hay detrás de una entrada: la nota, el movimiento de gallinas o el gasto del saco. */
function abrirEntradaDiario(e) {
  if (!e) return null;
  if (e.tipo === 'nota') return dialogoNota(e);
  if (e.tipo === 'gallinas') return dialogoGallinas(e.mov);
  if (e.tipo === 'descarte') return dialogoVenta(e.venta);
  if (e.tipo === 'mes') return abrirResumen(e.mes);
  return dialogoGasto(e.gasto);
}

/** Nota del diario. n: existente (corregir o borrar). dia: abierta desde el calendario. */
async function dialogoNota(n = null, fecha = null, dia = false) {
  const extra = dia ? await extrasDia(fecha, 'diario') : null;
  abrirDialogo({
    titulo: dia ? tituloDia(fecha) : n ? 'Corregir nota del diario' : '📓 Anotar en el diario',
    html: `
      ${extra?.html ?? ''}
      ${campoFecha(n ? n.fecha : fecha ?? hoy(), dia)}
      <label>Nota <input name="texto" maxlength="300" required value="${esc(n?.texto ?? '')}" autocomplete="off"
        placeholder="p. ej. Limpieza del ponedero, una gallina clueca…"></label>
      ${n?.autor ? `<p class="pequeno suave">Apuntada por ${esc(n.autor_emoji)} ${esc(n.autor)}.</p>` : ''}`,
    alAbrir(form, dlg) {
      extra?.alAbrir(form, dlg);
      if (!n && !dia) form.texto.focus();
    },
    async guardar(form) {
      const body = { fecha: form.fecha.value, texto: form.texto.value };
      if (n) await api('diario.php', { method: 'PUT', body: { ...body, id: n.id } });
      else await api('diario.php', { method: 'POST', body });
      aviso(n ? 'Nota corregida' : '📓 Anotado en el diario');
      refrescar();
    },
    borrar: n ? async () => {
      await api(`diario.php?id=${n.id}`, { method: 'DELETE' });
      aviso('Nota borrada');
      refrescar();
    } : null,
  });
}

/** Vista Diario: una página de libreta por mes, con la fecha en el margen y una línea por anotación. */
async function vistaDiario(el) {
  const mes = estado.diarioMes;
  const r = await api(`diario.php?desde=${mes}&hasta=${finMes(mes)}`);
  estado.cache.diario = r.entradas;
  const titulo = nombreMes(mes);
  let anterior = null;
  const lineas = r.entradas.flatMap((e, i) => {
    const textos = e.tipo === 'mes' ? lineasCierre(e) : [textoDiario(e)];
    return textos.map((t, k) => {
      const fecha = e.fecha !== anterior ? deIso(e.fecha).toLocaleDateString('es-ES', { weekday: 'short', day: 'numeric' }) : '';
      anterior = e.fecha;
      return `
      <li class="lin pulsable ${e.tipo}${k ? ' sigue' : ''}" data-accion="diario-entrada" data-id="${i}" tabindex="${k ? -1 : 0}" role="button">
        <span class="l-fecha">${esc(fecha)}</span>
        <span class="l-texto">${esc(t)}${e.tipo === 'nota' && e.autor ? ` <small class="l-autor">${esc(e.autor_emoji)}</small>` : ''}</span>
      </li>`;
    });
  });
  if (!lineas.length) lineas.push('<li class="lin"><span class="l-fecha"></span><span class="l-texto suave">Nada apuntado este mes.</span></li>');
  const vacias = Math.max(3, 16 - lineas.length);
  el.innerHTML = `
    <div class="cabecera-bloque">
      <p class="pequeno suave diario-intro">Lo que pasa en el gallinero. Las altas y bajas de gallinas, los sacos que se abren, los huevos descartados y el cierre de cada mes se apuntan solos.</p>
      <button class="btn btn-primario" data-accion="nueva-nota">+ Anotar</button>
    </div>
    <article class="libreta">
      <header class="libreta-cab">
        <button class="btn btn-icono" data-accion="diario-mover" data-dir="-1" ${!r.primera || r.primera >= mes ? 'disabled' : ''} aria-label="Mes anterior">‹</button>
        <h2>${esc(titulo.charAt(0).toUpperCase() + titulo.slice(1))}</h2>
        <button class="btn btn-icono" data-accion="diario-mover" data-dir="1" ${mes >= inicioMes(hoy()) ? 'disabled' : ''} aria-label="Mes siguiente">›</button>
      </header>
      <ol class="libreta-hoja">${lineas.join('')}${'<li class="lin vacia" aria-hidden="true"></li>'.repeat(vacias)}</ol>
    </article>
    <p class="pequeno suave">Pulsa una línea para corregirla. Las automáticas se corrigen en su origen (la baja, el saco o el descarte); el cierre del mes abre su resumen. También se anota desde el calendario.</p>`;
}

// ======================================================================
// Vistas
// ======================================================================
const VISTAS = {
  inicio: { titulo: 'Inicio', render: vistaInicio },
  calendario: { titulo: 'Calendario', render: vistaCalendario },
  puestas: { titulo: 'Puestas', render: vistaPuestas },
  ventas: { titulo: 'Salidas', render: vistaVentas, admin: true },   // ventas, regalos y autoconsumo
  gastos: { titulo: 'Gastos', render: vistaGastos, admin: true },
  almacen: { titulo: 'Almacén', render: vistaAlmacen, admin: true },   // sacos (pienso, saneamiento) e inmovilizado
  diario: { titulo: 'Diario', render: vistaDiario, admin: true },
  informes: { titulo: 'Informes', render: vistaInformes, admin: true },
  juegos: { titulo: 'Juegos', render: vistaJuegos },   // apuestas, arcade y ranking (#ranking y #apuestas abren su pestaña)
  ajustes: { titulo: 'Ajustes', render: vistaAjustes },
};

const MOTIVOS_DESCARTE = { pasado: 'Pasado', roto: 'Roto', sucio: 'Sucio', animales: 'Para los animales', otro: 'Otro' };   // como en comun.php
const motivoDescarte = (k) => MOTIVOS_DESCARTE[k] ?? k ?? '';
const badgeVenta = (v) => (v.descarte ? '<span class="estado descarte">Descarte</span>' : v.autoconsumo ? '<span class="estado auto">Autoconsumo</span>' : v.gratis ? '<span class="estado gratis">Gratis</span>' : '');
function filaVenta(v) {
  estado.cache.ventas.set(v.id, v);
  return `
    <li class="fila pulsable" data-accion="editar-venta" data-id="${v.id}" tabindex="0" role="button">
      <div class="princ">
        <strong>${v.descarte ? `🗑️ Descarte · ${esc(motivoDescarte(v.motivo))}` : esc(v.comprador)}</strong>
        <span class="sub">${fmtFechaCorta(v.fecha)} · ${docenas(v.huevos)}${v.gratis ? '' : ` · ${euros(v.precio_docena_cent)}/doc.`}${origenSalidaTxt(v)}${autorTxt(v)}${v.nota ? ` · 📝 ${esc(v.nota)}` : ''}</span>
        ${chipFrescura(frescuraSalida(v))}
      </div>
      <div class="der">${v.gratis ? badgeVenta(v) : `<span class="importe venta">${euros(v.total_cent)}</span>`}</div>
    </li>`;
}
function filaEntrada(e) {
  estado.cache.entradas.set(e.id, e);
  return `
    <li class="fila${estado.admin ? ' pulsable" data-accion="editar-entrada" data-id="' + e.id + '" tabindex="0" role="button' : ''}">
      <div class="princ">
        <strong>${esc(e.origen || 'Huevos recibidos')}</strong>
        <span class="sub">${fmtFechaCorta(e.fecha)}${autorTxt(e)}</span>
      </div>
      <div class="der"><span class="importe entrada">${huevosTxt(e.huevos)}</span><span class="sub">${docenas(e.huevos)}</span></div>
    </li>`;
}
/** Años con un decimal como mucho: «1 año», «2,5 años». */
function fmtAnios(a) {
  const t = Number(a).toLocaleString('es-ES', { maximumFractionDigits: 1 });
  return `${t} ${t === '1' ? 'año' : 'años'}`;
}
/** Estado de la amortización de un gasto de inmovilizado: años, lo que queda y hasta cuándo. */
function amortTxt(g) {
  const vida = fmtAnios(g.vida_efectiva_meses / 12);
  if (g.baja && g.baja <= g.fin) return `${vida} · dado de baja el ${fmtFechaCorta(g.baja)}`;
  if (!g.pendiente_cent) return `${vida} · amortizado del todo`;
  return `${vida} · quedan ${euros(g.pendiente_cent)} · hasta ${deIso(g.fin).toLocaleDateString('es-ES', { month: 'short', year: 'numeric' }).replace('.', '')}`;
}
function filaGasto(g) {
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

// ---------------------------------------------------------------- Inicio
async function vistaInicio(el) {
  const h = hoy();
  const lunes = lunesDe(h);
  const lunesAnt = sumarDias(lunes, -7);
  const [r, puestas, juego, pedidos] = await Promise.all([
    api('informes.php?tipo=resumen'),
    api(`puestas.php?desde=${lunesAnt}&hasta=${sumarDias(lunes, 6)}`),
    api('juego.php'),
    estado.admin ? api('pedidos.php') : null,
  ]);

  const semanas = [
    { titulo: 'Esta semana', desde: lunes, hasta: sumarDias(lunes, 6) },
    { titulo: 'Semana anterior', desde: lunesAnt, hasta: sumarDias(lunesAnt, 6) },
  ].map((s) => {
    const dias = puestas.filter((p) => p.fecha >= s.desde && p.fecha <= s.hasta);
    return { ...s, huevos: dias.reduce((a, p) => a + p.huevos, 0), anotados: dias.length };
  });
  // Previsión de la semana en curso (modelo de Gallinator): lo recogido más lo que falta por poner.
  const pv = r.prevision_semana?.desde === lunes && r.prevision_semana.total > 0 ? r.prevision_semana : null;
  if (pv) semanas[0].prevision = pv;
  const maxSem = Math.max(1, ...semanas.map((s) => s.huevos), pv?.total ?? 0);
  const diaCorto = (d) => deIso(d).toLocaleDateString('es-ES', { weekday: 'short' });
  const tituloPrev = (p) => p.dias.filter((d) => d[2] !== 'real').map((d) => `${diaCorto(d[0])}: ≈ ${d[1]}`).join(' · ');
  const rango = (a, b) => `${deIso(a).toLocaleDateString('es-ES', { day: 'numeric', month: 'short' })} – ${deIso(b).toLocaleDateString('es-ES', { day: 'numeric', month: 'short' })}`;

  const mesAnt = sumarMeses(inicioMes(h), -1);
  const vm = estado.admin ? r.ventas_mes : null;   // ventas del mes: solo administradores

  el.innerHTML = `
    ${Number(h.slice(8)) <= 7 ? `<button class="tarjeta aviso-resumen" data-accion="resumen" data-mes="${mesAnt.slice(0, 7)}">
      <span>🎁 Ya está el resumen de <b>${nombreMes(mesAnt)}</b></span><span class="btn btn-peq">Ver</span></button>` : ''}
    <div class="cifras${vm ? '' : ' sin-ventas'}">
      <div class="tarjeta cifra destacada"><div class="etq">Hoy</div><div class="val">${fmtNum(r.hoy)}</div><div class="det">huevos</div></div>
      <div class="tarjeta cifra"><div class="etq">Este mes</div><div class="val">${fmtNum(r.mes)}</div><div class="det">${docenas(r.mes)}</div></div>
      <button type="button" class="tarjeta cifra cifra-boton ${r.stock < 0 ? 'negativa' : ''}" data-accion="ver-stock"><span class="etq">Stock <span class="ver-graf" aria-hidden="true">›</span></span><span class="val">${fmtNum(r.stock)}</span><span class="det">${r.stock < 0 ? 'revisa puestas y ventas' : r.reservados?.huevos ? `${docenas(r.stock)}<br>${textoReservados(r.stock, r.reservados)}` : docenas(r.stock) + ' disponibles'}${r.stock > 0 && r.stock_desde ? `<br><span title="Suponiendo que siempre salen primero los más viejos">🥚 el más antiguo, del ${deIso(r.stock_desde).toLocaleDateString('es-ES', { day: 'numeric', month: 'short' })}${(() => { const n = Math.round((deIso(h) - deIso(r.stock_desde)) / 864e5); return n > 0 ? ` (${fmtDias(n)})` : ' (hoy)'; })()}</span>` : ''}${r.stock > 0 && (r.frescura?.pronto || r.frescura?.pasados)
        ? `<br><span class="aviso-fresc">⚠️ ${[r.frescura.pronto && `${fmtNum(r.frescura.pronto)} para consumir pronto`, r.frescura.pasados && `${fmtNum(r.frescura.pasados)} ${r.frescura.pasados === 1 ? 'pasado' : 'pasados'}`].filter(Boolean).join(' · ')}</span>` : ''}</span></button>
      ${vm ? `<a href="#ventas" class="tarjeta cifra cifra-boton cifra-ventas"><span class="etq">💶 Ventas del mes <span class="ver-graf" aria-hidden="true">›</span></span><span class="val">${euros(vm.total_cent)}</span><span class="det">${eurosPlano(vm.propios_cent)} propios + ${eurosPlano(vm.recibidos_cent)} recibidos<br>${vm.huevos ? `Vendido: ${docenas(vm.huevos)}` : 'Ninguna venta aún'}</span></a>` : ''}
    </div>
    <div class="acciones${estado.admin ? '' : ' dos'}">
      <button class="btn btn-puesta btn-grande" data-accion="nueva-puesta">+ Puesta</button>
      ${estado.admin ? '' : '<button class="btn btn-venta btn-grande" data-accion="para-casa">🍳 Para casa</button>'}
      ${estado.admin ? '<button class="btn btn-venta btn-grande" data-accion="nueva-venta">+ Salida</button>' : ''}
      ${estado.admin ? '<button class="btn btn-entrada btn-grande" data-accion="nueva-entrada">+ Recibidos</button>' : ''}
      ${estado.admin ? '<button class="btn btn-gasto btn-grande" data-accion="nuevo-gasto">+ Gasto</button>' : ''}
    </div>
    <div data-aviso-calor></div>
    ${htmlEncargos(pedidos, true)}
    ${htmlCuriosidad('tarjeta')}
    <section class="tarjeta bloque">
      <div class="cabecera-bloque"><h2>Huevos recogidos por semana</h2><a href="#puestas">Ver más</a></div>
      <ul class="lista">${semanas.map((s) => `
        <li class="fila">
          <div class="princ" style="flex:1">
            <strong>${s.titulo}</strong>
            <span class="sub">${rango(s.desde, s.hasta)} · ${s.anotados} ${s.anotados === 1 ? 'día anotado' : 'días anotados'}</span>
            ${s.prevision ? `<div class="barra-prevision"><div class="barra puesta" style="width:${s.huevos / maxSem * 100}%"></div><div class="barra prevista" style="width:${s.prevision.previstos / maxSem * 100}%"></div></div>
            <span class="sub prevision-semana" title="${esc(`Lo que falta, día a día: ${tituloPrev(s.prevision)}`)}">🔮 Previsión: <b>≈ ${huevosTxt(s.prevision.total)}</b>${s.prevision.previstos ? ` · faltan unos ${fmtNum(s.prevision.previstos)}` : ''}</span>`
            : `<div class="barra puesta" style="width:${Math.round(s.huevos / maxSem * 100)}%"></div>`}
          </div>
          <div class="der"><span class="importe">${huevosTxt(s.huevos)}</span><span class="sub">${docenas(s.huevos)}</span></div>
        </li>`).join('')}
      </ul>
    </section>
    ${htmlRecordatorioApuestas(juego)}
    ${htmlMiniRanking(juego)}`;
  // La previsión llega aparte (Open-Meteo) y no retrasa Inicio. El nodo se guarda antes de esperar (refrescar() lo mueve).
  if (r.ubicacion) {
    estado.ubicacion = r.ubicacion;
    const nodo = $('[data-aviso-calor]', el);
    cargarPrevision(r.ubicacion).then((dias) => { if (nodo.parentNode) nodo.outerHTML = htmlAvisoCalor(dias); });
  }
}

/**
 * Inicio: aviso si hoy (con horas de calor aún por venir) o mañana el ITH llega a la alerta. Una línea por día y el
 * consejo del peor nivel. Vacío si no hace falta.
 */
function htmlAvisoCalor(dias) {
  const h = hoy(), manana = sumarDias(h, 1), hora = new Date().getHours();
  const filas = dias.filter(([f, t]) => t.ith != null && t.ith >= ITH_ALERTA && (f === manana || (f === h && t.estresHasta >= hora)));
  if (!filas.length) return '';
  const horas = (t) => (t.estresDesde === t.estresHasta ? `hacia las ${t.estresDesde} h` : `de ${t.estresDesde} a ${t.estresHasta + 1} h`);
  const peor = nivelIth(Math.max(...filas.map(([, t]) => t.ith)));
  return `<section class="tarjeta bloque aviso-calor">
      <h2>${peor[2]} Calor en el gallinero</h2>
      ${filas.map(([f, t]) => `<p><b>${f === h ? 'Hoy' : 'Mañana'}</b>: ${esc(nivelIth(t.ith)[1])}, ITH máx. ${Math.round(t.ith)} (${horas(t)}) · máx. ${esc(fmtTemp(t.max))}</p>`).join('')}
      <p class="pequeno">${esc(peor[3])}</p>
    </section>`;
}

/** Inicio: aviso de una línea por cada apuesta abierta que aún no has hecho (la diaria y la semanal); lleva a Juegos. */
function htmlRecordatorioApuestas(j) {
  const a = j.adivina, s = j.semanal;
  const fd = (f) => deIso(f).toLocaleDateString('es-ES', { weekday: 'long' });
  const lineas = [];
  if (a?.objetivo && a.mia === null) {
    const esHoy = a.objetivo === hoy();
    lineas.push(`🔮 Aún no has apostado por los huevos de <b>${esHoy ? 'hoy' : 'mañana'}</b> <span class="suave">(cierra ${esHoy ? 'hoy' : `el ${esc(fd(a.objetivo))}`} a las ${esc(a.reglas.cierre)} o con la primera recogida)</span>`);
  }
  if (s?.objetivo && s.mia === null) {
    lineas.push(`🗓️ Aún no has apostado por la <b>semana ${esc(fdSemana(s.objetivo, s.objetivo_domingo))}</b> <span class="suave">(cierra el domingo a las ${esc(s.reglas.cierre)})</span>`);
  }
  if (!lineas.length) return '';
  return `<a class="tarjeta recordatorio-apuesta" href="#apuestas"><span>${lineas.join('<br>')}</span><span class="btn btn-peq btn-puesta">Apostar</span></a>`;
}

// ---------------------------------------------------------------- Juegos: pestañas Apuestas · Arcade · Ranking
const JUEGOS_TABS = { apuestas: '🔮 Apuestas', arcade: '🕹️ Arcade', ranking: '🏆 Ranking' };
async function vistaJuegos(el) {
  const tab = JUEGOS_TABS[estado.juegosTab] ? estado.juegosTab : 'apuestas';
  const chips = `<div class="chips juegos-tabs">${Object.entries(JUEGOS_TABS).map(([k, t]) =>
    `<a class="chip ${k === tab ? 'activo' : ''}" href="#${k}">${t}</a>`).join('')}</div>`;
  if (tab === 'ranking') {
    await vistaRanking(el);
    el.insertAdjacentHTML('afterbegin', chips);
    return;
  }
  if (tab === 'arcade') {
    el.innerHTML = chips + await htmlArcade();
    return;
  }
  const j = await api('juego.php');
  el.innerHTML = `${chips}
    ${htmlAdivina(j.adivina)}
    ${htmlApuestaSemana(j.semanal)}`;
}

// Juegos de Arcade (js/arcade.js y js/arcade-granja.js), en el orden de las tarjetas: texto de la tarjeta y de la partida.
const ARCADE = {
  atrapa: {
    titulo: '🧺 Atrapa huevos',
    texto: 'Caen huevos: atrápalos con la cesta. Los de oro valen 5; los podridos restan 3. Si se te caen 3 huevos buenos, se acaba.',
    resumen: (r) => `${r.huevos} ${r.huevos === 1 ? 'huevo atrapado' : 'huevos atrapados'} en ${fmtDuracionSeg(r.segundos)}`,
    bien: 10,
  },
  carrera: {
    titulo: '🐔 Carrera de la gallina',
    texto: `La gallina corre por el campo: toca para saltar las vallas y las pacas (si sueltas pronto, salta menos). Cada metro es un punto; cada huevo, 10, y los de oro, 50.`,
    resumen: (r) => `${r.huevos} ${r.huevos === 1 ? 'huevo' : 'huevos'} en ${fmtDuracionSeg(r.segundos)}`,
    bien: 100,
  },
  gallinero: {
    titulo: '🦊 Guarda el gallinero',
    texto: 'Salen zorros y gallinas de las madrigueras: toca los zorros antes de que se escapen (+1) y no toques las gallinas. Si se escapa un zorro o tocas una gallina, pierdes una vida; con 3, se acaba. Cada 8 zorros sube el nivel.',
    resumen: (r) => `${r.huevos} ${r.huevos === 1 ? 'zorro espantado' : 'zorros espantados'} en ${fmtDuracionSeg(r.segundos)}`,
    bien: 20,
  },
  picotea: {
    titulo: '🌽 Picotea',
    texto: 'Lleva a la gallina por el laberinto (joystick, deslizando el dedo o con las flechas) y cómete todo el maíz (10) sin que te pillen los zorros. Con un saco de pienso (50) se asustan y puedes perseguirlos (200, 400, 800…). A veces sale un huevo de oro. Tienes 3 vidas.',
    resumen: (r) => `${r.huevos} ${r.huevos === 1 ? 'grano' : 'granos'} en ${fmtDuracionSeg(r.segundos)}`,
    bien: 1500,
  },
  pollitos: {
    titulo: '🐤 Pollitos en fila',
    texto: 'Guía a la gallina por el corral (joystick, deslizando el dedo o con las flechas): cada grano de maíz suma un pollito a la fila (+1) y los huevos de oro valen 5. Cada vez va más rápido. Si chocas con la valla o con tus pollitos, se acaba.',
    resumen: (r) => `${r.huevos} ${r.huevos === 1 ? 'pollito' : 'pollitos'} en fila en ${fmtDuracionSeg(r.segundos)}`,
    bien: 20,
  },
  bomba: {
    titulo: '💥 Huevo bomba',
    texto: 'Pon huevos (botón 🥚 o espacio) que explotan en cruz: rompen la paja (10) y espantan a los zorros (100 × nivel). Bajo la paja hay premios (alcance, más huevos, velocidad, mando a distancia, congelar, fantasma) y la puerta del gallinero: espanta a todos los zorros y entra por ella (500). ¡Que no te pille tu propia explosión! 3 vidas.',
    resumen: (r) => `${r.huevos} ${r.huevos === 1 ? 'zorro espantado' : 'zorros espantados'} en ${fmtDuracionSeg(r.segundos)}`,
    bien: 1000,
  },
  vuela: {
    titulo: '🪶 Vuela, pollito',
    texto: 'Toca la pantalla (o espacio) para que el pollito aletee y pase entre los postes de la valla. Cada valla que pasas, un punto. Un choque y se acaba.',
    resumen: (r) => `${r.huevos} ${r.huevos === 1 ? 'valla' : 'vallas'} en ${fmtDuracionSeg(r.segundos)}`,
    bien: 10,
  },
  invasores: {
    titulo: '🛡️ Invasores del corral',
    texto: 'Los zorros bajan en formación hacia el corral. Mueve la gallina con el joystick (o las flechas) y dispara huevos con el botón (o espacio; mantén pulsado para disparar seguido). Cada zorro vale de 10 a 40 puntos y el halcón que cruza, hasta 300. Escóndete tras las pacas de paja. 3 vidas; si los zorros llegan al corral, se acaba.',
    resumen: (r) => `${r.huevos} ${r.huevos === 1 ? 'zorro espantado' : 'zorros espantados'} en ${fmtDuracionSeg(r.segundos)}`,
    bien: 1000,
  },
  duelo: {
    titulo: '🤠 Duelo al amanecer',
    texto: 'Duelo de reflejos contra el zorro: cuando salga ¡YA! (y suene la campana), dispara antes que él tocando la pantalla, el botón o el espacio. Si disparas antes de tiempo o el zorro es más rápido, pierdes una vida (3). Cada duelo ganado vale 50 puntos más los milisegundos que le sacas. El zorro es más rápido cada ronda y a veces hace trampas. Tiene sonido (botón 🔊).',
    resumen: (r) => `${r.huevos} ${r.huevos === 1 ? 'duelo ganado' : 'duelos ganados'} en ${fmtDuracionSeg(r.segundos)}`,
    bien: 1500,
  },
  tirachinas: {
    titulo: '🪵 Tirachinas del corral',
    texto: 'Arrastra el dedo hacia atrás para tensar la goma y suelta para lanzar la gallina contra las construcciones de madera, paja y piedra donde se esconden los zorros. Las gallinas marrones aceleran y las negras explotan si tocas la pantalla en pleno vuelo. Zorro 50, bloques de 3 a 8 y cada gallina que sobra al acabar el nivel, 100. Lo que cae encima de un zorro lo aplasta. Tras los cinco primeros niveles vienen niveles infinitos, cada vez más difíciles. Un zorro que se sale de la pantalla también cuenta. Si te quedas sin gallinas, pierdes una vida (3) y repites el nivel. Tiene sonido (botón 🔊). Mejor con el móvil en horizontal: en Android, con el botón 🔄.',
    resumen: (r) => `${r.huevos} ${r.huevos === 1 ? 'zorro derribado' : 'zorros derribados'} en ${fmtDuracionSeg(r.segundos)}`,
    bien: 1000,
    apaisado: true,   // ventana ancha (dialog.arcade.apaisado)
  },
  tractor: {
    titulo: '🚜 Tractor a la feria',
    texto: 'La gallina lleva su tractor por la carretera hacia la feria. Con el joystick, a los lados giras, arriba aceleras y abajo frenas (también con las flechas o arrastrando el dedo por la carretera). Esquiva los coches (algunos cambian de carril) y las ovejas que cruzan; en el barro se resbala. Cada metro es un punto y cada saco de pienso suma 25 m; coge bidones para no quedarte sin gasolina. 3 vidas; sin gasolina se acaba.',
    resumen: (r) => `${r.huevos} ${r.huevos === 1 ? 'saco' : 'sacos'} en ${fmtDuracionSeg(r.segundos)}`,
    bien: 1500,
  },
};

/** Arcade: minijuegos, dos por fila. Cada uno con tu récord, el botón de jugar, la descripción plegada y la clasificación (de siempre y de la semana). */
async function htmlArcade() {
  const datos = (await api('arcade.php')).filter((a) => ARCADE[a.juego]);
  return `<div class="arcade-rejilla">${datos.map(htmlJuegoArcade).join('')}</div>`;
}

function htmlJuegoArcade(a) {
  const cfg = ARCADE[a.juego];
  const med = a.medalla;
  const lista = (fs, vacio) => (fs.length ? `<ol class="arcade-top">${fs.map((f, i) => `
      <li class="${f.id === estado.id ? 'yo' : ''}"><span class="arcade-pos">${['🥇', '🥈', '🥉'][i] ?? `${i + 1}.º`}</span>
        <span class="arcade-quien">${esc(f.emoji)} ${esc(f.nombre)}${(a.titular ?? []).includes(f.id) ? ` <span title="${esc(med.nombre)}">${med.emoji}</span>` : ''}</span>
        <b>${fmtNum(f.puntos)}</b></li>`).join('')}</ol>` : `<p class="vacio pequeno">${vacio}</p>`);
  return `
    <section class="tarjeta arcade-juego">
      <h2>${cfg.titulo}</h2>
      <button class="btn btn-puesta arcade-jugar" data-accion="jugar-arcade" data-juego="${esc(a.juego)}">▶️ Jugar</button>
      <p class="arcade-mio pequeno">${a.mio.record === null ? 'Todavía no has jugado.' : `Tu récord: <b>${fmtNum(a.mio.record)}</b> · ${a.mio.partidas} ${a.mio.partidas === 1 ? 'partida' : 'partidas'}`}</p>
      <details class="arcade-desc">
        <summary>Descripción</summary>
        <p class="pequeno">${esc(cfg.texto)}</p>
        <p class="pequeno suave">Quien tiene el mejor récord lleva la medalla ${med.emoji} ${esc(med.nombre)}. Las partidas no cuentan en el ranking de huevos.${a.velocidad !== 100 ? ` Velocidad: ${a.velocidad} %.` : ''}</p>
      </details>
      <div class="arcade-tops">
        <div><h3>🏆 Récords</h3>${lista(a.top, 'Nadie ha jugado todavía. ¡Estrénalo!')}</div>
        <div><h3>📅 Esta semana</h3>${lista(a.semana, 'Nadie ha jugado esta semana.')}</div>
      </div>
    </section>`;
}

/** Carga js/arcade.js y js/arcade-granja.js (solo la primera vez que se juega), con la misma versión que app.js. */
async function cargarArcade(juego) {
  const v = new URL($('script[src*="js/app.js"]').src).searchParams.get('v') ?? '';
  const cargar = (f) => new Promise((ok, mal) => {
    const s = document.createElement('script');
    s.src = `js/${f}?v=${v}`;
    s.onload = ok;
    s.onerror = () => { s.remove(); mal(new ErrorApi('No se pudo cargar el juego. Comprueba la conexión.')); };
    document.head.appendChild(s);
  });
  if (!window.Arcade?.atrapa) await cargar('arcade.js');
  if (!window.Arcade?.tractor) await cargar('arcade-granja.js');
  if (juego === 'tirachinas' && !window.Matter) await cargar('matter.min.js');   // motor de física, solo para este
}

/**
 * Botón «🔄 Horizontal» de los juegos apaisados. La app instalada está fijada en vertical (manifest), así que hay que pedir
 * el giro, y Android solo lo concede a pantalla completa. Se pone a pantalla completa el marco, no el <dialog> (no se permite).
 * Sin esa función (iPhone, ordenador) no hay botón: en el iPhone basta con girar el móvil.
 */
function botonGirar(marco) {
  if (!document.fullscreenEnabled || !screen.orientation?.lock || !matchMedia('(pointer: coarse)').matches) return;
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 'arcade-girar';
  const pintar = () => { if (!b.disabled) b.textContent = document.fullscreenElement === marco ? '🔄 Vertical' : '🔄 Horizontal'; };
  pintar();
  marco.addEventListener('fullscreenchange', pintar);
  b.addEventListener('click', async () => {
    b.blur();   // que el espacio no lo vuelva a pulsar
    try {
      if (document.fullscreenElement === marco) { await document.exitFullscreen(); return; }   // al salir se deshace el giro
      await marco.requestFullscreen({ navigationUI: 'hide' });
      await screen.orientation.lock('landscape');
    } catch {
      b.disabled = true;   // se dice en el botón: aviso() quedaría detrás de la ventana del juego
      b.textContent = 'No se puede girar';
      if (document.fullscreenElement === marco) await document.exitFullscreen().catch(() => {});
    }
  });
  marco.append(b);
}

/** Partida de un juego de Arcade a pantalla completa; al acabar, guarda la puntuación y ofrece otra. */
async function jugarArcade(juego) {
  const cfg = ARCADE[juego];
  if (!cfg) return;
  await cargarArcade(juego);
  const ini = await api(`arcade.php?juego=${juego}`);
  let record = ini.mio.record ?? 0;
  const velocidad = (ini.velocidad ?? 100) / 100;
  const dlg = document.createElement('dialog');
  dlg.className = cfg.apaisado ? 'arcade apaisado' : 'arcade';
  dlg.innerHTML = `<div class="arcade-marco"><canvas aria-label="${esc(ini.nombre)}"></canvas>
    <button type="button" class="arcade-salir" aria-label="Salir">✕</button>
    <div class="arcade-fin" hidden></div></div>`;
  document.body.appendChild(dlg);
  const canvas = $('canvas', dlg), fin = $('.arcade-fin', dlg);
  let partida = null, cambios = false;
  const cerrar = () => dlg.close();
  dlg.addEventListener('close', () => {
    partida?.parar();
    dlg.remove();
    if (cambios && location.hash === '#juegos') refrescar();
  });
  dlg.addEventListener('cancel', (ev) => { ev.preventDefault(); cerrar(); });
  $('.arcade-salir', dlg).addEventListener('click', cerrar);
  if (cfg.apaisado) botonGirar($('.arcade-marco', dlg));
  dlg.showModal();

  const jugar = async () => {
    fin.hidden = true;
    partida = window.Arcade[juego](canvas, { record, velocidad });
    const r = await partida.fin;
    if (!r || !dlg.open) return;
    fin.innerHTML = '<p>Guardando…</p>';
    fin.hidden = false;
    let p = null;
    try {
      const res = await api('arcade.php', { method: 'POST', body: { juego, ...r } });
      p = res.partida;
      record = res.mio.record ?? record;
      cambios = true;
    } catch (e) {
      if (e.status === 401) return;
      aviso(`No se guardó la partida: ${e.message}`, true);
    }
    const titulo = p?.record_absoluto ? '🏆 ¡Nuevo récord del gallinero!' : p?.record_personal ? '🌟 ¡Nuevo récord personal!' : r.puntos >= cfg.bien ? '¡Bien jugado!' : '¡Se acabó!';
    fin.innerHTML = `
      <div class="arcade-fin-caja">
        <h2>${titulo}</h2>
        <p class="arcade-puntos">${fmtNum(r.puntos)} <span>puntos</span></p>
        <p>${cfg.resumen(r)}${p ? ` · tu récord: <b>${fmtNum(record)}</b>` : ''}</p>
        ${p?.medalla ? `<p class="arcade-medalla">${ini.medalla.emoji} ¡Ganas la medalla <b>${esc(ini.medalla.nombre)}</b>!</p>` : ''}
        <div class="botonera"><button type="button" class="btn" data-fin="salir">Salir</button><button type="button" class="btn btn-puesta" data-fin="otra">▶️ Otra</button></div>
      </div>`;
    $('[data-fin="salir"]', fin).addEventListener('click', cerrar);
    $('[data-fin="otra"]', fin).addEventListener('click', jugar);
    $('[data-fin="otra"]', fin).focus();
  };
  jugar();
}

const fmtDuracionSeg = (s) => (s < 60 ? `${s} s` : `${Math.floor(s / 60)} min ${String(s % 60).padStart(2, '0')} s`);

const nombreMes = (f) => deIso(f.length === 7 ? f + '-01' : f).toLocaleDateString('es-ES', { month: 'long', year: 'numeric' });

// ---------------------------------------------------------------- Adivina los huevos de mañana
/** «Exacto: 3 puntos · Fallar por 1: 1 punto» (los tramos con 0 puntos no salen). */
const textoPuntos = (r) => [['Exacto', r.exacto], ['Fallar por 1', r.a_uno], ['Fallar por 2', r.a_dos]]
  .filter(([, n]) => n > 0).map(([t, n]) => `${t}: ${n} ${n === 1 ? 'punto' : 'puntos'}`).join(' · ');
function htmlAdivina(a) {
  const fd = (f) => deIso(f).toLocaleDateString('es-ES', { weekday: 'long', day: 'numeric', month: 'short' });
  const caras = (ps) => ps.map((p) => `<span title="${esc(p.nombre)}">${esc(p.emoji)}</span>`).join(' ');
  const u = a.ultimo;
  const r = a.reglas;
  const esHoy = a.objetivo === hoy();
  const titulo = !a.objetivo ? 'Adivina los huevos' : `¿Cuántos huevos habrá ${esHoy ? 'hoy' : 'mañana'}?`;
  let cuerpo;
  if (!a.objetivo) {
    cuerpo = `<p>Apuestas cerradas${a.cerrada_recogida ? ': ya se ha apuntado la primera recogida de hoy' : ''}. 🏆 Ganadores a las <b>${r.resultado}</b>; a las <b>${r.apertura}</b> se abren las de mañana.</p>`;
  } else if (a.mia === null) {
    cuerpo = `
      <form class="filtro" data-form="adivina">
        <label>Tu apuesta para ${esHoy ? 'hoy' : 'mañana'}, ${esc(fd(a.objetivo))} <input type="number" name="huevos" min="0" max="1000" inputmode="numeric" required placeholder="¿?"></label>
        <button class="btn btn-puesta" type="submit">Apostar</button>
      </form>
      <p class="pequeno suave">Una sola apuesta, sin cambios. Se puede apostar hasta las ${r.cierre} del ${esc(fd(a.objetivo))} o hasta que se apunte la primera recogida de ese día.</p>`;
  } else {
    cuerpo = `<p>Tu apuesta para ${esHoy ? 'hoy' : 'mañana'}, ${esc(fd(a.objetivo))}: <b>${huevosTxt(a.mia)}</b>. ¡Suerte! 🍀</p>`;
  }
  return `
    <section class="tarjeta bloque adivina">
      <div class="cabecera-bloque"><h2>🔮 ${titulo}</h2><a href="#ranking">Puntos</a></div>
      ${cuerpo}
      ${a.apostado.length ? `<p class="pequeno suave">Ya han apostado: <span class="caras">${caras(a.apostado)}</span></p>` : ''}
      ${a.hoy.apuestas.length ? `<p class="pequeno">Apuestas para hoy: ${a.hoy.apuestas.map((p) => `${esc(p.emoji)} ${esc(p.nombre)} <b>${p.huevos}</b>`).join(' · ')}. De momento llevamos <b class="c-puesta">${huevosTxt(a.hoy.llevamos)}</b>. 🏆 Ganadores a las <b>${r.resultado}</b>.</p>` : ''}
      ${a.hoy.bot_razon && a.bot ? `<p class="pequeno suave razon-bot">${esc(a.bot.emoji)} Cómo lo calculó ${esc(a.bot.nombre)}: ${esc(textoRazonBot(a.hoy.bot_razon))}.</p>` : ''}
      ${u && u.apuestas.length ? (() => { const g = ganadoresAdivina(u); return `<p class="ganador-adivina">🏆 ${g.puntos ? `${g.personas.length > 1 ? 'Ganaron' : 'Ganó'}` : 'Nadie acertó; lo más cerca,'} ${g.personas.map((p) => `${esc(p.emoji)} <b>${esc(p.nombre)}</b>`).join(' y ')}${g.puntos ? ` (+${g.puntos}${g.puntos === r.exacto ? ' 🎯' : ''})` : ''}</p>`; })() : ''}
      ${u ? `<p class="pequeno">El ${esc(fd(u.fecha))} hubo <b>${huevosTxt(u.total)}</b>: ${u.apuestas.map((p) => `${esc(p.emoji)} ${esc(p.nombre)} dijo ${p.huevos}${p.puntos ? ` <b class="positivo">+${p.puntos}${p.puntos === a.reglas.exacto ? ' 🎯' : ''}</b>` : ''}`).join(' · ')}${dueloBot(u) ? `. ${dueloBot(u)}` : ''}</p>` : ''}
      <p class="pequeno suave">${textoPuntos(r)}. Por los huevos de cada día se apuesta desde las ${r.apertura} del día anterior hasta las ${r.cierre} de ese día o hasta que se apunte su primera recogida. <b>Anuncio de ganadores: a las ${r.resultado}</b> de ese día.</p>
    </section>`;
}

function htmlAdivinos(a) {
  return `
    <section class="tarjeta bloque">
      <div class="cabecera-bloque"><h2>🔮 Adivinos</h2><a href="#apuestas">Apostar</a></div>
      ${a.bot?.duelo && (a.bot.duelo.familia + a.bot.duelo.bot + a.bot.duelo.empates) ? `<p class="duelo-bot">👪 Familia <b>${a.bot.duelo.familia}</b> – <b>${a.bot.duelo.bot}</b> ${esc(a.bot.nombre)} ${esc(a.bot.emoji)}${a.bot.duelo.empates ? ` <span class="suave">(${a.bot.duelo.empates} ${a.bot.duelo.empates === 1 ? 'empate' : 'empates'})</span>` : ''}<br><span class="pequeno suave">Días de este mes en que cada uno quedó más cerca</span></p>` : ''}
      ${a.puntos.length ? `<ul class="lista">${a.puntos.map((p) => `
        <li class="fila${p.bot ? ' fila-bot' : ''}"><div class="princ"><strong>${esc(p.emoji)} ${esc(p.nombre)}${p.bot ? ' <span class="estado bot">bot</span>' : ''}</strong>
          <span class="sub">${p.exactos} ${p.exactos === 1 ? 'acierto exacto' : 'aciertos exactos'} · ${p.total} ${p.total === 1 ? 'punto' : 'puntos'} en total</span></div>
          <div class="der"><span class="importe">${p.mes} pts</span><span class="sub">este mes</span></div></li>`).join('')}</ul>`
        : '<p class="vacio">Todavía nadie ha ganado puntos. ¡Apuesta en Juegos → Apuestas cuántos huevos habrá mañana!</p>'}
      <p class="pequeno suave">Cada día puedes apostar cuántos huevos habrá, desde las ${a.reglas.apertura} del día anterior hasta las ${a.reglas.cierre} de ese día (o hasta que se apunte su primera recogida). Una sola apuesta, sin cambios. Los ganadores se anuncian a las ${a.reglas.resultado}. ${textoPuntos(a.reglas)}.${a.bot ? ` ${esc(a.bot.emoji)} ${esc(a.bot.nombre)} es la gallina-bot: apuesta cada día con la puesta por gallina de las dos últimas semanas, las gallinas que hay y la luz.` : ''}</p>
    </section>`;
}

// ---------------------------------------------------------------- Apuesta semanal (juego_lib.php: semana_estado)
const fdSemana = (l, d) => {
  const a = deIso(l), b = deIso(d);
  const mes = (x) => x.toLocaleDateString('es-ES', { month: 'short' }).replace('.', '');
  return a.getMonth() === b.getMonth() ? `del ${a.getDate()} al ${b.getDate()} de ${mes(b)}` : `del ${a.getDate()} de ${mes(a)} al ${b.getDate()} de ${mes(b)}`;
};
/** «Exacto: 10 puntos · a 2 o menos: 5 · a 5 o menos: 2». */
const textoPuntosSemana = (r) => r.puntos.filter((t) => t.puntos > 0)
  .map((t) => `${t.dif ? `a ${t.dif} o menos` : 'Exacto'}: ${t.puntos} ${t.puntos === 1 ? 'punto' : 'puntos'}`).join(' · ');
const ganadoresSemana = (u) => u.apuestas.filter((p) => p.gana);

/** Tarjeta de Juegos → Apuestas: apostar por la semana (sáb.–lun.), la semana en curso con las apuestas y la última resuelta. */
function htmlApuestaSemana(s) {
  if (!s) return '';
  const caras = (ps) => ps.map((p) => `<span title="${esc(p.nombre)}">${esc(p.emoji)}</span>`).join(' ');
  const r = s.reglas;
  let cuerpo = '';
  if (s.objetivo && s.mia === null) {
    cuerpo = `
      <form class="filtro" data-form="semana">
        <label>¿Cuántos huevos recogeremos entre todos ${esc(fdSemana(s.objetivo, s.objetivo_domingo))}? <input type="number" name="huevos" min="0" max="10000" inputmode="numeric" required placeholder="¿?"></label>
        <button class="btn btn-puesta" type="submit">Apostar</button>
      </form>
      <p class="pequeno suave">Una sola apuesta, sin cambios. Se puede apostar hasta el domingo a las ${r.cierre}.</p>`;
  } else if (s.objetivo) {
    cuerpo = `<p>Tu apuesta para la semana ${esc(fdSemana(s.objetivo, s.objetivo_domingo))}: <b>${huevosTxt(s.mia)}</b>. ¡Suerte! 🍀</p>`;
  }
  const a = s.actual;
  const ritmo = a && a.dia ? Math.round(a.llevamos / a.dia * 7) : null;
  const enCurso = a && a.apuestas.length ? `<p class="pequeno">Semana ${esc(fdSemana(a.lunes, a.domingo))}: llevamos <b class="c-puesta">${huevosTxt(a.llevamos)}</b>${a.dia < 7 && a.llevamos ? ` (a este ritmo, unos ${fmtNum(ritmo)})` : ''}. Apuestas: ${a.apuestas.map((p) => `${esc(p.emoji)} ${esc(p.nombre)} <b>${p.huevos}</b>`).join(' · ')}. 🏆 Se resuelve el domingo a las ${r.resultado}.</p>` : '';
  const u = s.ultima;
  let ultima = '';
  if (u) {
    const g = ganadoresSemana(u);
    ultima = `<p class="ganador-adivina">🏆 Semana ${esc(fdSemana(u.lunes, u.domingo))}: hubo <b>${huevosTxt(u.total)}</b>. ${g.length > 1 ? 'Ganan' : 'Gana'} ${g.map((p) => `${esc(p.emoji)} <b>${esc(p.nombre)}</b>`).join(' y ')} (dijo ${g.map((p) => p.huevos).join(' y ')}${g[0].puntos ? `, +${g[0].puntos}` : ''})</p>
      <p class="pequeno">${u.apuestas.map((p) => `${esc(p.emoji)} ${esc(p.nombre)} dijo ${p.huevos}${p.puntos ? ` <b class="positivo">+${p.puntos}</b>` : ''}`).join(' · ')}</p>`;
  }
  if (!cuerpo && !enCurso && !ultima) cuerpo = `<p>La apuesta de la próxima semana se abre el sábado. 🗓️</p>`;
  return `
    <section class="tarjeta bloque adivina semanal">
      <div class="cabecera-bloque"><h2>🗓️ Apuesta de la semana</h2><a href="#ranking">Puntos</a></div>
      ${cuerpo}
      ${s.objetivo && s.apostado.length ? `<p class="pequeno suave">Ya han apostado: <span class="caras">${caras(s.apostado)}</span></p>` : ''}
      ${enCurso}
      ${ultima}
      <p class="pequeno suave">El total de huevos de lunes a domingo. Se apuesta el sábado y el domingo anteriores, hasta las ${r.cierre}. ${textoPuntosSemana(r)}. Quien más se acerque gana la semana y la medalla 🗓️.</p>
    </section>`;
}

/** Ranking: clasificación de la apuesta semanal (puntos y semanas ganadas). */
function htmlSemanales(s) {
  if (!s) return '';
  return `
    <section class="tarjeta bloque">
      <div class="cabecera-bloque"><h2>🗓️ Apuesta semanal</h2><a href="#apuestas">Apostar</a></div>
      ${s.puntos.length ? `<ul class="lista">${s.puntos.map((p) => `
        <li class="fila${p.bot ? ' fila-bot' : ''}"><div class="princ"><strong>${esc(p.emoji)} ${esc(p.nombre)}${p.bot ? ' <span class="estado bot">bot</span>' : ''}</strong>
          <span class="sub">${p.ganadas} ${p.ganadas === 1 ? 'semana ganada' : 'semanas ganadas'} de ${p.apuestas}${p.exactas ? ` · ${p.exactas} ${p.exactas === 1 ? 'exacta' : 'exactas'} 🎯` : ''}</span></div>
          <div class="der"><span class="importe">${p.puntos} pts</span></div></li>`).join('')}</ul>`
        : '<p class="vacio">Todavía no se ha resuelto ninguna semana. ¡Apuesta el sábado o el domingo!</p>'}
      <p class="pequeno suave">¿Cuántos huevos recogeremos entre todos de lunes a domingo? Se apuesta el sábado y el domingo anteriores (hasta las ${s.reglas.cierre}) y se resuelve el domingo siguiente a las ${s.reglas.resultado}. ${textoPuntosSemana(s.reglas)}. Quien más se acerque, bot incluido, gana la semana y la medalla 🗓️ Profeta semanal.</p>
    </section>`;
}

/** Al entrar: anuncia una vez el resultado de la última semana resuelta (y la medalla 🗓️ si la ganaste). */
async function anunciarSemana(j) {
  const s = j?.semanal, u = s?.ultima;
  if (!u || !u.apuestas.length || (estado.real && estado.real.id !== estado.id) || $('dialog[open]')) return;
  const clave = `ponedero-semana-visto-${estado.id}`;
  if ((localStorage.getItem(clave) ?? '') >= u.lunes) return;
  localStorage.setItem(clave, u.lunes);
  const g = ganadoresSemana(u);
  const yo = u.apuestas.find((p) => p.id === estado.id);
  const quien = (p) => `${esc(p.emoji)} <b>${esc(p.nombre)}</b>`;
  const soloBot = g.every((p) => p.bot);
  await celebracion({
    emoji: soloBot ? '🤖' : '🗓️',
    titulo: `¡${g.length > 1 ? 'Ganan' : 'Gana'} ${g.map((p) => esc(p.nombre)).join(' y ')}!`,
    lineas: [
      `La semana ${esc(fdSemana(u.lunes, u.domingo))} recogimos <b>${huevosTxt(u.total)}</b>.`,
      `${g.map((p) => `${quien(p)} dijo ${p.huevos}`).join(' · ')}${g[0].dif ? ` (a ${g[0].dif} de distancia)` : ' ¡exacto! 🎯'}${g[0].puntos ? ` → <b>+${g[0].puntos} puntos</b>` : ''}`,
      yo ? (yo.gana ? '🗓️ <b>¡Te llevas la medalla Profeta semanal!</b>' : `Tú dijiste ${yo.huevos}${yo.puntos ? `: <b class="positivo">+${yo.puntos} puntos</b>` : ''}. ¡La próxima! 🍀`) : 'Tú no apostaste. ¡El sábado se abre la siguiente! 🗓️',
    ],
    boton: '¡Vale!',
    confeti: ['🗓️', '🥚', '🔮', '✨', '🎉'],
  });
}

/** Huevos reservados por los encargos pendientes y lo que queda libre (o lo que falta) del stock. */
function textoReservados(stock, res) {
  const libres = stock - res.huevos;
  return `<span class="reservados" title="${esc(`${res.encargos} ${res.encargos === 1 ? 'encargo pendiente' : 'encargos pendientes'}: los huevos siguen en el stock hasta que se entregan`)}">📋 ${fmtNum(res.huevos)} para encargos · `
    + (libres >= 0 ? `<b>${fmtNum(libres)} libres</b>` : `<b class="negativo">faltan ${fmtNum(-libres)}</b>`) + '</span>';
}

// ---------------------------------------------------------------- Stock en hueveras
/**
 * Vista gráfica del stock (al pulsar la tarjeta Stock de Inicio), separada por origen: primero los huevos
 * propios (hueveras amarillas) y después los recibidos (hueveras azules). En cada bloque, una huevera
 * cerrada de 12 por cada docena (tapa con 2 filas de 6), en una sola columna, con los más antiguos arriba;
 * los que no llegan a docena, en un cartón de 6 columnas × 2 filas que se llena por filas, con la fecha del
 * primer huevo de cada fila a su izquierda y la del último huevo bajo su columna. Dentro de cada huevera y
 * del cartón, los más antiguos van a la izquierda. Bajo cada huevera, el día de puesta (o de recibido) de su
 * primer y su último huevo. Los lotes salen de `informes.php?tipo=stock` (stock_lib.php: cada salida se lleva
 * los más antiguos o los más recientes de su origen).
 * Recibidos: cada lote (día de recepción) llena sus propias hueveras, más pequeñas y de 2 en 2, para que
 * cada una lleve la fecha en que se recibió; lo que no llega a docena de cada lote va suelto al cartón
 * (sin juntar sueltos de días distintos en una huevera). Con más de 12 sueltos hay varios cartones.
 */
// ---------------------------------------------------------------- Frescura de los huevos
/** Grados de frescura según los días desde la puesta (los recibidos, desde el día en que llegaron). */
const FRESCURA = [
  { hasta: 3, clase: 'fr-recien', txt: 'Recién puestos' },
  { hasta: 9, clase: 'fr-extra', txt: 'Extrafrescos' },
  { hasta: 21, clase: 'fr-fresco', txt: 'Frescos estándar' },
  { hasta: 28, clase: 'fr-pronto', txt: 'Consumir pronto' },
  { hasta: Infinity, clase: 'fr-pasado', txt: 'Pasados' },
];
const edadHuevo = (f, ref = hoy()) => Math.max(0, Math.round((deIso(ref) - deIso(f)) / 864e5));
const gradoFrescura = (f, ref) => { const e = edadHuevo(f, ref); return FRESCURA.find((g) => e <= g.hasta); };
const edadTxt = (e) => (e === 0 ? 'de hoy' : e === 1 ? '1 día' : `${e} días`);
/**
 * Frescura de una salida el día que salió, según el huevo más antiguo que se llevó (v.lotes: {origen: [desde, hasta]},
 * reconstruido por el servidor con la simulación del stock). null en descartes o si no hay datos.
 */
const frescuraSalida = (v) => {
  const lotes = Object.values(v.lotes ?? {});
  if (v.descarte || !lotes.length) return null;
  const desde = lotes.map((l) => l[0]).sort()[0];
  const edad = edadHuevo(desde, v.fecha);
  return { desde, edad, media: v.edad_media ?? null, ...FRESCURA.find((g) => edad <= g.hasta) };
};
const diasDec = (n) => `${n.toLocaleString('es-ES', { maximumFractionDigits: 1 })} ${n === 1 ? 'día' : 'días'}`;
const chipFrescura = (fr, conEdad = true) => (fr ? `<span class="chip-fr ${fr.clase}" title="El huevo más antiguo tenía ${edadTxt(fr.edad)} al salir${fr.media !== null ? `; de media, ${diasDec(fr.media)}` : ''}">${fr.txt}${conEdad
  ? ` · ${edadTxt(fr.edad)}${fr.media !== null && fr.media !== fr.edad ? ` <span class="fr-media">(media ${diasDec(fr.media)})</span>` : ''}` : ''}</span>` : '');
/** Línea de la ventana de una salida: de qué días eran sus huevos (por origen) y cómo de frescos estaban al salir. */
const lineaLotesSalida = (v) => {
  const fr = frescuraSalida(v);
  if (!fr) return '';
  const dm = (f) => deIso(f).toLocaleDateString('es-ES', { day: 'numeric', month: 'short' });
  const rango = ([a, b]) => (a === b ? `el ${dm(a)}` : `del ${dm(a)} al ${dm(b)}`);
  const partes = [['propios', 'puestos'], ['recibidos', 'recibidos']].filter(([o]) => v.lotes[o])
    .map(([o, t]) => `${t} ${rango(v.lotes[o])}`);
  return `<p class="pequeno linea-lotes">🥚 Huevos ${partes.join(' y ')} · el más antiguo tenía <b>${edadTxt(fr.edad)}</b> al salir${fr.media !== null && fr.media !== fr.edad ? ` y la media era de <b>${diasDec(fr.media)}</b>` : ''} ${chipFrescura(fr, false)}</p>`;
};

async function abrirStock() {
  const r = await api('informes.php?tipo=stock');
  const corta = (f) => deIso(f).toLocaleDateString('es-ES', { day: 'numeric', month: 'short' });
  const edad = (f) => { const d = Math.round((deIso(r.fecha) - deIso(f)) / 864e5); return d > 0 ? `hace ${fmtDias(d)}` : 'de hoy'; };
  const fechasTxt = (g) => (g[0] === g[g.length - 1] ? corta(g[0]) : `${corta(g[0])} → ${corta(g[g.length - 1])}`);
  const desglose = (g) => Object.entries(g.reduce((a, f) => { a[f] = (a[f] || 0) + 1; return a; }, {}))
    .map(([f, k]) => `${corta(f)}: ${k}`).join(' · ');
  const fechasExtremos = (g) => `<span>${esc(corta(g[0]))}</span>${g[0] !== g[g.length - 1] ? `<span>→ ${esc(corta(g[g.length - 1]))}</span>` : ''}`;
  const docTxt = (n) => (n === 1 ? '1 docena' : `${fmtNum(n)} docenas`);
  const sueltosTxt = (n) => (n === 1 ? '1 suelto' : `${n} sueltos`);

  /** Cartón de 6 × 2 con hasta 12 sueltos (los más antiguos, primero). */
  const carton = (sueltos, nombre) => {
    // Lleno por filas: el huevo i va en la fila ⌊i/6⌋ y la columna i mod 6.
    // Rejilla: columna 1 = fecha de inicio de cada fila; columnas 2-7 = celdas; fila 3 = fecha del último huevo.
    const celdas = Array.from({ length: 12 }, (_, i) => {
      const pos = `grid-row:${Math.floor(i / 6) + 1};grid-column:${(i % 6) + 2}`;
      return i < sueltos.length
        ? `<span class="celda" style="${pos}"><span class="huevo ${gradoFrescura(sueltos[i], r.fecha).clase}" title="${esc(corta(sueltos[i]))} (${esc(edad(sueltos[i]))}) · ${esc(gradoFrescura(sueltos[i], r.fecha).txt)}"></span></span>`
        : `<span class="celda" style="${pos}"></span>`;
    }).join('');
    const inicioFila = [0, 6].filter((i) => i < sueltos.length)
      .map((i) => `<span class="carton-fecha" style="grid-row:${i / 6 + 1}">${esc(corta(sueltos[i]))}</span>`).join('');
    const u = sueltos.length - 1;
    const ultimo = `<span class="carton-ultimo" style="grid-column:${(u % 6) + 2}">▲<br>${esc(corta(sueltos[u]))}</span>`;
    return `<div class="carton" role="img" aria-label="Cartón con ${huevosTxt(sueltos.length)} ${nombre} sueltos: ${esc(fechasTxt(sueltos))}">
          <span class="carton-fondo" aria-hidden="true"></span>${inicioFila}${celdas}${ultimo}</div>`;
  };

  /** Bloque de un origen: sus hueveras y su cartón (o cartones) de sueltos. */
  const bloque = (origen) => {
    const lotes = r.lotes.filter((l) => l.origen === origen);
    const fechas = lotes.flatMap((l) => Array(l.huevos).fill(l.fecha));
    const nombre = origen === 'propios' ? 'propios' : 'recibidos';
    // Grupos de 12 para las hueveras y los sueltos que quedan.
    let grupos = [];
    let sueltos = [];
    if (origen === 'recibidos') {
      for (const l of lotes) {
        const k = Math.floor(l.huevos / 12);
        for (let i = 0; i < k; i++) grupos.push(Array(12).fill(l.fecha));
        sueltos.push(...Array(l.huevos - k * 12).fill(l.fecha));
      }
    } else {
      const nDoc = Math.floor(fechas.length / 12);
      grupos = Array.from({ length: nDoc }, (_, i) => fechas.slice(i * 12, i * 12 + 12));
      sueltos = fechas.slice(nDoc * 12);
    }
    // Cada huevera toma la frescura de su huevo más antiguo (franja de color bajo la tapa y edad).
    const hueveras = grupos.map((g, i) => {
      const gr = gradoFrescura(g[0], r.fecha);
      const e = edadHuevo(g[0], r.fecha);
      return `
        <li class="huevera ${gr.clase}" title="${esc(desglose(g))}" aria-label="Huevera ${i + 1} de huevos ${nombre}: 12 huevos, ${esc(fechasTxt(g))}; ${esc(gr.txt)}">
          <span class="huevera-tapa" aria-hidden="true">${'<i></i>'.repeat(12)}<b>${i + 1}</b><span class="fr-franja"></span></span>
          <span class="sg-fechas" aria-hidden="true">${fechasExtremos(g)}</span>
          <span class="sg-fresc" aria-hidden="true">${esc(edadTxt(e))} · ${esc(gr.txt)}</span>
        </li>`;
    }).join('');
    const pasados = estado.admin ? fechas.filter((f) => edadHuevo(f, r.fecha) > 28).length : 0;
    const cartones = Array.from({ length: Math.ceil(sueltos.length / 12) }, (_, i) => carton(sueltos.slice(i * 12, i * 12 + 12), nombre)).join('');
    return `
      <section class="sg-bloque ${origen}">
        <h3>${origen === 'propios' ? '🥚 Huevos propios' : '🔵 Huevos recibidos'} · ${huevosTxt(fechas.length)}</h3>
        <p class="pequeno suave">${docTxt(grupos.length)} + ${sueltosTxt(sueltos.length)}${fechas.length ? ` · el más antiguo, del ${esc(corta(fechas[0]))} (${esc(edad(fechas[0]))})` : ''}</p>
        ${pasados ? `<button type="button" class="btn btn-peq btn-descarte" data-s="descartar" data-origen="${origen}" data-n="${pasados}">🗑️ Descartar ${pasados === 1 ? 'el pasado' : `los ${fmtNum(pasados)} pasados`}</button>` : ''}
        ${grupos.length ? `<ol class="hueveras">${hueveras}</ol>` : ''}
        ${cartones}
      </section>`;
  };

  const n = r.por_origen.propios + r.por_origen.recibidos;
  // Resumen de frescura: huevos de cada grado.
  const porGrado = new Map();
  for (const l of r.lotes) { const g = gradoFrescura(l.fecha, r.fecha); porGrado.set(g, (porGrado.get(g) ?? 0) + l.huevos); }
  const frescura = FRESCURA.filter((g) => porGrado.get(g) > 0)
    .map((g) => `<span class="${g.clase}">${fmtNum(porGrado.get(g))} ${g.txt.charAt(0).toLowerCase() + g.txt.slice(1)}</span>`).join('');
  const nDocTotal = Math.floor(r.por_origen.propios / 12)
    + r.lotes.filter((l) => l.origen === 'recibidos').reduce((a, l) => a + Math.floor(l.huevos / 12), 0);
  const dlg = document.createElement('dialog');
  dlg.className = 'stock-graf';
  dlg.innerHTML = `
    <div class="sg-cab">
      <div>
        <h2>Stock: ${huevosTxt(r.stock)}</h2>
        <p class="pequeno suave">${r.stock < 0 ? 'Revisa puestas y salidas: han salido más huevos de los que han entrado.'
          : `${fmtNum(r.por_origen.propios)} propios · ${fmtNum(r.por_origen.recibidos)} recibidos · ${nDocTotal === 1 ? '1 huevera' : `${fmtNum(nDocTotal)} hueveras`}`}</p>
        ${r.stock >= 0 && r.reservados?.huevos ? `<p class="pequeno">${textoReservados(r.stock, r.reservados)}</p>` : ''}
      </div>
      <button type="button" class="btn btn-icono" data-s="cerrar" aria-label="Cerrar">✕</button>
    </div>
    <div class="sg-cuerpo">
      ${n ? `<p class="sg-frescura">${frescura}</p><p class="sg-marca">▲ Más antiguos arriba y a la izquierda</p>` : '<p class="pequeno suave">No queda ningún huevo en stock.</p>'}
      ${r.por_origen.propios ? bloque('propios') : ''}
      ${r.por_origen.recibidos ? bloque('recibidos') : ''}
      <p class="pequeno suave">Cada salida se lleva los huevos más antiguos o los más recientes de su origen, según se eligió al apuntarla.
        Bajo cada huevera, el día de puesta (o de recibido) de su primer y su último huevo. Los recibidos van en hueveras por día de recepción;
        lo que no completa una docena de ese día va suelto al cartón.</p>
      <p class="pequeno suave">Frescura (días desde la puesta; los recibidos, desde que llegaron): 0-3 recién puestos · 4-9 extrafrescos ·
        10-21 frescos estándar · 22-28 consumir pronto · más de 28 pasados. Cada huevera lleva el color de su huevo más antiguo.</p>
    </div>`;
  document.body.append(dlg);
  dlg.addEventListener('close', () => dlg.remove());
  dlg.addEventListener('click', (ev) => {
    if (ev.target === dlg || ev.target.closest('[data-s="cerrar"]')) dlg.close();
    // «Descartar los pasados»: abre el descarte ya rellenado para confirmar (o cambiar) cuántos.
    const b = ev.target.closest('[data-s="descartar"]');
    if (b) {
      dlg.close();
      dialogoVenta(null, null, false, null, 'descarte', { huevos: Number(b.dataset.n), origen: b.dataset.origen, motivo: 'pasado' })
        .catch((e) => { if (e.status !== 401) aviso(e.message, true); });
    }
  });
  dlg.showModal();
}

// ---------------------------------------------------------------- Resumen del mes
async function abrirResumen(mes) {
  const r = await api(`juego.php?accion=resumen&mes=${mes}`);
  const hoyMes = hoy().slice(0, 7);
  const p = (x) => `${esc(x.emoji)} <b>${esc(x.nombre)}</b>`;
  const varPct = r.total_anterior ? Math.round((r.total - r.total_anterior) / r.total_anterior * 100) : null;
  const item = (emoji, titulo, cuerpo) => (cuerpo ? `<div class="res-item"><span class="res-emoji">${emoji}</span><div><div class="res-tit">${titulo}</div><div>${cuerpo}</div></div></div>` : '');
  const med = ['🥇', '🥈', '🥉'];
  const t = r.tu;
  const dlg = document.createElement('dialog');
  dlg.className = 'resumen';
  dlg.innerHTML = `
    <div class="res-cab">
      <button type="button" class="btn btn-icono" data-r="ant" aria-label="Mes anterior">‹</button>
      <h2>${esc(nombreMes(r.desde).replace(/^./, (c) => c.toUpperCase()))}${r.en_curso ? ' <span class="suave pequeno">(en curso)</span>' : ''}</h2>
      <button type="button" class="btn btn-icono" data-r="sig" aria-label="Mes siguiente" ${mes >= hoyMes ? 'disabled' : ''}>›</button>
    </div>
    <div class="res-cuerpo">
      <div class="res-grande"><div class="val c-puesta">${fmtNum(r.total)}</div><div>huevos · ${docenas(r.total)}</div>
        ${varPct !== null ? `<div class="pequeno ${varPct >= 0 ? 'positivo' : 'negativo'}">${varPct >= 0 ? '▲' : '▼'} ${Math.abs(varPct)} % respecto al mes anterior</div>` : ''}</div>
      ${item('📅', 'Días', `${r.dias_anotados} días con huevos · media de <b>${r.media.toLocaleString('es-ES')}</b> al día`)}
      ${item('🏅', 'Mejor día', r.mejor_dia && `${esc(fmtFechaCorta(r.mejor_dia.fecha))}: <b>${huevosTxt(r.mejor_dia.huevos)}</b>`)}
      ${item('🏆', 'Podio', r.podio.length && r.podio.map((f) => `${med[f.puesto - 1]} ${p(f)} ${huevosTxt(f.huevos)}`).join('<br>'))}
      ${item('🔥', 'Racha más larga', r.racha && `${r.racha.personas.map(p).join(', ')}: <b>${r.racha.dias} días seguidos</b>`)}
      ${item('🐓', 'El más madrugador', r.madrugador && `${p(r.madrugador)} a las <b>${esc(r.madrugador.hora)}</b>`)}
      ${item('<span class="oro-ico">🥚</span>', 'Huevos de oro', r.oros.length && r.oros.map((o) => `${p(o)} ×${o.n}`).join(' · '))}
      ${item('🔮', 'Mejor adivino', r.adivino && `${r.adivino.personas.map(p).join(', ')}: <b>${r.adivino.puntos} puntos</b>`)}
      ${item('📦', 'Salidas', `${docenas(r.salidas.vendidos)} vendidas · ${docenas(r.salidas.regalados)} regaladas · ${docenas(r.salidas.autoconsumo)} de autoconsumo${r.salidas.descartados ? ` · ${huevosTxt(r.salidas.descartados)} descartados` : ''}`)}
      ${r.dinero ? item('💶', 'Dinero', `Ingresos <b class="positivo">${euros(r.dinero.ingresos_cent)}</b> · gastos <b class="negativo">${euros(r.dinero.gastos_cent)}</b> · balance <b class="${r.dinero.balance_cent >= 0 ? 'positivo' : 'negativo'}">${euros(r.dinero.balance_cent)}</b>`) : ''}
      <div class="res-tu">
        <h3>${esc(estado.emoji)} Tu mes</h3>
        ${t.huevos ? `<p>Recogiste <b>${huevosTxt(t.huevos)}</b> en ${t.dias} ${t.dias === 1 ? 'día' : 'días'}${t.puesto ? ` y quedaste <b>${t.puesto}.º</b>` : ''}.</p>
          ${t.mejor_dia ? `<p>Tu mejor día: ${esc(fmtFechaCorta(t.mejor_dia.fecha))} con ${huevosTxt(t.mejor_dia.huevos)}.</p>` : ''}
          ${t.racha >= 2 ? `<p>Tu mejor racha: ${t.racha} días seguidos 🔥</p>` : ''}
          ${t.oros ? `<p>Huevos de oro: ${t.oros} ✨</p>` : ''}`
        : '<p>Este mes no apuntaste ninguna recogida. ¡El próximo será tuyo! 🐣</p>'}
      </div>
    </div>
    <div class="pie-dialogo"><button type="button" class="btn btn-puesta" data-r="cerrar">Cerrar</button></div>`;
  document.body.append(dlg);
  dlg.addEventListener('close', () => dlg.remove());
  dlg.addEventListener('click', (ev) => {
    const b = ev.target.closest('[data-r]');
    if (!b || b.disabled) return;
    dlg.close();
    if (b.dataset.r === 'ant') abrirResumen(sumarMeses(mes + '-01', -1).slice(0, 7));
    if (b.dataset.r === 'sig') abrirResumen(sumarMeses(mes + '-01', 1).slice(0, 7));
  });
  dlg.showModal();
}

// ---------------------------------------------------------------- Mapa de calor (últimos 12 meses)
async function pintarMapa(sec) {
  if (!sec) return;
  const cuerpo = $('[data-mapa-cuerpo]', sec);
  const h = hoy();
  const ini = lunesDe(sumarDias(h, -364));
  estado.personas ??= (await api('juego.php')).personas.map(({ id, nombre, emoji }) => ({ id, nombre, emoji }));
  const datos = await api(`puestas.php?desde=${ini}&hasta=${h}${estado.mapaUsuario ? `&usuario_id=${estado.mapaUsuario}` : ''}`);
  const sel = $('[data-mapa]', sec);
  if (sel && sel.options.length === 1) {
    sel.insertAdjacentHTML('beforeend', estado.personas.map((u) => `<option value="${u.id}" ${String(u.id) === String(estado.mapaUsuario) ? 'selected' : ''}>${esc(u.emoji)} ${esc(u.nombre)}</option>`).join(''));
  }
  const por = new Map(datos.map((d) => [d.fecha, d.huevos]));
  const max = Math.max(1, ...datos.map((d) => d.huevos));
  const total = datos.reduce((a, d) => a + d.huevos, 0);
  const C = 12, G = 3, P = C + G, X0 = 24, Y0 = 16;
  const semanas = Math.round(diasEntre(ini, lunesDe(h)) / 7) + 1;
  let svg = '';
  let mesPrev = '';
  for (let w = 0; w < semanas; w++) {
    const lunes = sumarDias(ini, w * 7);
    const mesCol = lunes.slice(0, 7);
    if (mesCol !== mesPrev && Number(lunes.slice(8)) <= 7) {
      svg += `<text class="mc-mes" x="${X0 + w * P}" y="10">${esc(deIso(lunes).toLocaleDateString('es-ES', { month: 'short' }).replace('.', ''))}</text>`;
      mesPrev = mesCol;
    }
    for (let d = 0; d < 7; d++) {
      const f = sumarDias(lunes, d);
      if (f > h) continue;
      const v = por.get(f) ?? 0;
      const nivel = v ? Math.min(4, Math.ceil(v / max * 4)) : 0;
      svg += `<rect class="mc-${nivel}" x="${X0 + w * P}" y="${Y0 + d * P}" width="${C}" height="${C}" rx="2" ${v ? `data-accion="dia" data-fecha="${f}"` : ''}><title>${esc(fmtFechaCorta(f))}: ${huevosTxt(v)}</title></rect>`;
    }
  }
  ['L', '', 'X', '', 'V', '', ''].forEach((l, d) => { if (l) svg += `<text class="mc-dia" x="0" y="${Y0 + d * P + 10}">${l}</text>`; });
  const W = X0 + semanas * P, H = Y0 + 7 * P;
  cuerpo.innerHTML = `
    <div class="mapa-scroll"><svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="Huevos por día en los últimos 12 meses">${svg}</svg></div>
    <div class="mc-pie"><span class="pequeno"><b class="c-puesta">${huevosTxt(total)}</b> en los últimos 12 meses</span>
      <span class="mc-ley pequeno suave">Menos ${[0, 1, 2, 3, 4].map((n) => `<i class="mc-${n}"></i>`).join('')} Más</span></div>`;
  const sc = $('.mapa-scroll', cuerpo);
  sc.scrollLeft = sc.scrollWidth;
}

// ---------------------------------------------------------------- Tiempo (estación del gallinero; si falta, Open-Meteo)
/**
 * Llena estado.tiempo entre dos fechas. Primero, lo medido por la estación meteorológica del gallinero (tiempo.php,
 * que envía la Raspberry desde WeeWX); los días que falten, de Open-Meteo (sin clave). Hoy se vuelve a pedir
 * siempre: la estación lo va completando.
 */
async function cargarTiempo(ub, desde, hasta) {
  const h = hoy();
  if (hasta > h) hasta = h;
  if (!ub || desde > hasta) return;
  const faltan = () => { const l = []; for (let d = desde; d <= hasta; d = sumarDias(d, 1)) if (!estado.tiempo.has(d) || d === h) l.push(d); return l; };
  let f = faltan();
  if (!f.length) return;
  try {
    const r = await api(`tiempo.php?desde=${f[0]}&hasta=${f[f.length - 1]}`);
    for (const [d, t] of Object.entries(r.dias)) {
      estado.tiempo.set(d, { max: t.max, min: t.min, luz: t.luz, ith: t.ith, estres: t.estres,
        estresDesde: t.desde, estresHasta: t.hasta, fuente: 'estacion', parcial: d === h });
    }
  } catch (e) { if (e.status === 401) throw e; /* sin la estación: todo de Open-Meteo */ }
  f = faltan().filter((d) => !(d === h && estado.tiempo.get(d)?.fuente === 'estacion'));
  if (!f.length) return;
  desde = f[0]; hasta = f[f.length - 1];
  const corte = sumarDias(h, -60);       // lo reciente, del servicio de previsión; lo antiguo, del histórico
  const tramos = [];
  if (desde < corte) tramos.push(['https://archive-api.open-meteo.com/v1/archive', desde, hasta < corte ? hasta : sumarDias(corte, -1)]);
  if (hasta >= corte) tramos.push(['https://api.open-meteo.com/v1/forecast', desde > corte ? desde : corte, hasta]);
  await Promise.all(tramos.map(async ([url, a, b]) => {
    try {
      const j = await pedirTiempo(url, ub, `start_date=${a}&end_date=${b}`);
      if (j) for (const [t, v] of j) estado.tiempo.set(t, v);
    } catch { /* sin conexión: el calendario sigue sin el tiempo */ }
  }));
}

/**
 * Una petición a Open-Meteo: por día, máxima, mínima, luz y el ITH (índice de temperatura y humedad) de cada hora,
 * resumido en el máximo del día, las horas con estrés por calor y la primera y la última de ellas. Devuelve [[fecha, tiempo]].
 */
async function pedirTiempo(url, ub, rango) {
  const r = await fetch(`${url}?latitude=${ub.lat}&longitude=${ub.lon}&daily=temperature_2m_max,temperature_2m_min,daylight_duration&hourly=temperature_2m,relative_humidity_2m&timezone=Europe%2FMadrid&${rango}`);
  if (!r.ok) return null;
  const j = await r.json();
  const horas = new Map();   // fecha → {ith, estres, desde, hasta}
  (j.hourly?.time ?? []).forEach((t, i) => {
    const temp = j.hourly.temperature_2m[i], hr = j.hourly.relative_humidity_2m[i];
    if (temp == null || hr == null) return;
    const v = ith(temp, hr), dia = t.slice(0, 10), hora = Number(t.slice(11, 13));
    const h = horas.get(dia) ?? { ith: -Infinity, estres: 0, desde: null, hasta: null };
    if (v > h.ith) h.ith = v;
    if (v >= ITH_ALERTA) { h.estres++; h.desde ??= hora; h.hasta = hora; }
    horas.set(dia, h);
  });
  const out = [];
  j.daily.time.forEach((t, i) => {
    const max = j.daily.temperature_2m_max[i];
    if (max == null) return;
    const h = horas.get(t);
    out.push([t, { max, min: j.daily.temperature_2m_min[i], luz: j.daily.daylight_duration[i],
      ith: h && Number.isFinite(h.ith) ? h.ith : null, estres: h?.estres ?? 0, estresDesde: h?.desde ?? null, estresHasta: h?.hasta ?? null, fuente: 'open-meteo' }]);
  });
  return out;
}

/**
 * ITH (índice de temperatura y humedad, THI en inglés) de una hora, con la fórmula de Thom que usa el NRC (1971):
 * ITH = (1,8·T + 32) − (0,55 − 0,0055·HR)·(1,8·T − 26), T en °C y HR en %. Niveles del Livestock Weather Safety
 * Index (LCI, 1970), pensados para el ganado y usados también en avicultura como referencia orientativa.
 */
const ith = (t, hr) => 1.8 * t + 32 - (0.55 - 0.0055 * hr) * (1.8 * t - 26);
const ITH_ALERTA = 75;
const ITH_NIVELES = [   // [desde, nombre, emoji, consejo]
  [84, 'emergencia', '🆘', 'Riesgo serio de golpe de calor: agua fresca abundante, sombra, ventilación y no molestarlas en las horas centrales.'],
  [79, 'peligro', '🥵', 'Estrés por calor: agua fresca y a la sombra, ventilación y comprobar que no jadean con las alas abiertas.'],
  [ITH_ALERTA, 'alerta', '🌡️', 'Calor con humedad: que no les falte agua fresca y tengan sombra.'],
  [-Infinity, 'normal', '🙂', ''],
];
const nivelIth = (v) => ITH_NIVELES.find(([d]) => v >= d);
const textoIth = (t) => {
  if (t.ith == null) return '';
  const [, nombre, emoji] = nivelIth(t.ith);
  return `${emoji} ITH máx. ${Math.round(t.ith)} (${nombre}${t.estres ? `, ${t.estres} h de estrés` : ''})`;
};

/** Previsión de hoy y mañana (Open-Meteo, servicio de previsión). No va a la caché del calendario: puede cambiar. */
async function cargarPrevision(ub) {
  if (!ub) return [];
  try { return (await pedirTiempo('https://api.open-meteo.com/v1/forecast', ub, 'forecast_days=2')) ?? []; }
  catch { return []; }
}
const horasMinutos = (s) => { const m = Math.round(s / 60); return [Math.floor(m / 60), String(m % 60).padStart(2, '0')]; };
const fmtLuz = (s) => { const [h, m] = horasMinutos(s); return `${h} h ${m} min`; };
const fmtLuzCorta = (s) => { const [h, m] = horasMinutos(s); return `${h}h ${m}min`; };   // celdas del calendario
const fmtTemp = (t) => `${Math.round(t)}°`;
const fuenteTiempo = (t) => (t.fuente === 'estacion' ? `📡 Estación del gallinero${t.parcial ? ' (hoy, hasta ahora)' : ''}` : '🌐 Open-Meteo');
const textoTiempo = (t) => `🌡️ máx. ${fmtTemp(t.max)} · mín. ${fmtTemp(t.min)} · ☀️ ${fmtLuz(t.luz)} de luz${t.ith != null ? ` · ${textoIth(t)}` : ''}`;

/**
 * Color de mapa de calor para una temperatura máxima: blanco hacia los 15°, azul cada vez más intenso hacia 0° y
 * naranja-rojo hacia 30° (los extremos se quedan en el último color). Tonos claros para que se lean los números.
 */
const CALOR_CENTRO = 18, CALOR_RANGO = 14;
function colorCalor(t) {
  const x = Math.max(-1, Math.min(1, (t - CALOR_CENTRO) / CALOR_RANGO));
  const k = Math.sqrt(Math.abs(x));   // raíz: las diferencias pequeñas ya se notan
  return x < 0
    ? `hsl(212 ${Math.round(k * 80)}% ${Math.round(97 - k * 18)}%)`
    : `hsl(${Math.round(45 - k * 41)} ${Math.round(k * 90)}% ${Math.round(97 - k * 20)}%)`;
}
/**
 * Color de la franja inferior (temperatura mínima): la misma escala que el fondo, pero lineal (para que 3° y 11° se
 * distingan) y más intenso, para que se vea en una franja fina sobre el fondo.
 */
function colorFranja(t) {
  const x = Math.max(-1, Math.min(1, (t - CALOR_CENTRO) / CALOR_RANGO));
  const k = Math.abs(x);
  return x < 0
    ? `hsl(212 ${Math.round(10 + k * 80)}% ${Math.round(80 - k * 30)}%)`
    : `hsl(${Math.round(45 - k * 41)} ${Math.round(10 + k * 80)}% ${Math.round(80 - k * 27)}%)`;
}
const escalaCalor = (f = colorCalor) => `linear-gradient(to right, ${[-1, -0.75, -0.5, -0.25, -0.05, 0, 0.05, 0.25, 0.5, 0.75, 1].map((x) => f(CALOR_CENTRO + x * CALOR_RANGO)).join(', ')})`;

/** Calendario: cada día con tiempo se tiñe según su máxima, con una franja abajo según su mínima; los datos, en una ventanita al mantener el dedo o el ratón. */
async function pintarTiempo(el, desde, hasta) {
  const celdas = $$('[data-t]', el);       // antes de esperar: la vista se pinta aparte y luego se mueve a la página
  await cargarTiempo(estado.ubicacion, desde, hasta);
  celdas.forEach((b) => {
    const t = estado.tiempo.get(b.dataset.t);
    if (!t) return;
    b.classList.add('calor');
    b.style.setProperty('--calor', colorCalor(t.max));
    b.style.setProperty('--franja', colorFranja(t.min));
    b.dataset.tiempo = `🌡️ máx. ${fmtTemp(t.max)} · mín. ${fmtTemp(t.min)}\n☀️ ${fmtLuz(t.luz)} de luz${t.ith != null ? `\n${textoIth(t)}` : ''}\n${fuenteTiempo(t)}`;
    if (t.ith != null && t.ith >= ITH_ALERTA) b.classList.add('estres-calor');
    b.setAttribute('aria-label', `${b.getAttribute('aria-label')}. ${textoTiempo(t)}`);
    activarTipTiempo(b);
  });
}

// Ventanita del tiempo de un día: con ratón, al dejarlo encima un momento; con el dedo, al mantenerlo pulsado
// (y entonces no se abre el día al soltar).
let tipTiempo = null;
function mostrarTipTiempo(b) {
  tipTiempo ??= Object.assign(document.createElement('div'), { className: 'tip-tiempo', role: 'tooltip' });
  if (!tipTiempo.isConnected) document.body.append(tipTiempo);
  const fecha = deIso(b.dataset.fecha).toLocaleDateString('es-ES', { weekday: 'long', day: 'numeric', month: 'long' });
  tipTiempo.innerHTML = `<b>${esc(fecha.charAt(0).toUpperCase() + fecha.slice(1))}</b>${b.dataset.tiempo.split('\n').map((l) => `<span>${esc(l)}</span>`).join('')}`;
  tipTiempo.hidden = false;
  const r = b.getBoundingClientRect();
  const w = tipTiempo.offsetWidth, h = tipTiempo.offsetHeight;
  const x = Math.max(6, Math.min(innerWidth - w - 6, r.left + r.width / 2 - w / 2));
  const y = r.top - h - 8 >= 6 ? r.top - h - 8 : r.bottom + 8;
  tipTiempo.style.left = `${x}px`;
  tipTiempo.style.top = `${y}px`;
}
const ocultarTipTiempo = () => { if (tipTiempo) tipTiempo.hidden = true; };
function activarTipTiempo(b) {
  let reloj = null, largo = false, x0 = 0, y0 = 0;
  const cancelar = () => { clearTimeout(reloj); reloj = null; };
  b.addEventListener('pointerenter', (ev) => {
    if (ev.pointerType !== 'mouse') return;
    cancelar();
    reloj = setTimeout(() => mostrarTipTiempo(b), 350);
  });
  b.addEventListener('pointerleave', (ev) => { if (ev.pointerType === 'mouse') { cancelar(); ocultarTipTiempo(); } });
  b.addEventListener('pointerdown', (ev) => {
    if (ev.pointerType === 'mouse') return;
    largo = false; x0 = ev.clientX; y0 = ev.clientY;
    cancelar();
    reloj = setTimeout(() => { largo = true; mostrarTipTiempo(b); }, 450);
  });
  b.addEventListener('pointermove', (ev) => {
    if (ev.pointerType !== 'mouse' && reloj && Math.hypot(ev.clientX - x0, ev.clientY - y0) > 10) cancelar();   // está desplazando
  });
  const soltar = (ev) => {
    if (ev.pointerType === 'mouse') return;
    cancelar();
    if (largo) setTimeout(ocultarTipTiempo, 1800);
  };
  b.addEventListener('pointerup', soltar);
  b.addEventListener('pointercancel', soltar);
  b.addEventListener('contextmenu', (ev) => ev.preventDefault());   // sin el menú del navegador al mantener
  b.addEventListener('click', (ev) => {                              // tras mantener, soltar no abre el día
    if (largo) { largo = false; ev.preventDefault(); ev.stopImmediatePropagation(); }
    else ocultarTipTiempo();
  }, true);
}

function htmlMiniRanking(j) {
  const top = j.semana.clasificacion.filter((f) => f.huevos > 0).slice(0, 3);
  const med = ['🥇', '🥈', '🥉'];
  return `
    <section class="tarjeta bloque">
      <div class="cabecera-bloque"><h2>🏆 Ranking de la semana</h2><a href="#ranking">Ver ranking</a></div>
      ${top.length ? `<ul class="lista">${top.map((f) => `
        <li class="fila"><div class="princ"><strong>${med[f.puesto - 1] ?? ''} ${esc(f.emoji)} ${esc(f.nombre)}</strong></div>
          <div class="der"><span class="importe c-puesta">${huevosTxt(f.huevos)}</span></div></li>`).join('')}</ul>`
        : '<p class="vacio">Nadie ha apuntado huevos esta semana. ¡Sé el primero! 🐣</p>'}
    </section>`;
}

// ---------------------------------------------------------------- Ranking
async function vistaRanking(el) {
  const modo = estado.rankingModo;
  const desp = modo === 'siempre' ? 0 : estado.rankingDesp;
  // Periodo que se ve: el actual o uno anterior (semana, mes o año completos).
  const h = hoy();
  const desde = modo === 'semana' ? sumarDias(lunesDe(h), 7 * desp)
    : modo === 'mes' ? sumarMeses(inicioMes(h), desp)
    : `${Number(h.slice(0, 4)) + desp}-01-01`;
  const hasta = modo === 'semana' ? sumarDias(desde, 6)
    : modo === 'mes' ? sumarDias(sumarMeses(desde, 1), -1)
    : `${desde.slice(0, 4)}-12-31`;
  const [j, pasado] = await Promise.all([
    api('juego.php'),
    desp ? api(`juego.php?accion=periodo&desde=${desde}&hasta=${hasta}`) : null,
  ]);
  const per = pasado ?? j[modo];
  const clas = per.clasificacion;
  const max = Math.max(1, ...clas.map((f) => f.huevos));
  const personas = new Map(j.personas.map((p) => [p.id, p]));
  const med = ['🥇', '🥈', '🥉'];
  const rango = modo === 'siempre' ? `Desde el ${fmtFecha(per.desde)}` : `${fmtFecha(per.desde)} – ${fmtFecha(per.hasta)}`;
  const PERIODOS = { semana: ['Semana', 'de la semana', 'esta semana'], mes: ['Mes', 'del mes', 'este mes'],
    anio: ['Año', 'del año', 'este año'], siempre: ['Siempre', 'de siempre', 'todavía'] };
  const cuando = desp ? (modo === 'semana' ? 'esa semana' : modo === 'mes' ? 'ese mes' : 'ese año') : PERIODOS[modo][2];
  const etiqueta = modo === 'semana' ? (desp === 0 ? 'Esta semana' : desp === -1 ? 'Semana pasada' : `Semana del ${fmtFecha(desde)}`)
    : modo === 'mes' ? nombreMes(desde).replace(/^./, (c) => c.toUpperCase())
    : modo === 'anio' ? desde.slice(0, 4) : '';
  const hayAntes = desde > (j.siempre.desde ?? h);
  const navPeriodo = modo === 'siempre' ? '' : `<div class="ranking-nav">
      <button class="btn btn-icono" data-accion="ranking-mover" data-dir="-1" ${hayAntes ? '' : 'disabled'} aria-label="Periodo anterior">‹</button>
      <b>${esc(etiqueta)}</b>
      <button class="btn btn-icono" data-accion="ranking-mover" data-dir="1" ${desp < 0 ? '' : 'disabled'} aria-label="Periodo siguiente">›</button>
    </div>`;

  // Podio: puestos 1, 2 y 3 (los empates comparten escalón). Orden visual: 2 · 1 · 3.
  const escalon = (n) => clas.filter((f) => f.puesto === n);
  const htmlEscalon = (n) => {
    const fs = escalon(n);
    return `<div class="escalon e${n}">
      <div class="quienes">${fs.map((f) => `<div class="quien"><span class="av">${esc(f.emoji)}</span><b>${esc(f.nombre)}</b><span>${huevosTxt(f.huevos)}</span></div>`).join('') || '<div class="quien vacio-podio">—</div>'}</div>
      <div class="peana">${med[n - 1]}</div></div>`;
  };
  const hayDatos = clas.some((f) => f.huevos > 0);

  const vitrina = (p) => {
    const t = p.trofeos;
    return [
      p.racha > 1 ? `<span class="chip-dato" title="Días seguidos recogiendo">🔥 ${p.racha}</span>` : '',
      t.semanas ? `<span class="chip-dato" title="Semanas ganadas">🏅 ×${t.semanas}</span>` : '',
      t.meses ? `<span class="chip-dato" title="Meses ganados">🏆 ×${t.meses}</span>` : '',
      p.oros ? `<span class="chip-dato oro" title="Huevos de oro"><span class="oro-ico">🥚</span> ×${p.oros}</span>` : '',
      ...p.medallas.map((m) => m === 'centenario'
        ? `<span class="chip-dato" title="${esc(j.medallas[m].nombre)}: n.º ${p.centenarios.join(', ')}">${j.medallas[m].emoji}${p.centenarios.length > 1 ? ` ×${p.centenarios.length}` : ''}</span>`
        : m === 'profeta'
        ? `<span class="chip-dato" title="${esc(j.medallas[m].nombre)}: ${p.profeta} ${p.profeta === 1 ? 'semana ganada' : 'semanas ganadas'}">${j.medallas[m].emoji}${p.profeta > 1 ? ` ×${p.profeta}` : ''}</span>`
        : `<span class="chip-dato" title="${esc(j.medallas[m].nombre)}">${j.medallas[m].emoji}</span>`),
    ].join('');
  };

  const campeon = (c, txt, trofeo) => (c ? `<li class="fila"><div class="princ"><strong>${trofeo} ${txt}</strong>
      <span class="sub">${fmtFecha(c.desde)} – ${fmtFecha(c.hasta)}</span></div>
      <div class="der"><span>${c.ganadores.map((g) => `${esc(g.emoji)} ${esc(g.nombre)}`).join(' · ')}</span><span class="sub">${huevosTxt(c.huevos)}</span></div></li>` : '');

  el.innerHTML = `
    <div class="chips">${Object.entries(PERIODOS).map(([k, [t]]) =>
      `<button class="chip ${modo === k ? 'activo' : ''}" data-accion="ranking-modo" data-modo="${k}">${t}</button>`).join('')}</div>
    <section class="tarjeta bloque">
      <h2>Podio ${PERIODOS[modo][1]}</h2>
      ${navPeriodo}
      <p class="g-sub">${rango}</p>
      ${hayDatos ? `<div class="podio">${htmlEscalon(2)}${htmlEscalon(1)}${htmlEscalon(3)}</div>`
        : `<p class="vacio">Nadie ha apuntado huevos ${cuando}.${desp ? '' : ' ¡Sé el primero! 🐣'}</p>`}
    </section>
    <section class="tarjeta bloque">
      <h2>Clasificación</h2>
      <ul class="lista">${clas.map((f) => `
        <li class="fila">
          <div class="princ" style="flex:1">
            <strong>${f.puesto ? `${med[f.puesto - 1] ?? f.puesto + '.º'} ` : ''}${esc(f.emoji)} ${esc(f.nombre)}${f.id === estado.id ? ' <span class="suave pequeno">(tú)</span>' : ''}</strong>
            <div class="barra puesta" style="width:${Math.round(f.huevos / max * 100)}%"></div>
            <div class="vitrina">${vitrina(personas.get(f.id))}</div>
          </div>
          <div class="der"><span class="importe c-puesta">${huevosTxt(f.huevos)}</span><span class="sub">${docenas(f.huevos)}</span></div>
        </li>`).join('')}
      </ul>
      <p class="pequeno suave">🔥 racha de días seguidos · 🏅 semanas ganadas · 🏆 meses ganados · <span class="oro-ico">🥚</span> huevos de oro. Solo cuentan los huevos apuntados por cada uno desde que hay usuarios.</p>
    </section>
    ${htmlAdivinos(j.adivina)}
    ${htmlSemanales(j.semanal)}
    <section class="tarjeta bloque">
      <h2>📅 Resumen mes actual y anterior</h2>
      <div class="botonera">
        <button class="btn" data-accion="resumen" data-mes="${hoy().slice(0, 7)}">${esc(nombreMes(hoy()))} (en curso)</button>
        <button class="btn" data-accion="resumen" data-mes="${sumarMeses(inicioMes(hoy()), -1).slice(0, 7)}">${esc(nombreMes(sumarMeses(inicioMes(hoy()), -1)))}</button>
      </div>
    </section>
    ${j.semana_pasada || j.mes_pasado ? `<section class="tarjeta bloque">
      <h2>Campeones anteriores</h2>
      <ul class="lista">${campeon(j.semana_pasada, 'Semana pasada', '🏅')}${campeon(j.mes_pasado, 'Mes pasado', '🏆')}</ul>
    </section>` : ''}
    <section class="tarjeta bloque">
      <h2>Medallas</h2>
      <ul class="lista">${Object.entries(j.medallas).map(([k, m]) => {
        const con = j.personas.filter((p) => p.medallas.includes(k));
        const t = j.titulos?.[k];
        const der = k === 'centenario'
          ? (con.length ? `<span class="medallistas">${con.map((p) => `<span title="${esc(p.nombre)}">${esc(p.emoji)}</span>`).join('')}</span>
              <span class="sub">${con.flatMap((p) => p.centenarios.map((n) => [n, p])).sort((a, b) => a[0] - b[0])
                .map(([n, p]) => `n.º ${n}: ${esc(p.nombre)}`).join(' · ')}</span>` : '<span class="suave pequeno">nadie aún</span>')
          : k === 'profeta'
          ? (con.length ? `<span class="medallistas">${con.map((p) => `<span title="${esc(p.nombre)}">${esc(p.emoji)}</span>`).join('')}</span>
              <span class="sub">${con.map((p) => `${esc(p.nombre)}${p.profeta > 1 ? ` ×${p.profeta}` : ''}`).join(' · ')}</span>` : '<span class="suave pequeno">nadie aún</span>')
          : m.unica
          ? (con.length ? `<span class="medallistas">${con.map((p) => `<span title="${esc(p.nombre)}">${esc(p.emoji)}</span>`).join('')}</span>
              <span class="sub">${con.map((p) => esc(p.nombre)).join(' · ')} · ${esc(t.valor)}</span>` : '<span class="suave pequeno">nadie aún</span>')
          : `<span class="medallistas">${con.map((p) => `<span title="${esc(p.nombre)}">${esc(p.emoji)}</span>`).join('') || '<span class="suave pequeno">nadie aún</span>'}</span>`;
        return `<li class="fila"><div class="princ"><strong>${m.emoji} ${esc(m.nombre)}</strong><span class="sub">${m.unica ? '<span class="chip-unica">única</span> ' : ''}${esc(m.texto)}</span></div>
          <div class="der">${der}</div></li>`;
      }).join('')}</ul>
      <p class="pequeno suave">Las medallas <b>únicas</b> solo las tiene una persona: pasan a quien supere la marca. En empate, la conserva quien llegó antes.</p>
    </section>`;
}

// ---------------------------------------------------------------- Calendario
async function vistaCalendario(el) {
  const c = estado.cal;
  let desde, hasta, titulo;
  if (c.modo === 'mes') {
    desde = inicioMes(c.ref); hasta = finMes(c.ref);
    titulo = deIso(desde).toLocaleDateString('es-ES', { month: 'long', year: 'numeric' });
  } else {
    desde = lunesDe(c.ref); hasta = sumarDias(desde, 6);
    const f = (s, o) => deIso(s).toLocaleDateString('es-ES', o);
    titulo = `${f(desde, { day: 'numeric', month: 'short' })} – ${f(hasta, { day: 'numeric', month: 'short', year: 'numeric' })}`;
  }
  titulo = titulo.charAt(0).toUpperCase() + titulo.slice(1);
  const datos = await api(`informes.php?tipo=calendario&desde=${desde}&hasta=${hasta}`);
  const hoyS = hoy();
  const inicio = lunesDe(desde);
  const fin = sumarDias(lunesDe(hasta), 6);
  const celdas = [];
  for (let d = inicio; d <= fin; d = sumarDias(d, 1)) {
    if (d < desde || d > hasta) { celdas.push('<span class="dia relleno"></span>'); continue; }
    const h = datos.dias[d] ?? 0;
    const v = datos.ventas[d] ?? 0;
    const e = datos.entradas[d] ?? 0;
    const cls = ['dia', h ? 'con' : '', d === hoyS ? 'hoy' : ''].join(' ');
    const nd = datos.diario?.[d] ?? 0;
    const det = [h && `${h} puestos`, e && `${e} recibidos`, v && `${v} salidas`, nd && 'con notas en el diario'].filter(Boolean).join(', ') || 'sin datos';
    celdas.push(`<button class="${cls}" data-accion="dia" data-fecha="${d}" data-t="${d}" ${d > hoyS ? 'disabled' : ''} aria-label="${fmtFecha(d)}: ${det}">
      <span class="n">${deIso(d).getDate()}</span>
      <span class="h">${h ? `<i>↑</i>${h}` : ''}</span>
      <span class="e">${e ? `<i>→</i>${e}` : ''}</span>
      <span class="v">${v ? `<i>←</i>${v}` : ''}</span>${nd ? '<span class="nd" aria-hidden="true">📓</span>' : ''}</button>`);
  }
  const diasTranscurridos = Math.max(1, Math.min(Math.round((deIso(hasta < hoyS ? hasta : hoyS) - deIso(desde)) / 864e5) + 1,
    Math.round((deIso(hasta) - deIso(desde)) / 864e5) + 1));
  const media = desde > hoyS ? 0 : datos.total / diasTranscurridos;
  // Solo se puede ir hacia atrás o adelante mientras haya puestas registradas (de la primera a la última).
  const hayAntes = !!datos.primera_puesta && desde > datos.primera_puesta;
  const hayDespues = !!datos.ultima_puesta && hasta < datos.ultima_puesta;

  el.innerHTML = `
    <div class="chips">
      <button class="chip ${c.modo === 'mes' ? 'activo' : ''}" data-accion="cal-modo" data-modo="mes">Mes</button>
      <button class="chip ${c.modo === 'semana' ? 'activo' : ''}" data-accion="cal-modo" data-modo="semana">Semana</button>
    </div>
    <div class="tarjeta">
      <div class="cal-nav">
        <button class="btn btn-icono" data-accion="cal-mover" data-dir="-1" aria-label="Anterior" ${hayAntes ? '' : 'disabled title="No hay puestas anteriores"'}>‹</button>
        <h2>${esc(titulo)}</h2>
        <button class="btn btn-icono" data-accion="cal-mover" data-dir="1" aria-label="Siguiente" ${hayDespues ? '' : 'disabled title="No hay puestas posteriores"'}>›</button>
      </div>
      <div class="cal ${c.modo}">
        ${['lun', 'mar', 'mié', 'jue', 'vie', 'sáb', 'dom'].map((d) => `<span class="dsem">${d}</span>`).join('')}
        ${celdas.join('')}
      </div>
      <div class="totales">
        <span class="ley-puesta"><i>↑</i> Puestos: <b>${huevosTxt(datos.total)}</b> (${docenas(datos.total)})</span>
        ${datos.total_entradas ? `<span class="ley-entrada"><i>→</i> Recibidos: <b>${huevosTxt(datos.total_entradas)}</b></span>` : ''}
        <span class="ley-venta"><i>←</i> Salidas: <b>${huevosTxt(datos.total_ventas)}</b> (${docenas(datos.total_ventas)})</span>
        <span>Media: <b>${media.toLocaleString('es-ES', { maximumFractionDigits: 1 })}</b> huevos/día</span>
      </div>
    </div>
    <p class="pequeno suave">↑ puestos · → recibidos · ← salidas (vendidos, regalados, autoconsumo y descartes)${estado.admin ? ' · 📓 notas del <a href="#diario">diario</a>' : ''}. Pulsa un día para ver, anotar o corregir sus movimientos.</p>
    ${datos.ubicacion ? `<div class="pequeno suave ley-calor">
        <span class="ley-calor-fila">Fondo: temperatura <b>máxima</b>
          <span class="escala-calor"><span class="barra" style="background:${escalaCalor()}"></span><span class="marcas"><span>${CALOR_CENTRO - CALOR_RANGO}°</span><span>${CALOR_CENTRO}°</span><span>${CALOR_CENTRO + CALOR_RANGO}°</span></span></span></span>
        <span class="ley-calor-fila">Franja de abajo: <b>mínima</b>
          <span class="escala-calor"><span class="barra franja" style="background:${escalaCalor(colorFranja)}"></span><span class="marcas"><span>${CALOR_CENTRO - CALOR_RANGO}°</span><span>${CALOR_CENTRO}°</span><span>${CALOR_CENTRO + CALOR_RANGO}°</span></span></span></span>
        <p>Mantén el dedo (o deja el ratón) sobre un día para ver la máxima, la mínima, las horas de luz y el ITH (índice de temperatura y humedad). Los datos son de la estación meteorológica del gallinero y, los días sin ella, de Open-Meteo. 🥵 = día con estrés por calor (ITH de ${ITH_ALERTA} o más).</p></div>`
      : estado.admin ? '<p class="pequeno suave">Para ver la temperatura y las horas de luz de cada día, indica la ubicación del gallinero en <a href="#ajustes">Ajustes</a>.</p>' : ''}`;
  estado.ubicacion = datos.ubicacion;
  if (datos.ubicacion) pintarTiempo(el, desde, hasta);
}

// ---------------------------------------------------------------- Filtro de fechas reutilizable
function rangoPreset(p) {
  const h = hoy();
  switch (p) {
    case 'mes': return [inicioMes(h), finMes(h)];
    case 'mes-ant': { const m = sumarMeses(h, -1); return [m, finMes(m)]; }
    case 'anio': return [`${h.slice(0, 4)}-01-01`, `${h.slice(0, 4)}-12-31`];
    case 'todo': return ['2000-01-01', '2099-12-31'];
    default: return [inicioMes(h), finMes(h)];
  }
}
function htmlFiltroFechas(f, extra = '', acciones = '') {
  const presets = [['mes', 'Este mes'], ['mes-ant', 'Mes anterior'], ['anio', 'Este año'], ['todo', 'Todo']];
  const chips = `<div class="chips presets">${presets.map(([k, t]) => `<button class="chip ${f.preset === k ? 'activo' : ''}" data-accion="preset" data-preset="${k}">${t}</button>`).join('')}</div>`;
  return `
    ${acciones ? `<div class="presets-fila">${chips}<div class="presets-acciones">${acciones}</div></div>` : chips}
    <form class="filtro filtro-fechas" data-filtro>
      <label class="fecha">Desde <input type="date" name="desde" value="${f.desde}" required></label>
      <label class="fecha">Hasta <input type="date" name="hasta" value="${f.hasta}" required></label>
      ${extra}
      <button class="btn btn-lupa" type="submit" aria-label="Filtrar" title="Filtrar">🔍</button>
    </form>`;
}
function filtroInicial() {
  const [desde, hasta] = rangoPreset('mes');
  return { desde, hasta, preset: 'mes' };
}

// ---------------------------------------------------------------- Ventas
async function vistaVentas(el) {
  const f = estado.filtroVentas ??= { ...filtroInicial(), comprador: '' };
  const q = `desde=${f.desde}&hasta=${f.hasta}`;
  const [ventas, , pedidos, comp, bal, rot] = await Promise.all([
    api(`ventas.php?${q}${f.comprador ? `&comprador_id=${f.comprador}` : ''}`),
    cargarCompradores(),
    api('pedidos.php'),
    api(`informes.php?tipo=compradores&${q}`),
    api(`informes.php?tipo=balance&${q}`),
    api(`informes.php?tipo=rotacion&${q}`),
  ]);
  const sel = `<label>Comprador <select name="comprador"><option value="">Todos</option>
    ${estado.compradores.map((c) => `<option value="${c.id}" ${String(c.id) === String(f.comprador) ? 'selected' : ''}>${esc(c.nombre)}</option>`).join('')}</select></label>`;
  // Listado: solo los tipos marcados (por defecto, las ventas). La gráfica sigue con todas.
  const tipos = estado.salidasTipos;
  const tipoSalida = (v) => (v.descarte ? 'descarte' : v.autoconsumo ? 'autoconsumo' : v.gratis ? 'regalo' : 'venta');
  const lista = ventas.filter((v) => tipos[tipoSalida(v)]);
  // Totales; el importe se reparte entre propios y recibidos según de dónde salió cada huevo (como el balance).
  const tot = lista.reduce((a, v) => {
    a.huevos += v.huevos; a.total += v.total_cent;
    a.hProp += v.huevos_propios; a.hRec += v.huevos_recibidos;
    if (v.huevos) a.propios += v.total_cent * v.huevos_propios / v.huevos;
    return a;
  }, { huevos: 0, total: 0, propios: 0, hProp: 0, hRec: 0 });
  tot.propios = Math.round(tot.propios);
  const casillas = [['venta', 'Ventas'], ['regalo', 'Regalos'], ['autoconsumo', 'Autoconsumo'], ['descarte', 'Descartes']].map(([k, t]) =>
    `<label class="check"><input type="checkbox" data-tipo-salida="${k}" ${tipos[k] ? 'checked' : ''}> ${t}</label>`).join('');
  const firma = `${f.desde}|${f.hasta}|${f.comprador}|${Object.keys(tipos).filter((k) => tipos[k]).join(',')}`;

  el.innerHTML = `
    <div class="botones-salida">
      <button class="btn btn-venta" data-accion="nueva-venta">+ Venta</button>
      <button class="btn btn-venta-sec" data-accion="nuevo-regalo">+ Regalo</button>
      <button class="btn btn-auto" data-accion="nuevo-autoconsumo">+ Autoconsumo</button>
      <button class="btn btn-descarte" data-accion="nuevo-descarte">+ Descarte</button>
    </div>
    ${htmlEncargos(pedidos)}
    <section class="tarjeta bloque">${htmlFiltroFechas(f, sel)}</section>
    ${htmlGraficaVentas(f, ventas)}
    ${htmlOrigenSalidas(ventas)}
    <section class="tarjeta">
      <div class="cabecera-bloque"><h2>Listado</h2><div class="tipos-salida">${casillas}</div></div>
      ${lista.length ? `${htmlListaPaginada('ventas', firma, lista, filaVenta)}
        <div class="totales">
          <span>${lista.length} ${lista.length === 1 ? 'salida' : 'salidas'}</span>
          <span><b>${docenas(tot.huevos)}</b></span>
          <span>Total: <b class="positivo">${euros(tot.total)}</b></span>
        </div>
        <div class="totales desglose-origen">
          <span>Propios: ${docenas(tot.hProp)} · <b class="positivo">${euros(tot.propios)}</b></span>
          <span>Recibidos: ${docenas(tot.hRec)} · <b class="positivo">${euros(tot.total - tot.propios)}</b></span>
        </div>` : `<p class="vacio">${ventas.length ? 'No hay salidas de los tipos marcados en este periodo.' : 'No hay salidas en este periodo.'}</p>`}
    </section>
    ${htmlCompradoresInforme(comp, bal)}
    ${htmlDestinoHuevos(bal)}
    ${htmlFrescuraInforme(bal.frescura)}
    ${htmlRotacion(rot)}`;
}

// ---------------------------------------------------------------- Destino de los huevos y rotación del stock
const DESTINOS = [
  ['vendidos', 'Vendidos', 'd-vend'], ['regalados', 'Regalados', 'd-reg'], ['autoconsumo', 'Autoconsumo', 'd-auto'],
  ['descartados', 'Descartados', 'd-desc'], ['stock', 'Siguen en casa', 'd-stock'],
];

/**
 * Tarjeta «Destino de los huevos» (Salidas): de los huevos que hubo en el periodo (stock al inicio + entradas),
 * cuántos se vendieron, regalaron, comieron en casa o tiraron, y cuántos siguen en casa al final. Datos del balance.
 */
function htmlDestinoHuevos(bal) {
  const so = bal.salidas_origen;
  const grupo = (o) => {
    const partes = { vendidos: so.vendidos[o], regalados: so.regalados[o], autoconsumo: so.autoconsumo[o],
      descartados: so.descartados[o], stock: Math.max(0, bal.stock_fin_origen[o]) };
    return { partes, base: Object.values(partes).reduce((a, n) => a + n, 0),
      ini: Math.max(0, bal.stock_ini_origen[o]), entran: o === 'propios' ? bal.puestos : bal.recibidos };
  };
  const g = { propios: grupo('propios'), recibidos: grupo('recibidos') };
  const todos = { partes: {}, base: g.propios.base + g.recibidos.base };
  for (const [k] of DESTINOS) todos.partes[k] = g.propios.partes[k] + g.recibidos.partes[k];
  if (!todos.base) return '';
  const pct = (n, base) => Math.round(n * 100 / base);
  const barra = (titulo, x) => {
    if (!x.base) return '';
    const tit = DESTINOS.filter(([k]) => x.partes[k]).map(([k, t]) => `${t}: ${huevosTxt(x.partes[k])} (${pct(x.partes[k], x.base)} %)`).join(' · ');
    return `
      <div class="destino-fila">
        <div class="origen-etq"><span>${titulo}</span><span class="suave pequeno">${huevosTxt(x.base)}</span></div>
        <div class="destino-barra" role="img" aria-label="${esc(tit)}" title="${esc(tit)}">
          ${DESTINOS.filter(([k]) => x.partes[k]).map(([k, , c]) => { const p = x.partes[k] * 100 / x.base;
            return `<span class="${c}" style="width:${p}%">${p >= ORIGEN_MIN_DENTRO ? `${Math.round(p)} %` : ''}</span>`; }).join('')}
        </div>
      </div>`;
  };
  const hayRec = g.recibidos.base > 0;
  const p = g.propios;
  const frase = p.base ? `De cada 100 huevos propios (${fmtNum(p.ini)} en casa al empezar + ${fmtNum(p.entran)} puestos): `
    + DESTINOS.filter(([k]) => p.partes[k]).map(([k, t]) => `<b>${pct(p.partes[k], p.base)}</b> ${t.toLowerCase()}`).join(', ') + '.' : '';
  return `
    <section class="tarjeta bloque destino">
      <div class="cabecera-bloque"><h2>🧭 Destino de los huevos</h2></div>
      <p class="g-sub">Adónde fueron los huevos que hubo en el periodo: los que había en casa al empezar más los que entraron.</p>
      ${barra(hayRec ? 'Todos' : '🥚 Propios', todos)}
      ${hayRec ? barra('🥚 Propios', g.propios) + barra('🔵 Recibidos', g.recibidos) : ''}
      <ul class="destino-ley pequeno">${DESTINOS.filter(([k]) => todos.partes[k]).map(([k, t, c]) =>
        `<li><i class="${c}"></i>${t} <b>${fmtNum(todos.partes[k])}</b> <span class="suave">(${pct(todos.partes[k], todos.base)} %)</span></li>`).join('')}</ul>
      ${frase ? `<p class="pequeno">${frase}</p>` : ''}
    </section>`;
}

/**
 * Tarjeta «Rotación del stock» (Salidas): días que pasa un huevo en casa hasta que sale (desde la puesta o la
 * recepción), por origen y por tipo de salida, la edad de lo que queda y la evolución de los últimos 12 meses.
 */
function htmlRotacion(rot) {
  const per = rot.periodo;
  const dias = (x) => (x == null ? '—' : `${x.toLocaleString('es-ES', { maximumFractionDigits: 1 })} d`);
  const hayRec = per.recibidos.huevos > 0 || rot.stock_fin.recibidos.huevos > 0 || rot.meses.some((m) => m[4] > 0);
  // Meses con salidas (los primeros vacíos, fuera).
  const primero = rot.meses.findIndex((m) => m[3] + m[4] > 0);
  const meses = primero < 0 ? [] : rot.meses.slice(primero);
  const variosAnios = meses.length && meses[0][0].slice(0, 4) !== meses.at(-1)[0].slice(0, 4);
  const puntos = meses.map(([m, ep, er, np, nr]) => ({ clave: m, ...etiquetasGrupo(`${m}-01`, 'mes', true, variosAnios),
    valor: ep ?? 0, valor2: er ?? 0,
    extra: `${np ? `${fmtNum(np)} propios` : 'sin propios'}${hayRec ? ` · ${nr ? `${fmtNum(nr)} recibidos` : 'sin recibidos'}` : ''}` }));
  const tipos = [['vendidos', 'Ventas'], ['regalados', 'Regalos'], ['autoconsumo', 'Autoconsumo'], ['descartados', 'Descartes']]
    .filter(([k]) => per.tipos[k].huevos);
  const sf = rot.stock_fin;
  const finTxt = rot.hasta === hoy() ? 'hoy' : `el ${fmtFechaCorta(rot.hasta)}`;
  const cifra = (etq, x, cls = '') => `<div class="tarjeta cifra ${cls}"><div class="etq">${etq}</div><div class="val">${dias(x.edad_media)}</div><div class="det">${x.huevos ? huevosTxt(x.huevos) : 'sin salidas'}</div></div>`;
  return `
    <section class="tarjeta bloque rotacion">
      <div class="cabecera-bloque"><h2>🔄 Rotación del stock</h2></div>
      <p class="g-sub">Días que pasa un huevo en casa hasta que sale (desde la puesta o desde que se recibió). Cuentan todas las salidas, también el autoconsumo y los descartes.</p>
      ${per.todos.huevos ? `<div class="cifras">
        ${cifra('🥚 Propios', per.propios, 'destacada')}
        ${hayRec ? cifra('🔵 Recibidos', per.recibidos) : ''}
      </div>
      ${tipos.length > 1 ? `<p class="pequeno">Por tipo: ${tipos.map(([k, t]) => `${t} <b>${dias(per.tipos[k].edad_media)}</b>`).join(' · ')}</p>` : ''}`
        : '<p class="vacio">Sin salidas en este periodo.</p>'}
      ${sf.propios.huevos || sf.recibidos.huevos ? `<p class="pequeno">En casa ${finTxt}: ${[
        sf.propios.huevos ? `${huevosTxt(sf.propios.huevos)} propios con <b>${dias(sf.propios.edad_media)}</b> de media` : '',
        sf.recibidos.huevos ? `${huevosTxt(sf.recibidos.huevos)} recibidos con <b>${dias(sf.recibidos.edad_media)}</b>` : ''].filter(Boolean).join(' y ')}.</p>` : ''}
      ${puntos.length > 1 ? `<h3 class="pequeno">Últimos meses</h3>${htmlGrafico({ titulo: 'Días en casa al salir, por mes', puntos,
        fmt: dias, fmtEje: (v) => fmtNum(v), pasoMin: 1, colEtq: 'Mes', colValor: hayRec ? 'Propios' : 'Días en casa',
        ...(hayRec ? { serie2: 'Recibidos', extraEnVarias: true } : {}) })}` : ''}
    </section>`;
}

// ---------------------------------------------------------------- Gastos
async function vistaGastos(el) {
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

// ---------------------------------------------------------------- Sacos (gastos que se reparten según se consumen)
const fmtDias = (n) => `${fmtNum(n)} ${Number(n) === 1 ? 'día' : 'días'}`;
const emojiSaco = (nombre) => ({ pienso: '🌾', saneamiento: '🧹' }[nombre.toLowerCase()] ?? '📦');
// Almacén: una pestaña por categoría de sacos (Pienso, Saneamiento) y otra para el inmovilizado (estado.sacosLinea = 'inmov').
async function vistaAlmacen(el) {
  const d = await api('sacos.php');
  const inm = d.inmovilizado;
  const hayInmov = inm.categorias.length > 0;
  if (!d.lineas.length && !hayInmov) {
    el.innerHTML = '<section class="tarjeta bloque"><p class="vacio">No hay ninguna categoría de gasto que se reparta según se consume (Pienso, Saneamiento) ni de inmovilizado.</p></section>';
    return;
  }
  if (hayInmov && (estado.sacosLinea === 'inmov' || !d.lineas.length)) {
    estado.sacosLinea = 'inmov';
    el.innerHTML = htmlInmovilizado(d);
    return;
  }
  const L = d.lineas.find((l) => l.categoria_id === estado.sacosLinea) ?? d.lineas[0];
  estado.sacosLinea = L.categoria_id;
  // Para editar cada saco con el diálogo de gasto.
  [...L.sacos, ...L.reserva].forEach((s) => estado.cache.gastos.set(s.id, { apertura: null, ...s, categoria_id: L.categoria_id, sacos: 1 }));
  const uso = L.sacos.find((s) => s.en_uso);
  const quedan = uso ? Math.round((deIso(uso.fin_previsto) - deIso(d.hoy)) / 864e5) : null;
  const pulsa = (s) => `class="pulsable" data-accion="editar-gasto" data-id="${s.id}" tabindex="0" role="button"`;
  const cat = esc(L.categoria);
  const catMin = esc(L.categoria.toLowerCase());
  const nombre = (s) => esc(s.descripcion || L.categoria);
  // Peso, €/kg y lugar; en el pienso, kg por docena (del saco en uso, lo consumido hasta hoy según el reparto).
  const kgUsados = (s) => (s.en_uso ? s.kg * Math.min(s.dias, s.dias_reparto) / s.dias_reparto : s.kg);
  const kgDoc = (s) => (L.pienso && s.kg && s.huevos ? kgUsados(s) / (s.huevos / 12) : null);
  const detalleSaco = (s) => [s.kg ? `${kgTxt(s.kg, s.kg % 1 ? 1 : 0)} · ${euros(Math.round(s.importe_cent / s.kg))}/kg` : '', s.lugar ? `🏪 ${esc(s.lugar)}` : ''].filter(Boolean).join(' · ');
  const cifra = (etq, val, det, cls = '') => `<div class="tarjeta cifra"><div class="etq">${etq}</div><div class="val ${cls}">${val}</div><div class="det">${det}</div></div>`;

  el.innerHTML = `
    <div class="sacos-cab">
      ${chipsAlmacen(d, L.categoria_id)}
      <button class="btn btn-gasto" data-accion="nuevo-saco" data-id="${L.categoria_id}" ${uso ? '' : `data-apertura="${d.hoy}"`} aria-label="Añadir ${cat} comprado">+ <span class="solo-ancho">${cat} comprado</span><span class="solo-movil">Añadir</span></button>
    </div>

    <section class="tarjeta bloque">
      <h2>${emojiSaco(L.categoria)} ${cat}: en uso</h2>
      ${uso ? `
      <p><b ${pulsa(uso)}>${nombre(uso)}</b> · ${euros(uso.importe_cent)} · comprado el ${fmtFecha(uso.fecha)}${detalleSaco(uso) ? `<br><span class="pequeno">${detalleSaco(uso)}</span>` : ''}</p>
      <div class="cifras">
        ${cifra('Abierto', fmtFechaCorta(uso.apertura), `lleva ${fmtDias(uso.dias)}`)}
        ${cifra('Huevos puestos', fmtNum(uso.huevos), docenas(uso.huevos))}
        ${cifra(`${cat} por docena`, uso.coste_docena_cent === null ? '—' : euros(uso.coste_docena_cent), `${euros(uso.consumido_cent)} consumidos hasta hoy (estimado)`, 'negativo')}
        ${cifra('Se acabará', quedan < 0 ? '¿Ya?' : fmtFechaCorta(uso.fin_previsto), quedan < 0 ? `se esperaba hacia el ${fmtFechaCorta(uso.fin_previsto)}` : quedan === 0 ? 'hoy, según lo previsto' : `en ${fmtDias(quedan)} (unos ${fmtDias(uso.dias_previstos)} en total)`)}
      </div>
      ${kgDoc(uso) !== null ? `<p class="pequeno">🌾 Hasta hoy, unos <b>${kgTxt(kgDoc(uso))}</b> de ${catMin} por docena (${kgTxt(kgUsados(uso), 1)} estimados para ${docenas(uso.huevos)}). Ver el índice de conversión en <a href="#informes">Informes</a>.</p>` : ''}
      ${quedan !== null && quedan <= 3 ? `<p class="nota-saco">⚠️ ${quedan < 0 ? 'Ya dura más de lo previsto. Cuando se acabe, abrid el siguiente para que el reparto sea exacto.' : 'Queda poco: toca tener otro a mano.'}</p>` : ''}
      <p class="pequeno suave">${uso.fuente === 'historial'
        ? 'La previsión supone que se gasta al mismo ritmo que los anteriores de esta categoría (días por euro).'
        : `Todavía no hay ninguno terminado, así que se supone que dura ${fmtDias(L.saco_dias)} (se cambia en Ajustes → Gallinero).`}</p>`
      : `<p class="vacio">No hay nada de ${catMin} abierto. Abre uno de la reserva o apunta uno nuevo con «+ ${cat} comprado».</p>`}
    </section>

    <section class="tarjeta bloque">
      <h2>Historial</h2>
      ${L.sacos.length ? `<div class="tabla-scroll"><table class="tabla-sacos">
        <thead><tr><th>Saco</th><th>Abierto</th><th>Días</th><th>Huevos</th><th>€/doc.</th></tr></thead>
        <tbody>${L.sacos.map((s) => `<tr ${pulsa(s)}>
          <td>${nombre(s)}<div class="sub">${euros(s.importe_cent)}${detalleSaco(s) ? ` · ${detalleSaco(s)}` : ''}</div></td>
          <td>${deIso(s.apertura).toLocaleDateString('es-ES', { day: 'numeric', month: 'short' })}${s.en_uso ? '<div><span class="estado auto">En uso</span></div>' : ''}</td>
          <td>${fmtNum(s.dias)}</td><td>${fmtNum(s.huevos)}</td>
          <td class="negativo">${s.coste_docena_cent === null ? '—' : euros(s.coste_docena_cent)}${kgDoc(s) !== null ? `<div class="sub suave">${kgTxt(kgDoc(s))}</div>` : ''}</td></tr>`).join('')}
        </tbody>
        ${L.media ? `<tfoot><tr><td>Media<div class="sub">${L.media.sacos} ${L.media.sacos === 1 ? 'terminado' : 'terminados'}</div></td><td></td>
          <td>${fmtNum(L.media.dias)}</td><td></td><td class="negativo">${L.media.coste_docena_cent === null ? '—' : euros(L.media.coste_docena_cent)}</td></tr></tfoot>` : ''}
      </table></div>` : `<p class="vacio">Todavía no se ha abierto nada de ${catMin}.</p>`}
      <ul class="explica pequeno">
        <li>Cada gasto de <b>${d.lineas.map((l) => esc(l.categoria)).join('</b> o <b>')}</b> es un saco (o paca, o lote). Cada categoría va por separado: solo hay uno abierto de cada una. Pulsa uno para cambiar sus datos o el día en que se abrió.</li>
        <li>Un saco dura desde que se abre hasta el día antes de abrir el siguiente de su categoría. <b>€/doc.</b> = su precio ÷ docenas puestas mientras duró. El del que está en uso es una estimación con lo consumido hasta hoy.</li>
        <li>En <b>Informes</b>, el coste por docena cuenta estos gastos según se consumen (repartidos por días); el resto de gastos, el día de la compra. El balance de dinero cuenta todo el día que se paga.</li>
      </ul>
    </section>

    <section class="tarjeta bloque">
      <h2>Sin abrir</h2>
      ${L.reserva.length ? `<ul class="lista">${L.reserva.map((s) => `
        <li class="fila">
          <div class="princ"><strong ${pulsa(s)}>${nombre(s)}</strong><span class="sub">Comprado el ${fmtFechaCorta(s.fecha)} · ${euros(s.importe_cent)}</span></div>
          <button class="btn btn-peq btn-primario" data-accion="abrir-saco" data-id="${s.id}">Abrir hoy</button>
        </li>`).join('')}</ul>` : `<p class="vacio">No hay nada de ${catMin} comprado sin abrir.</p>`}
      <p class="pequeno suave">Al abrir uno, el de ${catMin} que estaba en uso se da por terminado el día anterior (las otras categorías no se tocan). Para otra fecha, pulsa el saco y cambia «Abierto el».</p>
    </section>
`;
}

/** Pestañas del almacén: una por categoría de sacos y, si hay categorías que se amortizan, Inmovilizado. */
function chipsAlmacen(d, activa) {
  const chips = d.lineas.map((l) =>
    `<button class="chip ${l.categoria_id === activa ? 'activo' : ''}" data-accion="sacos-linea" data-id="${l.categoria_id}">${emojiSaco(l.categoria)} ${esc(l.categoria)}</button>`);
  if (d.inmovilizado.categorias.length) {
    chips.push(`<button class="chip ${activa === 'inmov' ? 'activo' : ''}" data-accion="sacos-linea" data-id="inmov">🏗️ Inmovilizado</button>`);
  }
  return chips.length > 1 ? `<div class="chips">${chips.join('')}</div>` : '<span></span>';
}

/** Pestaña Inmovilizado del almacén: totales y cada elemento con lo amortizado y lo pendiente. */
function htmlInmovilizado(d) {
  const { categorias, elementos: E, totales: T } = d.inmovilizado;
  const cat = categorias[0];
  E.forEach((g) => estado.cache.gastos.set(g.id, g));
  const pct = (a, b) => (b ? Math.round(a / b * 100) : 0);
  const mes = (f) => deIso(f).toLocaleDateString('es-ES', { month: 'short', year: 'numeric' }).replace('.', '');
  const cifra = (etq, val, det, cls = '') => `<div class="tarjeta cifra"><div class="etq">${etq}</div><div class="val ${cls}">${val}</div><div class="det">${det}</div></div>`;
  const estadoEl = (g) => (g.baja && g.baja < g.fin ? `<span class="estado descarte">De baja el ${fechaTabla(g.baja)}</span>`
    : !g.pendiente_cent ? '<span class="estado gratis">Amortizado</span>' : '');
  const fila = (g) => {
    const p = pct(g.amortizado_cent, g.importe_cent);
    return `<tr class="pulsable" data-accion="editar-gasto" data-id="${g.id}" tabindex="0" role="button">
      <td>${esc(g.descripcion || g.categoria)}<div class="sub">${fechaTabla(g.fecha)} ${deIso(g.fecha).getFullYear()}<span class="precio-movil"> · ${euros(g.importe_cent)}</span>${categorias.length > 1 ? ` · ${esc(g.categoria)}` : ''}</div>${estadoEl(g) ? `<div>${estadoEl(g)}</div>` : ''}</td>
      <td>${eurosPlano(g.importe_cent)}</td>
      <td>${fmtAnios(g.vida_efectiva_meses / 12)}<div class="sub hasta">hasta ${mes(g.ultimo)}</div></td>
      <td>${g.cuota_mes_cent ? eurosPlano(g.cuota_mes_cent) : '—'}</td>
      <td>${eurosPlano(g.amortizado_cent)}<div class="barra-amort" title="${p} % amortizado"><span style="width:${p}%"></span></div><div class="sub">${p} %</div></td>
      <td><b>${eurosPlano(g.pendiente_cent)}</b></td></tr>`;
  };
  return `
    <div class="sacos-cab">
      ${chipsAlmacen(d, 'inmov')}
      <button class="btn btn-gasto" data-accion="nuevo-inmov" data-id="${cat.id}" aria-label="Añadir inmovilizado">+ <span class="solo-ancho">Inmovilizado</span><span class="solo-movil">Añadir</span></button>
    </div>

    <section class="tarjeta bloque">
      <h2>🏗️ Inmovilizado</h2>
      ${E.length ? `
      <div class="cifras inmov">
        ${cifra('Comprado', euros(T.compra_cent), `${E.length} ${E.length === 1 ? 'elemento' : 'elementos'}`)}
        ${cifra('Amortizado', euros(T.amortizado_cent), `${pct(T.amortizado_cent, T.compra_cent)} % hasta hoy`, 'negativo')}
        ${cifra('Pendiente', euros(T.pendiente_cent), 'lo que vale hoy')}
        ${cifra('Al mes', euros(T.cuota_mes_cent), 'de amortización ahora', 'negativo')}
      </div>
      <div class="tabla-scroll"><table class="tabla-compacta tabla-inmov">
        <thead><tr><th>Elemento</th><th>€</th><th>Vida</th><th title="Amortización de cada mes (precio ÷ meses de vida útil); — si ya está amortizado o de baja">${thCorto('Al mes', '/mes')}</th><th>${thCorto('Amortizado', 'Amort.')}</th><th>${thCorto('Pendiente', 'Pend.')}</th></tr></thead>
        <tbody>${E.map(fila).join('')}</tbody>
        ${E.length > 1 ? `<tfoot><tr><td>Total</td><td>${eurosPlano(T.compra_cent)}</td><td></td><td>${eurosPlano(T.cuota_mes_cent)}</td><td>${eurosPlano(T.amortizado_cent)}</td><td><b>${eurosPlano(T.pendiente_cent)}</b></td></tr></tfoot>` : ''}
      </table></div>` : `<p class="vacio">Todavía no hay inmovilizado. Apunta los comederos, el gallinero o el cierre con «+ Inmovilizado».</p>`}
      <ul class="explica pequeno">
        <li>El <b>inmovilizado</b> son las cosas que duran años: comederos, bebederos, el gallinero, el cierre… Cada una se <b>amortiza</b>: su precio se reparte a partes iguales entre los días de su vida útil, desde el día de la compra.</li>
        <li><b>Amortizado</b> es lo que ya ha contado como coste hasta hoy; <b>pendiente</b>, lo que falta (lo que vale ahora). Si algo se rompe o se retira antes, pulsa en él y pon «Dado de baja el»: lo pendiente cuenta ese día.</li>
        <li>En <b>Informes</b>, el coste por docena, el balance según consumo y el acumulado del año cuentan la amortización (con el interruptor «Sin amortización» se ve sin ella); la caja cuenta la compra el día que se paga.</li>
        <li>Los años que se proponen al apuntar uno nuevo se cambian en Ajustes → Gallinero (ahora ${fmtAnios(cat.vida_anios)}).</li>
      </ul>
    </section>`;
}

// ---------------------------------------------------------------- Informes
const fechaTabla = (f) => (f ? deIso(f).toLocaleDateString('es-ES', { day: 'numeric', month: 'short' }) : '—');
const cadaDias = (d) => (d === null || d === undefined ? '—' : `${d.toLocaleString('es-ES', { maximumFractionDigits: 1 })} d`);

/** Informes: frescura de lo entregado (ventas, regalos y autoconsumo) por grado y por comprador. */
/** Cabecera de tabla con versión abreviada para pantallas estrechas (≤ 480 px). */
const thCorto = (largo, corto) => `<span class="th-largo">${largo}</span><span class="th-corto" aria-hidden="true">${corto}</span>`;

/** Informes: una fila por cada salida de autoconsumo del periodo (paginada), con su frescura al salir. */
function htmlAutoconsumoInforme(a) {
  const conEdad = a.salidas.filter((x) => x.edad_media != null);
  // Media ponderada por los huevos de cada salida, como la edad media: así esta queda siempre dentro del rango.
  const nEdad = conEdad.reduce((t, x) => t + x.huevos, 0);
  const media = (k) => (nEdad ? conEdad.reduce((t, x) => t + x[k] * x.huevos, 0) / nEdad : null);
  const fila = (x) => `<tr>
    <td>${fechaTabla(x.fecha)}</td><td class="celda-nota"${x.nota ? ` title="${esc(x.nota)}" data-accion="ver-nota" data-nota="${esc(x.nota)}"` : ''}>${x.nota ? esc(x.nota) : ''}</td>
    <td>${fmtNum(x.huevos)}</td><td class="celda-chip">${chipEdad(x.edad_media)}</td>
    <td class="celda-chip">${chipRango(x.edad_min, x.edad_max)}</td></tr>`;
  const tabla = (filas) => `<div class="tabla-scroll"><table class="tabla-compacta tabla-autoconsumo">
    <thead><tr><th>Fecha</th><th class="celda-nota">${thCorto('Observaciones', 'Obs.')}</th><th>${thCorto('Huevos', 'Huev.')}</th><th>${thCorto('Edad media', 'Media')}</th><th title="Edad del huevo más reciente y del más antiguo de la salida">Rango</th></tr></thead>
    <tbody>${filas}</tbody>
    <tfoot><tr><td colspan="2">${thCorto(`Total: ${a.veces} ${a.veces === 1 ? 'autoconsumo' : 'autoconsumos'}`, `${a.veces} ${a.veces === 1 ? 'vez' : 'veces'}`)}</td><td title="${huevosTxt(a.huevos)}">${docenas(a.huevos)}</td>
      <td class="celda-chip">${chipEdad(a.edad_media)}</td>
      <td class="celda-chip" title="De media, según los huevos de cada salida: edad del más reciente y del más antiguo">${chipRango(media('edad_min') == null ? null : Math.round(media('edad_min') * 10) / 10, media('edad_max') == null ? null : Math.round(media('edad_max') * 10) / 10)}</td></tr></tfoot>
  </table></div>`;
  return `${htmlListaPaginada('autoconsumo-informe', `${a.veces}:${a.salidas[0]?.id}:${a.huevos}`, a.salidas, fila, tabla)}
    ${a.edad_max != null ? `<p class="pequeno mas-viejo">Huevo más viejo del periodo: ${chipEdad(a.edad_max)}</p>` : ''}
    ${a.frecuencia_dias != null ? `<p class="pequeno">Se apunta autoconsumo cada <b>${cadaDias(a.frecuencia_dias)}</b> de media.</p>` : ''}
    <p class="pequeno suave">Edad de los huevos el día que salieron para casa. <b>Rango</b>: edad del huevo más reciente y del más antiguo de esa salida (en el total, de media según los huevos de cada salida). En la línea de total: autoconsumos y docenas del periodo, edad media de todos sus huevos y rango medio.</p>`;
}

/** Chips de frescura (color por grado) para las tablas de Informes. */
const claseGrado = (e) => FRESCURA.find((x) => e <= x.hasta).clase;
const decEdad = (n) => n.toLocaleString('es-ES', { maximumFractionDigits: 1 });
const chipEdad = (e, txt = `${decEdad(e)} d`) => (e == null ? '—' : `<span class="chip-fr ${claseGrado(e)}">${txt}</span>`);
/** Rango [más reciente, más antiguo]: el chip toma el color del extremo más viejo y cada extremo lleva el punto de su grado. */
const chipRango = (rMin, rMax) => (rMin == null ? '—'
  : rMin === rMax ? chipEdad(rMin)
  : `<span class="chip-fr chip-rango ${claseGrado(rMax)}"><span class="${claseGrado(rMin)}">${decEdad(rMin)}</span>–<span class="${claseGrado(rMax)}">${decEdad(rMax)} d</span></span>`);

/** Tarjeta «Por comprador» (Salidas): docenas, regalos, frecuencia, precio medio e ingresos de informes.php?tipo=compradores. */
function htmlCompradoresInforme(comp, bal) {
  const t = comp.totales;
  // Neto: ingresos − coste de sus huevos propios al coste por huevo del periodo (según consumo). Los recibidos no costaron.
  const costeHuevo = bal?.puestos ? bal.coste_cent / bal.puestos : null;
  const neto = (c) => (costeHuevo === null ? null : c.ingresos_cent - Math.round(c.huevos_propios * costeHuevo));
  const celdaNeto = (c) => { const n = neto(c); return n === null ? '<td>—</td>' : `<td class="${n >= 0 ? 'positivo' : 'negativo'}" title="${esc(`${euros(c.ingresos_cent)} − ${fmtNum(c.huevos_propios)} huevos propios × ${euros(Math.round(costeHuevo * 12))}/doc.`)}"><b>${n < 0 ? '−' : ''}${euros(Math.abs(n))}</b></td>`; };
  return `<section class="tarjeta bloque">
        <h2>Por comprador</h2>
        ${comp.compradores.length ? `<div class="tabla-scroll"><table class="tabla-compacta">
          <thead><tr><th>Comprador</th><th class="col-ancho">Última</th><th>${thCorto('Docenas', 'Doc.')}</th><th class="col-ancho">Gratis</th><th class="col-ancho" title="Cada cuántos días recibe huevos de media (ventas y regalos del periodo)">Cada</th><th title="Precio medio por docena de lo vendido (sin regalos)">€/doc.</th><th>${thCorto('Ingresos', 'Ingr.')}</th><th title="Ingresos − lo que costaron sus huevos propios">Neto</th></tr></thead>
          <tbody>${comp.compradores.map((c) => `<tr>
            <td>${esc(c.comprador)}<span class="solo-estrecho sub">${fechaTabla(c.ultima)}</span>${c.frecuencia_dias === null ? '' : `<span class="solo-estrecho sub">cada ${cadaDias(c.frecuencia_dias)}</span>`}</td>
            <td class="col-ancho" title="Última compra o entrega gratuita">${fechaTabla(c.ultima)}</td><td>${docenas(c.huevos)}${c.huevos_gratis ? `<span class="solo-estrecho sub">🎁 ${docenas(c.huevos_gratis)}</span>` : ''}</td><td class="col-ancho">${c.huevos_gratis ? docenas(c.huevos_gratis) : '—'}</td>
            <td class="col-ancho" title="${c.entregas} ${c.entregas === 1 ? 'entrega' : 'entregas'} en el periodo">${cadaDias(c.frecuencia_dias)}</td>
            <td>${c.precio_medio_cent === null ? '—' : euros(c.precio_medio_cent)}</td>
            <td class="positivo">${euros(c.ingresos_cent)}</td>${celdaNeto(c)}</tr>`).join('')}
          </tbody>
          <tfoot><tr><td>Total</td><td class="col-ancho"></td><td>${docenas(t.huevos)}${t.huevos_gratis ? `<span class="solo-estrecho sub">🎁 ${docenas(t.huevos_gratis)}</span>` : ''}</td><td class="col-ancho">${t.huevos_gratis ? docenas(t.huevos_gratis) : '—'}</td><td class="col-ancho"></td><td>${t.precio_medio_cent === null ? '—' : euros(t.precio_medio_cent)}</td><td class="positivo">${euros(t.ingresos_cent)}</td>${celdaNeto(t)}</tr></tfoot>
        </table></div>
        <p class="pequeno suave">«Cada»: días que pasan de media entre una entrega y la siguiente (ventas y regalos del periodo). «€/doc.»: precio medio cobrado por docena, sin contar los regalos.${costeHuevo === null ? '' : ` «Neto»: ingresos menos lo que costaron sus huevos propios (vendidos y regalados), a ${euros(Math.round(costeHuevo * 12))} la docena, el coste según consumo del periodo. Los recibidos no cuentan como coste. Con los regalos, el neto es negativo.`}</p>` : '<p class="vacio">Sin ventas ni regalos en este periodo.</p>'}
      </section>`;
}

function htmlFrescuraInforme(fr, frAnt, cmpMedia) {
  if (!fr?.huevos) return `<section class="tarjeta bloque"><h2>🥚 Frescura de lo entregado</h2><p class="vacio">Sin ventas ni regalos en este periodo.</p></section>`;
  const pct = (n) => Math.round(n / fr.huevos * 100);
  const dec = (n) => n.toLocaleString('es-ES', { maximumFractionDigits: 1 });
  const viejos = fr.grados[3] + fr.grados[4];
  return `<section class="tarjeta bloque">
      <h2>🥚 Frescura de lo entregado</h2>
      <p class="frescura-media">Edad media al salir: <b>${dec(fr.edad_media)} días</b> ${frAnt?.edad_media != null ? `<small>${cmpMedia(fr.edad_media, frAnt.edad_media, (x) => `${dec(x)} días`)}</small>` : ''}
        <span class="suave pequeno">· ${huevosTxt(fr.huevos)} vendidos o regalados</span></p>
      <div class="barra-frescura" role="img" aria-label="${FRESCURA.map((g, i) => `${g.txt}: ${pct(fr.grados[i])} %`).join(', ')}">
        ${FRESCURA.map((g, i) => (fr.grados[i] ? `<span class="${g.clase}" style="flex:${fr.grados[i]}" title="${g.txt}: ${huevosTxt(fr.grados[i])}"></span>` : '')).join('')}
      </div>
      <ul class="leyenda-frescura pequeno">${FRESCURA.map((g, i) => (fr.grados[i] ? `<li class="${g.clase}"><span class="punto"></span>${g.txt} <b>${pct(fr.grados[i])} %</b> <span class="suave">(${fmtNum(fr.grados[i])})</span></li>` : '')).join('')}</ul>
      ${viejos ? `<p class="pequeno aviso-linea">⚠️ ${huevosTxt(viejos)} salieron con 22 días o más.</p>` : ''}
      <div class="tabla-scroll"><table class="tabla-compacta">
        <thead><tr><th>Para</th><th title="Salidas en el periodo (ventas y regalos)">${thCorto('Entregas', 'Entr.')}</th><th>Huevos</th><th title="Parte de sus huevos que son propios (el resto, recibidos)">Propios</th><th>${thCorto('Edad media', 'Edad')}</th><th class="col-ancho" title="De media, según los huevos de cada entrega: edad del más reciente y del más antiguo">Rango</th><th class="col-ancho">Más viejo</th></tr></thead>
        <tbody>${fr.compradores.map((c) => {
          const pPropios = Math.round(c.propios / c.huevos * 100);
          return `<tr><td>${esc(c.comprador)}</td><td>${fmtNum(c.salidas)}</td><td>${fmtNum(c.huevos)}</td>
            <td>${pPropios} %</td><td class="celda-chip">${chipEdad(c.edad_media)}
              <div class="solo-estrecho chips-pila" title="Rango y más viejo">${chipRango(...(c.rango ?? []))}${chipEdad(c.edad_max, `máx. ${edadTxt(c.edad_max)}`)}</div></td>
            <td class="celda-chip col-ancho">${chipRango(...(c.rango ?? []))}</td>
            <td class="celda-chip col-ancho">${chipEdad(c.edad_max, edadTxt(c.edad_max))}</td></tr>`;
        }).join('')}</tbody>
      </table></div>
      <p class="pequeno suave">Edad de cada huevo el día que salió (desde la puesta o desde que se recibió), según los lotes que se llevó cada salida. Es una reconstrucción a partir del stock. <b>Propios</b>: parte de sus huevos que son vuestros (el resto, recibidos; su edad cuenta desde que llegaron). <b>Rango</b>: de media según los huevos de cada entrega, edad del huevo más reciente y del más antiguo. El autoconsumo está en Informes y los descartes no cuentan.</p>
    </section>`;
}

/**
 * Periodo con el que comparar un informe: si son meses completos, los mismos meses justo antes; si no, los mismos
 * días justo antes. Si el periodo llega más allá de hoy, los totales se comparan con el mismo tramo (hasta el mismo día)
 * y las medias (coste por docena, edad media…) con el periodo anterior completo: {desde, hasta, txt, tramo, completo}.
 * null si empieza después de hoy.
 */
function periodoAnterior(desde, hasta) {
  const fin = hasta > hoy() ? hoy() : hasta;
  if (desde > fin) return null;
  const finMes = (x) => sumarDias(sumarMeses(inicioMes(x), 1), -1);
  const corto = (x) => deIso(x).toLocaleDateString('es-ES', { day: 'numeric', month: 'short', ...(x.slice(0, 4) === hoy().slice(0, 4) ? {} : { year: 'numeric' }) });
  if (desde.endsWith('-01') && hasta === finMes(hasta)) {
    const n = (Number(hasta.slice(0, 4)) * 12 + Number(hasta.slice(5, 7))) - (Number(desde.slice(0, 4)) * 12 + Number(desde.slice(5, 7))) + 1;
    const pDesde = sumarMeses(desde, -n);
    const mesFin = sumarMeses(inicioMes(fin), -n);
    const pHasta = fin === finMes(fin) ? finMes(mesFin)
      : mesFin.slice(0, 8) + String(Math.min(Number(fin.slice(8)), Number(finMes(mesFin).slice(8)))).padStart(2, '0');
    const meses = (a, b) => (a.slice(0, 7) === b.slice(0, 7) ? nombreMes(a) : `${nombreMes(a)} – ${nombreMes(b)}`);
    const txt = pHasta === finMes(pHasta) ? meses(pDesde, pHasta) : `${corto(pDesde)} – ${corto(pHasta)}`;
    const cHasta = finMes(sumarMeses(inicioMes(hasta), -n));
    return { desde: pDesde, hasta: pHasta, txt, tramo: fin !== hasta, completo: { desde: pDesde, hasta: cHasta, txt: meses(pDesde, cHasta) } };
  }
  const largo = diasEntre(desde, hasta) + 1;
  const pDesde = sumarDias(desde, -largo);
  const pHasta = sumarDias(fin, -largo);
  const cHasta = sumarDias(hasta, -largo);
  return { desde: pDesde, hasta: pHasta, txt: `${corto(pDesde)} – ${corto(pHasta)}`, tramo: fin !== hasta,
    completo: { desde: pDesde, hasta: cHasta, txt: `${corto(pDesde)} – ${corto(cHasta)}` } };
}

/**
 * 📈 Acumulado del año (no depende del filtro): ingresos frente a coste según consumo (y gastos de caja, si hay
 * sacos), sumados día a día desde el 1 de enero; ‹ › cambia de año (estado.acumAnio). Dice desde cuándo los
 * ingresos cubren el coste o cuánto falta, y lo mismo si se vendieran todos los huevos del año al precio medio.
 */
const RITMO_EQUILIBRIO = 30;   // días con los que se calcula el ritmo para prever el punto de equilibrio

/** Repinta solo la tarjeta del acumulado (al cambiar de año o el interruptor); si falla, deshacer() y error. */
async function repintarAcumulado(sec, deshacer) {
  $$('button, input', sec).forEach((b) => { b.disabled = true; });
  const tmp = document.createElement('div');
  try {
    tmp.innerHTML = await htmlAcumulado();
  } catch (e) {
    deshacer();
    $$('button, input', sec).forEach((b) => { b.disabled = false; });
    throw e;
  }
  const nuevo = tmp.firstElementChild;
  sec.replaceWith(nuevo);
  dibujarGraficos(nuevo);
}

async function htmlAcumulado() {
  const anio = estado.acumAnio ??= new Date().getFullYear();
  const a = await api(`informes.php?tipo=acumulado&anio=${anio}`);
  const firmado = (c) => (c > 0 ? `+ ${euros(c)}` : c < 0 ? `− ${euros(-c)}` : euros(0));
  const clase = (c) => (c > 0 ? 'positivo' : c < 0 ? 'negativo' : '');
  const nav = `<div class="nav-anio">
      <button class="btn btn-peq" data-accion="acum-anio" data-d="-1" ${anio <= a.primer_anio ? 'disabled' : ''} aria-label="Año anterior">‹</button>
      <b>${anio}</b>
      <button class="btn btn-peq" data-accion="acum-anio" data-d="1" ${anio >= a.ultimo_anio ? 'disabled' : ''} aria-label="Año siguiente">›</button></div>`;
  // Solo huevos propios: los ingresos pasan a ser los de los huevos propios (los gastos son los mismos).
  const solo = estado.acumSoloPropios;
  // Sin amortización: el coste según consumo, sin la del inmovilizado (la caja ya no lo cuenta).
  const sinAmort = estado.acumSinAmort && !!a.amortizacion_cent;
  // [fecha, ingresos, gastos (caja), coste, si se vendiera todo, amortización] según los dos interruptores.
  const dias = a.dias.map(([f, i, g, c, p, it, ip, am = 0]) => [f, solo ? p : i, g, sinAmort ? c - am : c, solo ? ip : it, am]);
  const hayRec = a.dias.some(([, i, , , p]) => i !== p);
  const interruptor = hayRec || solo ? `<label class="interruptor" title="Cuenta solo lo cobrado por los huevos de vuestras gallinas, sin lo de vender huevos recibidos">
      <input type="checkbox" role="switch" data-acum-propios ${solo ? 'checked' : ''}><span class="pista" aria-hidden="true"></span>Solo huevos propios</label>` : '';
  const interruptorAmort = a.amortizacion_cent || estado.acumSinAmort ? `<label class="interruptor" title="Quita del coste la amortización del inmovilizado (comederos, gallinero, cierre…)">
      <input type="checkbox" role="switch" data-acum-sin-amort ${estado.acumSinAmort ? 'checked' : ''}><span class="pista" aria-hidden="true"></span>Sin amortización</label>` : '';
  const ingTxt = solo ? 'Ingresos propios' : 'Ingresos';
  // Empieza el primer día con ingresos o gastos (el primer año no suele empezar el 1 de enero).
  const i0 = dias.findIndex((d) => d.slice(1).some(Boolean));
  const D = i0 > 0 ? dias.slice(Math.max(0, i0 - 1)) : dias;
  const ult = D[D.length - 1];
  const hay = D.length && (ult[1] || ult[2] || ult[3] || ult[5]);
  let cuerpo = '<p class="vacio">No hay ingresos ni gastos este año.</p>';
  if (hay) {
    const [, ing, gas, coste, ideal] = ult;
    const hayIdeal = ideal != null;   // null: sin ventas en el año no hay precio medio
    const bal = ing - coste;
    // Desde cuándo una serie (1, ingresos; 4, si se vendiera todo) cubre el coste: el día después del último en que iba por detrás.
    const cubreDesde = (col) => {
      const iDef = D.findLastIndex((d) => d[col] < d[3]);
      return iDef < 0 ? 'desde el principio del año' : `desde el ${fmtFecha(D[iDef + 1][0])}`;
    };
    // Punto de equilibrio previsto: cuándo alcanzarían los ingresos al coste, con dos ritmos (mínimo 7 días cada uno):
    // el de los últimos RITMO_EQUILIBRIO días (o los que haya) y, del día 7 al 20, el del mes en curso. Solo en el año en curso.
    const enCurso = ult[0] === hoy();
    const prevision = (k, nombre, col = 1) => {
      if (k < 7) return '';
      const ref = D[D.length - 1 - k] ?? [null, 0, 0, 0, 0];   // antes del 1 de enero, todo a cero
      const ritmoIng = (ult[col] - ref[col]) / k, ritmoCoste = (coste - ref[3]) / k;
      const ritmo = `+${euros(Math.round(ritmoIng))}/día de ingresos y ${euros(Math.round(ritmoCoste))}/día de coste`;
      let r = 'no se alcanza';
      if (ritmoIng > ritmoCoste) {
        const f = sumarDias(hoy(), Math.ceil((coste - ult[col]) / (ritmoIng - ritmoCoste)));
        const saltos = +f.slice(0, 4) - anio, anios = Math.max(1, Math.round(diasEntre(hoy(), f) / 365.25));
        const cuando = saltos < 1 ? '' : saltos === 1 ? ' (ya el año que viene)' : ` (dentro de ${anios === 1 ? 'un año' : `unos ${anios} años`})`;
        r = `hacia el <b>${esc(fmtFecha(f))}</b>${cuando}`;
      }
      return `<li>${ritmoIng > ritmoCoste ? '📈' : '📉'} ${nombre}: ${r} <span class="suave">(${ritmo})</span></li>`;
    };
    const k30 = Math.min(RITMO_EQUILIBRIO, D.length - 1);
    let previsiones = '';
    if (bal < 0 && enCurso) {
      const diaMesHoy = deIso(hoy()).getDate();
      const mes = deIso(hoy()).toLocaleDateString('es-ES', { month: 'long' });
      const items = prevision(k30, `Con el ritmo de los últimos ${k30} días`)
        // Del día 21 en adelante, el mes ya se parece a los últimos 30 días: solo esa medida.
        + (diaMesHoy <= 20 ? prevision(diaMesHoy, `Con el ritmo de lo que va de ${mes} (${diaMesHoy} días)`) : '');
      if (items) previsiones = `<p class="pequeno acum-prev-tit"><b>Punto de equilibrio previsto</b></p><ul class="pequeno acum-prev">${items}</ul>`;
    }
    const cruce = bal >= 0
      ? `✅ Los ingresos cubren el coste ${cubreDesde(1)}.`
      : enCurso
        ? `⏳ Hasta hoy, a los ingresos les faltan <b class="negativo">${euros(-bal)}</b> para cubrir el coste.`
        : `⏳ Al terminar el año, a los ingresos les faltaron <b class="negativo">${euros(-bal)}</b> para cubrir el coste.`;
    // Punto de equilibrio ideal: el mismo cálculo si se vendieran todos los huevos del año al precio medio de lo vendido.
    let txtIdeal = '';
    if (hayIdeal) {
      const dif = ideal - ing;
      const prev = ideal < coste && enCurso ? prevision(k30, `Vendiendo todo, con el ritmo de los últimos ${k30} días`, 4) : '';
      txtIdeal = `<p class="pequeno acum-ideal">🥚 <b>Si se vendiera todo</b> (${solo ? 'los huevos propios' : a.dias.at(-1)[5] === a.dias.at(-1)[6] ? 'todos los huevos' : 'los huevos propios y los recibidos'} del año, a ${euros(a.precio_medio_cent[solo ? 'propios' : 'todos'])}/docena, el precio medio de lo vendido), los ingresos serían <b>${euros(ideal)}</b> y ${ideal >= coste
        ? `cubrirían el coste ${cubreDesde(4)}.`
        : `aun así faltarían <b class="negativo">${euros(coste - ideal)}</b> para cubrir el coste.`} ${dif > 0
        ? `Son ${euros(dif)} más que lo ingresado: huevos consumidos en casa, regalados, descartados o en stock.`
        : dif < 0 ? `Son ${euros(-dif)} menos que lo ingresado, porque también se vendieron huevos del año anterior.` : ''}</p>${prev ? `<ul class="pequeno acum-prev">${prev}</ul>` : ''}`;
    }
    const puntos = D.map(([f, i, g, c, x]) => {
      const d = deIso(f);
      return {
        clave: f, largo: fmtFecha(f), valor: i, valor2: c, valor3: g, valor4: x,
        marca: d.getDate() === 1 ? d.toLocaleDateString('es-ES', { month: 'short' }).replace('.', '') : '',
        extra: `Balance: <span class="${clase(i - c)}">${esc(firmado(i - c))}</span>`,
      };
    });
    cuerpo = `
      <div class="balance-resumen">
        <span>${ingTxt} <b class="positivo">${euros(ing)}</b></span>
        <span>${a.hay_sacos ? 'Coste según consumo' : 'Gastos'} <b class="negativo">${euros(coste)}</b></span>
        <span>Balance <b class="${clase(bal)}">${firmado(bal)}</b></span>
      </div>
      <p class="pequeno acum-cruce">${cruce}</p>${previsiones}${txtIdeal}
      ${htmlGrafico({
        titulo: `Ingresos y coste acumulados en ${anio}`, tono: 'acumulado', lineas: true, ejeMarcas: true, extraEnVarias: true,
        puntos, fmt: euros, fmtEje: fmtEurosEje, pasoMin: 100,
        colValor: ingTxt, serie2: a.hay_sacos ? 'Coste según consumo' : 'Gastos', ...(a.hay_sacos ? { serie3: a.inmovilizado_cent ? 'Gastos (caja, sin inmovilizado)' : 'Gastos (caja)' } : {}),
        ...(hayIdeal ? { serie4: 'Si se vendiera todo' } : {}),
      })}
      ${a.hay_sacos ? `<p class="pequeno suave">El coste según consumo reparte el pienso y el saneamiento por los días en que se gastan${a.hay_inmovilizado && !sinAmort ? ' y el inmovilizado (comederos, gallinero…) por los días de su vida útil' : ''}; los gastos de caja los cuentan el día de la compra (${euros(gas)}).${a.inmovilizado_cent
        ? ` La línea de caja no incluye los <b>${euros(a.inmovilizado_cent)}</b> de inmovilizado comprados este año (gallinero, comederos…)${sinAmort ? '' : `, que en el coste según consumo cuentan por su amortización: <b>${euros(a.amortizacion_cent)}</b> ${enCurso ? 'hasta hoy' : 'en el año'}`}.`
        : a.amortizacion_cent && !sinAmort ? ` El coste según consumo incluye ${euros(a.amortizacion_cent)} de amortización del inmovilizado.` : ''}</p>` : ''}`;
  }
  return `
    <section class="tarjeta bloque acumulado">
      <div class="cabecera-bloque"><h2>📈 Acumulado del año</h2>${nav}</div>
      ${interruptor || interruptorAmort ? `<div class="acum-propios">${interruptor}${interruptorAmort}</div>` : ''}
      ${solo ? '<p class="pequeno suave">🥚 Solo huevos propios: los ingresos no incluyen lo cobrado por vender huevos recibidos. Los gastos son los mismos.</p>' : ''}
      ${sinAmort ? `<p class="pequeno suave">🏗️ Sin la amortización del inmovilizado (${euros(a.amortizacion_cent)} ${a.dias.at(-1)[0] === hoy() ? 'hasta hoy' : 'en el año'}). Con ella, el coste sería ${euros(a.dias.at(-1)[3])}.</p>` : ''}
      ${cuerpo}
    </section>`;
}

/**
 * Imprime (o guarda en PDF) la vista actual con el banner y `titulo` en la cabecera de cada página: una copia de la
 * vista dentro de una tabla cuyo <thead> repiten los navegadores en cada página; se quita al terminar.
 */
function imprimirVista(titulo) {
  $('.impresion')?.remove();
  const caja = document.createElement('div');
  caja.className = 'impresion';
  caja.innerHTML = `<table><thead><tr><td><img src="img/banner-escritorio.jpg" alt="Chicken Run">${titulo ? `<div class="imp-titulo">${esc(titulo)}</div>` : ''}</td></tr></thead><tbody><tr><td></td></tr></tbody></table>`;
  $('tbody td', caja).append(...[...$('#vista').children].map((n) => n.cloneNode(true)));
  document.body.append(caja);
  document.body.classList.add('imprimiendo');
  const fin = () => { caja.remove(); document.body.classList.remove('imprimiendo'); };
  window.addEventListener('afterprint', fin, { once: true });
  const img = $('img', caja);
  (img.complete ? Promise.resolve() : new Promise((r) => { img.onload = img.onerror = r; })).then(() => window.print());
}

/**
 * Tarjeta 🛒 Frente al supermercado: comprar los huevos propios comidos en casa (camperos o talla M) menos su coste, de dos
 * maneras: lo que costó producirlos (coste según consumo × esos huevos ÷ puestos) y todo el gallinero (coste − ingresos de
 * huevos propios). bal: balance del periodo; bal.super viene de super_lib.php.
 */
const DIAS_REVISAR_SUPER = 90;
function htmlSuper(bal) {
  const s = bal.super;
  if (!s) return '';
  const { comidos, regalados } = s;
  const recibidos = bal.salidas_origen.autoconsumo.recibidos;   // comidos en casa, pero no los produjo el gallinero
  const sinAmort = estado.superSinAmort && !!bal.amortizacion_cent;
  const coste = bal.coste_cent - (sinAmort ? bal.amortizacion_cent : 0);
  const ingresos = bal.ingresos_propios_cent;
  const producir = (h) => Math.round(coste * h / bal.puestos);
  const neto = coste - ingresos;
  const doc = (h) => `${(h / 12).toLocaleString('es-ES', { maximumFractionDigits: 1 })} doc.`;
  const dif = (c) => (c >= 0 ? `ahorro de <b class="positivo">${euros(c)}</b>` : `gasto de más de <b class="negativo">${euros(-c)}</b>`);
  // costeDe(huevos): lo que se resta a comprar esos huevos.
  const tarjeta = (nombre, docena, k, costeDe) => {
    const a = comidos[k] - costeDe(comidos.huevos);
    return `<div class="tarjeta cifra"><div class="etq">${nombre} <span class="suave">${euros(docena)}/doc.</span></div>
          <div class="val ${a >= 0 ? 'positivo' : 'negativo'}">${euros(Math.abs(a))}</div>
          <div class="det"><b>${a >= 0 ? 'Ahorrado' : 'Gastado de más'}</b> · comprarlos: ${euros(comidos[k])}</div>
          ${regalados.huevos ? `<div class="det min-docenas">Contando los regalados (${doc(regalados.huevos)}): ${dif(comidos[k] + regalados[k] - costeDe(comidos.huevos + regalados.huevos))}</div>` : ''}</div>`;
  };
  const tarjetas = (costeDe) => `<div class="cifras dos">
        ${tarjeta('Camperos', s.camperos_docena_cent, 'camperos_cent', costeDe)}
        ${tarjeta('Talla M', s.m_docena_cent, 'm_cent', costeDe)}
      </div>`;
  return `
    <section class="tarjeta bloque frente-super">
      <div class="balance-cab"><h2>🛒 Frente al supermercado</h2>
        ${bal.amortizacion_cent || estado.superSinAmort ? `<label class="interruptor" title="Quita del coste la amortización del inmovilizado (comederos, gallinero, cierre…)">
          <input type="checkbox" role="switch" data-super-sin-amort ${estado.superSinAmort ? 'checked' : ''}><span class="pista" aria-hidden="true"></span>Sin amortización</label>` : ''}</div>
      ${!comidos.huevos ? `<p class="vacio">La familia no ha comido huevos propios en este periodo${recibidos ? ` (sí ${fmtNum(recibidos)} ${recibidos === 1 ? 'recibido' : 'recibidos'}, que no ${recibidos === 1 ? 'cuenta' : 'cuentan'})` : ''}: no hay nada que comparar.</p>` : `
      <p class="pequeno">${recibidos ? `Os habéis comido <b>${fmtNum(comidos.huevos + recibidos)}</b> huevos: <b>${fmtNum(comidos.huevos)}</b> ${comidos.huevos === 1 ? 'propio' : 'propios'} (${doc(comidos.huevos)}) y ${fmtNum(recibidos)} ${recibidos === 1 ? 'recibido' : 'recibidos'}. Aquí solo cuentan los propios, porque los recibidos no los produjo el gallinero.` : `Os habéis comido <b>${fmtNum(comidos.huevos)}</b> ${comidos.huevos === 1 ? 'huevo propio' : 'huevos propios'} (${doc(comidos.huevos)}).`} ¿Y si los hubierais comprado?</p>
      <h3 class="super-tit">Solo el coste de producción</h3>
      ${bal.puestos ? `<p class="pequeno super-neto">Producir esos huevos costó <b>${euros(producir(comidos.huevos))}</b>, a ${euros(producir(12))} la docena. Las ventas no cuentan.</p>
      ${tarjetas(producir)}` : '<p class="vacio">No hay puestas en este periodo: no se sabe cuánto costó producirlos.</p>'}
      <h3 class="super-tit">Todo el gallinero: gastos y ventas</h3>
      <p class="pequeno super-neto">${neto >= 0 ? `El gallinero costó <b>${euros(neto)}</b>` : `El gallinero dejó <b class="positivo">${euros(-neto)}</b>`} en el periodo: ${euros(coste)} de coste − ${euros(ingresos)} de ventas propias. Incluye el coste de los huevos vendidos, regalados y en stock.</p>
      ${tarjetas(() => neto)}`}
      ${diasEntre(s.revisado, hoy()) > DIAS_REVISAR_SUPER ? `<p class="pequeno">⚠️ El precio de supermercado se revisó el ${fmtFecha(s.revisado)}. Compruébalo en <a href="#ajustes">Ajustes</a> → Ventas.</p>` : ''}
    </section>`;
}

async function vistaInformes(el) {
  const f = estado.filtroInformes ??= filtroInicial();
  const q = `desde=${f.desde}&hasta=${f.hasta}`;
  const ant = periodoAnterior(f.desde, f.hasta);
  const balDe = (p) => api(`informes.php?tipo=balance&desde=${p.desde}&hasta=${p.hasta}`).catch(() => null);
  const [comp, gas, bal, balAnt, balCompleto, acum] = await Promise.all([
    api(`informes.php?tipo=compradores&${q}`),
    api(`informes.php?tipo=gastos&${q}`),
    api(`informes.php?tipo=balance&${q}`),
    ant ? balDe(ant) : null,
    ant?.tramo ? balDe(ant.completo) : null,
    htmlAcumulado(),
  ]);
  // Comparación con el periodo anterior: variación en % (huevos, ingresos, gastos) o en euros (balances, costes por docena).
  // bueno: 1 si subir es bueno (verde), -1 si es malo (rojo), 0 neutro.
  // Sin ningún movimiento en el periodo anterior (p. ej., antes de empezar a apuntar) no se compara.
  // A: para los totales (mismo tramo si el periodo está en curso). B: para las medias (el periodo anterior completo).
  const conDatos = (b) => (b && (b.puestos || b.recibidos || b.vendidos || b.regalados || b.autoconsumo
    || b.descartados || b.gastos_cent || b.coste_cent) ? b : null);
  const A = conDatos(balAnt);
  const B = ant?.tramo ? conDatos(balCompleto) : A;
  const antTxt = ant ? ant.txt : '';
  const bTxt = ant ? (ant.tramo ? ant.completo.txt : ant.txt) : '';
  const mayus = (x) => x.charAt(0).toUpperCase() + x.slice(1);
  // Medias: la cifra del periodo anterior completo y si ahora es mejor o peor (menos es mejor).
  const cmpMedia = (act, prev, fmtPrev) => {
    if (!B || prev === null || prev === undefined) return '';
    const juicio = act === null || act === undefined ? ''
      : act < prev ? ' · <span class="positivo">ahora mejor</span>' : act > prev ? ' · <span class="negativo">ahora peor</span>' : ' · ahora igual';
    return `<span class="cmp-media">${esc(mayus(bTxt))}: ${fmtPrev(prev)}${juicio}</span>`;
  };
  const claseVar = (d, bueno) => (!d || !bueno ? 'suave' : (d > 0) === (bueno > 0) ? 'positivo' : 'negativo');
  const flecha = (d) => (d > 0 ? '▲' : d < 0 ? '▼' : '=');
  const varPct = (act, prev, bueno = 0, fmt = fmtNum) => {
    if (!A || prev === null || prev === undefined || (act === 0 && prev === 0)) return '';
    const t = `${antTxt}: ${fmt(prev)}`;
    if (!prev) return `<small class="var ${claseVar(1, bueno)}" title="${esc(t)}">nuevo</small>`;
    const p = Math.round((act - prev) / Math.abs(prev) * 100);
    return `<small class="var ${claseVar(p, bueno)}" title="${esc(t)}">${flecha(p)} ${Math.abs(p)} %</small>`;
  };
  const varEur = (act, prev, bueno = 0) => {
    if (!A || prev === null || prev === undefined || act === null) return '';
    const d = act - prev;
    return `<small class="var ${claseVar(d, bueno)}" title="${esc(`${antTxt}: ${euros(prev)}`)}">${flecha(d)} ${euros(Math.abs(d))}</small>`;
  };
  const conVar = (valor, v) => (v ? `<span class="con-var">${valor}${v}</span>` : valor);
  const maxCat = Math.max(1, ...gas.categorias.map((c) => c.total_cent));
  // Coste por docena sin la amortización del inmovilizado (interruptor): fuera del coste según consumo.
  const hayAmort = !!(bal.amortizacion_cent || B?.amortizacion_cent);
  const sinAmort = estado.costeSinAmort && hayAmort;
  const quitarAmort = (b) => {
    if (!b) return b;
    const c = b.coste_cent - (b.amortizacion_cent || 0);
    const pd = (x) => (b.puestos > 0 ? Math.round(x * 12 / b.puestos) : null);
    return { ...b, coste_cent: c, coste_docena_cent: pd(c), coste_neto_docena_cent: pd(c - b.ingresos_propios_cent) };
  };
  const cb = sinAmort ? quitarAmort(bal) : bal;
  const Bc = sinAmort ? quitarAmort(B) : B;
  const dz = `${(bal.puestos / 12).toLocaleString('es-ES', { maximumFractionDigits: 2 })} doc.`;  // docenas puestas, con dos decimales para que la fórmula cuadre
  // Costes autoconsumo: lo que sale de bolsillo (gastos − todos los ingresos) entre las docenas propias que os
  // quedáis (autoconsumo y las que siguen en stock al final del periodo) o dais. Los recibidos no cuentan: no costaron.
  const so = bal.salidas_origen;
  const consumidos = so.autoconsumo.propios + so.regalados.propios + bal.stock_fin_origen.propios;
  const finStock = bal.stock_fin_fecha === hoy() ? 'hoy' : `el ${fmtFecha(bal.stock_fin_fecha)}`;
  const dzConsumidos = `${(consumidos / 12).toLocaleString('es-ES', { maximumFractionDigits: 1 })} doc.`;
  const costeAuto = (b) => {
    const n = b.salidas_origen.autoconsumo.propios + b.salidas_origen.regalados.propios + b.stock_fin_origen.propios;
    return n ? Math.round((b.coste_cent - b.ingresos_propios_cent) / (n / 12)) : null;
  };
  const costeConsumido = costeAuto(cb);
  // Variantes en el texto de la tarjeta: solo el autoconsumo propio (sin regalos ni stock) y contando también los recibidos
  // (todos los ingresos ÷ autoconsumo + regalados + stock, de cualquier origen).
  const porDocena = (c, n) => (n ? Math.round(c / (n / 12)) : null);
  const costeSoloAuto = porDocena(cb.coste_cent - bal.ingresos_propios_cent, so.autoconsumo.propios);
  const nConRec = bal.autoconsumo + bal.regalados + bal.stock_fin;
  const hayRecAuto = nConRec > consumidos || bal.ingresos_recibidos_cent > 0;
  const costeConRec = hayRecAuto ? porDocena(cb.coste_cent - bal.ingresos_cent, nConRec) : null;
  const dz1 = (n) => `${(n / 12).toLocaleString('es-ES', { maximumFractionDigits: 1 })} doc.`;
  const eurGratis = (c) => (c > 0 ? `<b>${euros(c)}</b>` : '<b class="positivo">gratis</b>');
  // Mínimo de docenas a vender, al precio medio de venta del periodo, para cubrir el coste (según consumo).
  const pm = bal.precio_medio_cent;
  const minDoc = pm ? cb.coste_cent / pm : null;  // sin redondear: se compara con las puestas tal cual
  const dec1 = (n) => n.toLocaleString('es-ES', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  const dec = (n) => n.toLocaleString('es-ES', { maximumFractionDigits: 1 });
  const vendDoc = so.vendidos.propios / 12;
  const varCard = (act, prev, fmtPrev = euros) => {
    const c = cmpMedia(act, prev, fmtPrev);
    return c ? `<div class="det var-linea">${c}</div>` : '';
  };
  const perdidaTxt = (c) => (c > 0 ? `pérdida de ${euros(c)}` : c < 0 ? `beneficio de ${euros(-c)}` : euros(0));
  const autoTxt = (c) => (c > 0 ? euros(c) : 'gratis');
  const costeAutoB = Bc ? costeAuto(Bc) : null;
  // Balance con solo los huevos propios (interruptor): fuera los recibidos, sus salidas, su stock y sus ingresos.
  const soloProp = estado.balanceSoloPropios;
  const soloPropios = (b) => {
    const o = b.salidas_origen;
    const prop = (x) => ({ propios: x.propios, recibidos: 0 });
    const regTot = o.regalados.propios + o.regalados.recibidos;
    return { ...b, recibidos: 0,
      vendidos: o.vendidos.propios, regalados: o.regalados.propios, autoconsumo: o.autoconsumo.propios, descartados: o.descartados.propios,
      salidas_origen: { vendidos: prop(o.vendidos), regalados: prop(o.regalados), autoconsumo: prop(o.autoconsumo), descartados: prop(o.descartados) },
      stock_fin: b.stock_fin_origen.propios, stock_fin_origen: prop(b.stock_fin_origen),
      stock_ini: b.stock_ini_origen.propios, stock_ini_origen: prop(b.stock_ini_origen),
      ingresos_cent: b.ingresos_propios_cent, ingresos_recibidos_cent: 0,
      balance_cent: b.ingresos_propios_cent - b.gastos_cent,
      regalados_valor_cent: regTot ? Math.round(b.regalados_valor_cent * o.regalados.propios / regTot) : 0 };
  };
  // Balance sin el inmovilizado (interruptor «Sin amortización»): fuera su amortización (según consumo),
  // su compra (caja) y su valor pendiente (almacén), para que caja y almacén sigan cuadrando.
  const hayInmovReal = (b) => !!(b && (b.amortizacion_cent || b.inmovilizado_compras_cent));
  const balSinAmort = estado.balanceSinAmort && (hayInmovReal(bal) || hayInmovReal(A));
  const quitarInmov = (b) => (!b ? b : { ...b,
    gastos_cent: b.gastos_cent - (b.inmovilizado_compras_cent || 0),
    balance_cent: b.balance_cent + (b.inmovilizado_compras_cent || 0),
    coste_cent: b.coste_cent - (b.amortizacion_cent || 0),
    amortizacion_cent: 0, inmovilizado_compras_cent: 0, inmovilizado_detalle: [] });
  const amortQuitada = bal.amortizacion_cent || 0;
  const inmovQuitado = bal.inmovilizado_compras_cent || 0;
  let bb = soloProp ? soloPropios(bal) : bal;
  let Ab = A && soloProp ? soloPropios(A) : A;
  if (balSinAmort) { bb = quitarInmov(bb); Ab = quitarInmov(Ab); }
  const sb = bb.salidas_origen;
  const hayRecibidosReal = bal.recibidos > 0 || bal.ingresos_recibidos_cent > 0 || Object.values(so).some((x) => x.recibidos > 0) || bal.stock_fin_origen.recibidos > 0;
  const lineaHuevos = (txt, n, cls = '', extra = '', por = null, v = '') =>
    `<div class="linea ${extra}"><span>${txt}${por && n ? ` <small class="suave">${desglose(por)}</small>` : ''}</span>${conVar(`<b class="${cls}">${fmtNum(n)}${n ? ` (${docenas(n)})` : ''}</b>`, v)}</div>`;
  // Desglose por origen (solo si en el periodo hay algo recibido).
  const hayRecibidos = bb.recibidos > 0 || bb.stock_fin_origen.recibidos > 0 || bb.stock_ini_origen.recibidos > 0 || Object.values(sb).some((x) => x.recibidos > 0);
  const desglose = (p) => `🥚 ${fmtNum(p.propios)} · 🔵 ${fmtNum(p.recibidos)}`;
  const sumaPor = (...l) => ({ propios: l.reduce((a, x) => a + x.propios, 0), recibidos: l.reduce((a, x) => a + x.recibidos, 0) });
  const porOrigen = (p) => (hayRecibidos ? p : null);

  // Dinero: una caja por cálculo (caja y, si hay sacos, según consumo), cada una con su resta completa.
  const firmado = (c) => (c > 0 ? `+ ${euros(c)}` : c < 0 ? `− ${euros(-c)}` : euros(0));
  const claseSigno = (c) => (c > 0 ? 'positivo' : c < 0 ? 'negativo' : '');
  const hayInmov = !!(bb.inmovilizado_compras_cent || bb.amortizacion_cent);
  const hayConsumo = !!(bb.reparto_compras_cent || bb.reparto_consumido_cent) || hayInmov;
  const hayReparto = !!(bb.reparto_compras_cent || bb.reparto_consumido_cent);
  const queSeReparte = [hayReparto ? 'los sacos' : '', hayInmov ? 'el inmovilizado' : ''].filter(Boolean).join(' y ');
  const balCaja = bb.balance_cent;
  const balConsumo = bb.ingresos_cent - bb.coste_cent;
  const lineaDinero = (txt, c, signo, title = '', v = '') =>
    `<div class="linea"><span${title ? ` title="${esc(title)}"` : ''}>${txt}</span>${conVar(c ? `<b class="${signo === '+' ? 'positivo' : 'negativo'}">${signo} ${euros(c)}</b>` : `<b>${euros(0)}</b>`, v)}</div>`;
  const detalle = (txt, c, title = '') =>
    `<div class="linea pequeno detalle"><span${title ? ` title="${esc(title)}"` : ''}>· ${txt}</span><span class="suave">${euros(c)}</span></div>`;
  const lineaIngresos = lineaDinero('Ingresos', bb.ingresos_cent, '+', '', varPct(bb.ingresos_cent, Ab?.ingresos_cent, 1, euros));
  const resultado = (c, title, prev) =>
    `<div class="linea resultado"><span${title ? ` title="${esc(title)}"` : ''}>Balance</span>${conVar(`<span class="${claseSigno(c)}">${firmado(c)}</span>`, varEur(c, prev, 1))}</div>`;
  const balConsumoAnt = Ab ? Ab.ingresos_cent - Ab.coste_cent : null;
  const htmlDinero = `
        <div class="balance-dinero">
          <div class="caja-balance">
            <div class="caja-tit">💶 ${hayConsumo ? 'Caja' : 'Balance'}</div>
            ${hayConsumo ? `<p class="caja-sub">${mayus(queSeReparte)} ${hayReparto ? 'cuentan' : 'cuenta'} el día de la compra</p>` : ''}
            ${lineaIngresos}
            ${hayRecibidos && bb.ingresos_cent ? detalle('de huevos propios 🥚', bb.ingresos_propios_cent) + detalle('de huevos recibidos 🔵', bb.ingresos_recibidos_cent) : ''}
            ${lineaDinero('Gastos', bb.gastos_cent, '−', '', varPct(bb.gastos_cent, Ab?.gastos_cent, -1, euros))}
            ${bb.reparto_detalle.filter((c) => c.sin_consumir_cent).map((c) => detalle(`${esc(c.nombre.toLowerCase())} aún sin consumir`, c.sin_consumir_cent, `Comprado en el periodo y aún sin consumir al final (${finStock}): sacos sin abrir o a medias`)).join('')}
            ${bb.inmovilizado_detalle.filter((c) => c.sin_consumir_cent).map((c) => detalle(`${esc(c.nombre.toLowerCase())} aún sin amortizar`, c.sin_consumir_cent, `Comprado en el periodo y aún sin amortizar al final (${finStock})`)).join('')}
            ${resultado(balCaja, 'Ingresos − gastos', Ab?.balance_cent)}
          </div>
          ${hayConsumo ? `
          <div class="caja-balance">
            <div class="caja-tit">📦 Según consumo</div>
            <p class="caja-sub">${hayReparto ? 'Los sacos cuentan según se gastan' : ''}${hayReparto && hayInmov ? ' y el inmovilizado según se amortiza' : hayInmov ? 'El inmovilizado cuenta según se amortiza' : ''} (como el coste por docena)</p>
            ${lineaIngresos}
            ${lineaDinero('Gastos consumidos', bb.coste_cent, '−', '', varPct(bb.coste_cent, Ab?.coste_cent, -1, euros))}
            ${bb.reparto_detalle.filter((c) => c.consumido_cent).map((c) => detalle(esc(c.nombre.toLowerCase()), c.consumido_cent)).join('')}
            ${bb.inmovilizado_detalle.filter((c) => c.consumido_cent).map((c) => detalle(`amortización de ${esc(c.nombre.toLowerCase())}`, c.consumido_cent)).join('')}
            ${bb.coste_cent - bb.reparto_consumido_cent - bb.amortizacion_cent ? detalle('resto de gastos (por fecha de compra)', bb.coste_cent - bb.reparto_consumido_cent - bb.amortizacion_cent) : ''}
            ${resultado(balConsumo, `Ingresos − gastos, con ${queSeReparte} por lo consumido o amortizado en el periodo`, balConsumoAnt)}
          </div>` : ''}
        </div>`;

  // Almacén: valor de lo que queda sin consumir en las categorías que se reparten (sacos), al inicio y al final.
  const alm = [...bb.reparto_detalle, ...bb.inmovilizado_detalle].filter((c) => c.inicio_cent || c.compras_cent || c.consumido_cent || c.fin_cent);
  const almSacos = alm.filter((c) => !c.amortiza).map((c) => c.nombre.toLowerCase());
  const almInmov = alm.some((c) => c.amortiza);
  const htmlAlmacen = (() => {
    if (!hayConsumo || !alm.length) return '';
    const tot = (k) => alm.reduce((t, c) => t + c[k], 0);
    const fila = (nombre, c, cls = '') => `<tr class="${cls}"><td title="${nombre}">${nombre}</td><td>${eurosPlano(c.inicio_cent)}</td><td>${eurosPlano(c.compras_cent)}</td><td>${eurosPlano(c.consumido_cent)}</td><td><b>${eurosPlano(c.fin_cent)}</b></td></tr>`;
    const T = { inicio_cent: tot('inicio_cent'), compras_cent: tot('compras_cent'), consumido_cent: tot('consumido_cent'), fin_cent: tot('fin_cent') };
    const dif = T.fin_cent - T.inicio_cent;
    const finTxt = finStock === 'hoy' ? 'hoy' : `fin del ${diaMes(bal.stock_fin_fecha)}`;
    return `
        <div class="caja-balance almacen">
          <div class="caja-tit">🏪 Almacén</div>
          <p class="caja-sub">${almSacos.length ? `Lo que queda sin consumir de ${esc(almSacos.join(' y '))}, en euros: sacos sin abrir y la parte que queda de los abiertos` : ''}${almSacos.length && almInmov ? '. ' : ''}${almInmov ? 'Del inmovilizado, lo que queda por amortizar (su valor pendiente); en él, «consumido» es lo amortizado' : ''}</p>
          <div class="tabla-scroll"><table class="tabla-compacta tabla-almacen">
            <thead><tr><th>€</th><th title="Al final del ${esc(diaMes(bal.stock_ini_fecha))}">${thCorto('Al inicio', 'Inicio')}</th><th>${thCorto('+ Compras', '+ Compr.')}</th><th${almInmov ? ' title="Consumido o amortizado"' : ''}>${thCorto('− Consumido', '− Cons.')}</th><th title="${esc(finTxt)}">${thCorto('= Al final', '= Final')}</th></tr></thead>
            <tbody>${alm.map((c) => fila(esc(c.nombre), c)).join('')}</tbody>
            ${alm.length > 1 ? `<tfoot>${fila('Total', T)}</tfoot>` : ''}
          </table></div>
          <p class="pequeno suave">${dif > 0 ? `El almacén ha <b>subido ${euros(dif)}</b>: se ha comprado más de lo consumido${almInmov ? ' o amortizado' : ''}, y por eso la caja da ${euros(dif)} menos que el balance según consumo.`
            : dif < 0 ? `El almacén ha <b>bajado ${euros(-dif)}</b>: se ha consumido${almInmov ? ' o amortizado' : ''} lo comprado antes, y por eso la caja da ${euros(-dif)} más que el balance según consumo.`
            : 'El almacén vale lo mismo al principio que al final del periodo.'}</p>
        </div>`;
  })();

  el.innerHTML = `
    <section class="tarjeta bloque filtro-informes">${htmlFiltroFechas(f, '', `
        <a class="btn btn-peq" href="api/informes.php?tipo=exportar&${q}" download title="Movimientos del periodo en CSV, para abrirlos con una hoja de cálculo" aria-label="Movimientos en CSV">⬇️<span class="txt"> Movimientos CSV</span></a>
        <button type="button" class="btn btn-peq" data-accion="imprimir" data-titulo="${esc(`Informes · ${fmtFecha(f.desde)} – ${fmtFecha(f.hasta)}`)}" title="Imprime los informes del periodo o guárdalos como PDF" aria-label="Imprimir o PDF">🖨️<span class="txt"> Imprimir / PDF</span></button>`)}
    </section>

    <section class="tarjeta bloque">
      <div class="balance-cab"><h2>Balance</h2><div class="interruptores">
        ${hayRecibidosReal || soloProp ? `<label class="interruptor" title="Cuentas solo con los huevos de vuestras gallinas: sin los recibidos, lo que salió de ellos, su stock ni lo cobrado por venderlos">
          <input type="checkbox" role="switch" data-balance-propios ${soloProp ? 'checked' : ''}><span class="pista" aria-hidden="true"></span>Solo huevos propios</label>` : ''}
        ${hayInmovReal(bal) || hayInmovReal(A) || estado.balanceSinAmort ? `<label class="interruptor" title="Quita del balance el inmovilizado (comederos, gallinero, cierre…): su amortización en el balance según consumo y su compra en la caja">
          <input type="checkbox" role="switch" data-balance-sin-amort ${estado.balanceSinAmort ? 'checked' : ''}><span class="pista" aria-hidden="true"></span>Sin amortización</label>` : ''}</div></div>
      ${soloProp ? '<p class="pequeno suave">🥚 Solo huevos propios: sin los recibidos, lo que salió de ellos ni lo cobrado por venderlos. Los gastos son los mismos.</p>' : ''}
      ${balSinAmort ? `<p class="pequeno suave">🏗️ Sin el inmovilizado: fuera su amortización (${euros(amortQuitada)} en el periodo)${inmovQuitado ? ` y, en la caja, lo comprado (${euros(inmovQuitado)})` : ''}.</p>` : ''}
      <div class="balance-resumen">${hayConsumo
        ? `<span>💶 Caja <b class="${claseSigno(balCaja)}">${firmado(balCaja)}</b> ${varEur(balCaja, Ab?.balance_cent, 1)}</span><span>📦 Según consumo <b class="${claseSigno(balConsumo)}">${firmado(balConsumo)}</b> ${varEur(balConsumo, balConsumoAnt, 1)}</span>`
        : `<span>💶 Balance <b class="${claseSigno(balCaja)}">${firmado(balCaja)}</b> ${varEur(balCaja, Ab?.balance_cent, 1)}</span>`}</div>
      ${A || B ? `<p class="pequeno suave comparado">${A ? `▲▼ Totales comparados con <b>${esc(antTxt)}</b>${ant.tramo ? ' (el mismo tramo, porque el periodo está en curso)' : ''}; pasa el dedo o el ratón por encima para ver la cifra de entonces.` : ''}
        ${B ? ` Los costes por docena y las medias, con <b>${esc(bTxt)}</b>${ant.tramo ? ' completo' : ''}.` : ''}</p>` : ''}
      <div class="balance">
        ${lineaHuevos(`Stock al inicio <small class="suave">(fin del ${diaMes(bb.stock_ini_fecha)})</small>`, bb.stock_ini, '', 'stock-ini', porOrigen(bb.stock_ini_origen))}
        <div class="grupo">Entradas de huevos</div>
        ${lineaHuevos('↑ Puestos', bb.puestos, 'c-puesta', '', null, varPct(bb.puestos, Ab?.puestos, 1))}
        ${soloProp ? '' : `${lineaHuevos('→ Recibidos', bb.recibidos, 'c-entrada', '', null, varPct(bb.recibidos, Ab?.recibidos))}
        ${lineaHuevos('Total entradas', bb.puestos + bb.recibidos, '', 'subtotal')}`}
        <div class="grupo">Salidas de huevos</div>
        ${lineaHuevos('Vendidos', bb.vendidos, 'c-venta', '', porOrigen(sb.vendidos), varPct(bb.vendidos, Ab?.vendidos, 1))}
        ${lineaHuevos('Regalados', bb.regalados, '', '', porOrigen(sb.regalados), varPct(bb.regalados, Ab?.regalados))}
        ${bb.regalados_valor_cent ? `<div class="linea pequeno detalle"><span title="Cada regalo al precio de su comprador o, si no tiene, al precio medio de venta del periodo">· valorados a precio de venta</span>${conVar(`<span class="suave">≈ ${euros(bb.regalados_valor_cent)}</span>`, varPct(bb.regalados_valor_cent, Ab?.regalados_valor_cent, 0, euros))}</div>` : ''}
        ${lineaHuevos('Autoconsumo', bb.autoconsumo, '', '', porOrigen(sb.autoconsumo), varPct(bb.autoconsumo, Ab?.autoconsumo))}
        ${bb.descartados || Ab?.descartados ? lineaHuevos('Descartados 🗑️', bb.descartados, 'c-descarte', '', porOrigen(sb.descartados), varPct(bb.descartados, Ab?.descartados, -1)) : ''}
        ${lineaHuevos('Total salidas', bb.vendidos + bb.regalados + bb.autoconsumo + bb.descartados, '', 'subtotal', porOrigen(sumaPor(sb.vendidos, sb.regalados, sb.autoconsumo, sb.descartados)))}
        ${lineaHuevos(`Stock al final <small class="suave">(${finStock === 'hoy' ? 'hoy' : `fin del ${diaMes(bb.stock_fin_fecha)}`})</small>`, bb.stock_fin, '', 'stock-fin', porOrigen(bb.stock_fin_origen))}
        ${hayRecibidos ? '<p class="pequeno suave">🥚 propios · 🔵 recibidos</p>' : ''}
        ${htmlDinero}
        ${htmlAlmacen}
      </div>
    </section>

    ${acum}

    ${htmlConversion(bal.conversion, B?.conversion, varCard)}

    <section class="tarjeta bloque coste-docena ${estado.costeExplica ? 'ver-explica' : ''}">
      <div class="balance-cab"><h2>Coste huevos propios por docena</h2>
        ${hayAmort || estado.costeSinAmort ? `<label class="interruptor" title="Quita del coste la amortización del inmovilizado (comederos, gallinero, cierre…)">
          <input type="checkbox" role="switch" data-coste-sin-amort ${estado.costeSinAmort ? 'checked' : ''}><span class="pista" aria-hidden="true"></span>Sin amortización</label>` : ''}</div>
      ${sinAmort ? `<p class="pequeno suave">🏗️ Sin la amortización del inmovilizado (${euros(bal.amortizacion_cent)} en el periodo). Con ella, los costes de producción serían ${bal.coste_docena_cent === null ? '—' : euros(bal.coste_docena_cent)} por docena.</p>` : ''}
      ${cb.coste_docena_cent === null && !consumidos ? '<p class="vacio">No hay puestas ni huevos consumidos en este periodo.</p>' : `
      <div class="cifras tres">
        <div class="tarjeta cifra"><div class="etq">Costes producción</div>
          <div class="val negativo">${cb.coste_docena_cent === null ? '—' : euros(cb.coste_docena_cent)}</div>
          <div class="det explica-det">${euros(cb.coste_cent)} ÷ ${dz} puestas · venta mínima sin pérdidas</div>
          ${varCard(cb.coste_docena_cent, Bc?.coste_docena_cent)}
          ${!sinAmort && bal.amortizacion_cent && bal.puestos ? `<div class="det min-docenas">🏗️ De ello, amortización: <b>${euros(Math.round(bal.amortizacion_cent * 12 / bal.puestos))}</b> <span class="suave">(${euros(bal.amortizacion_cent)} en el periodo)</span></div>` : ''}</div>
        <div class="tarjeta cifra"><div class="etq">${cb.coste_neto_docena_cent === null || cb.coste_neto_docena_cent > 0 ? 'Pérdida por docena' : 'Beneficio por docena'}</div>
          <div class="val ${cb.coste_neto_docena_cent > 0 ? 'negativo' : 'positivo'}">${cb.coste_neto_docena_cent === null ? '—' : euros(Math.abs(cb.coste_neto_docena_cent))}</div>
          <div class="det explica-det">(${euros(cb.coste_cent)} − ${euros(bal.ingresos_propios_cent)}) ÷ ${dz} · media sobre todas las puestas</div>
          ${varCard(cb.coste_neto_docena_cent, Bc?.coste_neto_docena_cent, perdidaTxt)}
          <div class="det min-docenas">${minDoc === null ? 'Sin ventas en el periodo: no hay precio medio para calcular cuánto vender.'
            : `${cb.coste_neto_docena_cent !== null && cb.coste_neto_docena_cent <= 0
              ? `✅ Costes cubiertos: bastaba con <b>${dec1(minDoc)} doc.</b> al precio medio (${euros(pm)}).`
              : `Para no perder: <b>${dec1(minDoc)} doc.</b> al precio medio (${euros(pm)}).${minDoc > bal.puestos / 12 ? ` ⚠️ ${minDoc > bal.puestos / 6 ? 'Es más del doble de' : 'Son más que'} las puestas (${dz}).` : ''}`}<br>Vendidas: ${dec(vendDoc)} doc.`}</div></div>
        <div class="tarjeta cifra"><div class="etq">Costes autoconsumo</div>
          <div class="val ${costeConsumido > 0 ? 'negativo' : 'positivo'}">${costeConsumido === null ? '—' : costeConsumido > 0 ? euros(costeConsumido) : 'Gratis'}</div>
          <div class="det ${consumidos ? 'explica-det' : ''}">${consumidos ? `(${euros(cb.coste_cent)} − ${euros(bal.ingresos_propios_cent)}) ÷ ${dzConsumidos} propias consumidas, regaladas o en stock${costeConsumido <= 0 ? ' · lo vendido cubre los gastos' : ''}` : 'No hay autoconsumo, regalos ni stock de huevos propios en este periodo'}</div>
          ${B && costeAutoB !== null ? varCard(costeConsumido === null ? null : Math.max(0, costeConsumido), Math.max(0, costeAutoB), autoTxt) : ''}
          ${costeSoloAuto !== null || costeConRec !== null ? `<div class="det min-docenas">${costeSoloAuto !== null ? `Solo autoconsumo: ${eurGratis(costeSoloAuto)} <span class="suave explica-det">(÷ ${dz1(so.autoconsumo.propios)} propias)</span>` : ''}${costeSoloAuto !== null && costeConRec !== null ? '<br>' : ''}${costeConRec !== null ? `Con los recibidos: ${eurGratis(costeConRec)} <span class="suave explica-det">((${euros(cb.coste_cent)} − ${euros(bal.ingresos_cent)}) ÷ ${dz1(nConRec)})</span>` : ''}</div>` : ''}</div>
      </div>
      <button type="button" class="btn btn-peq btn-explica" data-accion="coste-explica" aria-expanded="${estado.costeExplica}">${estado.costeExplica ? 'Ocultar explicaciones' : 'ℹ️ Ver explicaciones'}</button>
      <ul class="explica pequeno">
        ${bal.reparto_compras_cent || bal.reparto_consumido_cent ? `<li>📦 <b>${bal.reparto_categorias.map(esc).join(' y ')}:</b> aquí cuenta lo <b>consumido</b> en el periodo (${euros(bal.reparto_consumido_cent)}), repartido según lo que dura cada saco, y no lo comprado (${euros(bal.reparto_compras_cent)}). El resto de gastos cuentan el día de la compra. Por eso los gastos de estos cálculos son ${euros(cb.coste_cent)} y los del balance ${euros(bal.gastos_cent)}. El detalle está en <a href="#almacen">Almacén</a>.</li>` : ''}
        ${bal.amortizacion_cent || bal.inmovilizado_compras_cent ? `<li>🏗️ <b>Inmovilizado</b> (comederos, gallinero, cierre…): aquí cuenta su <b>amortización</b> en el periodo (${euros(bal.amortizacion_cent)}), su precio repartido por igual entre los días de su vida útil, y no lo comprado (${euros(bal.inmovilizado_compras_cent)}).${sinAmort ? ' Ahora está quitada con el interruptor «Sin amortización».' : ' Con el interruptor «Sin amortización» se ve el coste sin ella.'}</li>` : ''}
        <li><b>Costes producción:</b> gastos ÷ docenas <b>puestas</b> por vuestras gallinas en el periodo, se hayan vendido, comido o regalado. Es el <b>precio mínimo</b> al que habría que vender cada docena para no tener pérdidas (si se vendieran todas). No entran los huevos recibidos.</li>
        <li><b>Pérdida por docena</b> (o <b>beneficio</b>, si sale en verde): (gastos − ingresos) ÷ las mismas docenas <b>puestas</b>. Es lo que se pierde (o gana) <b>de media</b> por cada docena puesta, una vez cobrado lo vendido. Ojo: es una media sobre todas las puestas, también las vendidas, que ya se pagaron solas; por eso sale más baja que los costes de autoconsumo. Debajo, cuántas docenas habría que vender al <b>precio medio</b> cobrado en el periodo (ingresos de ventas ÷ docenas vendidas) para cubrir los gastos, comparado con las docenas propias vendidas (si los ingresos ya cubren los gastos, cuántas habrían bastado). Si salen más de las puestas, a ese precio no se pueden cubrir los gastos.${bal.ingresos_recibidos_cent ? ` Solo se restan los ingresos de los huevos <b>propios</b> vendidos (${euros(bal.ingresos_propios_cent)}); los ${euros(bal.ingresos_recibidos_cent)} de vender huevos recibidos no cuentan aquí.` : ''}</li>
        <li><b>Costes autoconsumo:</b> (gastos − ingresos de los huevos <b>propios</b> vendidos) ÷ docenas <b>propias</b> de <b>autoconsumo + regaladas + en stock ${finStock}</b>. Los huevos recibidos no entran: no os costaron nada. Debajo, el mismo cálculo <b>solo con el autoconsumo</b> (sin regalos ni stock) y, si hay recibidos, <b>contándolos</b>: todos los ingresos ÷ todo el autoconsumo, regalos y stock, propios y recibidos. El stock cuenta porque, aunque no se haya consumido, está a disposición de la familia. Es lo que os sale cada docena que os quedáis o dais, después de cobrar las vendidas. No entran los vendidos.</li>
      </ul>`}
    </section>
${htmlSuper(bal)}

    <section class="tarjeta bloque">
      <h2>🍳 Autoconsumo</h2>
      ${comp.autoconsumo.veces ? htmlAutoconsumoInforme(comp.autoconsumo) : ''}${comp.autoconsumo.veces ? `
      <p class="pequeno suave">${huevosTxt(comp.autoconsumo.huevos)} para casa en el periodo${costeConsumido === null ? '' : costeConsumido > 0 ? ` · cada docena propia os sale a ${euros(costeConsumido)} (costes autoconsumo)` : ' · lo vendido cubre los gastos'}.</p>` : '<p class="vacio">Sin autoconsumo en este periodo.</p>'}
    </section>

    <section class="tarjeta bloque">
      <h2>Gastos por categoría</h2>
      ${gas.categorias.length ? `<div class="tabla-scroll"><table>
        <thead><tr><th>Categoría</th><th>Nº</th><th>Importe</th></tr></thead>
        <tbody>${gas.categorias.map((c) => `<tr>
          <td>${esc(c.categoria)}<div class="barra gasto" style="width:${Math.round(c.total_cent / maxCat * 100)}%"></div></td>
          <td>${c.n}</td><td>${euros(c.total_cent)}</td></tr>`).join('')}
        </tbody>
        <tfoot><tr><td>Total</td><td></td><td class="negativo">${euros(gas.total_cent)}</td></tr></tfoot>
      </table></div>` : '<p class="vacio">Sin gastos en este periodo.</p>'}
    </section>`;
}

// ---------------------------------------------------------------- Informes → 🌾 Índice de conversión
// Referencias por docena (kg de pienso): líneas comerciales intensivas y gallinas camperas, autóctonas o caseras.
const CONVERSION_REF = { intensiva: [1.3, 1.6], casera: [1.8, 2.5] };
const kgTxt = (v, d = 2) => `${v.toLocaleString('es-ES', { maximumFractionDigits: d, minimumFractionDigits: d })} kg`;

/**
 * Tarjeta de Informes: kg de pienso por docena y gramos por gallina y día del periodo (informes.php tipo=balance →
 * conversion, de conversion_pienso()). varCard compara los kg por docena con el periodo anterior (menos es mejor).
 */
function htmlConversion(cv, ant, varCard) {
  if (!cv) return '';
  const titulo = '<h2>🌾 Índice de conversión del pienso</h2>';
  const sinKg = cv.sin_kg ? `<p class="pequeno aviso-linea">⚠️ ${cv.sin_kg === 1 ? 'Un saco de pienso del periodo no tiene' : `${cv.sin_kg} sacos de pienso del periodo no tienen`} el peso apuntado: sus días no cuentan. Apúntalo en <a href="#gastos">Gastos</a>.</p>` : '';
  if (!cv.dias) {
    return `<section class="tarjeta bloque conversion">${titulo}${sinKg || '<p class="pequeno suave">Para calcularlo, apunta los kg de cada saco de pienso en <a href="#gastos">Gastos</a>.</p>'}</section>`;
  }
  const [i0, i1] = CONVERSION_REF.intensiva, [c0, c1] = CONVERSION_REF.casera;
  const v = cv.kg_docena;
  const juicio = v === null ? '' : v <= i1 ? '🟢 Como una línea comercial intensiva.' : v < c0 ? '🟢 Mejor que lo habitual en un gallinero casero.'
    : v <= c1 ? '🟡 Normal en un gallinero casero.' : '🔴 Más alto de lo habitual: revisa si se desperdicia pienso, si comen otros animales o si hay gallinas que no ponen.';
  const parcial = cv.dias < cv.dias_periodo ? ` <span class="suave">(${cv.dias} de ${cv.dias_periodo} días: solo los cubiertos por sacos con peso)</span>` : '';
  return `<section class="tarjeta bloque conversion">
      ${titulo}
      <div class="cifras">
        <div class="tarjeta cifra destacada"><div class="etq">Por docena</div>
          <div class="val">${v === null ? '—' : kgTxt(v)}</div>
          <div class="det">${kgTxt(cv.kg, 1)} ÷ ${dec(cv.huevos / 12)} doc. recogidas</div>
          ${v === null ? '' : varCard(v, ant?.kg_docena ?? null, (x) => kgTxt(x))}</div>
        <div class="tarjeta cifra"><div class="etq">Por gallina y día</div>
          <div class="val">${cv.g_gallina_dia === null ? '—' : `${Math.round(cv.g_gallina_dia)} g`}</div>
          <div class="det">${cv.gallina_dias ? `${kgTxt(cv.kg, 1)} ÷ ${fmtNum(cv.gallina_dias)} gallina-días` : 'Sin gallinas en el censo'}</div></div>
      </div>
      ${juicio ? `<p class="pequeno"><b>${juicio}</b></p>` : ''}
      ${sinKg}
      <ul class="explica-fija pequeno suave">
        <li><b>Por docena de huevos:</b> los kilos de pienso consumidos ÷ las docenas recogidas. En líneas comerciales intensivas suele situarse entre ${dec(i0)} y ${dec(i1)} kg por docena; en gallinas camperas, razas autóctonas o lotes caseros de autoconsumo sube habitualmente a ${dec(c0)}-${dec(c1)} kg por docena.</li>
        <li><b>Por gallina y día:</b> los gramos de pienso ÷ los días de cada gallina del censo. Una gallina ponedora suele comer de 110 a 130 g de pienso al día; con restos de cocina o pasto, menos.</li>
        <li>El peso de cada saco se reparte por igual entre los días que dura, como su precio (ver <a href="#almacen">Almacén</a>). Cuenta la categoría Pienso${parcial}.</li>
      </ul>
    </section>`;
}

// ---------------------------------------------------------------- Ajustes
// Ajustes: una tarjeta con secciones; cada una abre su ventana (estado.ajustesVentana). La ventana es un <dialog>
// dentro de la vista, así que comparte los manejadores de #vista (data-accion, data-form…) y, al refrescar tras
// guardar algo, se vuelve a pintar abierta (refrescar() la abre y conserva su scroll).
const SECCIONES_AJUSTES = {
  perfil: { emoji: '👤', titulo: 'Perfil', desc: 'Avatar, contraseña, listas y sesión', html: ventanaPerfil },
  gallinero: { emoji: '🐔', titulo: 'Gallinero', desc: 'Categorías de gasto, sacos y ubicación', html: ventanaGallinero, admin: true },
  juego: { emoji: '🏆', titulo: 'Gamificación', desc: 'Apuestas, huevo de oro y Arcade', html: ventanaJuego, admin: true },
  ventas: { emoji: '💶', titulo: 'Ventas', desc: 'Precios por docena, supermercado, compradores y encargos', html: ventanaVentas, admin: true },
  admin: { emoji: '🛠️', titulo: 'Administración', desc: 'Usuarios: altas, contraseñas, roles y bajas', html: ventanaAdmin, admin: true },
  copias: { emoji: '🛡️', titulo: 'Copias de seguridad', desc: 'Descargar, copias automáticas y restaurar', html: ventanaCopias, admin: true },
  docs: { emoji: '📚', titulo: 'Documentación', desc: 'Documentos del proyecto en GitHub (método AIDD)', html: ventanaDocs, admin: true },
};

async function vistaAjustes(el) {
  const visibles = Object.entries(SECCIONES_AJUSTES).filter(([, x]) => !x.admin || estado.admin);
  const sec = visibles.find(([k]) => k === estado.ajustesVentana)?.[1] ?? null;
  if (!sec) estado.ajustesVentana = null;
  const cuerpo = sec ? await sec.html() : '';
  el.innerHTML = `
    <section class="tarjeta bloque">
      <h2>Configuración</h2>
      <ul class="lista secciones-ajustes">${visibles.map(([k, x]) => `
        <li class="fila pulsable" data-accion="ajustes-ventana" data-ventana="${k}" tabindex="0" role="button">
          <span class="sec-emoji" aria-hidden="true">${x.emoji}</span>
          <div class="princ"><strong>${x.titulo}</strong><span class="sub">${x.desc}</span></div>
          <span class="flecha" aria-hidden="true">›</span>
        </li>`).join('')}</ul>
      <div class="sesion-linea">
        <span class="pequeno suave">Sesión iniciada como <b>${esc(estado.emoji)} ${esc(estado.usuario)}</b>${!estado.real ? '' : estado.real.id === estado.id ? ' (modo usuario)' : ` (eres ${esc(estado.real.nombre)})`}</span>
        ${estado.real
          ? `<button type="button" class="chip" data-accion="volver">${estado.real.id === estado.id ? 'Volver a administrador' : `Volver a ${esc(estado.real.nombre)}`}</button>`
          : '<button type="button" class="chip chip-salir" data-accion="logout">Cerrar sesión</button>'}
      </div>
    </section>
    ${sec ? `<dialog class="ventana-ajustes" data-ventana-ajustes aria-label="${esc(sec.titulo)}">
      <div class="ventana-cab"><h2>${sec.emoji} ${esc(sec.titulo)}</h2>
        <button type="button" class="btn btn-icono" data-accion="ajustes-cerrar" aria-label="Cerrar">✕</button></div>
      <div class="ventana-cuerpo">${cuerpo}</div>
    </dialog>` : ''}`;
}

async function ventanaPerfil() {
  const otro = estado.real && estado.real.id !== estado.id;
  return `
    <section class="seccion-ventana">
      <h3>Tu avatar</h3>
      <div class="avatares">${estado.avatares.map((e) => `<button type="button" class="avatar ${e === estado.emoji ? 'activo' : ''}" data-accion="avatar" data-emoji="${esc(e)}" aria-label="Avatar ${esc(e)}" aria-pressed="${e === estado.emoji}">${esc(e)}</button>`).join('')}</div>
      <p class="pequeno suave">Sale en el ranking y junto a lo que apuntas.</p>
    </section>
    ${otro ? '' : `<section class="seccion-ventana">
      <h3>Cambiar contraseña</h3>
      <p class="pequeno suave">Cambia solo la contraseña de tu usuario (${esc(estado.usuario)}).</p>
      <form class="rejilla" data-form="password" autocomplete="on">
        <input type="text" name="usuario" autocomplete="username" value="${esc(estado.usuario)}" hidden>
        <label>Contraseña actual <input type="password" name="actual" autocomplete="current-password" required></label>
        <label>Nueva contraseña <input type="password" name="nueva" autocomplete="new-password" minlength="8" required></label>
        <label>Repite la nueva <input type="password" name="nueva2" autocomplete="new-password" minlength="8" required></label>
        <button class="btn btn-primario" type="submit">Cambiar contraseña</button>
      </form>
    </section>`}
    <section class="seccion-ventana">
      <h3>Listas</h3>
      <form class="filtro" data-form="listas">
        <label>Elementos por página <input type="number" name="por_pagina" min="5" max="500" required value="${porPagina()}"></label>
        <button class="btn btn-primario" type="submit">Guardar</button>
      </form>
      <p class="pequeno suave">Cuántas ventas, gastos, recogidas o recibidos ves antes del botón «Ver más». Es tuyo: cada persona elige el suyo.</p>
    </section>

    <section class="seccion-ventana">
      <h3>Sesión</h3>
      <div class="cabecera-bloque"><span>Has entrado como <b>${esc(estado.emoji)} ${esc(estado.usuario)}</b>${!estado.real ? '' : estado.real.id === estado.id ? ' <span class="suave pequeno">(modo usuario)</span>' : ` <span class="suave pequeno">(eres ${esc(estado.real.nombre)})</span>`}</span>
        ${estado.real
          ? `<button class="btn btn-primario" data-accion="volver">${estado.real.id === estado.id ? 'Volver a administrador' : `Volver a ${esc(estado.real.emoji)} ${esc(estado.real.nombre)}`}</button>`
          : '<button class="btn btn-peligro" data-accion="logout">Cerrar sesión</button>'}</div>
    </section>`;
}

async function ventanaAdmin() {
  const usuarios = await api('usuarios.php');
  estado.cache.usuarios = new Map(usuarios.map((u) => [u.id, u]));
  return `
    <section class="seccion-ventana">
      <div class="cabecera-bloque"><h3>Usuarios</h3><button class="btn btn-peq" data-accion="nuevo-usuario">+ Nuevo</button></div>
      <ul class="lista usuarios">${usuarios.map((u) => `
        <li class="fila pulsable${u.activo ? '' : ' inactivo'}" data-accion="editar-usuario" data-id="${u.id}" tabindex="0" role="button">
          <span class="sec-emoji" aria-hidden="true">${esc(u.emoji)}</span>
          <div class="princ"><strong>${esc(u.nombre)}${u.id === estado.id ? ' <span class="suave pequeno">(tú)</span>' : ''}</strong>
            <span class="sub">${u.admin ? 'Administrador' : 'Usuario'}${u.activo ? '' : ' · <b>desactivado</b>'} · ${u.recogidas} ${u.recogidas === 1 ? 'recogida' : 'recogidas'}</span></div>
          ${u.activo ? `<button type="button" class="btn btn-peq" data-accion="entrar-como" data-id="${u.id}">${u.id === estado.id ? 'Modo usuario' : 'Entrar como'}</button>` : ''}
        </li>`).join('')}</ul>
      <p class="pequeno suave">Pulsa un usuario para cambiar su nombre, avatar o rol, restablecerle la contraseña o darlo de baja. «Entrar como» usa la app como esa persona; «Modo usuario», como tú pero sin menús de administrador.</p>
    </section>`;
}

/** Ajustes → Documentación: enlaces a los documentos AIDD del repositorio público. */
function ventanaDocs() {
  return `
    <section class="seccion-ventana">
      <ul class="docs-enlaces">${DOCS_PROYECTO.map(([ruta, nombre, desc]) => `
        <li><a href="${DOCS_REPO}${ruta}" target="_blank" rel="noopener">${esc(nombre)}</a> <span class="pequeno suave">${esc(desc)}</span></li>`).join('')}</ul>
      <p class="pequeno suave">Documentación del código y de cómo se cambia, con el método AIDD. Se abre en GitHub (hace falta conexión).</p>
    </section>`;
}

/** Documentos AIDD del repositorio público (Ajustes → Documentación). */
const DOCS_REPO = 'https://github.com/mgestal/chickenrun/';   // + blob/main/<fichero> o tree/main/<carpeta>
const DOCS_PROYECTO = [
  ['blob/main/README.md', 'README', 'qué hace la app, instalación y uso'],
  ['blob/main/docs/product/product.brief.md', 'Brief', 'usuarios, problema, funciones y alcance'],
  ['blob/main/docs/product/glossary.md', 'Glosario', 'términos del gallinero, el dinero y el juego'],
  ['tree/main/docs/product/features', 'Features', 'reglas y escenarios de comportamiento (stock, coste, ventas y juego)'],
  ['blob/main/docs/programming/programming.blueprint.md', 'Blueprint', 'tecnología, arquitectura y requisitos'],
  ['blob/main/docs/process/process.playbook.md', 'Playbook', 'cómo se acuerda, desarrolla, verifica y entrega un cambio'],
  ['blob/main/AGENTS.md', 'AGENTS.md', 'instrucciones para agentes de IA'],
  ['blob/main/ROADMAP.md', 'Roadmap', 'objetivos previstos'],
  ['blob/main/FINDINGS.md', 'Hallazgos', 'problemas abiertos, riesgos y deuda'],
  ['blob/main/CHANGELOG.md', 'Changelog', 'cambios de cada versión'],
];

/** Alta o edición de un usuario (Ajustes → Administración). */
function dialogoUsuario(u = null) {
  const yo = u?.id === estado.id;
  const emoji = u?.emoji ?? estado.avatares[0] ?? '🐔';
  abrirDialogo({
    titulo: u ? `${u.emoji} ${u.nombre}` : 'Nuevo usuario',
    html: `
      <label>Nombre <input name="nombre" maxlength="40" required autocomplete="off" value="${esc(u?.nombre ?? '')}"></label>
      <fieldset class="avatares-campo"><legend>Avatar</legend><div class="avatares">${estado.avatares.map((e) => `
        <label class="avatar ${e === emoji ? 'activo' : ''}"><input type="radio" name="emoji" value="${esc(e)}" ${e === emoji ? 'checked' : ''}>${esc(e)}</label>`).join('')}</div></fieldset>
      <label>${u ? 'Nueva contraseña' : 'Contraseña inicial'} <input type="text" name="password" minlength="8" autocomplete="off" ${u ? 'placeholder="Déjala vacía para no cambiarla"' : 'required'}></label>
      <p class="pequeno suave">${u ? 'Para cuando se le olvide: pon una nueva y díselo. ' : ''}Mínimo 8 caracteres. Luego cada uno la cambia en Perfil.</p>
      <label class="check"><input type="checkbox" name="admin" ${u?.admin ? 'checked' : ''}> Administrador (ventas, gastos, informes y configuración)</label>
      ${u && !yo ? `<label class="check"><input type="checkbox" name="activo" ${u.activo ? 'checked' : ''}> Activo (sale en el login y puede entrar)</label>` : ''}
      ${u && !yo ? `<p class="pequeno suave">${u.borrable ? 'No ha apuntado nada todavía, así que se puede borrar.' : 'Ya ha apuntado cosas: para darlo de baja, desmarca «Activo» (sus datos se conservan).'}</p>` : ''}`,
    alAbrir(form) {
      form.addEventListener('change', (ev) => {
        if (ev.target.name === 'emoji') $$('.avatar', form).forEach((l) => l.classList.toggle('activo', l.contains(ev.target)));
      });
      if (!u) form.nombre.focus();
    },
    async guardar(form) {
      const body = { nombre: form.nombre.value, emoji: form.emoji.value, admin: form.admin.checked };
      if (form.password.value) body.password = form.password.value;
      if (form.activo) body.activo = form.activo.checked;
      if (u) await api('usuarios.php', { method: 'PUT', body: { ...body, id: u.id } });
      else await api('usuarios.php', { method: 'POST', body });
      aviso(u ? 'Usuario actualizado' : `Usuario «${body.nombre}» creado`);
      if (yo) fijarSesion(await api('auth.php'));
      refrescar();
    },
    borrar: u && !yo && u.borrable ? async () => {
      await api(`usuarios.php?id=${u.id}`, { method: 'DELETE' });
      aviso('Usuario borrado');
      refrescar();
    } : null,
  });
}

async function ventanaCopias() {
  const [a, copias, tokens] = await Promise.all([cargarAjustes(true), api('copia.php?accion=lista'), api('copia.php?accion=tokens')]);
  const fechaCopia = (f) => new Date(f.replace(' ', 'T')).toLocaleString('es-ES', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
  const ultima = a.backup_ultima ? new Date(a.backup_ultima.replace(' ', 'T')).toLocaleString('es-ES') : 'nunca';
  return `
    <section class="seccion-ventana">
      <h3>Descargar una copia</h3>
      <p class="pequeno">Copia completa de todos los datos (recogidas, ventas, gastos, usuarios, juego…). Guárdala en el ordenador o en Drive.</p>
      <a class="btn btn-primario" href="api/copia.php" download>⬇️ Descargar copia</a>
      <p class="pequeno suave">Última copia descargada: ${esc(ultima)}.</p>
    </section>

    <section class="seccion-ventana">
      <h3>Copias automáticas en el servidor</h3>
      ${copias.length ? `<ul class="lista copias">${copias.map((c) => `
        <li class="fila">
          <div class="princ"><strong>${c.tipo === 'diaria' ? '📅' : '↩️'} ${esc(fechaCopia(c.fecha))}</strong>
            <span class="sub">${c.tipo === 'diaria' ? 'Copia diaria' : 'Lo que había antes de restaurar'} · ${Math.max(1, Math.round(c.bytes / 1024))} KB</span></div>
          <div class="botones-fila">
            <a class="btn btn-peq" href="api/copia.php?nombre=${encodeURIComponent(c.nombre)}" download aria-label="Descargar">⬇️</a>
            <button type="button" class="btn btn-peq btn-peligro" data-accion="restaurar-copia" data-nombre="${esc(c.nombre)}" data-desc="${esc(fechaCopia(c.fecha))}">Restaurar</button>
          </div>
        </li>`).join('')}</ul>` : '<p class="vacio">Todavía no hay ninguna.</p>'}
      <form class="filtro" data-form="copias">
        <label>Copias diarias que se guardan <input type="number" name="copias_diarias" min="1" max="60" required value="${esc(a.copias_diarias)}"></label>
        <button class="btn btn-primario" type="submit">Guardar</button>
      </form>
      <p class="pequeno suave">Cada día, la primera vez que alguien entra, se guarda una copia en el servidor y se borran las que pasen de ese número. Además se guarda lo que había antes de cada restauración (las 3 últimas), por si hay que deshacerla.</p>
    </section>

    ${htmlCopiaExterna(a, tokens, fechaCopia)}

    <section class="seccion-ventana">
      <h3>Restaurar desde un fichero</h3>
      <form class="filtro" data-form="restaurar">
        <label>Copia descargada (.db) <input type="file" name="bd" accept=".db,application/octet-stream,application/x-sqlite3,application/vnd.sqlite3" required></label>
        <button class="btn btn-peligro" type="submit">Restaurar</button>
      </form>
      <p class="pequeno suave">⚠️ Restaurar sustituye <b>todos</b> los datos por los de la copia. Antes se comprueba que el fichero es una copia válida de la app y se guarda lo que hay ahora.</p>
    </section>`;
}

// Días sin copia externa y horas sin envíos de la estación a partir de los cuales se avisa en Ajustes → Copias.
const COPIA_EXTERNA_AVISO_DIAS = 2;
const TIEMPO_AVISO_HORAS = 6;

/** Copia externa: tokens de servicio para que otro equipo descargue la BD cada noche (api/copia_remota.php). */
function htmlCopiaExterna(a, tokens, fechaCopia) {
  const nuevo = estado.tokenNuevo;
  estado.tokenNuevo = null;                      // el token solo se enseña una vez
  const ultima = a.copia_externa_ultima;
  const dias = ultima ? (Date.now() - new Date(ultima.replace(' ', 'T'))) / 86400000 : null;
  let estadoCopia = '';
  const deCopia = tokens.filter((t) => (t.ambito ?? 'copia') === 'copia'), deTiempo = tokens.filter((t) => t.ambito === 'tiempo');
  if (deCopia.length) {
    estadoCopia = !ultima ? '<p class="pequeno aviso-copia">⚠️ Todavía no se ha descargado ninguna copia externa.</p>'
      : dias > COPIA_EXTERNA_AVISO_DIAS ? `<p class="pequeno aviso-copia">⚠️ La última copia externa es de hace ${Math.floor(dias)} días (${esc(fechaCopia(ultima))}). Revisa el equipo que la descarga.</p>`
      : `<p class="pequeno suave">✅ Última copia externa: ${esc(fechaCopia(ultima))}.</p>`;
  }
  if (deTiempo.length) {
    const ut = a.tiempo_estacion_ultima;
    const horas = ut ? (Date.now() - new Date(ut.replace(' ', 'T'))) / 3600000 : null;
    estadoCopia += !ut ? '<p class="pequeno aviso-copia">⚠️ La estación meteorológica todavía no ha enviado datos.</p>'
      : horas > TIEMPO_AVISO_HORAS ? `<p class="pequeno aviso-copia">⚠️ La estación meteorológica no envía datos desde ${esc(fechaCopia(ut))}. Mientras, el tiempo sale de Open-Meteo.</p>`
      : `<p class="pequeno suave">📡 Último envío de la estación meteorológica: ${esc(fechaCopia(ut))}.</p>`;
  }
  return `
    <section class="seccion-ventana">
      <h3>Copia externa y estación meteorológica</h3>
      <p class="pequeno">Un equipo de fuera (p. ej., un ordenador en casa) puede descargar cada noche una copia con un token propio, sin usuario ni contraseña. Con otro token, la estación meteorológica del gallinero envía su tiempo cada hora. Cada token solo sirve para lo suyo.</p>
      ${nuevo ? `<div class="token-nuevo">
        <p class="pequeno"><b>Token «${esc(nuevo.nombre)}»</b>: cópialo ahora, no se volverá a mostrar.</p>
        <div class="fila-token"><input readonly value="${esc(nuevo.token)}" aria-label="Token">
          <button type="button" class="btn btn-peq" data-accion="copiar-token" data-token="${esc(nuevo.token)}">📋 Copiar</button></div>
      </div>` : ''}
      ${estadoCopia}
      ${tokens.length ? `<ul class="lista copias">${tokens.map((t) => `
        <li class="fila">
          <div class="princ"><strong>${t.ambito === 'tiempo' ? '📡' : '🔑'} ${esc(t.nombre)}</strong>
            <span class="sub">${t.ambito === 'tiempo' ? 'Estación meteorológica' : 'Copia externa'} · Creado ${esc(fechaCopia(t.creado))} · ${t.ultimo_uso ? `último uso ${esc(fechaCopia(t.ultimo_uso))}` : 'sin usar'}</span></div>
          <div class="botones-fila">
            <button type="button" class="btn btn-peq btn-peligro" data-accion="revocar-token" data-id="${t.id}" data-nombre="${esc(t.nombre)}">Revocar</button>
          </div>
        </li>`).join('')}</ul>` : ''}
      <form class="filtro" data-form="token">
        <label>Nombre del equipo <input name="nombre" maxlength="60" required placeholder="Raspberry" autocomplete="off"></label>
        <label>Para <select name="ambito"><option value="copia">⬇️ Descargar la copia</option><option value="tiempo">📡 Enviar el tiempo de la estación</option></select></label>
        <button class="btn btn-primario" type="submit">Crear token</button>
      </form>
    </section>`;
}

// Dónde consultar el precio de los camperos: FACUA apunta cada día el de la docena de Mercadona, con su historial.
const URL_PRECIO_CAMPEROS = 'https://super.facua.org/mercadona/huevos/huevos-de-gallinas-camperas-12-ud/?facua_product_id=15768';

async function ventanaVentas() {
  const [a] = await Promise.all([cargarAjustes(true), cargarCompradores()]);
  return `
    <section class="seccion-ventana">
      <h3>Precios por docena</h3>
      <form class="rejilla" data-form="precios">
        <div class="rejilla-2">
          <label>Mínimo (€) <input name="min" inputmode="decimal" required value="${eurosPlano(a.precio_min_cent)}"></label>
          <label>Máximo (€) <input name="max" inputmode="decimal" required value="${eurosPlano(a.precio_max_cent)}"></label>
        </div>
        <label>Paso (€) <input name="paso" inputmode="decimal" required value="${eurosPlano(a.precio_paso_cent)}"></label>
        <p class="pequeno suave">Opciones actuales: ${preciosPosibles().map(euros).join(' · ')}</p>
        <button class="btn btn-primario" type="submit">Guardar precios</button>
      </form>
    </section>

    <section class="seccion-ventana">
      <h3>🛒 Precio en el supermercado</h3>
      <form class="rejilla" data-form="super">
        <div class="rejilla-2">
          <label>Docena de camperos (€) <input name="campero" inputmode="decimal" required value="${eurosPlano(a.super.precios.at(-1).cent)}"></label>
          <label>Desde el <input type="date" name="desde" max="${hoy()}" required value="${hoy()}"></label>
        </div>
        <label>Talla M: % del precio de los camperos <input type="number" name="m_pct" min="10" max="150" required value="${esc(a.super.m_pct)}"></label>
        <p class="pequeno suave">Para comparar en Informes lo que cuesta el gallinero con comprar los huevos. Consulta el precio de hoy en
          <a href="${URL_PRECIO_CAMPEROS}" target="_blank" rel="noopener">FACUA: camperos de Mercadona</a>.</p>
        <p class="pequeno suave">Apuntado: ${a.super.precios.map((p) => `${euros(p.cent)} desde el ${fmtFecha(p.desde)}`).join(' · ')}. Revisado el ${fmtFecha(a.super.revisado)}. Un precio nuevo no cambia los días anteriores a su fecha, y sustituye a los que hubiera después.</p>
        <button class="btn btn-primario" type="submit">Guardar precio</button>
      </form>
    </section>

    <section class="seccion-ventana">
      <div class="cabecera-bloque"><h3>Compradores</h3><button class="btn btn-peq" data-accion="nuevo-comprador">+ Añadir</button></div>
      ${estado.compradores.length ? `<ul class="lista">${estado.compradores.map((c) => `
        <li class="fila pulsable" data-accion="editar-comprador" data-id="${c.id}" tabindex="0" role="button">
          <div class="princ"><strong>${esc(c.nombre)}</strong><span class="sub">${c.ventas} ${c.ventas === 1 ? 'venta' : 'ventas'}${c.autoconsumo || c.ultima_gratis ? '' : c.ventas ? ' · precio de la última' : ' · precio por defecto'}</span></div>
          <div class="der">${c.autoconsumo ? '<span class="estado auto">Autoconsumo</span>' : c.ultima_gratis ? '<span class="estado gratis">Gratis</span>' : `<span class="importe">${euros(c.ultimo_precio_cent ?? c.precio_docena_cent)}/doc.</span>`}</div>
        </li>`).join('')}</ul>` : '<p class="vacio">Sin compradores todavía.</p>'}
      <p class="pequeno suave">A la derecha, el precio por docena de su última venta (o «Gratis» si se le regalaron). Solo se pueden borrar compradores sin ventas ni encargos.</p>
    </section>

    <section class="seccion-ventana">
      <h3>Encargos</h3>
      <form class="filtro" data-form="encargos">
        <label>Entregados que se ven en Ventas <input type="number" name="encargos_entregados" min="0" max="100" required value="${esc(a.encargos_entregados)}"></label>
        <button class="btn btn-primario" type="submit">Guardar</button>
      </form>
      <p class="pequeno suave">Los últimos encargos ya entregados que aparecen en «Entregados recientemente». 0 = no mostrarlos.</p>
    </section>`;
}

async function ventanaGallinero() {
  const [a, , sacos] = await Promise.all([cargarAjustes(true), cargarCategorias(), api('sacos.php')]);
  return `
    <section class="seccion-ventana">
      <h3>Categorías de gasto</h3>
      <ul class="lista">${estado.categorias.map((c) => `
        <li class="fila">
          <div class="princ"><strong>${esc(c.nombre)}</strong><span class="sub">${c.usos} ${c.usos === 1 ? 'gasto' : 'gastos'}${c.sacos ? ' · se reparte como sacos' : ''}${c.amortiza ? ` · se amortiza (${fmtAnios(c.vida_anios)} por defecto)` : ''}</span></div>
          <button class="btn btn-peq btn-peligro" data-accion="borrar-categoria" data-id="${c.id}" ${c.usos ? 'disabled title="En uso"' : ''}>Borrar</button>
        </li>`).join('')}</ul>
      <form class="filtro" data-form="categoria" style="margin-top:.6rem">
        <label>Nueva categoría <input name="nombre" maxlength="60" required autocomplete="off"></label>
        <button class="btn" type="submit">Añadir</button>
      </form>
    </section>

    ${estado.categorias.some((c) => c.amortiza) ? `<section class="seccion-ventana">
      <h3>🏗️ Inmovilizado: vida útil por defecto</h3>
      ${estado.categorias.filter((c) => c.amortiza).map((c) => `
      <form class="filtro" data-form="vida" data-id="${c.id}">
        <label>${esc(c.nombre)}: años <input type="number" name="vida" min="0.5" max="50" step="0.5" required value="${c.vida_anios}"></label>
        <button class="btn btn-primario" type="submit">Guardar</button>
      </form>`).join('')}
      <p class="pequeno suave">Es lo que se propone al apuntar un gasto de inmovilizado (comederos, gallinero, cierre…). Cada gasto lleva sus propios años, que se cambian en el gasto.</p>
    </section>` : ''}

    ${sacos.lineas.length ? `<section class="seccion-ventana">
      <h3>📦 Sacos: duración prevista</h3>
      ${sacos.lineas.map((L) => `
      <form class="filtro" data-form="sacos" data-id="${L.categoria_id}">
        <label>${emojiSaco(L.categoria)} ${esc(L.categoria)}: días que dura uno <input type="number" name="dias" min="1" max="365" required value="${L.saco_dias}"></label>
        <button class="btn btn-primario" type="submit">Guardar</button>
      </form>
      <p class="pequeno suave">${L.media ? `Ya no se usa: hay ${L.media.sacos} ${L.media.sacos === 1 ? 'terminado' : 'terminados'} y la previsión sale de su ritmo real (unos ${fmtDias(Math.round(L.media.dias))} cada uno).` : 'Se usa mientras no haya ninguno terminado; después, la previsión sale del ritmo real.'}</p>`).join('')}
    </section>` : ''}

    <section class="seccion-ventana">
      <h3>Ubicación del gallinero</h3>
      <form class="rejilla" data-form="ubicacion">
        <label>Latitud <input name="lat" inputmode="decimal" value="${esc(a.lat)}" placeholder="40,4168"></label>
        <label>Longitud <input name="lon" inputmode="decimal" value="${esc(a.lon)}" placeholder="-3,7038"></label>
        <p class="pequeno suave">Para mostrar la temperatura y las horas de luz de cada día en el calendario (datos de Open-Meteo). Deja las dos vacías para no mostrarlo.</p>
        <div class="botonera"><button type="button" class="btn" data-accion="usar-ubicacion">📍 Usar mi ubicación</button>
          <button class="btn btn-primario" type="submit">Guardar</button></div>
      </form>
    </section>`;
}

async function ventanaJuego() {
  const a = await cargarAjustes(true);
  return `
    <section class="seccion-ventana">
      <h3>🔮 Apuestas: ¿cuántos huevos habrá?</h3>
      <form class="rejilla" data-form="apuestas">
        <div class="rejilla-3">
          <label>Abren (día antes) <input type="time" name="apertura" required value="${esc(a.adivina_apertura)}"></label>
          <label>Cierran <input type="time" name="cierre" required value="${esc(a.adivina_cierre)}"></label>
          <label>Ganadores <input type="time" name="resultado" required value="${esc(a.adivina_resultado)}"></label>
        </div>
        <p class="pequeno suave">Por los huevos de cada día se apuesta desde la hora de apertura del día anterior hasta la de cierre de ese día. Los ganadores se anuncian a su hora (cuando ya no se recogen más huevos), que no puede ser antes del cierre.</p>
        <div class="rejilla-3">
          <label>Puntos exacto <input type="number" name="exacto" min="0" max="100" required value="${esc(a.adivina_exacto)}"></label>
          <label>Fallar por 1 <input type="number" name="a_uno" min="0" max="100" required value="${esc(a.adivina_a_uno)}"></label>
          <label>Fallar por 2 <input type="number" name="a_dos" min="0" max="100" required value="${esc(a.adivina_a_dos)}"></label>
        </div>
        <p class="pequeno suave">0 = no puntúa. Los puntos se calculan con las reglas de ahora, así que un cambio también recalcula los puntos de días pasados.</p>
        <button class="btn btn-primario" type="submit">Guardar</button>
      </form>
    </section>

    <section class="seccion-ventana">
      <h3><span class="oro-ico">🥚</span> Huevo de oro</h3>
      <form class="filtro" data-form="oro">
        <label>Sale 1 de cada… <input type="number" name="oro_prob" min="0" max="1000" required value="${esc(a.oro_prob)}"></label>
        <button class="btn btn-primario" type="submit">Guardar</button>
      </form>
      <p class="pequeno suave">Al apuntar la primera recogida del día, cada persona tiene esa probabilidad de que sea de oro. 0 = sin huevos de oro.</p>
    </section>

    <section class="seccion-ventana">
      <h3>🕹️ Arcade</h3>
      <form class="rejilla" data-form="arcade">
        <label>Velocidad de los juegos: <output name="vel_txt">${esc(a.arcade_velocidad)} %</output>
          <input type="range" name="velocidad" min="50" max="200" step="10" value="${esc(a.arcade_velocidad)}" data-rango-pct="vel_txt"></label>
        <button class="btn btn-primario" type="submit">Guardar</button>
      </form>
      <p class="pequeno suave">100 % = normal. Acelera o frena todo el juego (Atrapa huevos y Carrera de la gallina); los récords no se reinician.</p>
    </section>

    <section class="seccion-ventana">
      <h3>🤖 Gallina-bot</h3>
      <form class="rejilla" data-form="bot">
        <label class="check"><input type="checkbox" name="activo" ${a.bot_activo === '1' ? 'checked' : ''}> También apuesta en «¿Cuántos huevos habrá?»</label>
        <label>Nombre <input name="nombre" maxlength="30" required value="${esc(a.bot_nombre)}" autocomplete="off"></label>
        <button class="btn btn-primario" type="submit">Guardar</button>
      </form>
      <p class="pequeno suave">Apuesta una vez al día con la puesta por gallina de las dos últimas semanas, las gallinas que hay y cómo cambia la luz (si está la ubicación).
        Su cifra solo se ve cuando se cierran las apuestas. Gana puntos como los demás, pero no entra en el ranking de huevos ni gana medallas.</p>
    </section>`;
}

/** Tras restaurar una copia: resumen y recarga completa (todos los datos han cambiado). */
function trasRestaurar(r) {
  alert(`✅ Datos restaurados: ${r.recogidas} recogidas y ${r.ventas} ventas${r.ultima ? `; la última recogida es del ${fmtFecha(r.ultima)}` : ''}.\n\nSi no era la copia buena, en Ajustes → Copias de seguridad tienes «Lo que había antes de restaurar» para deshacerlo.`);
  location.reload();
}

async function enviarAjustes(form) {
  const tipo = form.dataset.form;
  if (tipo === 'precios') {
    const min = parseEuros(form.min.value), max = parseEuros(form.max.value), paso = parseEuros(form.paso.value);
    if ([min, max, paso].includes(null)) throw new ErrorApi('Importes no válidos (ej.: 3,50)');
    estado.ajustes = await api('ajustes.php', { method: 'PUT', body: { precio_min_cent: min, precio_max_cent: max, precio_paso_cent: paso } });
    aviso('Precios guardados');
  } else if (tipo === 'super') {
    const cent = parseEuros(form.campero.value);
    if (!cent) throw new ErrorApi('Precio no válido (ej.: 3,35)');
    estado.ajustes = await api('ajustes.php', { method: 'PUT', body: { super_campero_cent: cent, super_desde: form.desde.value, super_m_pct: Number(form.m_pct.value) } });
    aviso('Precio de supermercado guardado');
  } else if (tipo === 'sacos') {
    await api('sacos.php', { method: 'PUT', body: { categoria_id: Number(form.dataset.id), saco_dias: Number(form.dias.value) } });
    aviso('Duración prevista guardada');
  } else if (tipo === 'vida') {
    await api('categorias.php', { method: 'PUT', body: { id: Number(form.dataset.id), vida_anios: Number(form.vida.value) } });
    aviso('Vida útil guardada');
  } else if (tipo === 'ubicacion') {
    const num = (x) => x.trim().replace(',', '.');
    estado.ajustes = await api('ajustes.php', { method: 'PUT', body: { lat: num(form.lat.value), lon: num(form.lon.value) } });
    estado.tiempo.clear();
    aviso('Ubicación guardada');
  } else if (tipo === 'adivina') {
    if (!form.reportValidity()) return;
    await api('juego.php?accion=adivina', { method: 'POST', body: { huevos: Number(form.huevos.value) } });
    aviso('🔮 ¡Apuesta guardada!');
  } else if (tipo === 'semana') {
    if (!form.reportValidity()) return;
    await api('juego.php?accion=semana', { method: 'POST', body: { huevos: Number(form.huevos.value) } });
    aviso('🗓️ ¡Apuesta de la semana guardada!');
  } else if (tipo === 'categoria') {
    await api('categorias.php', { method: 'POST', body: { nombre: form.nombre.value } });
    aviso('Categoría añadida');
  } else if (tipo === 'listas') {
    const res = await api('auth.php?accion=preferencias', { method: 'POST', body: { por_pagina: Number(form.por_pagina.value) } });
    estado.porPagina = res.por_pagina;
    estado.listas = {};
    aviso('Guardado');
  } else if (tipo === 'copias') {
    estado.ajustes = await api('ajustes.php', { method: 'PUT', body: { copias_diarias: Number(form.copias_diarias.value) } });
    aviso('Guardado');
  } else if (tipo === 'encargos') {
    estado.ajustes = await api('ajustes.php', { method: 'PUT', body: { encargos_entregados: Number(form.encargos_entregados.value) } });
    aviso('Guardado');
  } else if (tipo === 'apuestas') {
    estado.ajustes = await api('ajustes.php', { method: 'PUT', body: {
      adivina_apertura: form.apertura.value, adivina_cierre: form.cierre.value, adivina_resultado: form.resultado.value,
      adivina_exacto: Number(form.exacto.value), adivina_a_uno: Number(form.a_uno.value), adivina_a_dos: Number(form.a_dos.value),
    } });
    aviso('Reglas de las apuestas guardadas');
  } else if (tipo === 'bot') {
    estado.ajustes = await api('ajustes.php', { method: 'PUT', body: { bot_activo: form.activo.checked ? 1 : 0, bot_nombre: form.nombre.value } });
    aviso(`🤖 ${estado.ajustes.bot_nombre} guardado`);
  } else if (tipo === 'arcade') {
    estado.ajustes = await api('ajustes.php', { method: 'PUT', body: { arcade_velocidad: Number(form.velocidad.value) } });
    aviso(`🕹️ Velocidad: ${estado.ajustes.arcade_velocidad} %`);
  } else if (tipo === 'oro') {
    estado.ajustes = await api('ajustes.php', { method: 'PUT', body: { oro_prob: Number(form.oro_prob.value) } });
    aviso('Huevo de oro guardado');
  } else if (tipo === 'token') {
    estado.tokenNuevo = await api('copia.php?accion=tokens', { method: 'POST', body: { nombre: form.nombre.value, ambito: form.ambito.value } });
  } else if (tipo === 'restaurar') {
    const f = form.bd.files[0];
    if (!f) throw new ErrorApi('Elige un fichero .db');
    if (!confirm(`¿Sustituir TODOS los datos de la app por los de «${f.name}»?\n\nLo que hay ahora se guardará antes como copia en el servidor.`)) return;
    const fd = new FormData();
    fd.append('bd', f);
    return trasRestaurar(await api('copia.php?accion=subir', { method: 'POST', body: fd }));
  } else if (tipo === 'password') {
    if (form.nueva.value !== form.nueva2.value) throw new ErrorApi('Las contraseñas nuevas no coinciden');
    await api('auth.php?accion=password', { method: 'POST', body: { actual: form.actual.value, nueva: form.nueva.value } });
    form.reset();
    aviso('Contraseña cambiada');
    return;
  }
  refrescar();
}


// ======================================================================
// Gráficas (SVG propio, una serie por gráfica, tooltip al pasar/tocar)
// ======================================================================
const GRAF = new Map();
let grafSeq = 0;

function escalaNice(max, n = 4, pasoMin = 1) {
  if (!(max > 0)) return { paso: pasoMin, tope: pasoMin * n };
  const bruto = max / n;
  const mag = 10 ** Math.floor(Math.log10(bruto));
  const f = bruto / mag;
  const paso = Math.max(pasoMin, (f <= 1 ? 1 : f <= 2 ? 2 : f <= 5 ? 5 : 10) * mag);
  return { paso, tope: Math.ceil(max / paso - 1e-9) * paso };
}

const diasEntre = (a, b) => Math.round((deIso(b) - deIso(a)) / 864e5);

function claveGrupo(f, gran) {
  if (gran === 'dia') return f;
  if (gran === 'semana') return lunesDe(f);
  return f.slice(0, 7) + '-01';
}
const siguienteGrupo = (k, gran) => (gran === 'dia' ? sumarDias(k, 1) : gran === 'semana' ? sumarDias(k, 7) : sumarMeses(k, 1));

function etiquetasGrupo(k, gran, variosMeses, variosAnios) {
  const d = deIso(k);
  if (gran === 'dia') return { corto: variosMeses ? `${d.getDate()}/${d.getMonth() + 1}` : String(d.getDate()), largo: fmtFechaCorta(k) };
  if (gran === 'semana') return { corto: `${d.getDate()}/${d.getMonth() + 1}`, largo: `Semana del ${fmtFecha(k)}` };
  const mes = d.toLocaleDateString('es-ES', { month: 'short' }).replace('.', '');
  const largo = d.toLocaleDateString('es-ES', { month: 'long', year: 'numeric' });
  return { corto: variosAnios ? `${mes} ${String(d.getFullYear()).slice(2)}` : mes, largo: largo.charAt(0).toUpperCase() + largo.slice(1) };
}

/** Agrupa registros {fecha,...} en cubetas continuas entre desde y hasta. acumular(cubeta, registro). */
function serieTemporal(desde, hasta, gran, registros, acumular) {
  const cubetas = new Map();
  for (let k = claveGrupo(desde, gran); k <= hasta; k = siguienteGrupo(k, gran)) cubetas.set(k, { valor: 0, n: 0 });
  for (const r of registros) {
    const c = cubetas.get(claveGrupo(r.fecha, gran));
    if (c) acumular(c, r);
  }
  const variosMeses = desde.slice(0, 7) !== hasta.slice(0, 7);
  const variosAnios = desde.slice(0, 4) !== hasta.slice(0, 4);
  return [...cubetas].map(([k, c]) => ({ clave: k, ...etiquetasGrupo(k, gran, variosMeses, variosAnios), ...c }));
}

/** Granularidad automática según la longitud del periodo. */
const granularidad = (desde, hasta) => { const d = diasEntre(desde, hasta); return d <= 62 ? 'dia' : d <= 370 ? 'semana' : 'mes'; };

/**
 * Devuelve el HTML de una gráfica; se dibuja tras insertarse (necesita el ancho real).
 * cfg: { titulo, puntos:[{corto, largo, valor, extra?}], fmt(v), fmtEje(v), pasoMin, colEtq, colValor, tono? }
 * tono: 'venta' (verde); por defecto, el naranja de las puestas.
 */
function htmlGrafico(cfg) {
  const id = 'g' + (++grafSeq);
  GRAF.set(id, cfg);
  return `
    <div class="grafico${cfg.tono ? ' ' + cfg.tono : ''}" data-grafico="${id}" role="img" aria-label="${esc(cfg.titulo)}"></div>
    ${cfg.serie2 ? `<div class="g-leyenda${cfg.tono ? ' ' + cfg.tono : ''}"><span><i class="m1"></i>${esc(cfg.colValor)}</span><span><i class="m2"></i>${esc(cfg.serie2)}</span>${cfg.serie3 ? `<span><i class="m3"></i>${esc(cfg.serie3)}</span>` : ''}${cfg.serie4 ? `<span><i class="m4"></i>${esc(cfg.serie4)}</span>` : ''}</div>` : ''}`;
}

function dibujarGraficos(raiz = document) {
  $$('[data-grafico]', raiz).forEach((c) => {
    const cfg = GRAF.get(c.dataset.grafico);
    if (cfg) (cfg.dibujar ?? dibujarGrafico)(c, cfg);   // cfg.dibujar: gráficas propias (dibujarClima)
  });
}

function rutaBarra(x, yTop, w, yBase) {
  const r = Math.min(4, w / 2, yBase - yTop);
  return `M${x},${yBase}V${yTop + r}Q${x},${yTop} ${x + r},${yTop}H${x + w - r}Q${x + w},${yTop} ${x + w},${yTop + r}V${yBase}Z`;
}

function dibujarGrafico(cont, cfg) {
  const W = Math.max(240, cont.clientWidth || 320);
  const H = cfg.alto || 210;
  const m = { l: 46, r: 10, t: 20, b: 24 };
  const pw = W - m.l - m.r, ph = H - m.t - m.b;
  const P = cfg.puntos, n = P.length;
  const dos = !!cfg.serie2;                     // segunda serie (valor2): barra al lado, más clara
  const tres = dos && !!cfg.serie3;             // tercera serie (valor3), otra barra al lado
  const cuatro = dos && !!cfg.serie4;           // cuarta serie (valor4), solo en gráficas de líneas
  const k = tres ? 3 : dos ? 2 : 1;             // barras por punto
  const max = Math.max(0, ...P.map((p) => p.valor));
  const maxEje = Math.max(max, ...(dos ? P.map((p) => p.valor2 ?? 0) : []), ...(tres ? P.map((p) => p.valor3 ?? 0) : []), ...(cuatro ? P.map((p) => p.valor4 ?? 0) : []));
  const { paso, tope } = escalaNice(maxEje, 4, cfg.pasoMin ?? 1);
  const y = (v) => m.t + ph - (tope ? (v / tope) * ph : 0);
  const slot = pw / Math.max(1, n);
  const barW = k > 1 ? Math.min(k === 3 ? 11 : 14, (slot - 1.5) / k) : Math.min(24, slot - 2);
  const linea = cfg.lineas || barW < (k > 1 ? 1.5 : 3);       // demasiados puntos para barras (o cfg.lineas) → línea con área
  const xc = (i) => m.l + slot * i + slot / 2;
  const base = y(0);

  let s = `<svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" aria-hidden="true">`;
  for (let v = 0; v <= tope + 1e-9; v += paso) {
    s += `<line class="${v === 0 ? 'g-base' : 'g-grid'}" x1="${m.l}" x2="${W - m.r}" y1="${y(v)}" y2="${y(v)}"/>`;
    s += `<text class="g-eje" x="${m.l - 6}" y="${y(v) + 4}" text-anchor="end">${esc(cfg.fmtEje(v))}</text>`;
  }
  const cada = Math.max(1, Math.ceil(n / Math.max(1, Math.floor(pw / 46))));
  if (cfg.ejeMarcas) {                          // solo los puntos con marca (p. ej., el día 1 de cada mes), sin solaparse
    let ultX = -1e9;
    P.forEach((p, i) => { if (p.marca && xc(i) - ultX >= 30) { ultX = xc(i); s += `<text class="g-eje" x="${xc(i)}" y="${H - 6}" text-anchor="middle">${esc(p.marca)}</text>`; } });
  } else {
    P.forEach((p, i) => { if (i % cada === 0) s += `<text class="g-eje" x="${xc(i)}" y="${H - 6}" text-anchor="middle">${esc(p.corto)}</text>`; });
  }
  s += `<rect class="g-hover" y="${m.t}" height="${ph}" width="${slot}" x="0" visibility="hidden"/>`;

  if (linea) {
    const pts = P.map((p, i) => `${xc(i).toFixed(1)},${y(p.valor).toFixed(1)}`);
    s += `<path class="g-area" d="M${xc(0)},${base}L${pts.join('L')}L${xc(n - 1)},${base}Z"/>`;
    s += `<path class="g-linea" d="M${pts.join('L')}"/>`;
    if (dos) s += `<path class="g-linea2" d="M${P.map((p, i) => `${xc(i).toFixed(1)},${y(p.valor2 ?? 0).toFixed(1)}`).join('L')}"/>`;
    if (tres) s += `<path class="g-linea3" d="M${P.map((p, i) => `${xc(i).toFixed(1)},${y(p.valor3 ?? 0).toFixed(1)}`).join('L')}"/>`;
    if (cuatro) s += `<path class="g-linea4" d="M${P.map((p, i) => `${xc(i).toFixed(1)},${y(p.valor4 ?? 0).toFixed(1)}`).join('L')}"/>`;
    s += '<circle class="g-mk" r="4" visibility="hidden"/>';
  } else {
    P.forEach((p, i) => {
      const x0 = xc(i) - (k * barW + (k - 1)) / 2;            // barras de la misma fecha juntas, separadas 1 px
      const xs = (j) => x0 + j * (barW + 1);
      if (p.valor > 0) s += `<path class="g-bar" d="${rutaBarra(xs(0), y(p.valor), barW, base)}"/>`;
      if (dos && p.valor2 > 0) s += `<path class="g-bar2" d="${rutaBarra(xs(1), y(p.valor2), barW, base)}"/>`;
      if (tres && p.valor3 > 0) s += `<path class="g-bar3" d="${rutaBarra(xs(2), y(p.valor3), barW, base)}"/>`;
    });
  }
  // Etiqueta selectiva: solo el máximo.
  const iMax = P.findIndex((p) => p.valor === max);
  if (max > 0 && iMax >= 0) {
    const tx = Math.min(W - m.r - 4, Math.max(m.l + 4, xc(iMax)));
    s += `<text class="g-val" x="${tx}" y="${y(max) - 6}" text-anchor="middle">${esc(cfg.fmt(max))}</text>`;
  }
  s += '</svg><div class="g-tip" hidden></div>';
  cont.innerHTML = s;

  const svg = $('svg', cont), tip = $('.g-tip', cont), hov = $('.g-hover', svg), mk = $('.g-mk', svg);
  const ocultar = () => { tip.hidden = true; hov.setAttribute('visibility', 'hidden'); mk?.setAttribute('visibility', 'hidden'); };
  const mover = (ev) => {
    const r = svg.getBoundingClientRect();
    const i = Math.floor((ev.clientX - r.left - m.l) / slot);
    if (i < 0 || i >= n) return ocultar();
    const p = P[i];
    hov.setAttribute('x', m.l + slot * i);
    hov.setAttribute('visibility', 'visible');
    if (mk) { mk.setAttribute('cx', xc(i)); mk.setAttribute('cy', y(p.valor)); mk.setAttribute('visibility', 'visible'); }
    tip.innerHTML = dos
      ? `<b>${esc(p.largo)}</b><br>${esc(cfg.colValor)}: ${esc(cfg.fmt(p.valor))}<br>${esc(cfg.serie2)}: ${esc(cfg.fmt(p.valor2 ?? 0))}${tres ? `<br>${esc(cfg.serie3)}: ${esc(cfg.fmt(p.valor3 ?? 0))}` : ''}${cuatro ? `<br>${esc(cfg.serie4)}: ${esc(cfg.fmt(p.valor4 ?? 0))}` : ''}${p.extra && cfg.extraEnVarias ? `<br>${p.extra}` : ''}`
      : `<b>${esc(p.largo)}</b><br>${esc(cfg.fmt(p.valor))}${p.extra ? `<br>${esc(p.extra)}` : ''}`;
    tip.hidden = false;
    const left = Math.min(W - tip.offsetWidth, Math.max(0, xc(i) - tip.offsetWidth / 2));
    tip.style.left = `${left}px`;
    tip.style.top = `${Math.max(0, y(p.valor) - tip.offsetHeight - 10)}px`;
  };
  svg.addEventListener('pointermove', mover);
  svg.addEventListener('pointerdown', mover);
  svg.addEventListener('pointerleave', ocultar);
}

// ---------------------------------------------------------------- Puestas → 🌤️ Puestas, temperatura y luz
/**
 * Tarjeta de Puestas (para todos los usuarios): evolución de las puestas junto a la temperatura (máxima y mínima) y las horas de luz.
 * Se pinta vacía y se rellena sola (rellenarClima), porque el tiempo llega de Open-Meteo desde el navegador
 * (cargarTiempo, la misma caché que el calendario) y no debe retrasar el resto de Puestas.
 */
const htmlClima = () => `
    <section class="tarjeta bloque" data-clima>
      <h2>🌤️ Puestas, temperatura y luz</h2>
      <p class="pequeno suave">Cargando el tiempo…</p>
    </section>`;

/** Correlación de Pearson entre dos listas (null si no hay variación o hay pocos datos). */
function correlacion(xs, ys) {
  const n = xs.length;
  if (n < 3) return null;
  const mx = xs.reduce((a, b) => a + b, 0) / n, my = ys.reduce((a, b) => a + b, 0) / n;
  let sxy = 0, sxx = 0, syy = 0;
  for (let i = 0; i < n; i++) { const dx = xs[i] - mx, dy = ys[i] - my; sxy += dx * dy; sxx += dx * dx; syy += dy * dy; }
  return sxx && syy ? sxy / Math.sqrt(sxx * syy) : null;
}

/** Un registro por día entre desde y hasta: huevos, gallinas, huevos por gallina (null sin gallinas) y el tiempo, si lo hay. */
function diasClima(dias, desde, hasta) {
  const out = [];
  for (let d = desde; d <= hasta; d = sumarDias(d, 1)) {
    const [huevos, gallinas] = dias[d] ?? [0, 0];
    const t = estado.tiempo.get(d);
    out.push({ fecha: d, huevos, gallinas, tasa: gallinas > 0 ? huevos / gallinas : null,
      max: t?.max ?? null, min: t?.min ?? null, luz: t ? t.luz / 3600 : null, ith: t?.ith ?? null });
  }
  return out;
}

/** Factores que se comparan con la puesta. La temperatura media es (máxima + mínima) ÷ 2, como en los partes meteorológicos. */
const CLIMA_FACTORES = [
  ['☀️ Horas de luz', (d) => d.luz],
  ['🌡️ Temp. máxima', (d) => d.max],
  ['🌡️ Temp. media', (d) => (d.max === null || d.min === null ? null : (d.max + d.min) / 2)],
  ['🌡️ Temp. mínima', (d) => d.min],
  ['🥵 ITH máximo', (d) => d.ith],
];
const CLIMA_MIN_DIAS = 14;

/**
 * Correlación de dos listas diarias con su intervalo de confianza del 95 % (transformación z de Fisher): {r, n, desde, hasta}.
 * Los días seguidos se parecen entre sí y aportan menos que días sueltos: el intervalo usa el número efectivo de días,
 * n · (1 − a·b) / (1 + a·b), con a y b la autocorrelación de un día para otro de cada lista. null si no se puede calcular.
 */
function correlacionIntervalo(fechas, xs, ys) {
  const r = correlacion(xs, ys);
  if (r === null) return null;
  const n = xs.length;
  const seguidos = fechas.map((f, i) => i).filter((i) => i && fechas[i] === sumarDias(fechas[i - 1], 1));
  const auto = (l) => correlacion(seguidos.map((i) => l[i - 1]), seguidos.map((i) => l[i])) ?? 0;
  const ab = Math.min(0.99, Math.max(0, auto(xs) * auto(ys)));
  const efectivos = n * (1 - ab) / (1 + ab);
  const z = Math.atanh(Math.max(-0.999, Math.min(0.999, r))), margen = 1.96 / Math.sqrt(Math.max(1, efectivos - 3));
  return { r, n, desde: Math.tanh(z - margen), hasta: Math.tanh(z + margen) };
}

/** Relación día a día de los huevos por gallina con cada factor: {n, factores: [[nombre, correlación o null]]} (null con menos de CLIMA_MIN_DIAS días). */
function correlacionesClima(dias) {
  const ok = dias.filter((d) => d.tasa !== null && d.max !== null);
  if (ok.length < CLIMA_MIN_DIAS) return null;
  return { n: ok.length, factores: CLIMA_FACTORES.map(([nombre, valor]) => {
    const l = ok.filter((d) => valor(d) !== null);
    return [nombre, l.length < CLIMA_MIN_DIAS ? null : correlacionIntervalo(l.map((d) => d.fecha), l.map(valor), l.map((d) => d.tasa))];
  }) };
}

/**
 * Días con estrés por calor (ITH máximo ≥ ITH_ALERTA) y huevos por gallina esos días, el día siguiente (el calor suele
 * notarse con retraso) y el resto de días. null si no hay datos del ITH.
 */
function estresCalor(dias) {
  const ok = dias.filter((d) => d.tasa !== null && d.ith !== null);
  if (!ok.length) return null;
  const caliente = new Set(ok.filter((d) => d.ith >= ITH_ALERTA).map((d) => d.fecha));
  const media = (l) => (l.length ? l.reduce((a, d) => a + d.tasa, 0) / l.length : null);
  const esos = ok.filter((d) => caliente.has(d.fecha));
  const despues = ok.filter((d) => !caliente.has(d.fecha) && caliente.has(sumarDias(d.fecha, -1)));
  const resto = ok.filter((d) => !caliente.has(d.fecha) && !caliente.has(sumarDias(d.fecha, -1)));
  return { n: ok.length, dias: esos.length, peor: esos.length ? nivelIth(Math.max(...esos.map((d) => d.ith))) : null,
    esos: media(esos), despues: media(despues), nDespues: despues.length, resto: media(resto) };
}

/** Bloque de la tarjeta del clima: días de estrés por calor del periodo y de los 12 meses, con la puesta esos días frente al resto. */
const ESTRES_MIN_DIAS = 3;
function htmlEstresCalor(eP, eA, tituloA) {
  if (!eP && !eA) return '';
  const num = (v) => (v === null ? '—' : v.toLocaleString('es-ES', { maximumFractionDigits: 2, minimumFractionDigits: 2 }));
  const linea = (titulo, e) => {
    if (!e) return '';
    if (!e.dias) return `<li><b>${esc(titulo)}</b>: ningún día con estrés por calor.</li>`;
    const cab = `<b>${esc(titulo)}</b>: ${e.dias} ${e.dias === 1 ? 'día' : 'días'} con estrés por calor (el peor, en ${esc(e.peor[1])})`;
    if (e.dias < ESTRES_MIN_DIAS) return `<li>${cab}. Hacen falta ${ESTRES_MIN_DIAS} o más para comparar la puesta.</li>`;
    return `<li>${cab}. Huevos por gallina: <b>${num(e.esos)}</b> esos días${e.nDespues ? `, <b>${num(e.despues)}</b> al día siguiente` : ''} y <b>${num(e.resto)}</b> el resto.</li>`;
  };
  return `<h3 class="clima-estres-t">🥵 Estrés por calor</h3>
    <ul class="pequeno clima-estres">${linea('Este periodo', eP)}${linea(tituloA, eA)}</ul>
    <p class="pequeno suave">ITH: índice de temperatura y humedad, con la temperatura y la humedad de cada hora. Con ${ITH_ALERTA} o más hay alerta; con 79, peligro, y con 84, emergencia. Son niveles de referencia para el ganado y en las gallinas son orientativos: cada raza y cada gallinero aguantan distinto.</p>`;
}

/** Barras de la relación con cada factor: de −1 a 1 desde el centro, con el intervalo del 95 % encima. En gris si el intervalo pasa por 0. */
function htmlBarrasClima(rel) {
  const num = (v) => v.toLocaleString('es-ES', { maximumFractionDigits: 2, minimumFractionDigits: 2 }).replace('-', '−');
  const signo = (v) => (v > 0 ? '+' : '') + num(v);
  const pos = (v) => (50 + v * 50).toFixed(1);
  const filas = rel.factores.filter(([, c]) => c).map(([nombre, c]) => {
    const claro = c.desde > 0 || c.hasta < 0;
    const a = Math.abs(c.r);
    const fuerza = !claro ? 'no concluyente' : a < 0.2 ? 'muy débil' : a < 0.4 ? 'débil' : a < 0.6 ? 'moderada' : 'fuerte';
    const tit = `${nombre}: ${signo(c.r)}, ${fuerza}; intervalo del 95 %, de ${signo(c.desde)} a ${signo(c.hasta)}; ${c.n} días`;
    return `<li title="${esc(tit)}">
        <span class="cr-nombre">${esc(nombre)}<small>de ${signo(c.desde)} a ${signo(c.hasta)}</small></span>
        <span class="cr-pista" aria-hidden="true"><i class="cr-barra ${!claro ? 'dudosa' : c.r > 0 ? 'sube' : 'baja'}" style="left:${pos(Math.min(0, c.r))}%;width:${(a * 50).toFixed(1)}%"></i><i class="cr-ic" style="left:${pos(c.desde)}%;width:${((c.hasta - c.desde) * 50).toFixed(1)}%"></i></span>
        <span class="cr-valor"><b>${signo(c.r)}</b><small>${fuerza}</small></span></li>`;
  }).join('');
  return `<ul class="cr-lista">${filas}</ul>
    <div class="cr-ley pequeno suave"><span><i class="baja"></i>Menos huevos cuanto más sube</span><span><i class="sube"></i>Más huevos cuanto más sube</span><span><i class="dudosa"></i>No concluyente</span><span><i class="ic"></i>Intervalo del 95 %</span></div>`;
}

async function rellenarClima(sec, f) {
  const poner = (html) => { sec.innerHTML = `<h2>🌤️ Puestas, temperatura y luz</h2>${html}`; };
  try {
    const cl = await api(`informes.php?tipo=clima&desde=${f.desde}&hasta=${f.hasta}`);
    estado.ubicacion = cl.ubicacion;
    if (!cl.ubicacion) {
      poner(estado.admin
        ? '<p class="pequeno suave">Para ver la temperatura y las horas de luz, indica la ubicación del gallinero en <a href="#ajustes">Ajustes</a> → 🐔 Gallinero.</p>'
        : '<p class="pequeno suave">Para ver la temperatura y las horas de luz, un administrador tiene que indicar la ubicación del gallinero.</p>');
      return;
    }
    if (!cl.periodo) { poner('<p class="vacio">No hay puestas en este periodo.</p>'); return; }
    const { periodo: pe, anual: an } = cl;
    await cargarTiempo(cl.ubicacion, pe.desde < an.desde ? pe.desde : an.desde, pe.hasta > an.hasta ? pe.hasta : an.hasta);

    const { desde, hasta } = pe;
    const dias = diasClima(cl.dias, desde, hasta);
    if (!dias.some((d) => d.max !== null)) { poner('<p class="pequeno suave">No se ha podido cargar el tiempo (¿sin conexión?). Vuelve a intentarlo más tarde.</p>'); return; }

    // Por día hasta 2 meses; si no, medias por semana o por mes. Huevos por gallina = huevos ÷ gallina-días.
    const gran = granularidad(desde, hasta);
    const variosMeses = desde.slice(0, 7) !== hasta.slice(0, 7), variosAnios = desde.slice(0, 4) !== hasta.slice(0, 4);
    const grupos = new Map();
    for (const d of dias) {
      const k = claveGrupo(d.fecha, gran);
      if (!grupos.has(k)) grupos.set(k, { k, huevos: 0, gdias: 0, n: 0, nt: 0, max: 0, min: 0, luz: 0, ni: 0, ith: 0, estres: 0 });
      const g = grupos.get(k);
      g.n++; g.huevos += d.huevos; g.gdias += d.gallinas;
      if (d.max !== null) { g.nt++; g.max += d.max; g.min += d.min; g.luz += d.luz; }
      if (d.ith !== null) { g.ni++; g.ith += d.ith; if (d.ith >= ITH_ALERTA) g.estres++; }
    }
    const media = gran !== 'dia';
    const puntos = [...grupos.values()].map((g) => ({
      ...etiquetasGrupo(g.k, gran, variosMeses, variosAnios),
      tasa: g.gdias ? g.huevos / g.gdias : null, huevos: g.huevos, gallinas: g.gdias / g.n,
      max: g.nt ? g.max / g.nt : null, min: g.nt ? g.min / g.nt : null, luz: g.nt ? g.luz / g.nt : null,
      ith: g.ni ? g.ith / g.ni : null, estres: g.estres,
    }));

    // Relación día a día: el periodo del filtro y los últimos 12 meses (o desde la primera puesta)
    const rP = correlacionesClima(dias);
    const rA = correlacionesClima(diasClima(cl.dias, an.desde, an.hasta));
    const doce = diasEntre(an.desde, an.hasta) >= 364;
    const tituloA = doce ? 'Últimos 12 meses' : `Desde el ${diaMes(an.desde)}`;   // 12 meses o desde la primera puesta
    let relacion;
    if (rP || rA) {
      const mismo = desde === an.desde && hasta === an.hasta;
      const tramos = [['anual', tituloA, rA, an.desde, an.hasta], ...(mismo ? [] : [['periodo', 'Este periodo', rP, desde, hasta]])];
      const ver = tramos.find(([k, , r]) => k === estado.climaTramo && r)?.[0] ?? tramos.find(([, , r]) => r)[0];
      const menosDeUnAnio = ([, , , a, b]) => diasEntre(a, b) < 364;
      relacion = `<h3 class="clima-estres-t">🔎 Qué acompaña a la puesta</h3>
        <p class="pequeno">Relación día a día de los huevos por gallina con cada factor, de −1 a +1 (0 = ninguna).</p>
        ${tramos.length > 1 ? `<div class="chips">${tramos.map(([k, t, r]) => `<button type="button" class="chip ${k === ver ? 'activo' : ''}" data-accion="clima-tramo" data-tramo="${k}" aria-pressed="${k === ver}" ${r ? '' : `disabled title="Hacen falta ${CLIMA_MIN_DIAS} días o más"`}>${esc(t)}${r ? ` · ${r.n} días` : ''}</button>`).join('')}</div>` : ''}
        ${tramos.filter(([, , r]) => r).map((t) => `<div data-clima-tramo="${t[0]}" ${t[0] === ver ? '' : 'hidden'}>
          ${tramos.length > 1 ? '' : `<p class="pequeno suave">${esc(t[1])} · ${t[2].n} días</p>`}
          ${htmlBarrasClima(t[2])}
          ${menosDeUnAnio(t) ? '<p class="pequeno cr-aviso">⚠️ Con menos de un año de datos, estas cifras pueden engañar: la luz, la temperatura y la edad de las gallinas cambian a la vez con las semanas y no se pueden separar.</p>' : ''}</div>`).join('')}
        <p class="pequeno suave">La línea fina es el intervalo del 95 %: el margen en el que puede estar el valor real. Si pasa por 0, no se puede decir que haya relación. La temperatura media es la mitad entre la máxima y la mínima del día. Que dos cosas vayan juntas no quiere decir que una cause la otra.${mismo || rP ? '' : ` Para ver las de este periodo hacen falta ${CLIMA_MIN_DIAS} días o más.`}</p>`;
    } else relacion = `<p class="pequeno suave">Con ${CLIMA_MIN_DIAS} días o más se calcula también cuánto se relacionan las puestas con cada factor.</p>`;

    const id = 'g' + (++grafSeq);
    GRAF.set(id, { puntos, media, dibujar: dibujarClima });
    poner(`
      <p class="g-sub">${media ? `Medias de cada ${gran === 'semana' ? 'semana' : 'mes'}` : 'Por día'}: huevos por gallina (barras), horas de luz y temperaturas máxima y mínima (de la estación del gallinero; los días sin ella, de Open-Meteo), cada una con su escala.</p>
      <div class="grafico grafico-clima" data-grafico="${id}" role="img" aria-label="Huevos por gallina, horas de luz y temperaturas máxima y mínima"></div>
      <div class="g-leyenda"><span><i class="m1"></i>Huevos por gallina${media ? ' y día' : ''}</span><span><i class="m-luz"></i>Horas de luz</span><span><i class="m-max"></i>Máxima</span><span><i class="m-min"></i>Mínima</span></div>
      ${relacion}
      ${htmlEstresCalor(estresCalor(dias), estresCalor(diasClima(cl.dias, an.desde, an.hasta)), tituloA)}`);
    const c = $('[data-grafico]', sec);
    if (c) dibujarClima(c, GRAF.get(id));
  } catch (e) {
    if (e.status !== 401) poner(`<p class="error">${esc(e.message)}</p>`);
  }
}

/** Un panel con tres escalas: huevos por gallina (barras, izquierda), horas de luz (desde 6 h) y °C (derecha). */
function dibujarClima(cont, cfg) {
  const P = cfg.puntos, n = P.length;
  const W = Math.max(260, cont.clientWidth || 320);
  const m = { l: 36, r: 64 };
  const a1 = 22, h1 = 230, H = a1 + h1 + 24;
  const pw = W - m.l - m.r, slot = pw / Math.max(1, n);
  const xc = (i) => m.l + slot * i + slot / 2;
  const num = (v, d = 2) => v.toLocaleString('es-ES', { maximumFractionDigits: d });
  const val = (k) => P.map((p) => p[k]).filter((v) => v !== null);
  const abajo = a1 + h1;

  // Escalas: huevos por gallina (izquierda), luz de 6 h a 16 h o más (derecha), °C (derecha, fuera)
  const { paso: pH, tope: tH } = escalaNice(Math.max(0.1, ...val('tasa')), 5, 0.05);
  const yH = (v) => abajo - (v / tH) * h1;
  const lMin = 6, lMax = Math.max(16, Math.ceil(Math.max(...val('luz'))));
  const yL = (v) => abajo - ((v - lMin) / (lMax - lMin)) * h1;
  const pasoT = (Math.max(...val('max')) - Math.min(...val('min'))) > 25 ? 10 : 5;
  const tMin = Math.floor(Math.min(...val('min')) / pasoT) * pasoT, tMax = Math.max(tMin + pasoT, Math.ceil(Math.max(...val('max')) / pasoT) * pasoT);
  const yT = (v) => abajo - ((v - tMin) / (tMax - tMin)) * h1;
  const xL = W - m.r + 5, xT = W - 4;

  let s = `<svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" aria-hidden="true">`;
  s += `<text class="g-eje clima-h-eje" x="2" y="11">🥚/gallina</text>`;
  s += `<text class="g-eje clima-luz-eje" x="${xL}" y="11">luz</text><text class="g-eje clima-t-eje" x="${xT}" y="11" text-anchor="end">°C</text>`;
  for (let v = 0; v <= tH + 1e-9; v += pH) {
    s += `<line class="${v === 0 ? 'g-base' : 'g-grid'}" x1="${m.l}" x2="${W - m.r}" y1="${yH(v)}" y2="${yH(v)}"/>`;
    s += `<text class="g-eje clima-h-eje" x="${m.l - 5}" y="${yH(v) + 4}" text-anchor="end">${esc(num(v))}</text>`;
  }
  for (let v = lMin; v <= lMax; v += 2) s += `<text class="g-eje clima-luz-eje" x="${xL}" y="${yL(v) + 4}">${v}h</text>`;
  for (let v = tMin; v <= tMax; v += pasoT) s += `<text class="g-eje clima-t-eje" x="${xT}" y="${yT(v) + 4}" text-anchor="end">${v}°</text>`;
  if (tMin < 0 && tMax > 0) s += `<line class="clima-cero" x1="${m.l}" x2="${W - m.r}" y1="${yT(0)}" y2="${yT(0)}"/>`;
  const cada = Math.max(1, Math.ceil(n / Math.max(1, Math.floor(pw / 46))));
  P.forEach((p, i) => { if (i % cada === 0) s += `<text class="g-eje" x="${xc(i)}" y="${H - 6}" text-anchor="middle">${esc(p.corto)}</text>`; });
  s += `<rect class="g-hover" y="${a1}" height="${h1}" width="${slot}" x="0" visibility="hidden"/>`;

  // Banda entre mínima y máxima, detrás de todo
  const tramo = P.map((p, i) => (p.max === null ? null : i)).filter((i) => i !== null);
  if (tramo.length > 1) s += `<path class="clima-banda" d="M${tramo.map((i) => `${xc(i).toFixed(1)},${yT(P[i].max).toFixed(1)}`).join('L')}L${[...tramo].reverse().map((i) => `${xc(i).toFixed(1)},${yT(P[i].min).toFixed(1)}`).join('L')}Z"/>`;
  // Huevos por gallina: barras (o área si no caben)
  const barW = Math.min(18, slot - 2);
  if (barW >= 2) P.forEach((p, i) => { if (p.tasa > 0) s += `<path class="g-bar clima-barra" d="${rutaBarra(xc(i) - barW / 2, yH(p.tasa), barW, yH(0))}"/>`; });
  else {
    const pts = P.map((p, i) => `${xc(i).toFixed(1)},${yH(p.tasa ?? 0).toFixed(1)}`);
    s += `<path class="g-area" d="M${xc(0)},${yH(0)}L${pts.join('L')}L${xc(n - 1)},${yH(0)}Z"/><path class="g-linea" d="M${pts.join('L')}"/>`;
  }
  // Líneas (saltando los días sin datos)
  const linea = (k, y, clase) => {
    let d = '', pluma = 'M';
    P.forEach((p, i) => { if (p[k] === null) { pluma = 'M'; return; } d += `${pluma}${xc(i).toFixed(1)},${y(p[k]).toFixed(1)}`; pluma = 'L'; });
    return d ? `<path class="${clase}" d="${d}"/>` : '';
  };
  s += linea('max', yT, 'clima-max') + linea('min', yT, 'clima-min') + linea('luz', yL, 'clima-luz');
  s += '</svg><div class="g-tip" hidden></div>';
  cont.innerHTML = s;

  const svg = $('svg', cont), tip = $('.g-tip', cont), hov = $('.g-hover', svg);
  const ocultar = () => { tip.hidden = true; hov.setAttribute('visibility', 'hidden'); };
  const mover = (ev) => {
    const r = svg.getBoundingClientRect();
    const i = Math.floor((ev.clientX - r.left - m.l) / slot);
    if (i < 0 || i >= n) return ocultar();
    const p = P[i];
    hov.setAttribute('x', m.l + slot * i);
    hov.setAttribute('visibility', 'visible');
    const huevos = p.tasa === null ? '🥚 Sin gallinas en el censo'
      : `🥚 ${esc(num(p.tasa))} huevos por gallina${cfg.media ? ' y día' : ''}<br><span class="suave">${cfg.media ? `${esc(huevosTxt(p.huevos))} · ${esc(num(p.gallinas, 1))} gallinas de media` : `${esc(huevosTxt(p.huevos))} · ${p.gallinas} gallinas`}</span>`;
    tip.innerHTML = `<b>${esc(p.largo)}</b><br>${huevos}`
      + (p.max === null ? '<br>Sin datos del tiempo' : `<br>🌡️ máx. ${esc(fmtTemp(p.max))} · mín. ${esc(fmtTemp(p.min))}<br>☀️ ${esc(fmtLuz(p.luz * 3600))} de luz`)
      + (p.ith === null ? '' : cfg.media ? `<br>🥵 ITH máx. medio ${Math.round(p.ith)}${p.estres ? ` · ${p.estres} ${p.estres === 1 ? 'día' : 'días'} de estrés` : ''}` : `<br>${esc(textoIth({ ith: p.ith, estres: 0 }))}`);
    tip.hidden = false;
    tip.style.left = `${Math.min(W - tip.offsetWidth, Math.max(0, xc(i) - tip.offsetWidth / 2))}px`;
    tip.style.top = `${a1}px`;
  };
  svg.addEventListener('pointermove', mover);
  svg.addEventListener('pointerdown', mover);
  svg.addEventListener('pointerleave', ocultar);
}

let tRedibujo;
window.addEventListener('resize', () => { clearTimeout(tRedibujo); tRedibujo = setTimeout(() => dibujarGraficos($('#vista')), 150); });

const fmtDoc = (v) => `${(Math.round(v * 2) / 2).toLocaleString('es-ES')} doc.`;
const fmtEurosEje = (c) => (c / 100).toLocaleString('es-ES', { maximumFractionDigits: c % 100 ? 2 : 0 }) + ' €';

/** Recorta un periodo muy largo ("Todo", "Este año") al tramo con datos y sin pasar de hoy. */
function periodoEfectivo(f, fechas, { hastaHoy = true } = {}) {
  let desde = f.desde, hasta = f.hasta;
  const h = hoy();
  if (fechas.length) {
    const minD = fechas.reduce((a, b) => (a < b ? a : b));
    const maxD = fechas.reduce((a, b) => (a > b ? a : b));
    if (diasEntre(desde, hasta) > 62 && minD > desde) desde = inicioMes(minD);
    const limite = hastaHoy ? (maxD > h ? maxD : h) : maxD;
    if (hasta > limite) hasta = limite;
  } else if (hastaHoy && hasta > h) {
    hasta = h;
  }
  return [desde, hasta];
}

// ---------------------------------------------------------------- Puestas
async function vistaPuestas(el) {
  const f = estado.filtroPuestas ??= filtroInicial();
  const [datos, entradas, recogidas, gallinas] = await Promise.all([
    api(`puestas.php?desde=${f.desde}&hasta=${f.hasta}`),
    api(`entradas.php?desde=${f.desde}&hasta=${f.hasta}`),
    api(`puestas.php?desde=${f.desde}&hasta=${f.hasta}&recogidas=1`),
    api(`gallinas.php?desde=${f.desde}&hasta=${f.hasta}`),
  ]);
  const firma = `${f.desde}|${f.hasta}`;
  const [desde, hasta] = periodoEfectivo(f, datos.map((d) => d.fecha));
  const totalRecibidos = entradas.reduce((a, e) => a + e.huevos, 0);
  const vacio = desde > hasta || !datos.length;

  let cuerpo = '<p class="vacio">No hay puestas anotadas en este periodo.</p>';
  let cifras = '';
  if (!vacio) {
    const sumar = (c, r) => { c.valor += r.huevos; c.n += 1; };
    const porDia = serieTemporal(desde, hasta, 'dia', datos, sumar);
    const porSemana = serieTemporal(desde, hasta, 'semana', datos, sumar).map((p) => ({ ...p, extra: `${p.n} ${p.n === 1 ? 'día anotado' : 'días anotados'} · ${docenas(p.valor)}` }));
    const total = datos.reduce((a, d) => a + d.huevos, 0);
    const dias = diasEntre(desde, hasta) + 1;
    const mejor = datos.reduce((a, d) => (d.huevos > a.huevos ? d : a), datos[0]);
    cifras = `
      <div class="cifras bloque">
        <div class="tarjeta cifra destacada"><div class="etq">Total</div><div class="val">${fmtNum(total)}</div><div class="det">${docenas(total)}</div></div>
        <div class="tarjeta cifra"><div class="etq">Media diaria</div><div class="val">${(total / dias).toLocaleString('es-ES', { maximumFractionDigits: 1 })}</div><div class="det">huevos/día en ${dias} días</div></div>
        <div class="tarjeta cifra"><div class="etq">Media semanal</div><div class="val">${(total / dias * 7).toLocaleString('es-ES', { maximumFractionDigits: 1 })}</div><div class="det">huevos/semana</div></div>
        <div class="tarjeta cifra"><div class="etq">Mejor día</div><div class="val">${fmtNum(mejor.huevos)}</div><div class="det">${fmtFechaCorta(mejor.fecha)}</div></div>
      </div>`;
    const comun = { fmt: (v) => huevosTxt(v), fmtEje: (v) => fmtNum(v), pasoMin: 1, colValor: 'Huevos' };
    cuerpo = `
      <div class="grafico-bloque">
        <h2>Huevos por día</h2>
        ${htmlGrafico({ ...comun, titulo: 'Huevos puestos por día', puntos: porDia, colEtq: 'Día' })}
      </div>
      <div class="grafico-bloque">
        <h2>Huevos por semana</h2>
        <p class="g-sub">Semanas de lunes a domingo${porSemana.length && (porSemana[0].clave < desde || sumarDias(porSemana.at(-1).clave, 6) > hasta) ? '; la primera o la última pueden estar incompletas' : ''}.</p>
        ${htmlGrafico({ ...comun, titulo: 'Huevos puestos por semana', puntos: porSemana, colEtq: 'Semana' })}
      </div>`;
  }

  el.innerHTML = `
    <div class="cabecera-bloque"><span></span><span class="botonera">
      ${estado.admin ? '<button class="btn btn-entrada" data-accion="nueva-entrada">+ Recibidos</button>' : ''}
      <button class="btn btn-puesta" data-accion="nueva-puesta">+ Puesta</button></span></div>
    <section class="tarjeta bloque">${htmlFiltroFechas(f)}</section>
    ${cifras}
    ${htmlGallinas(gallinas)}
    <section class="tarjeta">${cuerpo}</section>
    ${htmlClima()}
    <section class="tarjeta bloque" id="mapa-calor">
      <div class="cabecera-bloque"><h2>🗓️ Mapa del año</h2>
        <select data-mapa aria-label="De quién"><option value="">Todos</option></select></div>
      <div data-mapa-cuerpo><p class="pequeno suave">Cargando…</p></div>
    </section>
    <section class="tarjeta">
      <div class="cabecera-bloque"><h2 class="c-puesta">↑ Huevos recogidos</h2></div>
      <p class="g-sub">Puesta de cada día, del más reciente al más antiguo, con las recogidas que se apuntaron. Pulsa un día para ver o corregir sus recogidas.</p>
      ${recogidas.length ? htmlListaPaginada('recogidas', firma, recogidasPorDia(recogidas), filaRecogida)
        : '<p class="vacio">No hay recogidas en este periodo.</p>'}
    </section>
    <section class="tarjeta">
      <div class="cabecera-bloque"><h2 class="c-entrada">→ Huevos recibidos</h2></div>
      <p class="g-sub">Huevos que os dan. Suman al stock, pero no son puesta propia.</p>
      ${entradas.length ? `${htmlListaPaginada('entradas', firma, entradas, filaEntrada)}
        <div class="totales"><span>${entradas.length} ${entradas.length === 1 ? 'entrada' : 'entradas'}</span><span>Total: <b class="c-entrada">${huevosTxt(totalRecibidos)}</b> (${docenas(totalRecibidos)})</span></div>`
        : '<p class="vacio">No hay huevos recibidos en este periodo.</p>'}
    </section>`;
  pintarMapa($('#mapa-calor', el)).catch(() => {});
  // El tiempo llega aparte (Open-Meteo): la tarjeta se rellena sola cuando está (el nodo sigue siendo el mismo al mover la vista).
  rellenarClima($('[data-clima]', el), f);
}

// ---------------------------------------------------------------- Gráfica de ventas
/** Por debajo de este %, la cifra no cabe dentro de su tramo de la barra y va fuera, a su lado. */
const ORIGEN_MIN_DENTRO = 12;

/** Reparto propios / recibidos (en huevos) de las ventas, los regalos y el autoconsumo del periodo filtrado. */
function htmlOrigenSalidas(ventas) {
  // [nombre, propios, recibidos, total como texto, cantidad como texto]
  const tipos = { euros: ['Ventas (euros)', 0, 0], venta: ['Ventas (huevos)', 0, 0], regalo: ['Regalados', 0, 0], autoconsumo: ['Autoconsumo', 0, 0] };
  for (const v of ventas) {
    if (v.descarte) continue;
    const tipo = v.autoconsumo ? 'autoconsumo' : v.gratis ? 'regalo' : 'venta';
    const t = tipos[tipo];
    t[1] += v.huevos_propios; t[2] += v.huevos_recibidos;
    if (tipo === 'venta' && v.huevos) {           // el importe, repartido por huevos como en el balance
      const prop = v.total_cent * v.huevos_propios / v.huevos;
      tipos.euros[1] += prop; tipos.euros[2] += v.total_cent - prop;
    }
  }
  tipos.euros[1] = Math.round(tipos.euros[1]); tipos.euros[2] = Math.round(tipos.euros[2]);
  for (const [k, t] of Object.entries(tipos)) {
    t[3] = k === 'euros' ? euros(t[1] + t[2]) : docenas(t[1] + t[2]);
    t[4] = k === 'euros' ? euros : huevosTxt;
  }
  const filas = Object.values(tipos).filter(([, p, r]) => p + r > 0);
  if (!filas.length) return '';
  const barra = ([nombre, p, r, total, fmt]) => {
    const pp = Math.round(p * 100 / (p + r)), pr = 100 - pp;
    const tit = `${nombre}: ${fmt(p)} propios (${pp} %) y ${fmt(r)} recibidos (${pr} %)`;
    return `
      <div class="origen-fila">
        <div class="origen-etq"><span>${esc(nombre)}</span><span class="suave pequeno">${total}</span></div>
        <div class="origen-linea">
          <b class="c-venta">${pp && pp < ORIGEN_MIN_DENTRO ? `${pp} %` : ''}</b>
          <div class="origen-barra" role="img" aria-label="${esc(tit)}" title="${esc(tit)}">
            ${pp ? `<span class="o-prop" style="width:${pp}%">${pp >= ORIGEN_MIN_DENTRO ? `${pp} %` : ''}</span>` : ''}${pr ? `<span class="o-rec" style="width:${pr}%">${pr >= ORIGEN_MIN_DENTRO ? `${pr} %` : ''}</span>` : ''}
          </div>
          <b class="c-entrada">${pr && pr < ORIGEN_MIN_DENTRO ? `${pr} %` : ''}</b>
        </div>
      </div>`;
  };
  return `
    <section class="tarjeta bloque origen-salidas">
      <div class="cabecera-bloque"><h2>Propios y recibidos</h2>
        <div class="origen-ley pequeno"><span><i class="o-prop"></i> Propios</span><span><i class="o-rec"></i> Recibidos</span></div></div>
      ${filas.map(barra).join('')}
    </section>`;
}

function htmlGraficaVentas(f, ventas) {
  const [desde, hasta] = periodoEfectivo(f, ventas.map((v) => v.fecha));
  if (!ventas.length || desde > hasta) return '';
  const gran = granularidad(desde, hasta);
  const medida = estado.ventasMedida;
  const tres = medida === 'docenas';            // docenas: vendidas, regaladas y autoconsumo, una al lado de otra
  const puntos = serieTemporal(desde, hasta, gran, ventas, (c, v) => {
    c.valor2 ??= 0;
    c.valor3 ??= 0;
    if (v.descarte) return;                       // los descartes no salen en la gráfica
    if (v.autoconsumo) { c.valor3 += v.huevos / 12; return; }
    if (v.gratis) { c.valor2 += v.huevos / 12; return; }
    c.valor += medida === 'importe' ? v.total_cent : v.huevos / 12;
    c.n += 1;
  }).map((p) => ({ ...p, valor2: p.valor2 ?? 0, valor3: p.valor3 ?? 0, extra: `${p.n} ${p.n === 1 ? 'venta' : 'ventas'}` }));
  const nombreGran = { dia: 'día', semana: 'semana', mes: 'mes' }[gran];
  const cfg = medida === 'importe'
    ? { titulo: `Importe vendido por ${nombreGran}`, fmt: euros, fmtEje: fmtEurosEje, pasoMin: 50, colValor: 'Importe' }
    : { titulo: `Docenas por ${nombreGran}`, fmt: fmtDoc, fmtEje: (v) => fmtNum(v), pasoMin: 0.5, colValor: 'Docenas' };
  return `
    <section class="tarjeta bloque">
      <div class="cabecera-bloque">
        <h2>Evolución</h2>
        <div class="chips" style="margin:0">
          <button class="chip ${medida === 'docenas' ? 'activo' : ''}" data-accion="ventas-medida" data-medida="docenas">Docenas</button>
          <button class="chip ${medida === 'importe' ? 'activo' : ''}" data-accion="ventas-medida" data-medida="importe">Importe</button>
        </div>
      </div>
      <p class="g-sub">${esc(cfg.titulo)}${tres ? ': vendidas, regaladas y de autoconsumo' : ' (solo ventas: sin regalos ni autoconsumo)'}.</p>
      ${htmlGrafico({ ...cfg, tono: 'venta', puntos, colEtq: nombreGran.charAt(0).toUpperCase() + nombreGran.slice(1), ...(tres ? { colValor: 'Vendidas', serie2: 'Regaladas', serie3: 'Autoconsumo' } : {}) })}
    </section>`;
}

// ======================================================================
// Router y eventos
// ======================================================================
let renderId = 0;
// Accesos directos del manifest (mantener pulsado el icono de la app): #nombre → ventana que abren.
const ATAJOS = { apuntar: () => dialogoPuesta(), autoconsumo: () => dialogoAutoconsumo() };
async function refrescar() {
  let nombre = (location.hash.slice(1) || 'inicio').split('?')[0];
  if (nombre === 'sacos') { nombre = 'almacen'; history.replaceState(null, '', '#almacen'); }   // la pantalla se llamaba Sacos
  if (JUEGOS_TABS[nombre]) { estado.juegosTab = nombre; nombre = 'juegos'; history.replaceState(null, '', '#juegos'); }   // #ranking, #apuestas, #arcade
  // Accesos directos del icono («Apuntar huevos», «Añadir autoconsumo»): Inicio con su ventana abierta.
  if (ATAJOS[nombre]) {
    const abrir = ATAJOS[nombre];
    nombre = 'inicio';
    history.replaceState(null, '', '#inicio');
    abrir().catch((e) => { if (e.status !== 401) aviso(e.message, true); });
  }
  if (VISTAS[nombre]?.admin && !estado.admin) {           // solo administradores
    nombre = 'inicio';
    history.replaceState(null, '', '#inicio');
  }
  const v = VISTAS[nombre] ?? VISTAS.inicio;
  const id = ++renderId;
  const el = $('#vista');
  $('#titulo-vista').textContent = v.titulo;
  document.title = `${v.titulo} · Chicken Run`;
  $$('.menu a').forEach((a) => a.classList.toggle('activo', a.dataset.vista === (VISTAS[nombre] ? nombre : 'inicio')));
  if (!el.children.length || el.dataset.vista !== nombre) el.innerHTML = '<p class="cargando">Cargando…</p>';
  const tmp = document.createElement('div');
  GRAF.clear();
  try {
    await v.render(tmp);
    if (id !== renderId) return;           // otra navegación más reciente
    const scroll = el.dataset.vista === nombre ? window.scrollY : 0;
    const scrollVentana = $('[data-ventana-ajustes] .ventana-cuerpo', el)?.scrollTop ?? 0;
    el.replaceChildren(...tmp.childNodes);
    const ventana = $('[data-ventana-ajustes]', el);
    if (ventana) {
      ventana.showModal();
      $('.ventana-cuerpo', ventana).scrollTop = scrollVentana;
      // Cerrarla (✕, Esc o al navegar) la quita del estado; si la retira un repintado, no.
      ventana.addEventListener('close', () => { if (ventana.isConnected) { estado.ajustesVentana = null; ventana.remove(); } });
    }
    el.dataset.vista = nombre;
    dibujarGraficos(el);
    window.scrollTo(0, scroll);
  } catch (e) {
    if (id !== renderId || e.status === 401) return;
    el.innerHTML = `<div class="tarjeta"><p class="error">${esc(e.message)}</p><button class="btn" data-accion="recargar">Reintentar</button></div>`;
  }
}

async function accion(btn) {
  const a = btn.dataset.accion;
  const id = Number(btn.dataset.id);
  try {
    switch (a) {
      case 'nueva-puesta': return await dialogoPuesta();
      case 'nueva-venta': return await dialogoVenta();
      case 'nuevo-regalo': return await dialogoVenta(null, null, false, null, 'regalo');
      case 'para-casa': return await dialogoAutoconsumo();
      case 'nuevo-autoconsumo': return await dialogoVenta(null, null, false, null, 'autoconsumo');
      case 'nuevo-descarte': return await dialogoVenta(null, null, false, null, 'descarte');
      case 'nuevo-gasto': return await dialogoGasto();
      case 'nuevo-saco': return await dialogoGasto(null, { categoria: id, apertura: btn.dataset.apertura ?? '' });
      case 'sacos-linea': estado.sacosLinea = btn.dataset.id === 'inmov' ? 'inmov' : id; return refrescar();
      case 'nuevo-inmov': return await dialogoGasto(null, { categoria: id });
      case 'abrir-saco': {
        await api('sacos.php', { method: 'POST', body: { id } });
        aviso('📦 Abierto');
        return refrescar();
      }
      case 'nueva-entrada': return dialogoEntrada();
      case 'nueva-nota': return await dialogoNota();
      case 'diario-entrada': return await abrirEntradaDiario(estado.cache.diario[id]);
      case 'diario-mover': estado.diarioMes = sumarMeses(estado.diarioMes, Number(btn.dataset.dir)); return refrescar();
      case 'gallinas-alta': return await dialogoGallinas(null, 'alta');
      case 'gallinas-baja': return await dialogoGallinas(null, 'baja');
      case 'editar-gallinas': return await dialogoGallinas(estado.cache.gallinas.get(id));
      case 'nuevo-usuario': return dialogoUsuario();
      case 'editar-usuario': return dialogoUsuario(estado.cache.usuarios?.get(id));
      case 'ajustes-ventana': estado.ajustesVentana = btn.dataset.ventana; return refrescar();
      case 'ajustes-cerrar': return btn.closest('dialog').close();
      case 'nuevo-pedido': return await dialogoPedido();
      case 'editar-pedido': return await dialogoPedido(estado.cache.pedidos.get(id));
      case 'todos-pedidos': return await abrirTodosPedidos();
      case 'coste-explica': {
        estado.costeExplica = !estado.costeExplica;
        localStorage.setItem('ponedero-coste-explica', estado.costeExplica ? '1' : '0');
        btn.closest('.coste-docena').classList.toggle('ver-explica', estado.costeExplica);
        btn.setAttribute('aria-expanded', estado.costeExplica);
        btn.textContent = estado.costeExplica ? 'Ocultar explicaciones' : 'ℹ️ Ver explicaciones';
        return;
      }
      case 'entregar-pedido': return await dialogoVenta(null, null, false, estado.cache.pedidos.get(id));
      case 'restaurar-copia':
        if (!confirm(`¿Sustituir TODOS los datos de la app por los de la copia del ${btn.dataset.desc}?\n\nLo que hay ahora se guardará antes como copia en el servidor.`)) return;
        return trasRestaurar(await api('copia.php?accion=restaurar', { method: 'POST', body: { nombre: btn.dataset.nombre } }));
      case 'copiar-token':
        try { await navigator.clipboard.writeText(btn.dataset.token); aviso('Token copiado'); }
        catch { btn.previousElementSibling?.select(); aviso('Selecciona el texto y cópialo a mano', true); }
        return;
      case 'revocar-token':
        if (!confirm(`¿Revocar el token «${btn.dataset.nombre}»? El equipo que lo usa dejará de poder descargar copias o enviar el tiempo.`)) return;
        await api(`copia.php?accion=tokens&id=${id}`, { method: 'DELETE' });
        aviso('Token revocado');
        return refrescar();
      case 'editar-entrada': return dialogoEntrada(estado.cache.entradas.get(id));
      case 'nuevo-comprador': return await dialogoComprador();
      case 'editar-venta': return await dialogoVenta(estado.cache.ventas.get(id));
      case 'editar-gasto': return await dialogoGasto(estado.cache.gastos.get(id));
      case 'editar-comprador': return await dialogoComprador(estado.compradores.find((c) => c.id === id));
      case 'dia': return await abrirDia(btn.dataset.fecha);
      case 'ver-mas': return verMas(btn.dataset.lista);
      case 'ver-nota': return aviso(`📝 ${btn.dataset.nota}`);
      case 'resumen': return await abrirResumen(btn.dataset.mes);
      case 'ver-stock': return await abrirStock();
      case 'usar-ubicacion': {
        const form = btn.closest('form');
        if (!navigator.geolocation) throw new ErrorApi('Este navegador no da la ubicación');
        btn.disabled = true;
        navigator.geolocation.getCurrentPosition((pos) => {
          form.lat.value = pos.coords.latitude.toFixed(4).replace('.', ',');
          form.lon.value = pos.coords.longitude.toFixed(4).replace('.', ',');
          btn.disabled = false;
          aviso('Ubicación obtenida: pulsa Guardar');
        }, () => { btn.disabled = false; aviso('No se pudo obtener la ubicación', true); }, { enableHighAccuracy: false, timeout: 15000 });
        return;
      }
      case 'recargar': return refrescar();
      case 'acum-anio': {
        const d = Number(btn.dataset.d);
        estado.acumAnio += d;
        return await repintarAcumulado(btn.closest('.acumulado'), () => { estado.acumAnio -= d; });
      }
      case 'imprimir': return imprimirVista(btn.dataset.titulo ?? '');
      case 'clima-tramo': {   // en el sitio, sin repintar
        const sec = btn.closest('[data-clima]');
        estado.climaTramo = btn.dataset.tramo;
        for (const b of sec.querySelectorAll('[data-accion="clima-tramo"]')) {
          b.classList.toggle('activo', b === btn);
          b.setAttribute('aria-pressed', b === btn);
        }
        for (const d of sec.querySelectorAll('[data-clima-tramo]')) d.hidden = d.dataset.climaTramo !== estado.climaTramo;
        return;
      }
      case 'ventas-medida': estado.ventasMedida = btn.dataset.medida; return refrescar();
      case 'cal-modo': estado.cal.modo = btn.dataset.modo; return refrescar();
      case 'cal-mover': {
        const dir = Number(btn.dataset.dir);
        estado.cal.ref = estado.cal.modo === 'mes' ? sumarMeses(estado.cal.ref, dir) : sumarDias(estado.cal.ref, 7 * dir);
        return refrescar();
      }
      case 'preset': {
        const f = filtroActual();
        if (!f) return;
        [f.desde, f.hasta] = rangoPreset(btn.dataset.preset);
        f.preset = btn.dataset.preset;
        return refrescar();
      }
      case 'borrar-categoria':
        if (!confirm('¿Borrar la categoría?')) return;
        await api(`categorias.php?id=${id}`, { method: 'DELETE' });
        aviso('Categoría borrada');
        return refrescar();
      case 'jugar-arcade': return await jugarArcade(btn.dataset.juego);
      case 'ranking-modo': estado.rankingModo = btn.dataset.modo; estado.rankingDesp = 0; return refrescar();
      case 'ranking-mover': estado.rankingDesp = Math.min(0, estado.rankingDesp + Number(btn.dataset.dir)); return refrescar();
      case 'avatar': {
        const r = await api('auth.php?accion=avatar', { method: 'POST', body: { emoji: btn.dataset.emoji } });
        estado.emoji = r.emoji;
        pintarYo();
        aviso(`Avatar cambiado a ${r.emoji}`);
        return refrescar();
      }
      case 'entrar-como':
        return cambiarIdentidad(await api('auth.php?accion=entrar_como', { method: 'POST', body: { id } }));
      case 'volver':
        return cambiarIdentidad(await api('auth.php?accion=volver', { method: 'POST' }));
      case 'logout':
        await api('auth.php?accion=logout', { method: 'POST' });
        estado.usuario = null;
        return mostrarLogin();
    }
  } catch (e) {
    if (e.status !== 401) aviso(e.message, true);
  }
}

function filtroActual() {
  const v = $('#vista').dataset.vista;
  return { ventas: estado.filtroVentas, gastos: estado.filtroGastos, informes: estado.filtroInformes, puestas: estado.filtroPuestas }[v] ?? null;
}

function instalarEventos() {
  window.addEventListener('hashchange', () => { $$('dialog[open]').forEach((d) => d.close()); refrescar(); });

  $('#vista').addEventListener('click', (ev) => {
    const b = ev.target.closest('[data-accion]');
    if (b && !b.disabled) { ev.preventDefault(); accion(b); }
  });
  $('#suplantando').addEventListener('click', (ev) => {
    const b = ev.target.closest('[data-accion]');
    if (b && !b.disabled) accion(b);
  });
  $('#vista').addEventListener('keydown', (ev) => {
    if ((ev.key === 'Enter' || ev.key === ' ') && ev.target.matches('li[data-accion]')) { ev.preventDefault(); accion(ev.target); }
  });

  $('#vista').addEventListener('submit', async (ev) => {
    const form = ev.target;
    ev.preventDefault();
    if (form.matches('[data-filtro]')) {
      const f = filtroActual();
      if (!f) return;
      if (form.desde.value > form.hasta.value) { aviso('La fecha inicial es posterior a la final', true); return; }
      f.desde = form.desde.value; f.hasta = form.hasta.value; f.preset = null;
      if (form.comprador) f.comprador = form.comprador.value;
      if (form.categoria) f.categoria = form.categoria.value;
      refrescar();
      return;
    }
    if (form.dataset.form) {
      const botones = $$('button', form);
      botones.forEach((b) => { b.disabled = true; });
      try { await enviarAjustes(form); } catch (e) { if (e.status !== 401) aviso(e.message, true); }
      finally { botones.forEach((b) => { b.disabled = false; }); }
    }
  });

  // Deslizadores con su porcentaje al lado (<output name="…"> del mismo formulario).
  $('#vista').addEventListener('input', (ev) => {
    const o = ev.target.dataset?.rangoPct && ev.target.form?.elements[ev.target.dataset.rangoPct];
    if (o) o.value = `${ev.target.value} %`;
  });
  // Los selectores de filtro se aplican al momento.
  $('#vista').addEventListener('change', (ev) => {
    if (ev.target.matches('[data-mapa]')) { estado.mapaUsuario = ev.target.value; pintarMapa($('#mapa-calor')).catch(() => {}); return; }
    if (ev.target.matches('[data-acum-propios]')) {
      const antes = estado.acumSoloPropios;
      estado.acumSoloPropios = ev.target.checked;
      localStorage.setItem('ponedero-acum-propios', ev.target.checked ? '1' : '0');
      repintarAcumulado(ev.target.closest('.acumulado'), () => { estado.acumSoloPropios = antes; }).catch((e) => aviso(e.message, true));
      return;
    }
    if (ev.target.matches('[data-acum-sin-amort]')) {
      const antes = estado.acumSinAmort;
      estado.acumSinAmort = ev.target.checked;
      localStorage.setItem('ponedero-acum-sin-amort', ev.target.checked ? '1' : '0');
      repintarAcumulado(ev.target.closest('.acumulado'), () => { estado.acumSinAmort = antes; }).catch((e) => aviso(e.message, true));
      return;
    }
    if (ev.target.matches('[data-coste-sin-amort]')) {
      estado.costeSinAmort = ev.target.checked;
      localStorage.setItem('ponedero-coste-sin-amort', ev.target.checked ? '1' : '0');
      return refrescar();
    }
    if (ev.target.matches('[data-super-sin-amort]')) {
      estado.superSinAmort = ev.target.checked;
      localStorage.setItem('ponedero-super-sin-amort', ev.target.checked ? '1' : '0');
      return refrescar();
    }
    if (ev.target.matches('[data-balance-sin-amort]')) {
      estado.balanceSinAmort = ev.target.checked;
      localStorage.setItem('ponedero-balance-sin-amort', ev.target.checked ? '1' : '0');
      return refrescar();
    }
    if (ev.target.matches('[data-balance-propios]')) {
      estado.balanceSoloPropios = ev.target.checked;
      localStorage.setItem('ponedero-balance-propios', ev.target.checked ? '1' : '0');
      return refrescar();
    }
    if (ev.target.matches('[data-tipo-salida]')) { estado.salidasTipos[ev.target.dataset.tipoSalida] = ev.target.checked; return refrescar(); }
    if (ev.target.matches('[data-filtro] select')) ev.target.form.requestSubmit();
  });

  $('#form-login').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const form = ev.target;
    const err = $('#login-error');
    err.textContent = '';
    const btn = $('button', form);
    btn.disabled = true;
    try {
      const r = await api('auth.php?accion=login', { method: 'POST', body: { usuario: form.usuario.value, password: form.password.value } });
      form.password.value = '';
      localStorage.setItem('ponedero-usuario', r.usuario);
      fijarSesion(r);
      mostrarApp();
    } catch (e) {
      err.textContent = e.message;
    } finally {
      btn.disabled = false;
    }
  });

  $('#reintentar').addEventListener('click', arrancar);
}

/** Tras «entrar como» o «volver»: nueva identidad y a Inicio. */
function cambiarIdentidad(r) {
  fijarSesion(r);
  aviso(!r.real ? `De vuelta como ${r.usuario}` : r.real.id === r.id ? 'Modo usuario' : `Ahora eres ${r.usuario}`);
  if (location.hash !== '#inicio') location.hash = '#inicio';
  else refrescar();
}

function fijarSesion(r) {
  estado.real = r.real ?? null;
  const banda = $('#suplantando');
  banda.hidden = !estado.real;
  if (estado.real) {
    banda.innerHTML = estado.real.id === r.id
      ? `<span>👀 Modo usuario</span>
      <button type="button" class="btn btn-peq" data-accion="volver">Volver a administrador</button>`
      : `<span>👀 Estás como <b>${esc(r.emoji ?? '')} ${esc(r.usuario)}</b></span>
      <button type="button" class="btn btn-peq" data-accion="volver">Volver a ${esc(estado.real.nombre)}</button>`;
  }
  estado.usuario = r.usuario;
  estado.emoji = r.emoji ?? '';
  estado.id = r.id;
  estado.admin = !!r.admin;
  estado.avatares = r.avatares ?? [];
  estado.porPagina = r.por_pagina || 30;
  pintarYo();
  $$('.menu [data-admin]').forEach((a) => { a.hidden = !estado.admin; });
}

function pintarYo() {
  $('#yo').textContent = estado.usuario ? `${estado.emoji} ${estado.usuario}` : '';
}

async function mostrarLogin(msg = '') {
  $$('dialog').forEach((d) => d.close());
  $('#arranque').hidden = true;
  $('#app').hidden = true;
  $('#login').hidden = false;
  $('#login-error').textContent = msg;
  const sel = $('#form-login').usuario;
  try {
    const us = await api('auth.php?accion=usuarios');
    const ultimo = localStorage.getItem('ponedero-usuario');
    sel.innerHTML = '<option value="" disabled>¿Quién eres?</option>' + us.map((u) =>
      `<option value="${esc(u.nombre)}" ${u.nombre === ultimo ? 'selected' : ''}>${esc(u.emoji)} ${esc(u.nombre)}</option>`).join('');
    if (!us.some((u) => u.nombre === ultimo)) sel.value = '';
  } catch (e) {
    $('#login-error').textContent = e.message;
  }
  (sel.value ? $('#form-login').password : sel).focus();
}

function mostrarApp() {
  $('#arranque').hidden = true;
  $('#login').hidden = true;
  $('#app').hidden = false;
  if (!location.hash) history.replaceState(null, '', '#inicio');
  const atajo = !!ATAJOS[location.hash.slice(1)];       // entrando por un acceso directo: sin ventanas de bienvenida
  refrescar();
  if (!atajo) comprobarCampeones().then(async (j) => { await anunciarAdivina(j); await anunciarSemana(j); await avisarEncargos(); preguntarApuesta(j); });
}

async function arrancar() {
  $('#arranque').hidden = false;
  $('#reintentar').hidden = true;
  $('#arranque-msg').textContent = 'Cargando…';
  try {
    const r = await api('auth.php');
    if (r.autenticado) { fijarSesion(r); mostrarApp(); }
    else mostrarLogin();
  } catch (e) {
    $('#arranque-msg').textContent = e.message;
    $('#reintentar').hidden = false;
  }
}

if ('serviceWorker' in navigator && window.isSecureContext) {
  window.addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => {}));
}

instalarEventos();
arrancar();
