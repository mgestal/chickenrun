// Pantalla Salidas (#ventas): encargos, destino, evolución, listado, compradores, frescura y rotación.
import { api } from '../nucleo/api.js';
import { filtroInicial, htmlFiltroFechas, htmlListaPaginada, thCorto } from '../nucleo/componentes.js';
import { cargarCompradores, estado } from '../nucleo/estado.js';
import {
  etiquetasGrupo, fmtDoc, fmtEurosEje, granularidad, htmlGrafico, periodoEfectivo, serieTemporal,
} from '../nucleo/graficas.js';
import { cadaDias, docenas, esc, euros, fechaTabla, fmtFecha, fmtFechaCorta, fmtNum, hoy, huevosTxt, sumarDias } from '../nucleo/util.js';
import { htmlEncargos } from '../comun/encargos.js';
import { chipEdad, chipRango, edadTxt, FRESCURA } from '../comun/frescura.js';
import { htmlFlujo } from '../comun/flujo.js';
import { filaVenta } from '../comun/salidas.js';

export async function vistaVentas(el) {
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
    ${htmlDestinoHuevos(bal, !!f.comprador)}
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
    ${htmlFrescuraInforme(bal.frescura)}
    ${htmlRotacion(rot)}`;
}

const DESTINOS = [
  ['vendidos', 'Vendidos', 'd-vend'], ['regalados', 'Regalados', 'd-reg'], ['autoconsumo', 'Autoconsumo', 'd-auto'],
  ['descartados', 'Descartados', 'd-desc'], ['stock', 'Siguen en casa', 'd-stock'],
];

/**
 * Tarjeta «Destino de los huevos» (Salidas): de los huevos que hubo en el periodo (stock al inicio + entradas),
 * cuántos se vendieron, regalaron, comieron en casa o tiraron, y cuántos siguen en casa al final. Datos del balance.
 * Arriba, el porcentaje vendido de los propios y de los recibidos. conComprador: hay un comprador elegido, que aquí no filtra.
 */
function htmlDestinoHuevos(bal, conComprador) {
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
  const vendido = (etq, x, cls = '') => {
    if (!x.base) return '';
    const v = x.partes.vendidos, salidos = x.base - x.partes.stock;
    return `<div class="tarjeta cifra ${cls}"><div class="etq">${etq}</div><div class="val">${pct(v, x.base)} %</div>
      <div class="det">${x.base < 12 ? `${v} de ${huevosTxt(x.base)}` : `${v ? docenas(v) : 0} de ${docenas(x.base)}`}<br>${salidos ? `${pct(v, salidos)} % de los que han salido` : 'no ha salido ninguno'}</div></div>`;
  };
  const hayRec = g.recibidos.base > 0;
  const p = g.propios;
  const frase = p.base ? `De cada 100 huevos propios (${fmtNum(p.ini)} en casa al empezar + ${fmtNum(p.entran)} puestos): `
    + DESTINOS.filter(([k]) => p.partes[k]).map(([k, t]) => `<b>${pct(p.partes[k], p.base)}</b> ${t.toLowerCase()}`).join(', ') + '.' : '';
  return `
    <section class="tarjeta bloque destino">
      <div class="cabecera-bloque"><h2>🧭 Destino de los huevos</h2></div>
      <p class="g-sub">Adónde fueron los huevos que hubo en el periodo: los que había en casa al empezar más los que entraron.${conComprador ? ' Cuentan todos los compradores.' : ''}</p>
      <div class="cifras dos">${vendido('🥚 Propios vendidos', g.propios, 'destacada')}${vendido('🔵 Recibidos vendidos', g.recibidos)}</div>
      ${barra(hayRec ? 'Todos' : '🥚 Propios', todos)}
      ${hayRec ? barra('🥚 Propios', g.propios) + barra('🔵 Recibidos', g.recibidos) : ''}
      <ul class="destino-ley pequeno">${DESTINOS.filter(([k]) => todos.partes[k]).map(([k, t, c]) =>
        `<li><i class="${c}"></i>${t} <b>${fmtNum(todos.partes[k])}</b> <span class="suave">(${pct(todos.partes[k], todos.base)} %)</span></li>`).join('')}</ul>
      ${frase ? `<p class="pequeno">${frase}</p>` : ''}
      ${htmlFlujo(g, DESTINOS)}
    </section>`;
}

/**
 * «Huevos en casa cada día» (en Rotación del stock): propios y recibidos apilados y una línea con las cifras. El mínimo no
 * cuenta la primera semana de siempre, cuando se empezaba de cero.
 */
function htmlStockDiario(rot) {
  const dias = rot.dias.map(([fecha, p, r]) => ({ fecha, p, r, n: p + r }));
  if (dias.length < 2) return '';
  const ult = dias.at(-1), arranque = sumarDias(rot.primer_dia, 7);
  const max = dias.reduce((a, d) => (d.n > a.n ? d : a));
  const conMin = dias.filter((d) => d.fecha >= arranque);
  const min = conMin.length ? conMin.reduce((a, d) => (d.n < a.n ? d : a)) : null;
  const variosMeses = dias[0].fecha.slice(0, 7) !== ult.fecha.slice(0, 7);
  const hayRec = dias.some((d) => d.r > 0);
  const puntos = dias.map((d) => ({ clave: d.fecha, corto: etiquetasGrupo(d.fecha, 'dia', variosMeses).corto, largo: fmtFecha(d.fecha), valor: d.p, valor2: d.r }));
  return `
    <div id="stock-diario">
      <h3 class="pequeno">Huevos en casa cada día</h3>
      <p class="pequeno">${ult.fecha === hoy() ? 'Hoy' : `El ${fmtFechaCorta(ult.fecha)}`} <b>${fmtNum(ult.n)}</b> · máximo <b>${fmtNum(max.n)}</b> (${fechaTabla(max.fecha)})${min ? ` · mínimo <b>${fmtNum(min.n)}</b> (${fechaTabla(min.fecha)})` : ''} · media <b>${fmtNum(Math.round(dias.reduce((a, d) => a + d.n, 0) / dias.length))}</b></p>
      ${htmlGrafico({ titulo: 'Huevos en casa al acabar cada día', tono: 'stock', apilada: true, puntos, fmt: huevosTxt, fmtEje: (v) => fmtNum(v),
        colEtq: 'Día', colValor: 'Propios', ...(hayRec ? { serie2: 'Recibidos' } : {}) })}
      <p class="pequeno suave">Los que quedaban al acabar el día. Si el periodo elegido es más corto, salen 30 días.</p>
    </div>`;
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
      ${htmlStockDiario(rot)}
      ${puntos.length > 1 ? `<h3 class="pequeno">Últimos meses</h3>${htmlGrafico({ titulo: 'Días en casa al salir, por mes', puntos,
        fmt: dias, fmtEje: (v) => fmtNum(v), pasoMin: 1, colEtq: 'Mes', colValor: hayRec ? 'Propios' : 'Días en casa',
        ...(hayRec ? { serie2: 'Recibidos', extraEnVarias: true } : {}) })}` : ''}
    </section>`;
}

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
            <td><button type="button" class="nombre-ficha" data-accion="ficha-comprador" data-id="${c.comprador_id}" title="Ver su ficha">${esc(c.comprador)}</button><span class="solo-estrecho sub">${fechaTabla(c.ultima)}</span>${c.frecuencia_dias === null ? '' : `<span class="solo-estrecho sub">cada ${cadaDias(c.frecuencia_dias)}</span>`}</td>
            <td class="col-ancho" title="Última compra o entrega gratuita">${fechaTabla(c.ultima)}</td><td>${docenas(c.huevos)}${c.huevos_gratis ? `<span class="solo-estrecho sub">🎁 ${docenas(c.huevos_gratis)}</span>` : ''}</td><td class="col-ancho">${c.huevos_gratis ? docenas(c.huevos_gratis) : '—'}</td>
            <td class="col-ancho" title="${c.entregas} ${c.entregas === 1 ? 'entrega' : 'entregas'} en el periodo">${cadaDias(c.frecuencia_dias)}</td>
            <td>${c.precio_medio_cent === null ? '—' : euros(c.precio_medio_cent)}</td>
            <td class="positivo">${euros(c.ingresos_cent)}</td>${celdaNeto(c)}</tr>`).join('')}
          </tbody>
          <tfoot><tr><td>Total</td><td class="col-ancho"></td><td>${docenas(t.huevos)}${t.huevos_gratis ? `<span class="solo-estrecho sub">🎁 ${docenas(t.huevos_gratis)}</span>` : ''}</td><td class="col-ancho">${t.huevos_gratis ? docenas(t.huevos_gratis) : '—'}</td><td class="col-ancho"></td><td>${t.precio_medio_cent === null ? '—' : euros(t.precio_medio_cent)}</td><td class="positivo">${euros(t.ingresos_cent)}</td>${celdaNeto(t)}</tr></tfoot>
        </table></div>
        <p class="pequeno suave">Pulsa un nombre para ver su ficha. «Cada»: días que pasan de media entre una entrega y la siguiente (ventas y regalos del periodo). «€/doc.»: precio medio cobrado por docena, sin contar los regalos.${costeHuevo === null ? '' : ` «Neto»: ingresos menos lo que costaron sus huevos propios (vendidos y regalados), a ${euros(Math.round(costeHuevo * 12))} la docena, el coste según consumo del periodo. Los recibidos no cuentan como coste. Con los regalos, el neto es negativo.`}</p>` : '<p class="vacio">Sin ventas ni regalos en este periodo.</p>'}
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
