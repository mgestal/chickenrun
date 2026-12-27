// Pantalla Almacén: sacos e inmovilizado.
import { api } from '../nucleo/api.js';
import { thCorto } from '../nucleo/componentes.js';
import { estado } from '../nucleo/estado.js';
import {
  deIso, docenas, esc, euros, eurosPlano, fechaTabla, fmtAnios, fmtDias, fmtFecha, fmtFechaCorta, fmtNum, kgTxt,
} from '../nucleo/util.js';
import { emojiSaco, tarjetaGastoDiario } from '../comun/gastos.js';

// Almacén: una pestaña por categoría de sacos (Pienso, Saneamiento) y otra para el inmovilizado (estado.sacosLinea = 'inmov').
// Encima, el gasto diario de todas las categorías.
export async function vistaAlmacen(el) {
  const [d, gastoDiario] = await Promise.all([api('sacos.php'), tarjetaGastoDiario()]);
  pintarAlmacen(el, d);
  if (d.lineas.length || d.inmovilizado.categorias.length) el.insertAdjacentHTML('afterbegin', gastoDiario);
}

function pintarAlmacen(el, d) {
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
      ${kgDoc(uso) !== null ? `<p class="pequeno">🌾 Hasta hoy, unos <b>${kgTxt(kgDoc(uso))}</b> de ${catMin} por docena (${kgTxt(kgUsados(uso), 1)} estimados para ${docenas(uso.huevos)}). Ver el índice de conversión en <a href="#gallinas">Informes</a>.</p>` : ''}
      ${quedan !== null && quedan <= 3 ? `<p class="nota-saco">⚠️ ${quedan < 0 ? 'Ya dura más de lo previsto. Cuando se acabe, abrid el siguiente para que el reparto sea exacto.' : L.reserva.length ? 'Queda poco: pronto habrá que abrir el siguiente.' : 'Queda poco: toca tener otro a mano.'}</p>` : ''}
      ${L.reserva.length ? `<p class="pequeno">🛒 Con lo que hay sin abrir queda ${catMin} para unos <b>${fmtDias(L.prevision.dias)}</b>, hasta el ${fmtFechaCorta(L.prevision.hasta)}.</p>` : ''}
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
