// Pantalla Puestas, con el mapa de calor de los últimos 12 meses.
import { api } from '../nucleo/api.js';
import { filtroInicial, htmlFiltroFechas, htmlListaPaginada } from '../nucleo/componentes.js';
import { estado } from '../nucleo/estado.js';
import { htmlGrafico, periodoEfectivo, serieTemporal } from '../nucleo/graficas.js';
import {
  $, deIso, diasEntre, docenas, esc, fmtFechaCorta, fmtNum, hoy, huevosTxt, lunesDe, sumarDias,
} from '../nucleo/util.js';
import { htmlClima, rellenarClima } from '../comun/clima.js';
import { htmlDiaSemana } from '../comun/diasemana.js';
import { htmlGallinas } from '../comun/gallinas.js';
import { filaEntrada } from '../comun/recibidos.js';
import { filaRecogida, recogidasPorDia } from '../comun/recogidas.js';

// Hitos del diario que se marcan en las gráficas con una línea vertical (hitos_puesta() de diario_lib.php).
const HITOS = {
  pienso: { emoji: '🌾', nombre: 'saco de pienso abierto' },
  limpieza: { emoji: '🧹', nombre: 'limpieza' },
  gallinas: { emoji: '🐔', nombre: 'altas y bajas de gallinas' },
};

/** Coloca los hitos sobre los puntos de una gráfica por días (dias = 1) o por semanas (dias = 7), en su día exacto. */
function hitosEnPuntos(hitos, puntos, dias) {
  return hitos.flatMap((h) => {
    const n = diasEntre(puntos[0].clave, h.fecha), i = Math.floor(n / dias);
    if (i < 0 || i >= puntos.length) return [];
    return [{ i, pos: (n + 0.5) / dias, clase: h.tipo, emoji: HITOS[h.tipo].emoji, texto: dias > 1 ? `${fmtFechaCorta(h.fecha)}: ${h.texto}` : h.texto }];
  });
}

export async function pintarMapa(sec) {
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

export async function vistaPuestas(el) {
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
        <button type="button" class="tarjeta cifra cifra-boton" data-accion="ver-records"><span class="etq">Mejor día <span class="ver-graf" aria-hidden="true">›</span></span><span class="val">${fmtNum(mejor.huevos)}</span><span class="det">${fmtFechaCorta(mejor.fecha)}<br>Ver récords</span></button>
      </div>`;
    const hitos = gallinas.hitos.filter((x) => x.fecha >= desde && x.fecha <= hasta);
    const tipos = Object.entries(HITOS).filter(([k]) => hitos.some((x) => x.tipo === k));
    // Huevos por gallina, un punto por día; sin dato (null) si no hay censo o aún no se ha recogido.
    const tasas = new Map(gallinas.dias.map((d) => [d.fecha, d]));
    const dec = (v) => v.toLocaleString('es-ES', { maximumFractionDigits: 2 });
    const porGallina = porDia.map((p) => {
      const t = tasas.get(p.clave);
      return { ...p, valor: t ? t.tasa : null, media: t?.media7 ?? null,
        extra: t ? [`${huevosTxt(t.huevos)} · ${fmtNum(t.gallinas)} ${t.gallinas === 1 ? 'gallina' : 'gallinas'}`, ...(t.media7 === null ? [] : [`Media de 7 días: ${dec(t.media7)}`])] : [] };
    });
    const conMedia = porGallina.some((p) => p.media !== null);
    const comun = { fmt: (v) => huevosTxt(v), fmtEje: (v) => fmtNum(v), pasoMin: 1, colValor: 'Huevos' };
    cuerpo = `
      ${tipos.length ? `<p class="g-sub hitos-ley">Líneas verticales: ${tipos.map(([k, t]) => `<span><i class="${k}"></i>${t.emoji} ${t.nombre}</span>`).join(' ')}</p>` : ''}
      ${tasas.size ? `<div class="grafico-bloque">
        <h2>Huevos por gallina y día</h2>
        <p class="g-sub">Huevos del día entre las gallinas que había: se puede comparar aunque cambie el número de gallinas.${conMedia ? ' La línea oscura es la media de los últimos 7 días.' : ''}</p>
        ${htmlGrafico({ titulo: 'Huevos por gallina y día', puntos: porGallina, hitos: hitosEnPuntos(hitos, porGallina, 1), media: conMedia, pasoMin: 0.1,
          fmt: (v) => (v === null ? 'Sin dato' : `${dec(v)} por gallina`), fmtEje: dec, colEtq: 'Día', colValor: 'Huevos por gallina' })}
      </div>` : ''}
      <div class="grafico-bloque">
        <h2>Huevos por semana</h2>
        <p class="g-sub">Semanas de lunes a domingo${porSemana.length && (porSemana[0].clave < desde || sumarDias(porSemana.at(-1).clave, 6) > hasta) ? '; la primera o la última pueden estar incompletas' : ''}.</p>
        ${htmlGrafico({ ...comun, titulo: 'Huevos puestos por semana', puntos: porSemana, hitos: hitosEnPuntos(hitos, porSemana, 7), colEtq: 'Semana' })}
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
    ${htmlDiaSemana(gallinas.semana)}
    ${estado.admin ? '<p class="pequeno suave">🌤️ La puesta comparada con la temperatura y la luz está en <a href="#gallinas">Informes → Gallinas</a>.</p>' : htmlClima()}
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
  if (estado.admin) return;   // los administradores tienen esta tarjeta en Informes → Gallinas
  // El tiempo llega aparte (Open-Meteo): la tarjeta se rellena sola cuando está (el nodo sigue siendo el mismo al mover la vista).
  rellenarClima($('[data-clima]', el), f);
}
