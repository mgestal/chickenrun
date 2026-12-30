// Informes → Resúmenes: los botones del resumen del mes (resumen.js) y el año entero (anio_lib.php).
import { api } from '../nucleo/api.js';
import { estado } from '../nucleo/estado.js';
import { htmlGrafico } from '../nucleo/graficas.js';
import {
  $, claseDocenas, dec, deIso, diaMes, diasEntre, docenas, esc, euros, fmtFecha, fmtNum, hoy, htmlDocenas, huevosDebajo, huevosTxt, inicioMes,
  nombreMes, sumarMeses,
} from '../nucleo/util.js';
import { htmlParticipantes } from './participantes.js';
import { cargarTiempo, fmtTemp, fuenteTiempo } from './tiempo.js';

const DESTINOS = [['vendidos', 'Vendidos', 'd-vend'], ['regalados', 'Regalados', 'd-reg'], ['autoconsumo', 'Comidos en casa', 'd-auto'], ['descartados', 'Descartados', 'd-desc']];
const MESES = Array.from({ length: 12 }, (_, i) => new Date(2025, i, 1).toLocaleDateString('es-ES', { month: 'long' }));
const mayus = (t) => t.charAt(0).toUpperCase() + t.slice(1);
const plural = (n, uno, varios) => `${fmtNum(n)} ${n === 1 ? uno : varios}`;
const item = (emoji, titulo, cuerpo) => `<div class="res-item"><span class="res-emoji">${emoji}</span><div><div class="res-tit">${titulo}</div>${cuerpo}</div></div>`;

/** Pinta en el los dos resúmenes. ‹ › (acción «anio-mover») cambia estado.anioResumen; sin elegir, lo decide el servidor. */
export async function pintarResumenes(el, cabecera = '') {
  const r = await api(`informes.php?tipo=anio${estado.anioResumen ? `&anio=${estado.anioResumen}` : ''}`);
  estado.anioResumen = r.anio;
  // El dinero y los compradores, solo para administradores: informes.php se los niega a los demás.
  const balance = (a, b) => api(`informes.php?tipo=balance&desde=${a}&hasta=${b}`);
  const [bal, comp, balAnt] = estado.admin ? await Promise.all([
    balance(r.desde, `${r.anio}-12-31`),
    api(`informes.php?tipo=compradores&desde=${r.desde}&hasta=${r.anio}-12-31`),
    r.anterior?.completo ? balance(r.anterior.desde, r.anterior.hasta) : null,
  ]) : [];
  const mesAnt = sumarMeses(inicioMes(hoy()), -1);
  el.innerHTML = `${cabecera}
    <section class="tarjeta bloque">
      <h2>📅 Resumen del mes</h2>
      <div class="botonera">
        <button class="btn" data-accion="resumen" data-mes="${hoy().slice(0, 7)}">${esc(nombreMes(hoy()))} (en curso)</button>
        <button class="btn" data-accion="resumen" data-mes="${mesAnt.slice(0, 7)}">${esc(nombreMes(mesAnt))}</button>
      </div>
    </section>
    <section class="tarjeta bloque anio-resumen">
      <div class="cabecera-bloque"><h2>🎉 Vuestro año</h2>
        <div class="nav-anio">
          <button class="btn btn-peq" data-accion="anio-mover" data-d="-1" ${r.anio <= r.primer_anio ? 'disabled' : ''} aria-label="Año anterior">‹</button>
          <b>${r.anio}</b>
          <button class="btn btn-peq" data-accion="anio-mover" data-d="1" ${r.anio >= r.ultimo_anio ? 'disabled' : ''} aria-label="Año siguiente">›</button></div></div>
      ${r.en_curso ? `<p class="g-sub">Año en curso, hasta hoy.</p>` : ''}
      ${r.datos_desde ? `<p class="g-sub">Las recogidas se apuntan desde el ${esc(fmtFecha(r.datos_desde))}.</p>` : ''}
      ${htmlHuevos(r)}
    </section>
    ${htmlComparacion(r, bal, balAnt)}
    ${htmlDestino(r, comp)}
    ${bal ? htmlDinero(bal) : ''}
    ${htmlGallinero(r)}
    ${htmlFamilia(r)}`;
  rellenarTiempo($('[data-anio-tiempo]', el), r);   // sin await: el tiempo puede tardar (Open-Meteo)
}

function htmlHuevos(r) {
  if (!r.huevos) return `<p class="vacio">No hay recogidas apuntadas en ${r.anio}.</p>`;
  const { dia, semana, mes } = r.records, A = r.anterior;
  const grafica = htmlGrafico({
    titulo: `Huevos de cada mes de ${r.anio}`, colValor: String(r.anio), serie2: A ? String(A.anio) : undefined,
    puntos: r.meses.map((n, i) => ({ corto: mayus(MESES[i].slice(0, 3)), largo: mayus(MESES[i]), valor: n, valor2: A?.meses[i] })),
    fmt: huevosTxt, fmtEje: fmtNum,
  });
  const veces = (x) => (x.repetido ? ` <span class="suave">(y ${x.repetido === 1 ? 'otra vez' : `otras ${fmtNum(x.repetido)} veces`})</span>` : '');
  return `
      <div class="cifras">
        <div class="tarjeta cifra destacada"><div class="etq">Huevos</div><div class="${claseDocenas(r.huevos)}">${htmlDocenas(r.huevos)}</div><div class="det">${huevosDebajo(r.huevos)}</div></div>
        <div class="tarjeta cifra"><div class="etq">Al día</div><div class="val">${dec(r.media)}</div><div class="det">huevos de media</div></div>
        <div class="tarjeta cifra"><div class="etq">Por gallina</div><div class="val">${r.por_gallina === null ? '—' : fmtNum(Math.round(r.por_gallina))}</div>
          <div class="det">${r.por_gallina === null ? 'sin gallinas en el censo' : `huevos, con ${dec(r.gallinas)} gallinas de media`}</div></div>
        <div class="tarjeta cifra"><div class="etq">Seguidos</div><div class="val">${fmtNum(r.records.racha.dias)}</div><div class="det">${r.records.racha.dias === 1 ? 'día' : 'días'} con huevos sin fallar</div></div>
      </div>
      <h3>Huevos de cada mes</h3>
      ${grafica}
      <div class="anio-items">
        ${item('☀️', 'Mejor día', `<div><b class="c-puesta">${huevosTxt(dia.huevos)}</b> · ${esc(diaMes(dia.desde))}${veces(dia)}</div>`)}
        ${item('📅', 'Mejor semana', `<div><b class="c-puesta">${docenas(semana.huevos)}</b> · ${esc(diaMes(semana.desde))} – ${esc(diaMes(semana.hasta))}${veces(semana)}</div>`)}
        ${item('🗓️', 'Mejor mes', `<div><b class="c-puesta">${docenas(mes.huevos)}</b> · ${esc(MESES[deIso(mes.desde).getMonth()])}${veces(mes)}</div>`)}
      </div>`;
}

/** Frente al año anterior: los totales, solo si está completo; las medias, siempre. bueno: 1 si subir es bueno, −1 si es malo, 0 neutro. */
function htmlComparacion(r, bal, balAnt) {
  const A = r.anterior;
  if (!A || !r.huevos) return '';
  const fila = (txt, antes, ahora, fmt, bueno = 1, enEuros = false) => {
    if (antes === null || ahora === null) return '';
    const d = ahora - antes, p = antes ? Math.round(d / Math.abs(antes) * 100) : null;
    const nada = enEuros ? !d : !p;
    const cambio = !d ? '=' : enEuros ? `${d > 0 ? '▲' : '▼'} ${euros(Math.abs(d))}` : p === null ? 'nuevo' : p ? `${p > 0 ? '▲' : '▼'} ${Math.abs(p)} %` : '=';
    return `<tr><td>${txt}</td><td>${fmt(antes)}</td><td><b>${fmt(ahora)}</b></td><td class="${!bueno || (nada && p !== null) ? 'suave' : (d > 0) === (bueno > 0) ? 'positivo' : 'negativo'}">${cambio}</td></tr>`;
  };
  const doc = (n) => (n >= 12 ? `${dec(n / 12)} doc.` : huevosTxt(n));
  return `
    <section class="tarjeta bloque anio-comparado">
      <h2>⚖️ Frente a ${A.anio}</h2>
      <p class="g-sub">${!A.completo ? `En ${A.anio} las recogidas se apuntan desde el ${esc(diaMes(A.datos_desde))}: solo se comparan las medias.`
        : r.en_curso ? `Los dos años, del 1 de enero al ${esc(diaMes(A.hasta))}.` : 'Los dos años completos.'}</p>
      <table class="tabla-compacta">
        <thead><tr><th></th><th>${A.anio}</th><th>${r.anio}</th><th>Cambio</th></tr></thead>
        <tbody>
          ${A.completo ? fila('Huevos', A.huevos, r.huevos, doc) : ''}
          ${fila('Al día', A.media, r.media, (x) => dec(x))}
          ${fila('Por gallina y día', A.tasa, r.tasa, (x) => dec(x, 2))}
          ${A.completo ? fila('Vendidos', A.salidas.vendidos, r.salidas.vendidos, doc)
            + fila('Comidos en casa', A.salidas.autoconsumo, r.salidas.autoconsumo, doc, 0) : ''}
          ${balAnt ? fila('Ingresos', balAnt.ingresos_cent, bal.ingresos_cent, euros) + fila('Gastos', balAnt.gastos_cent, bal.gastos_cent, euros, -1)
            + fila('Balance', balAnt.balance_cent, bal.balance_cent, euros, 1, true) : ''}
        </tbody>
      </table>
    </section>`;
}

function htmlDestino(r, comp) {
  const s = r.salidas, total = DESTINOS.reduce((a, [k]) => a + s[k], 0);
  if (!total) return '';
  const pct = (n) => Math.round(n * 100 / total);
  const hay = DESTINOS.filter(([k]) => s[k]);
  const tit = hay.map(([k, t]) => `${t}: ${huevosTxt(s[k])} (${pct(s[k])} %)`).join(' · ');
  const mejor = (comp?.compradores ?? []).filter((c) => c.huevos_vendidos).sort((a, b) => b.huevos_vendidos - a.huevos_vendidos)[0];
  return `
    <section class="tarjeta bloque">
      <h2>🧭 Adónde fueron los huevos</h2>
      <p class="g-sub">De los ${fmtNum(total)} que salieron, propios y recibidos.</p>
      <div class="destino-barra" role="img" aria-label="${esc(tit)}" title="${esc(tit)}">${hay.map(([k, , c]) => {
        const p = s[k] * 100 / total;
        return `<span class="${c}" style="width:${p}%">${p >= 11 ? `${Math.round(p)} %` : ''}</span>`;
      }).join('')}</div>
      <ul class="destino-ley pequeno">${hay.map(([k, t, c]) => `<li><i class="${c}"></i>${t} <b>${docenas(s[k])}</b> <span class="suave">(${pct(s[k])} %)</span></li>`).join('')}</ul>
      ${mejor ? item('🛒', 'Quien más compró', `<div><b>${esc(mejor.comprador)}</b> · ${docenas(mejor.huevos_vendidos)} · ${euros(mejor.ingresos_cent)}</div>`) : ''}
    </section>`;
}

function htmlDinero(b) {
  if (!b.ingresos_cent && !b.gastos_cent && !b.coste_cent) return '';
  const tarjeta = (etq, val, det, cls) => `<div class="tarjeta cifra"><div class="etq">${etq}</div><div class="val ${cls}">${val}</div><div class="det">${det}</div></div>`;
  return `
    <section class="tarjeta bloque anio-dinero">
      <h2>💶 Dinero</h2>
      <div class="cifras">
        ${tarjeta('Ingresos', euros(b.ingresos_cent), 'por las ventas', 'positivo')}
        ${tarjeta('Gastos', euros(b.gastos_cent), 'el día de la compra', 'negativo')}
        ${tarjeta('Balance', euros(b.balance_cent), 'ingresos − gastos', b.balance_cent >= 0 ? 'positivo' : 'negativo')}
        ${tarjeta('Cada docena', b.coste_docena_cent === null ? '—' : euros(b.coste_docena_cent), 'costó producirla, según consumo', '')}
      </div>
      <p class="pequeno suave">Solo lo ven los administradores. El detalle está en <a href="#dinero">Dinero</a>.</p>
    </section>`;
}

function htmlGallinero(r) {
  const g = r.censo;
  const mov = [g.altas && `+${g.altas} ${g.altas === 1 ? 'alta' : 'altas'}`, g.bajas && `−${g.bajas} ${g.bajas === 1 ? 'baja' : 'bajas'}`,
    g.gallos_altas && `+${plural(g.gallos_altas, 'gallo', 'gallos')}`, g.gallos_bajas && `−${plural(g.gallos_bajas, 'gallo', 'gallos')}`].filter(Boolean);
  return `
    <section class="tarjeta bloque">
      <h2>🐔 El gallinero</h2>
      <div class="anio-items">
        ${item('🐔', r.en_curso ? 'Gallinas hoy' : `Gallinas al acabar ${r.anio}`, `<div><b>${plural(g.al_final, 'gallina', 'gallinas')}</b>${g.gallos ? ` y ${plural(g.gallos, 'gallo', 'gallos')}` : ''} · ${mov.length ? mov.join(' · ') : 'sin altas ni bajas en el año'}</div>`)}
        <div data-anio-tiempo class="anio-items"></div>
      </div>
      ${r.notas?.length ? `<details class="anio-notas"><summary>📓 ${plural(r.notas.length, 'nota', 'notas')} del diario</summary>
        <ul class="lista">${r.notas.map((n) => `<li class="fila"><span class="suave pequeno">${esc(diaMes(n.fecha))}</span><span class="texto">${esc(n.texto)}</span></li>`).join('')}</ul></details>` : ''}
    </section>`;
}

/** El día más frío y el más caluroso, cuando lleguen, desde que hay recogidas. En empate, el primero. */
async function rellenarTiempo(sec, r) {
  const desde = r.datos_desde ?? r.desde;
  try { await cargarTiempo(r.ubicacion, desde, r.hasta); } catch { return; }
  const dias = [...estado.tiempo].filter(([f, t]) => f >= desde && f <= r.hasta && t.max != null && t.min != null).sort(([a], [b]) => (a < b ? -1 : 1));
  if (!dias.length) return;
  const total = diasEntre(desde, r.hasta) + 1;
  const frio = dias.reduce((a, b) => (b[1].min < a[1].min ? b : a)), calor = dias.reduce((a, b) => (b[1].max > a[1].max ? b : a));
  const dia = ([f, t], que, k) => `<div><b>${esc(diaMes(f))}</b> · ${que} de ${fmtTemp(t[k])}</div><div class="pequeno suave">${esc(fuenteTiempo(t))}</div>`;
  sec.innerHTML = item('🥶', 'El día más frío', dia(frio, 'mínima', 'min')) + item('🥵', 'El día más caluroso', dia(calor, 'máxima', 'max'))
    + (total - dias.length > 1 ? `<p class="pequeno suave">Solo hay temperaturas de ${fmtNum(dias.length)} de los ${fmtNum(total)} días.</p>` : '');
}

function htmlFamilia(r) {
  const ganadas = r.apuestas.filter((p) => p.dias + p.semanas);
  return `
    <section class="tarjeta bloque anio-familia">
      <h2>👨‍👩‍👧‍👦 La familia</h2>
      <h3>Quién recogió más</h3>
      ${r.clasificacion.some((f) => f.huevos) ? `${htmlParticipantes(r.clasificacion)}
      <p class="pequeno suave">Solo cuentan los huevos con autor.</p>` : `<p class="vacio">En ${r.anio} no hay recogidas con autor.</p>`}
      <h3>Quién ganó más apuestas</h3>
      ${ganadas.length ? `<ul class="lista apuestas-anio">${ganadas.map((p) => `
        <li class="fila"><div class="princ"><strong>${esc(p.emoji)} ${esc(p.nombre)}${p.id === estado.id ? ' <span class="suave pequeno">(tú)</span>' : ''}</strong>
          <span class="sub">${plural(p.dias, 'día', 'días')} y ${plural(p.semanas, 'semana', 'semanas')}</span></div>
          <div class="der"><span class="importe">${plural(p.dias + p.semanas, 'ganada', 'ganadas')}</span><span class="sub">${plural(p.puntos, 'punto', 'puntos')}</span></div></li>`).join('')}</ul>
      <p class="pequeno suave">Gana quien queda más cerca, también si hay empate.</p>` : `<p class="vacio">Nadie de la familia ganó apuestas en ${r.anio}.</p>`}
    </section>`;
}
