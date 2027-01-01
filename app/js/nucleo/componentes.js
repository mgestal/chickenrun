// Piezas de interfaz para cualquier pantalla: diálogo, campos, listas con «Ver más» y filtro de fechas.
import { estado } from './estado.js';
import { $, $$, esc, finMes, fmtFechaCorta, hoy, inicioMes, sumarDias, sumarMeses } from './util.js';

/** Ventana solo para leer, con título, subtítulo y ✕ (como la de las hueveras). html y sub ya van escapados. */
export function abrirVentana({ titulo, sub = '', html }) {
  const dlg = document.createElement('dialog');
  dlg.className = 'stock-graf';
  dlg.innerHTML = `
    <div class="sg-cab">
      <div><h2>${esc(titulo)}</h2>${sub ? `<p class="pequeno suave">${sub}</p>` : ''}</div>
      <button type="button" class="btn btn-icono" data-v="cerrar" aria-label="Cerrar">✕</button>
    </div>
    <div class="sg-cuerpo">${html}</div>`;
  document.body.append(dlg);
  dlg.addEventListener('close', () => dlg.remove());
  dlg.addEventListener('click', (ev) => { if (ev.target === dlg || ev.target.closest('[data-v="cerrar"]')) dlg.close(); });
  dlg.showModal();
  return dlg;
}

/** Pestañas de una pantalla: enlaces #clave que atiende el router. tabs: {clave: texto}. */
export const htmlPestanas = (tabs, activa) => `<div class="chips pestanas">${Object.entries(tabs).map(([k, t]) =>
  `<a class="chip ${k === activa ? 'activo' : ''}" href="#${k}" ${k === activa ? 'aria-current="page"' : ''}>${t}</a>`).join('')}</div>`;

/** Imprime solo `caja` (un nodo suelto) y lo quita al terminar. */
export async function imprimirCaja(caja) {
  $('.impresion')?.remove();
  caja.classList.add('impresion');
  document.body.append(caja);
  document.body.classList.add('imprimiendo');
  window.addEventListener('afterprint', () => { caja.remove(); document.body.classList.remove('imprimiendo'); }, { once: true });
  await Promise.all($$('img', caja).map((i) => i.decode().catch(() => {})));
  window.print();
}

/**
 * Abre un diálogo con formulario. `guardar(form, dlg)` puede lanzar; el error se muestra dentro.
 * `borrar` (opcional) muestra un botón de borrar con confirmación.
 * `tono`: puesta | venta | entrada | gasto → color del botón Guardar.
 */
export function abrirDialogo({ titulo, html, guardar, borrar, alAbrir, textoGuardar = 'Guardar', tono = null }) {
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
export function campoCantidad(huevos = 12) {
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

export const leerCantidad = (form) => (parseInt(form.cant_n.value, 10) || 0) * parseInt(form.cant_u.value, 10);

/** « · 🦊 Ana» si el registro tiene autor. */
export const autorTxt = (x) => (x?.autor ? ` · ${esc(x.autor_emoji)} ${esc(x.autor)}` : '');

/** Elementos por página de las listas (Ajustes → Administración; llega con la sesión). */
export const porPagina = () => estado.porPagina || 30;

/**
 * Lista que muestra los porPagina() primeros elementos; «Ver más» añade otros tantos. Vuelve al principio si cambia
 * la firma (el filtro). `envolver` recibe el HTML de las filas (por defecto, una <ul class="lista">).
 */
export function htmlListaPaginada(clave, firma, items, fila, envolver = (h) => `<ul class="lista">${h}</ul>`) {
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
export function verMas(clave) {
  const l = estado.listas[clave];
  const caja = $(`[data-lista="${clave}"]`);
  if (!l || !caja) return;
  l.n += porPagina();
  caja.outerHTML = htmlLista(clave);
}

export const tituloDia = (f) => { const t = fmtFechaCorta(f); return t.charAt(0).toUpperCase() + t.slice(1); };
export const campoFecha = (f, dia, max = true) => (dia
  ? `<input type="hidden" name="fecha" value="${f}">`
  : `<label>Fecha <input type="date" name="fecha" value="${f}" ${max ? `max="${hoy()}"` : ''} required></label>`);

export function rangoPreset(p) {
  const h = hoy();
  switch (p) {
    case 'mes': return [inicioMes(h), finMes(h)];
    case '30': return [sumarDias(h, -29), h];   // como el semáforo de Informes
    case 'mes-ant': { const m = sumarMeses(h, -1); return [m, finMes(m)]; }
    case 'anio': return [`${h.slice(0, 4)}-01-01`, `${h.slice(0, 4)}-12-31`];
    case 'todo': return ['2000-01-01', '2099-12-31'];
    default: return [inicioMes(h), finMes(h)];
  }
}
export function htmlFiltroFechas(f, extra = '', acciones = '') {
  const presets = [['mes', 'Este mes'], ['30', '30 días', 'Últimos 30 días'], ['mes-ant', 'Mes anterior'], ['anio', 'Este año'], ['todo', 'Todo']];
  const chips = `<div class="chips presets">${presets.map(([k, t, largo]) => `<button class="chip ${f.preset === k ? 'activo' : ''}" data-accion="preset" data-preset="${k}"${largo ? ` title="${largo}" aria-label="${largo}"` : ''}>${t}</button>`).join('')}</div>`;
  return `
    ${acciones ? `<div class="presets-fila">${chips}<div class="presets-acciones">${acciones}</div></div>` : chips}
    <form class="filtro filtro-fechas" data-filtro>
      <label class="fecha">Desde <input type="date" name="desde" value="${f.desde}" required></label>
      <label class="fecha">Hasta <input type="date" name="hasta" value="${f.hasta}" required></label>
      ${extra}
      <button class="btn btn-lupa" type="submit" aria-label="Filtrar" title="Filtrar">🔍</button>
    </form>`;
}
export function filtroInicial() {
  const [desde, hasta] = rangoPreset('mes');
  return { desde, hasta, preset: 'mes' };
}

/** Informes: frescura de lo entregado (ventas, regalos y autoconsumo) por grado y por comprador. */
/** Cabecera de tabla con versión abreviada para pantallas estrechas (≤ 480 px). */
export const thCorto = (largo, corto) => `<span class="th-largo">${largo}</span><span class="th-corto" aria-hidden="true">${corto}</span>`;
