// Pantalla Informes, en cuatro pestañas: Dinero (balance, acumulado, coste por docena, supermercado), Autoconsumo (#huevos), Gallinas (edad y conversión del
// pienso) y Resúmenes (el mes y el año, comun/anio.js), la única que ve quien no es administrador.
import { api } from '../nucleo/api.js';
import { filtroInicial, htmlFiltroFechas, htmlListaPaginada, htmlPestanas, imprimirCaja, thCorto } from '../nucleo/componentes.js';
import { estado } from '../nucleo/estado.js';
import { dibujarGraficos, fmtEurosEje, htmlGrafico } from '../nucleo/graficas.js';
import {
  $, $$, cadaDias, dec, deIso, diaMes, diasEntre, docenas, esc, euros, eurosPlano, fechaTabla, fmtFecha, fmtNum, hoy,
  htmlDocenas, huevosTxt, inicioMes, kgTxt, nombreMes, sumarDias, sumarMeses,
} from '../nucleo/util.js';
import { pintarResumenes } from '../comun/anio.js';
import { chipEdad, chipRango } from '../comun/frescura.js';
import { htmlEdadGallinas } from '../comun/gallinas.js';
import { activarResultados, htmlResultados } from '../comun/resultados.js';
import { htmlSalud } from '../comun/salud.js';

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

const RITMO_EQUILIBRIO = 30;   // días con los que se calcula el ritmo para prever el punto de equilibrio

/** Repinta solo la tarjeta del acumulado (al cambiar de año o el interruptor); si falla, deshacer() y error. */
export async function repintarAcumulado(sec, deshacer) {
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

/**
 * 📈 Acumulado del año (no depende del filtro): ingresos frente a coste según consumo (y gastos de caja, si hay
 * sacos), sumados día a día; ‹ › cambia entre los últimos 365 días y cada año (estado.acumAnio). Dice desde cuándo los
 * ingresos cubren el coste o cuánto falta, y lo mismo si se vendieran todos los huevos del periodo al precio medio.
 */
async function htmlAcumulado() {
  const anio = estado.acumAnio, ultimos = anio === 'ultimos';
  const a = await api(`informes.php?tipo=acumulado&anio=${anio}`);
  const firmado = (c) => (c > 0 ? `+ ${euros(c)}` : c < 0 ? `− ${euros(-c)}` : euros(0));
  const clase = (c) => (c > 0 ? 'positivo' : c < 0 ? 'negativo' : '');
  // De la vista inicial hacia atrás: los últimos 365 días, este año, el anterior…
  const periodos = ['ultimos'];
  for (let y = a.ultimo_anio; y >= a.primer_anio; y--) periodos.push(y);
  const n = periodos.indexOf(anio);
  const flecha = (v, t, txt) => `<button class="btn btn-peq" data-accion="acum-anio" data-a="${esc(v ?? '')}" ${v === undefined ? 'disabled' : ''} aria-label="${txt}">${t}</button>`;
  const nav = `<div class="nav-anio">${flecha(periodos[n + 1], '‹', 'Periodo anterior')}
      <b>${ultimos ? 'Últimos 365 días' : anio}</b>
      ${flecha(periodos[n - 1], '›', 'Periodo siguiente')}</div>`;
  const enPeriodo = ultimos ? 'en los últimos 365 días' : `en ${anio}`;
  const delPeriodo = ultimos ? 'de los últimos 365 días' : 'del año';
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
  let cuerpo = `<p class="vacio">No hay ingresos ni gastos ${enPeriodo}.</p>`;
  if (hay) {
    const [, ing, gas, coste, ideal] = ult;
    const hayIdeal = ideal != null;   // null: sin ventas en el año no hay precio medio
    const bal = ing - coste;
    // Desde cuándo una serie (1, ingresos; 4, si se vendiera todo) cubre el coste: el día después del último en que iba por detrás.
    const cubreDesde = (col) => {
      const iDef = D.findLastIndex((d) => d[col] < d[3]);
      return iDef < 0 ? (ultimos ? 'desde el principio del periodo' : 'desde el principio del año') : `desde el ${fmtFecha(D[iDef + 1][0])}`;
    };
    // Punto de equilibrio previsto: cuándo alcanzarían los ingresos al coste, con dos ritmos (mínimo 7 días cada uno):
    // el de los últimos RITMO_EQUILIBRIO días (o los que haya) y, del día 7 al 20, el del mes en curso. Solo si el periodo llega hasta hoy.
    const enCurso = ult[0] === hoy();
    const prevision = (k, nombre, col = 1) => {
      if (k < 7) return '';
      const ref = D[D.length - 1 - k] ?? [null, 0, 0, 0, 0];   // antes del periodo, todo a cero
      const ritmoIng = (ult[col] - ref[col]) / k, ritmoCoste = (coste - ref[3]) / k;
      const [entran, gastan] = col === 1 ? ['entran', 'se gastan'] : ['entrarían', 'se gastarían'];
      let r = 'no se alcanza';
      if (ritmoIng > ritmoCoste) {
        const f = sumarDias(hoy(), Math.ceil((coste - ult[col]) / (ritmoIng - ritmoCoste)));
        const saltos = +f.slice(0, 4) - a.ultimo_anio, anios = Math.max(1, Math.round(diasEntre(hoy(), f) / 365.25));
        const cuando = saltos < 1 ? '' : saltos === 1 ? ' (ya el año que viene)' : ` (dentro de ${anios === 1 ? 'un año' : `unos ${anios} años`})`;
        r = `se cubriría hacia el <b>${esc(fmtFecha(f))}</b>${cuando}`;
      }
      return `<p>${ritmoIng > ritmoCoste ? '📈' : '📉'} ${nombre}, ${r}: ${entran} ${euros(Math.round(ritmoIng))} al día y ${gastan} ${euros(Math.round(ritmoCoste))}.</p>`;
    };
    const k30 = Math.min(RITMO_EQUILIBRIO, D.length - 1);
    const ritmo30 = `Al ritmo de los últimos ${k30} días`;
    let previsiones = '';
    if (bal < 0 && enCurso) {
      const diaMesHoy = deIso(hoy()).getDate();
      const mes = deIso(hoy()).toLocaleDateString('es-ES', { month: 'long' });
      previsiones = prevision(k30, ritmo30)
        // Del día 21 en adelante, el mes ya se parece a los últimos 30 días: solo esa medida.
        + (diaMesHoy <= 20 ? prevision(diaMesHoy, `Al ritmo de lo que va de ${mes} (${diaMesHoy} días)`) : '');
    }
    const cruce = bal >= 0
      ? `✅ Los ingresos cubren el coste ${cubreDesde(1)}.`
      : `⏳ ${enCurso ? 'Hasta hoy faltan' : 'Al terminar el año faltaron'} <b class="negativo">${euros(-bal)}</b> para cubrir el coste.`;
    // Punto de equilibrio ideal: el mismo cálculo si se vendieran todos los huevos del periodo al precio medio de lo vendido.
    let txtIdeal = '';
    if (hayIdeal) {
      const dif = ideal - ing;
      txtIdeal = `<div class="acum-bloque">
        <h3>🥚 Si se vendieran todos los huevos</h3>
        <p>${ideal >= coste
          ? `✅ Los ingresos cubrirían el coste ${cubreDesde(4)}.`
          : `⏳ ${enCurso ? 'Hasta hoy faltarían' : 'Al terminar el año habrían faltado'} <b class="negativo">${euros(coste - ideal)}</b> para cubrir el coste.`}</p>
        ${ideal < coste && enCurso ? prevision(k30, ritmo30, 4) : ''}
        <p class="suave">Cuenta ${solo ? 'los huevos propios' : a.dias.at(-1)[5] === a.dias.at(-1)[6] ? 'todos los huevos' : 'los huevos propios y los recibidos'} ${delPeriodo}, vendidos o no, a ${euros(a.precio_medio_cent[solo ? 'propios' : 'todos'])}/docena, el precio medio de lo vendido. En total, ${euros(ideal)}${dif > 0
          ? `: ${euros(ing)} ya ingresados por los vendidos y ${euros(dif)} más por los que no se han vendido.`
          : dif < 0 ? `, ${euros(-dif)} menos que lo ingresado, porque también se vendieron huevos ${ultimos ? 'de antes' : 'del año anterior'}.` : '.'}</p>
      </div>`;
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
      <div class="acum-equilibrio pequeno">
        <div class="acum-bloque"><h3>🧾 Con las ventas reales</h3><p>${cruce}</p>${previsiones}</div>
        ${txtIdeal}
      </div>
      ${htmlGrafico({
        titulo: `Ingresos y coste acumulados en ${ultimos ? 'los últimos 365 días' : anio}`, tono: 'acumulado', lineas: true, ejeMarcas: true, extraEnVarias: true,
        puntos, fmt: euros, fmtEje: fmtEurosEje, pasoMin: 100,
        colValor: ingTxt, serie2: a.hay_sacos ? 'Coste según consumo' : 'Gastos', ...(a.hay_sacos ? { serie3: a.inmovilizado_cent ? 'Gastos (caja, sin inmovilizado)' : 'Gastos (caja)' } : {}),
        ...(hayIdeal ? { serie4: 'Si se vendiera todo' } : {}),
      })}
      ${a.hay_sacos ? `<p class="pequeno suave">El coste según consumo reparte el pienso y el saneamiento por los días en que se gastan${a.hay_inmovilizado && !sinAmort ? ' y el inmovilizado (comederos, gallinero…) por los días de su vida útil' : ''}; los gastos de caja los cuentan el día de la compra (${euros(gas)}).${a.inmovilizado_cent
        ? ` La línea de caja no incluye los <b>${euros(a.inmovilizado_cent)}</b> de inmovilizado comprados ${enPeriodo} (gallinero, comederos…)${sinAmort ? '' : `, que en el coste según consumo cuentan por su amortización: <b>${euros(a.amortizacion_cent)}</b> ${enCurso ? 'hasta hoy' : 'en el año'}`}.`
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
 * Imprime (o guarda en PDF) las tres pestañas con el banner y `titulo` en la cabecera de cada página: van dentro de una
 * tabla cuyo <thead> repiten los navegadores. Se pintan aparte, con el ancho de la pantalla, porque las gráficas lo necesitan.
 */
export async function imprimirInformes(titulo) {
  const hoja = document.createElement('div');
  hoja.className = 'vista fuera';
  hoja.style.width = `${$('#vista').clientWidth}px`;
  document.body.append(hoja);
  try {
    await vistaInformes(hoja, true);
    dibujarGraficos(hoja);
    const caja = document.createElement('div');
    caja.innerHTML = `<table><thead><tr><td><img src="img/banner-escritorio.jpg" alt="Chicken Run">${titulo ? `<div class="imp-titulo">${esc(titulo)}</div>` : ''}</td></tr></thead><tbody><tr><td></td></tr></tbody></table>`;
    $('tbody td', caja).append(...hoja.childNodes);
    await imprimirCaja(caja);
  } finally { hoja.remove(); }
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

export const INFORMES_TABS = { dinero: '💶 Dinero', huevos: '🍳 Autoconsumo', gallinas: '🐔 Gallinas', resumenes: '🎉 Resúmenes' };

/** Pinta la pestaña elegida; con todo = true, las tres del periodo seguidas (para imprimir). Quien no es administrador solo ve los resúmenes. */
export async function vistaInformes(el, todo = false) {
  if (!estado.admin) return pintarResumenes(el);
  if (estado.informesTab === 'resumenes' && !todo) return pintarResumenes(el, htmlPestanas(INFORMES_TABS, 'resumenes'));
  const tab = INFORMES_TABS[estado.informesTab] ? estado.informesTab : 'dinero';
  const ver = (k) => todo || k === tab;
  const f = estado.filtroInformes ??= filtroInicial();
  const q = `desde=${f.desde}&hasta=${f.hasta}`;
  const ant = periodoAnterior(f.desde, f.hasta);
  const balDe = (p) => api(`informes.php?tipo=balance&desde=${p.desde}&hasta=${p.hasta}`).catch(() => null);
  const [comp, bal, balAnt, balCompleto, acum, gal, salud, resultados] = await Promise.all([
    ver('huevos') ? api(`informes.php?tipo=compradores&${q}`) : null,
    api(`informes.php?tipo=balance&${q}`),
    ant ? balDe(ant) : null,
    ant?.tramo ? balDe(ant.completo) : null,
    ver('dinero') ? htmlAcumulado() : '',
    ver('gallinas') ? api('gallinas.php?lotes=1') : null,
    ver('dinero') ? api('informes.php?tipo=salud').catch(() => null) : null,
    ver('dinero') ? api('informes.php?tipo=resultados').catch(() => null) : null,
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
  // Margen neto por huevo propio puesto, en céntimos: sin redondear antes a la docena.
  const margenHuevo = bal.puestos ? Math.round((bal.ingresos_propios_cent - cb.coste_cent) * 10 / bal.puestos) / 10 : null;
  const dz = `${(bal.puestos / 12).toLocaleString('es-ES', { maximumFractionDigits: 2 })} doc.`;  // docenas puestas, con dos decimales para que la fórmula cuadre
  // Coste de no vendido: lo que sale de bolsillo (gastos − todos los ingresos) entre las docenas propias que os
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
    `<div class="linea ${extra}"><span>${txt}${por && n ? ` <small class="suave">${desglose(por)}</small>` : ''}</span>${conVar(`<b class="en-docenas ${cls}">${n < 0 ? fmtNum(n) : htmlDocenas(n)}${n >= 12 ? `<small class="en-huevos">${huevosTxt(n)}</small>` : ''}</b>`, v)}</div>`;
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

  const parte = (k) => (todo ? `<h2 class="imp-parte">${INFORMES_TABS[k]}</h2>` : '');
  el.innerHTML = `
    ${htmlPestanas(INFORMES_TABS, tab)}
    ${ver('dinero') ? htmlSalud(salud) + htmlResultados(resultados) : ''}
    <section class="tarjeta bloque filtro-informes">${htmlFiltroFechas(f, '', `
        <a class="btn btn-peq" href="api/informes.php?tipo=exportar&${q}" download title="Movimientos del periodo en CSV, para abrirlos con una hoja de cálculo" aria-label="Movimientos en CSV">⬇️<span class="txt"> Movimientos CSV</span></a>
        <button type="button" class="btn btn-peq" data-accion="imprimir" data-titulo="${esc(`Informes · ${fmtFecha(f.desde)} – ${fmtFecha(f.hasta)}`)}" title="Imprime los informes del periodo o guárdalos como PDF" aria-label="Imprimir o PDF">🖨️<span class="txt"> Imprimir / PDF</span></button>`)}
    </section>

    ${ver('dinero') ? `${parte('dinero')}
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
          ${margenHuevo === null ? '' : `<div class="det margen-huevo" title="(Ingresos de los huevos propios − gastos) ÷ ${esc(huevosTxt(bal.puestos))} puestos">Margen neto por huevo: <b class="${claseSigno(margenHuevo)}">${margenHuevo < 0 ? '− ' : ''}${Math.abs(margenHuevo).toLocaleString('es-ES', { maximumFractionDigits: 1 })} cént.</b></div>`}
          ${varCard(cb.coste_neto_docena_cent, Bc?.coste_neto_docena_cent, perdidaTxt)}
          <div class="det min-docenas">${minDoc === null ? 'Sin ventas en el periodo: no hay precio medio para calcular cuánto vender.'
            : `${cb.coste_neto_docena_cent !== null && cb.coste_neto_docena_cent <= 0
              ? `✅ Costes cubiertos: bastaba con <b>${dec1(minDoc)} doc.</b> al precio medio (${euros(pm)}).`
              : `Para no perder: <b>${dec1(minDoc)} doc.</b> al precio medio (${euros(pm)}).${minDoc > bal.puestos / 12 ? ` ⚠️ ${minDoc > bal.puestos / 6 ? 'Es más del doble de' : 'Son más que'} las puestas (${dz}).` : ''}`}<br>Vendidas: ${dec(vendDoc)} doc.`}</div></div>
        <div class="tarjeta cifra"><div class="etq">Coste de no vendido</div>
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
        <li><b>Pérdida por docena</b> (o <b>beneficio</b>, si sale en verde): (gastos − ingresos) ÷ las mismas docenas <b>puestas</b>. Es lo que se pierde (o gana) <b>de media</b> por cada docena puesta, una vez cobrado lo vendido. Ojo: es una media sobre todas las puestas, también las vendidas, que ya se pagaron solas; por eso sale más baja que el coste de no vendido. Debajo, cuántas docenas habría que vender al <b>precio medio</b> cobrado en el periodo (ingresos de ventas ÷ docenas vendidas) para cubrir los gastos, comparado con las docenas propias vendidas (si los ingresos ya cubren los gastos, cuántas habrían bastado). Si salen más de las puestas, a ese precio no se pueden cubrir los gastos.${bal.ingresos_recibidos_cent ? ` Solo se restan los ingresos de los huevos <b>propios</b> vendidos (${euros(bal.ingresos_propios_cent)}); los ${euros(bal.ingresos_recibidos_cent)} de vender huevos recibidos no cuentan aquí.` : ''}</li>
        <li><b>Coste de no vendido:</b> (gastos − ingresos de los huevos <b>propios</b> vendidos) ÷ docenas <b>propias</b> de <b>autoconsumo + regaladas + en stock ${finStock}</b>. Los huevos recibidos no entran: no os costaron nada. Debajo, el mismo cálculo <b>solo con el autoconsumo</b> (sin regalos ni stock) y, si hay recibidos, <b>contándolos</b>: todos los ingresos ÷ todo el autoconsumo, regalos y stock, propios y recibidos. El stock cuenta porque, aunque no se haya consumido, está a disposición de la familia. Es lo que os sale cada docena que os quedáis o dais, después de cobrar las vendidas. No entran los vendidos.</li>
      </ul>`}
    </section>
    ${htmlSuper(bal)}` : ''}

    ${ver('huevos') ? `${parte('huevos')}
    <section class="tarjeta bloque">
      <h2>🍳 Autoconsumo</h2>
      ${comp.autoconsumo.veces ? htmlAutoconsumoInforme(comp.autoconsumo) : ''}${comp.autoconsumo.veces ? `
      <p class="pequeno suave">${huevosTxt(comp.autoconsumo.huevos)} para casa en el periodo${costeConsumido === null ? '' : costeConsumido > 0 ? ` · cada docena propia os sale a ${euros(costeConsumido)} (coste de no vendido)` : ' · lo vendido cubre los gastos'}.</p>` : '<p class="vacio">Sin autoconsumo en este periodo.</p>'}
    ${todo ? '' : '<p class="pequeno suave">Lo vendido y regalado, por comprador, con su frescura y la rotación del stock, está en <a href="#ventas">Salidas</a>.</p>'}
    </section>` : ''}

    ${ver('gallinas') ? `${parte('gallinas')}
    ${htmlEdadGallinas(gal)}
    ${htmlConversion(bal.conversion, B?.conversion, varCard)}` : ''}`;
  activarResultados(el, resultados);
}

// Referencias por docena (kg de pienso): líneas comerciales intensivas y gallinas camperas, autóctonas o caseras.
const CONVERSION_REF = { intensiva: [1.3, 1.6], casera: [1.8, 2.5] };

/**
 * Tarjeta de Informes: kg de pienso por docena y gramos por gallina y día del periodo (informes.php tipo=balance →
 * conversion, de conversion_pienso()). varCard compara los kg por docena con el periodo anterior (menos es mejor).
 */
function htmlConversion(cv, ant, varCard) {
  if (!cv) return '';
  const titulo = '<h2>🌾 Índice de conversión del pienso</h2>';
  const sinKg = cv.sin_kg ? `<p class="pequeno aviso-linea">⚠️ ${cv.sin_kg === 1 ? 'Un saco de pienso del periodo no tiene' : `${cv.sin_kg} sacos de pienso del periodo no tienen`} el peso apuntado: sus días no cuentan. Apúntalo en <a href="#compras">Gastos → Compras</a>.</p>` : '';
  if (!cv.dias) {
    return `<section class="tarjeta bloque conversion">${titulo}${sinKg || '<p class="pequeno suave">Para calcularlo, apunta los kg de cada saco de pienso en <a href="#compras">Gastos → Compras</a>.</p>'}</section>`;
  }
  const ave = cv.gallo_dias ? 'ave' : 'gallina';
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
        <div class="tarjeta cifra"><div class="etq">Por ${ave} y día</div>
          <div class="val">${cv.g_gallina_dia === null ? '—' : `${Math.round(cv.g_gallina_dia)} g`}</div>
          <div class="det">${cv.gallina_dias ? `${kgTxt(cv.kg, 1)} ÷ ${fmtNum(cv.gallina_dias + cv.gallo_dias)} ${ave}-días` : 'Sin gallinas en el censo'}</div></div>
      </div>
      ${juicio ? `<p class="pequeno"><b>${juicio}</b></p>` : ''}
      ${sinKg}
      <ul class="explica-fija pequeno suave">
        <li><b>Por docena de huevos:</b> los kilos de pienso consumidos ÷ las docenas recogidas. En líneas comerciales intensivas suele situarse entre ${dec(i0)} y ${dec(i1)} kg por docena; en gallinas camperas, razas autóctonas o lotes caseros de autoconsumo sube habitualmente a ${dec(c0)}-${dec(c1)} kg por docena.</li>
        <li><b>Por ${ave} y día:</b> los gramos de pienso ÷ los días de cada gallina del censo${cv.gallo_dias ? ' y de cada gallo, que también come' : ''}. Una gallina ponedora suele comer de 110 a 130 g de pienso al día; con restos de cocina o pasto, menos.</li>
        <li>El peso de cada saco se reparte por igual entre los días que dura, como su precio (ver <a href="#almacen">Almacén</a>). Cuenta la categoría Pienso${parcial}.</li>
      </ul>
    </section>`;
}
