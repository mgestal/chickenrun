// Informes → Resúmenes: los botones del resumen del mes (resumen.js) y el año entero (anio_lib.php).
import { api } from '../nucleo/api.js';
import { estado } from '../nucleo/estado.js';
import { htmlGrafico } from '../nucleo/graficas.js';
import {
  $, claseDocenas, dec, deIso, diaMes, diasEntre, docenas, esc, euros, fmtFecha, fmtNum, hoy, htmlDocenas, huevosDebajo, huevosTxt, inicioMes,
  nombreMes, sumarMeses,
} from '../nucleo/util.js';
import { htmlParticipantes } from './participantes.js';
import { cargarTiempo, fmtLluvia, fmtTemp, fuenteTiempo } from './tiempo.js';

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
  const [balTodo, comp, balAntTodo] = estado.admin ? await Promise.all([
    balance(r.desde, `${r.anio}-12-31`),
    api(`informes.php?tipo=compradores&desde=${r.desde}&hasta=${r.anio}-12-31`),
    r.anterior?.completo ? balance(r.anterior.desde, r.anterior.hasta) : null,
  ]) : [];
  const [bal, balAnt] = estado.anioConInmov ? [balTodo, balAntTodo] : [sinInmov(balTodo), sinInmov(balAntTodo)];
  const hayInmov = [balTodo, balAntTodo].some((b) => b?.inmovilizado_compras_cent || b?.amortizacion_cent);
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
    ${htmlComparacion(r, bal, balAnt, hayInmov)}
    ${htmlDestino(r, comp)}
    ${bal ? htmlDinero(bal, balTodo, hayInmov) : ''}
    ${htmlGallinero(r)}
    ${htmlFamilia(r)}`;
  rellenarTiempo($('[data-anio-tiempo]', el), r);   // sin await: el tiempo puede tardar (Open-Meteo)
}

/** El balance sin el inmovilizado (comederos, gallinero, cierre…): fuera su compra de los gastos y su amortización del coste. */
function sinInmov(b) {
  if (!b) return b;
  const compra = b.inmovilizado_compras_cent || 0, coste = b.coste_cent - (b.amortizacion_cent || 0);
  return { ...b, gastos_cent: b.gastos_cent - compra, balance_cent: b.balance_cent + compra, coste_cent: coste,
    coste_docena_cent: b.puestos ? Math.round(coste * 12 / b.puestos) : null };
}

function htmlHuevos(r) {
  if (!r.huevos) return `<p class="vacio">No hay recogidas apuntadas en ${r.anio}.</p>`;
  const A = r.anterior;
  const grafica = htmlGrafico({
    titulo: `Huevos de cada mes de ${r.anio}`, colValor: String(r.anio), serie2: A ? String(A.anio) : undefined,
    puntos: r.meses.map((n, i) => ({ corto: mayus(MESES[i].slice(0, 3)), largo: mayus(MESES[i]), valor: n, valor2: A?.meses[i] })),
    fmt: huevosTxt, fmtEje: fmtNum,
  });
  const celda = (x, cls, cuando, fmt) => (x ? `<b class="${cls}">${fmt(x.huevos)}</b><span class="sub">${esc(cuando(x))}${x.repetido ? ` (y ${x.repetido === 1 ? 'otra vez' : `otras ${fmtNum(x.repetido)} veces`})` : ''}</span>`
    : '<span class="suave">—</span><span class="sub">hacen falta dos enteros</span>');
  const extremo = (txt, k, cuando, fmt = docenas) => `<tr><td>${txt}</td><td>${celda(r.records[k], 'c-puesta', cuando, fmt)}</td><td>${celda(r.peores[k], 'negativo', cuando, fmt)}</td></tr>`;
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
      <h3>Lo mejor y lo peor</h3>
      <table class="tabla-compacta anio-extremos">
        <thead><tr><th></th><th>🏆 Mejor</th><th>🐌 Peor</th></tr></thead>
        <tbody>${extremo('Día', 'dia', (x) => diaMes(x.desde), huevosTxt)}
          ${extremo('Semana', 'semana', (x) => `${diaMes(x.desde)} – ${diaMes(x.hasta)}`)}
          ${extremo('Mes', 'mes', (x) => MESES[deIso(x.desde).getMonth()])}</tbody>
      </table>
      <p class="pequeno suave">Para lo peor solo cuentan los días, semanas y meses enteros y ya terminados; un día sin recogidas son 0 huevos.</p>`;
}

/**
 * Tabla de dos periodos, también en el resumen del mes: antes y ahora = {huevos, media, tasa, salidas}; dinero = [antes, ahora] con
 * {ingresos_cent, gastos_cent, balance_cent}, o null. Los totales y el dinero, solo si el de antes está completo; las medias, siempre.
 */
export function tablaComparada([etqAntes, etqAhora], antes, ahora, completo, dinero = null) {
  // bueno: 1 si subir es bueno, −1 si es malo, 0 neutro.
  const fila = (txt, a, b, fmt, bueno = 1, enEuros = false) => {
    if (a === null || b === null) return '';
    const d = b - a, p = a ? Math.round(d / Math.abs(a) * 100) : null;
    const nada = enEuros ? !d : !p;
    const cambio = !d ? '=' : enEuros ? `${d > 0 ? '▲' : '▼'} ${euros(Math.abs(d))}` : p === null ? 'nuevo' : p ? `${p > 0 ? '▲' : '▼'} ${Math.abs(p)} %` : '=';
    return `<tr><td>${txt}</td><td>${fmt(a)}</td><td><b>${fmt(b)}</b></td><td class="${!bueno || (nada && p !== null) ? 'suave' : (d > 0) === (bueno > 0) ? 'positivo' : 'negativo'}">${cambio}</td></tr>`;
  };
  const doc = (n) => (n >= 12 ? `${dec(n / 12)} doc.` : huevosTxt(n));
  const [dA, dB] = (completo && dinero) || [];
  return `
      <table class="tabla-compacta anio-comparado">
        <thead><tr><th></th><th>${esc(etqAntes)}</th><th>${esc(etqAhora)}</th><th>Cambio</th></tr></thead>
        <tbody>
          ${completo ? fila('Huevos', antes.huevos, ahora.huevos, doc) : ''}
          ${fila('Al día', antes.media, ahora.media, (x) => dec(x))}
          ${fila('Por gallina y día', antes.tasa, ahora.tasa, (x) => dec(x, 2))}
          ${completo ? fila('Vendidos', antes.salidas.vendidos, ahora.salidas.vendidos, doc)
            + fila('Comidos en casa', antes.salidas.autoconsumo, ahora.salidas.autoconsumo, doc, 0) : ''}
          ${dA ? fila('Ingresos', dA.ingresos_cent, dB.ingresos_cent, euros) + fila('Gastos', dA.gastos_cent, dB.gastos_cent, euros, -1)
            + fila('Balance', dA.balance_cent, dB.balance_cent, euros, 1, true) : ''}
        </tbody>
      </table>`;
}

function htmlComparacion(r, bal, balAnt, hayInmov) {
  const A = r.anterior;
  if (!A || !r.huevos) return '';
  return `
    <section class="tarjeta bloque">
      <h2>⚖️ Frente a ${A.anio}</h2>
      <p class="g-sub">${!A.completo ? `En ${A.anio} las recogidas se apuntan desde el ${esc(diaMes(A.datos_desde))}: solo se comparan las medias.`
        : r.en_curso ? `Los dos años, del 1 de enero al ${esc(diaMes(A.hasta))}.` : 'Los dos años completos.'}${balAnt && hayInmov ? ` El dinero, ${estado.anioConInmov ? 'con' : 'sin'} el inmovilizado.` : ''}</p>
      ${tablaComparada([String(A.anio), String(r.anio)], A, r, A.completo, balAnt && [balAnt, bal])}
    </section>`;
}

/** Dos barras: todo lo que salió y, si también salieron recibidos, solo los propios. */
function htmlDestino(r, comp) {
  const suma = (s) => DESTINOS.reduce((a, [k]) => a + s[k], 0);
  const total = suma(r.salidas), propios = suma(r.salidas_propios);
  if (!total) return '';
  const barra = (titulo, s, n) => {
    const hay = DESTINOS.filter(([k]) => s[k]), pct = (x) => Math.round(x * 100 / n);
    const tit = hay.map(([k, t]) => `${t}: ${huevosTxt(s[k])} (${pct(s[k])} %)`).join(' · ');
    return `
      <div class="destino-fila">
        <div class="origen-etq"><span>${titulo}</span><span class="suave pequeno">${huevosTxt(n)}</span></div>
        <div class="destino-barra" role="img" aria-label="${esc(tit)}" title="${esc(tit)}">${hay.map(([k, , c]) => {
          const p = s[k] * 100 / n;
          return `<span class="${c}" style="width:${p}%">${p >= 11 ? `${Math.round(p)} %` : ''}</span>`;
        }).join('')}</div>
        <ul class="destino-ley pequeno">${hay.map(([k, t, c]) => `<li><i class="${c}"></i>${t} <b>${docenas(s[k])}</b> <span class="suave">(${pct(s[k])} %)</span></li>`).join('')}</ul>
      </div>`;
  };
  const mejor = (comp?.compradores ?? []).filter((c) => c.huevos_vendidos).sort((a, b) => b.huevos_vendidos - a.huevos_vendidos)[0];
  return `
    <section class="tarjeta bloque anio-destino">
      <h2>🧭 Adónde fueron los huevos</h2>
      ${propios === total ? barra('🥚 Propios', r.salidas, total)
        : barra('Todos', r.salidas, total) + (propios ? barra('🥚 Solo los propios', r.salidas_propios, propios) : '')}
      ${mejor ? item('🛒', 'Quien más compró', `<div><b>${esc(mejor.comprador)}</b> · ${docenas(mejor.huevos_vendidos)} · ${euros(mejor.ingresos_cent)}</div>`) : ''}
    </section>`;
}

/** b: el balance que se enseña, con el inmovilizado o sin él; todo: el completo. */
function htmlDinero(b, todo, hayInmov) {
  if (!todo.ingresos_cent && !todo.gastos_cent && !todo.coste_cent) return '';
  const con = estado.anioConInmov, compra = todo.inmovilizado_compras_cent, amort = todo.amortizacion_cent;
  const tarjeta = (etq, val, det, cls) => `<div class="tarjeta cifra"><div class="etq">${etq}</div><div class="val ${cls}">${val}</div><div class="det">${det}</div></div>`;
  return `
    <section class="tarjeta bloque anio-dinero">
      <div class="balance-cab"><h2>💶 Dinero</h2>
        ${hayInmov ? `<label class="interruptor" title="Cuenta lo comprado para varios años (comederos, gallinero, cierre…): en los gastos, su compra; en el coste de la docena, su amortización">
          <input type="checkbox" role="switch" data-anio-con-inmov ${con ? 'checked' : ''}><span class="pista" aria-hidden="true"></span>Incluir inmovilizado</label>` : ''}</div>
      <div class="cifras">
        ${tarjeta('Ingresos', euros(b.ingresos_cent), b.ingresos_recibidos_cent ? `🥚 Propios: <b>${euros(b.ingresos_propios_cent)}</b><br>🔵 Recibidos: <b>${euros(b.ingresos_recibidos_cent)}</b>` : 'por los huevos propios', 'positivo')}
        ${tarjeta('Gastos', euros(b.gastos_cent), 'el día de la compra', 'negativo')}
        ${tarjeta('Balance', euros(b.balance_cent), 'ingresos − gastos', b.balance_cent >= 0 ? 'positivo' : 'negativo')}
        ${tarjeta('Cada docena', b.coste_docena_cent === null ? '—' : euros(b.coste_docena_cent), 'costó producirla, según consumo', '')}
      </div>
      ${compra || amort ? `<p class="pequeno suave">🏗️ Inmovilizado (comederos, gallinero, cierre…): ${euros(compra)} comprados este año y ${euros(amort)} de amortización. ${con ? 'Están incluidos.' : 'No están incluidos.'}</p>` : ''}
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
    </section>`;
}

/** El día más frío, el más caluroso y el más lluvioso, cuando lleguen, desde que hay recogidas. En empate, el primero. */
async function rellenarTiempo(sec, r) {
  const desde = r.datos_desde ?? r.desde;
  try { await cargarTiempo(r.ubicacion, desde, r.hasta); } catch { return; }
  const dias = [...estado.tiempo].filter(([f, t]) => f >= desde && f <= r.hasta && t.max != null && t.min != null).sort(([a], [b]) => (a < b ? -1 : 1));
  if (!dias.length) return;
  const total = diasEntre(desde, r.hasta) + 1;
  const frio = dias.reduce((a, b) => (b[1].min < a[1].min ? b : a)), calor = dias.reduce((a, b) => (b[1].max > a[1].max ? b : a));
  const dia = ([f, t], que, k) => `<div><b>${esc(diaMes(f))}</b> · ${que} de ${fmtTemp(t[k])}</div><div class="pequeno suave">${esc(fuenteTiempo(t))}</div>`;
  // La lluvia la mide la estación, nunca el sensor de dentro. Sin lluvia (menos de 0,1 mm), no hay día más lluvioso.
  const [fLluvia, tLluvia] = dias.reduce((a, b) => ((b[1].lluvia ?? 0) > (a[1].lluvia ?? 0) ? b : a));
  sec.innerHTML = item('🥶', 'El día más frío', dia(frio, 'mínima', 'min')) + item('🥵', 'El día más caluroso', dia(calor, 'máxima', 'max'))
    + (tLluvia.lluvia >= 0.1 ? item('🌧️', 'El día más lluvioso', `<div><b>${esc(diaMes(fLluvia))}</b> · ${fmtLluvia(tLluvia.lluvia)}</div><div class="pequeno suave">${tLluvia.fuente === 'estacion' ? '📡 Estación exterior' : '🌐 Open-Meteo'}</div>`) : '')
    + (total - dias.length > 1 ? `<p class="pequeno suave">Solo hay datos del tiempo de ${fmtNum(dias.length)} de los ${fmtNum(total)} días.</p>` : '');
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
