// Stock en hueveras y huevos reservados por los encargos.
import { api } from '../nucleo/api.js';
import { estado } from '../nucleo/estado.js';
import { aviso, deIso, docenas, esc, fmtDias, fmtNum, htmlDocenas, huevosDebajo, huevosTxt } from '../nucleo/util.js';
import { edadHuevo, edadTxt, FRESCURA, gradoFrescura } from './frescura.js';
import { abrirRevisiones, dialogoRevision, textoRevision } from './revision.js';
import { dialogoVenta } from './salidas.js';

/** Huevos reservados por los encargos pendientes y lo que queda libre (o lo que falta) del stock. */
export function textoReservados(stock, res) {
  const libres = stock - res.huevos;
  return `<span class="reservados" title="${esc(`${res.encargos} ${res.encargos === 1 ? 'encargo pendiente' : 'encargos pendientes'}: los huevos siguen en el stock hasta que se entregan`)}">📋 ${docenas(res.huevos)} para encargos · `
    + (libres >= 0 ? `<b>${libres ? docenas(libres) : 0} libres</b>` : `<b class="negativo">faltan ${docenas(-libres)}</b>`) + '</span>';
}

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
export async function abrirStock() {
  const r = await api('informes.php?tipo=stock');
  const corta = (f) => deIso(f).toLocaleDateString('es-ES', { day: 'numeric', month: 'short' });
  const edad = (f) => { const d = Math.round((deIso(r.fecha) - deIso(f)) / 864e5); return d > 0 ? `hace ${fmtDias(d)}` : 'de hoy'; };
  const fechasTxt = (g) => (g[0] === g[g.length - 1] ? corta(g[0]) : `${corta(g[0])} → ${corta(g[g.length - 1])}`);
  const desglose = (g) => Object.entries(g.reduce((a, f) => { a[f] = (a[f] || 0) + 1; return a; }, {}))
    .map(([f, k]) => `${corta(f)}: ${k}`).join(' · ');
  const fechasExtremos = (g) => `<span>${esc(corta(g[0]))}</span>${g[0] !== g[g.length - 1] ? `<span>→ ${esc(corta(g[g.length - 1]))}</span>` : ''}`;
  const docTxt = (n) => (n === 1 ? '1 docena' : `${fmtNum(n)} docenas`);
  const sueltosTxt = (n) => (n === 1 ? '1 suelto' : `${n} sueltos`);

  // Número de cada huevera, seguido entre los dos orígenes y contando los cartones de sueltos; con una sola, ninguno.
  const enCajas = r.lotes.reduce((a, l) => {
    if (l.origen === 'propios') a.propios += l.huevos; else { a.docenas += Math.floor(l.huevos / 12); a.sueltos += l.huevos % 12; }
    return a;
  }, { propios: 0, docenas: 0, sueltos: 0 });
  const nCajas = Math.ceil(enCajas.propios / 12) + enCajas.docenas + Math.ceil(enCajas.sueltos / 12);
  let ultima = 0;
  const numero = () => { ultima++; return nCajas > 1 ? `<b class="num-caja">${ultima}</b>` : ''; };
  const deNumero = () => (nCajas > 1 ? ` ${ultima}` : '');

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
    const num = numero();
    return `<div class="carton" role="img" aria-label="Cartón${deNumero()} con ${huevosTxt(sueltos.length)} ${nombre} sueltos: ${esc(fechasTxt(sueltos))}">
          <span class="carton-fondo" aria-hidden="true">${num}</span>${inicioFila}${celdas}${ultimo}</div>`;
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
    const hueveras = grupos.map((g) => {
      const num = numero();
      const gr = gradoFrescura(g[0], r.fecha);
      const e = edadHuevo(g[0], r.fecha);
      return `
        <li class="huevera ${gr.clase}" title="${esc(desglose(g))}" aria-label="Huevera${deNumero()} de huevos ${nombre}: 12 huevos, ${esc(fechasTxt(g))}; ${esc(gr.txt)}">
          <span class="huevera-tapa" aria-hidden="true">${'<i></i>'.repeat(12)}${num}<span class="fr-franja"></span></span>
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
        ${pasados ? `<button type="button" class="btn btn-peq btn-descarte" data-s="descartar" data-origen="${origen}" data-n="${pasados}">🗑️ Descartar ${fmtNum(pasados)} fuera de fecha preferente</button>` : ''}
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
  const dlg = document.createElement('dialog');
  dlg.className = 'stock-graf';
  dlg.innerHTML = `
    <div class="sg-cab">
      <div>
        <h2 class="en-docenas">Stock: ${r.stock < 0 ? huevosTxt(r.stock) : htmlDocenas(r.stock)}</h2>
        <p class="pequeno suave">${r.stock < 0 ? 'Revisa puestas y salidas: han salido más huevos de los que han entrado.'
          : `${r.stock >= 12 ? `${huevosDebajo(r.stock)}: ` : ''}${fmtNum(r.por_origen.propios)} propios · ${fmtNum(r.por_origen.recibidos)} recibidos · ${nCajas === 1 ? '1 huevera' : `${fmtNum(nCajas)} hueveras`}`}</p>
        ${r.stock >= 0 && r.reservados?.huevos ? `<p class="pequeno">${textoReservados(r.stock, r.reservados)}</p>` : ''}
        ${estado.admin ? '<p class="pequeno"><button type="button" class="btn btn-peq" data-s="evolucion">📈 Ver evolución</button></p>' : ''}
        ${estado.admin && r.stock >= 0 ? `<p class="pequeno"><button type="button" class="btn btn-peq" data-s="revisar">🔎 Revisar stock</button> ${r.revision ? '<button type="button" class="btn btn-peq" data-s="revisiones">Ver anteriores</button> ' : ''}<span class="suave">${textoRevision(r.revision)}</span></p>` : ''}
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
      <p class="pequeno suave">Frescura (días desde la puesta; los recibidos, desde que llegaron): 0-2 extrafrescos (recién puestos) · 3-9 extrafrescos ·
        10-21 frescos estándar · 22-28 consumir pronto · más de 28 fuera de fecha preferente. Cada huevera lleva el color de su huevo más antiguo.</p>
    </div>`;
  document.body.append(dlg);
  dlg.addEventListener('close', () => dlg.remove());
  dlg.addEventListener('click', (ev) => {
    if (ev.target === dlg || ev.target.closest('[data-s="cerrar"]')) dlg.close();
    if (ev.target.closest('[data-s="evolucion"]')) { dlg.close(); estado.irA = '#stock-diario'; location.hash = 'ventas'; }
    if (ev.target.closest('[data-s="revisar"]')) { dlg.close(); dialogoRevision(r.por_origen); }
    if (ev.target.closest('[data-s="revisiones"]')) abrirRevisiones().catch((e) => { if (e.status !== 401) aviso(e.message, true); });
    // «Descartar N fuera de fecha preferente»: abre el descarte ya rellenado para confirmar (o cambiar) cuántos.
    const b = ev.target.closest('[data-s="descartar"]');
    if (b) {
      dlg.close();
      dialogoVenta(null, null, false, null, 'descarte', { huevos: Number(b.dataset.n), origen: b.dataset.origen, motivo: 'pasado' })
        .catch((e) => { if (e.status !== 401) aviso(e.message, true); });
    }
  });
  dlg.showModal();
}
