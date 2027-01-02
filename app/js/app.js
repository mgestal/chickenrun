// Chicken Run (por dentro, «ponedero»): arranque, acciones y eventos. Une las pantallas; ningún otro módulo lo importa.
import { alCaducarSesion, api, ErrorApi } from './nucleo/api.js';
import { htmlPestanas, rangoPreset, verMas } from './nucleo/componentes.js';
import { estado } from './nucleo/estado.js';
import { configurarRutas, refrescar } from './nucleo/router.js';
import { cambiarIdentidad, fijarSesion, mostrarLogin, pintarYo } from './nucleo/sesion.js';
import { $, $$, aviso, hoy, inicioMes, sumarDias, sumarMeses } from './nucleo/util.js';
import { anunciarAdivina, anunciarSemana, preguntarApuesta } from './comun/apuestas.js';
import { jugarArcade } from './comun/arcade.js';
import { celebracion, comprobarCampeones } from './comun/celebraciones.js';
import { abrirFichaComprador, dialogoComprador } from './comun/comprador.js';
import { abrirDia, registrarDialogosDia } from './comun/dia.js';
import { abrirEntradaDiario, dialogoNota } from './comun/diario.js';
import { abrirTodosPedidos, avisarEncargos, dialogoPedido } from './comun/encargos.js';
import { abrirEnlaceHuevera } from './comun/enlace.js';
import { dialogoGallinas } from './comun/gallinas.js';
import { dialogoGallo } from './comun/gallos.js';
import { dialogoGasto } from './comun/gastos.js';
import { dialogoEntrada } from './comun/recibidos.js';
import { dialogoPuesta } from './comun/recogidas.js';
import { abrirResumen } from './comun/resumen.js';
import { dialogoAutoconsumo, dialogoVenta } from './comun/salidas.js';
import { abrirParticipantes } from './comun/participantes.js';
import { abrirRecords } from './comun/records.js';
import { abrirStock } from './comun/stock.js';
import { deshacerTarea, marcarTarea } from './comun/tareas.js';
import { dialogoUsuario, enlaceMapa, enviarAjustes, trasRestaurar, vistaAjustes } from './pantallas/ajustes.js';
import { vistaAlmacen } from './pantallas/almacen.js';
import { vistaCalendario } from './pantallas/calendario.js';
import { vistaDiario } from './pantallas/diario.js';
import { dialogoApunte, vistaNotas } from './pantallas/notas.js';
import { vistaGastos } from './pantallas/gastos.js';
import { imprimirInformes, INFORMES_TABS, repintarAcumulado, vistaInformes } from './pantallas/informes.js';
import { vistaInicio } from './pantallas/inicio.js';
import { JUEGOS_TABS, vistaJuegos } from './pantallas/juegos.js';
import { pintarMapa, vistaPuestas } from './pantallas/puestas.js';
import { vistaVentas } from './pantallas/salidas.js';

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

const GASTOS_TABS = { almacen: '🏪 Almacén', compras: '🧾 Compras' };

/** Gastos, en dos pestañas: Almacén y Compras. */
async function vistaGastosAlmacen(el) {
  await (estado.gastosTab === 'almacen' ? vistaAlmacen : vistaGastos)(el);
  el.insertAdjacentHTML('afterbegin', htmlPestanas(GASTOS_TABS, estado.gastosTab));
}

/** Calendario por mes o por semana, las notas y, para los administradores, el diario del mes. */
async function vistaCalendarioDiario(el) {
  if (!estado.admin && estado.cal.modo === 'diario') estado.cal.modo = 'mes';
  const { modo } = estado.cal;
  await ({ diario: vistaDiario, notas: vistaNotas }[modo] ?? vistaCalendario)(el);
  const chips = [['mes', 'Mes'], ['semana', 'Semana'], ...(estado.admin ? [['diario', '📓 Diario']] : []), ['notas', '📌 Notas']];
  el.insertAdjacentHTML('afterbegin', `<div class="chips">${chips.map(([k, t]) =>
    `<button type="button" class="chip ${k === modo ? 'activo' : ''}" data-accion="cal-modo" data-modo="${k}" aria-pressed="${k === modo}">${t}</button>`).join('')}</div>`);
}

/** Cambia entre mes, semana, diario y notas sin perder el mes que se estaba viendo. */
function modoCalendario(modo) {
  const { cal } = estado;
  if (modo === 'diario') estado.diarioMes = inicioMes(cal.ref > hoy() ? hoy() : cal.ref);
  else if (cal.modo === 'diario' && inicioMes(cal.ref) !== estado.diarioMes) cal.ref = estado.diarioMes === inicioMes(hoy()) ? hoy() : estado.diarioMes;
  cal.modo = modo;
}

/** #hash → [pantalla, función que deja elegida su pestaña]. */
const PESTANAS = {
  ...Object.fromEntries(Object.keys(JUEGOS_TABS).map((k) => [k, ['juegos', () => { estado.juegosTab = k; }]])),
  ...Object.fromEntries(Object.keys(GASTOS_TABS).map((k) => [k, ['gastos', () => { estado.gastosTab = k; }]])),
  ...Object.fromEntries(Object.keys(INFORMES_TABS).map((k) => [k, ['informes', () => { estado.informesTab = k; }]])),
  sacos: ['gastos', () => { estado.gastosTab = 'almacen'; }],   // Almacén se llamaba Sacos
  diario: ['calendario', () => modoCalendario('diario')],
  notas: ['calendario', () => modoCalendario('notas')],
};

const VISTAS = {
  inicio: { titulo: 'Inicio', render: vistaInicio },
  calendario: { titulo: 'Calendario', render: vistaCalendarioDiario },
  puestas: { titulo: 'Puestas', render: vistaPuestas },
  ventas: { titulo: 'Salidas', render: vistaVentas, admin: true },   // ventas, regalos y autoconsumo
  gastos: { titulo: 'Gastos', render: vistaGastosAlmacen, admin: true },   // y Almacén: sacos (pienso, saneamiento) e inmovilizado
  informes: { titulo: 'Informes', render: vistaInformes },
  juegos: { titulo: 'Juegos', render: vistaJuegos },   // apuestas, arcade y ranking (#ranking y #apuestas abren su pestaña)
  ajustes: { titulo: 'Ajustes', render: vistaAjustes },
};

// Accesos directos del manifest (mantener pulsado el icono de la app): #nombre → ventana que abren.
const ATAJOS = { apuntar: () => dialogoPuesta(), autoconsumo: () => dialogoAutoconsumo() };

async function accion(btn) {
  const a = btn.dataset.accion;
  const id = Number(btn.dataset.id);
  try {
    switch (a) {
      case 'nueva-puesta': return await dialogoPuesta();
      case 'nueva-venta': return await dialogoVenta(null, null, false, null, null, btn.dataset.origen ? { origen: btn.dataset.origen } : null);
      case 'nuevo-regalo': return await dialogoVenta(null, null, false, null, 'regalo');
      case 'para-casa': return await dialogoAutoconsumo(undefined, false, null, btn.dataset.origen);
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
      case 'nuevo-apunte': return dialogoApunte();
      case 'editar-apunte': return dialogoApunte(estado.cache.notas.get(id));
      case 'nueva-nota': return await dialogoNota();
      case 'diario-entrada': return await abrirEntradaDiario(estado.cache.diario[id]);
      case 'diario-mover': estado.diarioMes = sumarMeses(estado.diarioMes, Number(btn.dataset.dir)); return refrescar();
      case 'gallinas-alta': return await dialogoGallinas(null, 'alta');
      case 'gallinas-baja': return await dialogoGallinas(null, 'baja');
      case 'editar-gallinas': return await dialogoGallinas(estado.cache.gallinas.get(id));
      case 'nuevo-gallo': return await dialogoGallo();
      case 'editar-gallo': return await dialogoGallo(estado.cache.gallos.get(id));
      case 'nuevo-usuario': return dialogoUsuario();
      case 'editar-usuario': return dialogoUsuario(estado.cache.usuarios?.get(id));
      case 'ajustes-ventana': estado.ajustesVentana = btn.dataset.ventana; return refrescar();
      case 'ajustes-cerrar': return btn.closest('dialog').close();
      case 'nuevo-pedido': return await dialogoPedido();
      case 'editar-pedido': return await dialogoPedido(estado.cache.pedidos.get(id));
      case 'enlace-huevera': return await abrirEnlaceHuevera(id);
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
      case 'ficha-comprador': return await abrirFichaComprador(id);
      case 'dia': return await abrirDia(btn.dataset.fecha);
      case 'ver-mas': return verMas(btn.dataset.lista);
      case 'ver-nota': return aviso(`📝 ${btn.dataset.nota}`);
      case 'resumen': return await abrirResumen(btn.dataset.mes);
      case 'ver-stock': return await abrirStock();
      case 'ver-records': return await abrirRecords();
      case 'ver-participantes': return abrirParticipantes(estado.cache.podio);
      case 'usar-ubicacion': {
        const form = btn.closest('form');
        if (!navigator.geolocation) throw new ErrorApi('Este navegador no da la ubicación');
        btn.disabled = true;
        navigator.geolocation.getCurrentPosition((pos) => {
          form.lat.value = pos.coords.latitude.toFixed(4).replace('.', ',');
          form.lon.value = pos.coords.longitude.toFixed(4).replace('.', ',');
          btn.disabled = false;
          enlaceMapa(form);
          aviso('Ubicación obtenida: pulsa Guardar');
        }, () => { btn.disabled = false; aviso('No se pudo obtener la ubicación', true); }, { enableHighAccuracy: false, timeout: 15000 });
        return;
      }
      case 'tarea-hecha': return await marcarTarea(btn.dataset.tarea);
      case 'tarea-deshacer': return await deshacerTarea(id);
      case 'recargar': return refrescar();
      case 'anio-mover': estado.anioResumen += Number(btn.dataset.d); return refrescar();
      case 'imprimir': btn.disabled = true; try { return await imprimirInformes(btn.dataset.titulo ?? ''); } finally { btn.disabled = false; }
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
      case 'cal-modo': modoCalendario(btn.dataset.modo); return refrescar();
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

  // Deslizadores con su porcentaje al lado (<output name="…"> del mismo formulario) y enlace al mapa de la ubicación.
  $('#vista').addEventListener('input', (ev) => {
    const o = ev.target.dataset?.rangoPct && ev.target.form?.elements[ev.target.dataset.rangoPct];
    if (o) o.value = `${ev.target.value} %`;
    if (ev.target.form?.dataset.form === 'ubicacion') enlaceMapa(ev.target.form);
  });
  // Los selectores de filtro se aplican al momento.
  $('#vista').addEventListener('change', (ev) => {
    if (ev.target.matches('[data-mapa]')) { estado.mapaUsuario = ev.target.value; pintarMapa($('#mapa-calor')).catch(() => {}); return; }
    if (ev.target.matches('[data-acum-anio]')) {
      const sel = ev.target, antes = estado.acumAnio;
      estado.acumAnio = sel.value === 'ultimos' ? 'ultimos' : Number(sel.value);
      repintarAcumulado(sel.closest('.acumulado'), () => { estado.acumAnio = antes; sel.value = antes; }).catch((e) => aviso(e.message, true));
      return;
    }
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
    if (ev.target.matches('[data-gasto-con-amort]')) {
      estado.gastoConAmort = ev.target.checked;
      localStorage.setItem('ponedero-gasto-con-amort', ev.target.checked ? '1' : '0');
      refrescar();
      return;
    }
    if (ev.target.matches('[data-anio-con-inmov]')) {
      estado.anioConInmov = ev.target.checked;
      localStorage.setItem('ponedero-anio-con-inmov', ev.target.checked ? '1' : '0');
      return refrescar();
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

alCaducarSesion(mostrarLogin);
configurarRutas({ vistas: VISTAS, atajos: ATAJOS, pestanas: PESTANAS });
registrarDialogosDia({ dialogoPuesta, dialogoAutoconsumo, dialogoVenta, dialogoEntrada, dialogoNota, abrirEntradaDiario });
instalarEventos();
window.ponederoListo = true;   // index.html deja de vigilar los fallos de carga
arrancar();
