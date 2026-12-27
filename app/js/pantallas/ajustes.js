// Pantalla Ajustes: tarjetas que abren una ventana cada una.
import { api, ErrorApi } from '../nucleo/api.js';
import { abrirDialogo, porPagina } from '../nucleo/componentes.js';
import {
  cargarAjustes, cargarCategorias, cargarCompradores, estado, opcionesPrecio, preciosPosibles,
} from '../nucleo/estado.js';
import { refrescar } from '../nucleo/router.js';
import { fijarSesion } from '../nucleo/sesion.js';
import { $$, aviso, esc, euros, eurosPlano, fmtAnios, fmtDias, fmtFecha, hoy, parseEuros, sumarDias } from '../nucleo/util.js';
import { emojiSaco } from '../comun/gastos.js';

export async function dialogoComprador(c = null) {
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

// Ajustes: una tarjeta con secciones; cada una abre su ventana (estado.ajustesVentana). La ventana es un <dialog>
// dentro de la vista, así que comparte los manejadores de #vista (data-accion, data-form…) y, al refrescar tras
// guardar algo, se vuelve a pintar abierta (refrescar() la abre y conserva su scroll).
const SECCIONES_AJUSTES = {
  perfil: { emoji: '👤', titulo: 'Perfil', desc: 'Nombre, avatar, contraseña, listas y sesión', html: ventanaPerfil },
  gallinero: { emoji: '🐔', titulo: 'Gallinero', desc: 'Categorías de gasto, sacos, tareas y ubicación', html: ventanaGallinero, admin: true },
  juego: { emoji: '🏆', titulo: 'Gamificación', desc: 'Apuestas, huevo de oro y Arcade', html: ventanaJuego, admin: true },
  ventas: { emoji: '💶', titulo: 'Ventas', desc: 'Precios por docena, supermercado, compradores y enlaces de las hueveras', html: ventanaVentas, admin: true },
  admin: { emoji: '🛠️', titulo: 'Administración', desc: 'Usuarios: altas, contraseñas, roles y bajas', html: ventanaAdmin, admin: true },
  copias: { emoji: '🛡️', titulo: 'Copias de seguridad', desc: 'Descargar, copias automáticas y restaurar', html: ventanaCopias, admin: true },
  docs: { emoji: '📚', titulo: 'Documentación', desc: 'Documentos del proyecto en GitHub (método AIDD)', html: ventanaDocs, admin: true },
};

export async function vistaAjustes(el) {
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
    ${otro ? '' : `<section class="seccion-ventana">
      <h3>Tu nombre</h3>
      <form class="filtro" data-form="nombre">
        <label>Nombre <input name="nombre" maxlength="40" required value="${esc(estado.usuario)}" autocomplete="off"></label>
        <button class="btn btn-primario" type="submit">Guardar</button>
      </form>
      <p class="pequeno suave">Es también el nombre con el que entras en la app. Lo que ya has apuntado sigue siendo tuyo.</p>
    </section>`}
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
export function dialogoUsuario(u = null) {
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
  const [a, , { compradores }] = await Promise.all([cargarAjustes(true), cargarCompradores(), api('enlaces.php?resumen=1')]);
  const fechas = compradores.flatMap((c) => c.fechas);   // de los enlaces en vigor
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
      <h3>🔗 Enlaces de las hueveras</h3>
      <form class="filtro" data-form="enlaces-dias" data-fechas="${esc(fechas.join())}">
        <label>Vigencia (días) <input type="number" name="dias" min="0" max="365" step="1" required value="${esc(a.enlaces_dias)}"></label>
        <button class="btn btn-primario" type="submit">Guardar</button>
      </form>
      <p class="pequeno suave">Cada enlace se anula solo cuando pasan estos días desde que se creó (21 = 3 semanas). Con 0 no caducan. El cambio vale también para los enlaces ya creados.</p>
      ${fechas.length ? `<form class="filtro" data-form="enlaces-anular">
        <label style="flex:1 1 100%">Anular los enlaces de <select name="comprador">
          <option value="" selected disabled>Elige un comprador</option>
          <option value="todos" data-n="${fechas.length}">Todos los compradores (${fechas.length})</option>
          ${compradores.map((c) => `<option value="${c.id}" data-n="${c.fechas.length}">${esc(c.nombre)} (${c.fechas.length})</option>`).join('')}
        </select></label>
        <button class="btn btn-peligro" type="submit">Anular enlaces</button>
      </form>
      <p class="pequeno suave">Entre paréntesis, los enlaces que funcionan ahora. Las ventas no cambian.</p>` : '<p class="pequeno suave">Ahora no hay ningún enlace en vigor.</p>'}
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
      <h3>🔔 Tareas: cada cuánto</h3>
      <form class="rejilla" data-form="tareas">
        <label>🧹 Limpiar el gallinero (meses) <input type="number" name="limpieza" min="0" max="24" step="1" required value="${esc(a.tarea_limpieza_meses)}"></label>
        <label>💧 Revisar el agua (días) <input type="number" name="agua" min="0" max="365" step="1" required value="${esc(a.tarea_agua_dias)}"></label>
        <label>🌽 Revisar la comida (días) <input type="number" name="comida" min="0" max="365" step="1" required value="${esc(a.tarea_comida_dias)}"></label>
        <p class="pequeno suave">Inicio avisa a toda la familia cuando toca. Con 0 no hay recordatorio. Las limpiezas quedan en el diario.</p>
        <div class="botonera"><button class="btn btn-primario" type="submit">Guardar</button></div>
      </form>
    </section>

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
export function trasRestaurar(r) {
  alert(`✅ Datos restaurados: ${r.recogidas} recogidas y ${r.ventas} ventas${r.ultima ? `; la última recogida es del ${fmtFecha(r.ultima)}` : ''}.\n\nSi no era la copia buena, en Ajustes → Copias de seguridad tienes «Lo que había antes de restaurar» para deshacerlo.`);
  location.reload();
}

export async function enviarAjustes(form) {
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
  } else if (tipo === 'tareas') {
    if (!form.reportValidity()) return;
    estado.ajustes = await api('ajustes.php', { method: 'PUT', body: {
      tarea_limpieza_meses: Number(form.limpieza.value), tarea_agua_dias: Number(form.agua.value), tarea_comida_dias: Number(form.comida.value),
    } });
    aviso('Tareas guardadas');
  } else if (tipo === 'enlaces-dias') {
    if (!form.reportValidity()) return;
    const dias = Number(form.dias.value);
    const n = dias ? form.dataset.fechas.split(',').filter((f) => f && sumarDias(f, dias) < hoy()).length : 0;
    if (n && !confirm(`Con ${fmtDias(dias)} de vigencia ${n === 1 ? 'se anula ahora 1 enlace' : `se anulan ahora ${n} enlaces`}, y no se puede deshacer. ¿Seguir?`)) return;
    estado.ajustes = await api('ajustes.php', { method: 'PUT', body: { enlaces_dias: dias } });
    aviso('Vigencia guardada');
  } else if (tipo === 'enlaces-anular') {
    const o = form.comprador.selectedOptions[0];
    if (!o?.value) throw new ErrorApi('Elige un comprador');
    const n = Number(o.dataset.n), quien = o.value === 'todos' ? 'todos los compradores' : o.text.replace(/ \(\d+\)$/, '');
    if (!confirm(`¿Anular ${n === 1 ? 'el enlace' : `los ${n} enlaces`} de ${quien}? Quien ${n === 1 ? 'lo' : 'los'} tenga dejará de ver los huevos. No se puede deshacer.`)) return;
    const { anulados } = await api(`enlaces.php?comprador_id=${o.value}`, { method: 'DELETE' });
    aviso(anulados === 1 ? '1 enlace anulado' : `${anulados} enlaces anulados`);
  } else if (tipo === 'vida') {
    await api('categorias.php', { method: 'PUT', body: { id: Number(form.dataset.id), vida_anios: Number(form.vida.value) } });
    aviso('Vida útil guardada');
  } else if (tipo === 'nombre') {
    const antes = estado.usuario;
    const r = await api('auth.php?accion=nombre', { method: 'POST', body: { nombre: form.nombre.value } });
    fijarSesion(r);
    estado.personas = null;                                     // la lista guardada lleva el nombre anterior
    if (localStorage.getItem('ponedero-usuario') === antes) localStorage.setItem('ponedero-usuario', r.usuario);   // el que propone la pantalla de entrada
    aviso(`Ahora te llamas ${r.usuario}`);
  } else if (tipo === 'ubicacion') {
    const num = (x) => x.trim().replace(',', '.');
    estado.ajustes = await api('ajustes.php', { method: 'PUT', body: { lat: num(form.lat.value), lon: num(form.lon.value) } });
    estado.tiempo.clear();
    aviso('Ubicación guardada');
  } else if (tipo === 'adivina') {
    if (!form.reportValidity()) return;
    await api('juego.php?accion=adivina', { method: 'POST', body: { huevos: Number(form.huevos.value), para: form.dataset.para } });
    aviso('🔮 ¡Apuesta guardada!');
  } else if (tipo === 'semana') {
    if (!form.reportValidity()) return;
    await api('juego.php?accion=semana', { method: 'POST', body: { huevos: Number(form.huevos.value), para: form.dataset.para } });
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
