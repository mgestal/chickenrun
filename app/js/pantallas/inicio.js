// Pantalla Inicio.
import { api } from '../nucleo/api.js';
import { estado } from '../nucleo/estado.js';
import {
  $, claseDocenas, deIso, docenas, esc, euros, eurosPlano, fmtDias, fmtFechaCorta, fmtNum, hoy, htmlDocenas, huevosDebajo, huevosTxt, inicioMes, lunesDe, nombreMes,
  sumarDias, sumarMeses,
} from '../nucleo/util.js';
import { htmlCuriosidad, htmlRecordatorioApuestas } from '../comun/apuestas.js';
import { htmlEncargos } from '../comun/encargos.js';
import { textoReservados } from '../comun/stock.js';
import { htmlTareas } from '../comun/tareas.js';
import { cargarPrevision, fmtTemp, ITH_ALERTA, nivelIth } from '../comun/tiempo.js';

export async function vistaInicio(el) {
  const h = hoy();
  const lunes = lunesDe(h);
  const lunesAnt = sumarDias(lunes, -7);
  const [r, puestas, juego, pedidos] = await Promise.all([
    api('informes.php?tipo=resumen'),
    api(`puestas.php?desde=${lunesAnt}&hasta=${sumarDias(lunes, 6)}`),
    api('juego.php'),
    estado.admin ? api('pedidos.php') : null,
  ]);

  const semanas = [
    { titulo: 'Esta semana', desde: lunes, hasta: sumarDias(lunes, 6) },
    { titulo: 'Semana anterior', desde: lunesAnt, hasta: sumarDias(lunesAnt, 6) },
  ].map((s) => {
    const dias = puestas.filter((p) => p.fecha >= s.desde && p.fecha <= s.hasta);
    return { ...s, huevos: dias.reduce((a, p) => a + p.huevos, 0), anotados: dias.length };
  });
  // Previsión de la semana en curso (modelo de Gallinator): lo recogido más lo que falta por poner.
  const pv = r.prevision_semana?.desde === lunes && r.prevision_semana.total > 0 ? r.prevision_semana : null;
  if (pv) semanas[0].prevision = pv;
  const maxSem = Math.max(1, ...semanas.map((s) => s.huevos), pv?.total ?? 0);
  const diaCorto = (d) => deIso(d).toLocaleDateString('es-ES', { weekday: 'short' });
  const tituloPrev = (p) => p.dias.filter((d) => d[2] !== 'real').map((d) => `${diaCorto(d[0])}: ≈ ${d[1]}`).join(' · ');
  const rango = (a, b) => `${deIso(a).toLocaleDateString('es-ES', { day: 'numeric', month: 'short' })} – ${deIso(b).toLocaleDateString('es-ES', { day: 'numeric', month: 'short' })}`;

  const mesAnt = sumarMeses(inicioMes(h), -1);
  const vm = estado.admin ? r.ventas_mes : null;   // ventas del mes: solo administradores

  el.innerHTML = `
    ${Number(h.slice(8)) <= 7 ? `<button class="tarjeta aviso-resumen" data-accion="resumen" data-mes="${mesAnt.slice(0, 7)}">
      <span>🎁 Ya está el resumen de <b>${nombreMes(mesAnt)}</b></span><span class="btn btn-peq">Ver</span></button>` : ''}
    <div class="cifras${vm ? '' : ' sin-ventas'}">
      <div class="tarjeta cifra destacada"><div class="etq">Hoy</div><div class="val">${fmtNum(r.hoy)}</div><div class="det">huevos</div></div>
      <div class="tarjeta cifra"><div class="etq">Este mes</div><div class="${claseDocenas(r.mes)}">${htmlDocenas(r.mes)}</div><div class="det">${huevosDebajo(r.mes)}</div></div>
      <button type="button" class="tarjeta cifra cifra-boton ${r.stock < 0 ? 'negativa' : ''}" data-accion="ver-stock"><span class="etq">Stock <span class="ver-graf" aria-hidden="true">›</span></span><span class="${claseDocenas(r.stock)}">${r.stock < 0 ? fmtNum(r.stock) : htmlDocenas(r.stock)}</span><span class="det">${r.stock < 0 ? 'revisa puestas y ventas' : r.reservados?.huevos ? `${r.stock >= 12 ? `${huevosTxt(r.stock)}<br>` : ''}${textoReservados(r.stock, r.reservados)}` : `${huevosDebajo(r.stock)} disponibles`}${r.stock > 0 && r.stock_desde ? `<br><span title="Suponiendo que siempre salen primero los más viejos">🥚 el más antiguo, del ${deIso(r.stock_desde).toLocaleDateString('es-ES', { day: 'numeric', month: 'short' })}${(() => { const n = Math.round((deIso(h) - deIso(r.stock_desde)) / 864e5); return n > 0 ? ` (${fmtDias(n)})` : ' (hoy)'; })()}</span>` : ''}</span></button>
      ${vm ? `<a href="#ventas" class="tarjeta cifra cifra-boton cifra-ventas"><span class="etq">💶 Ventas del mes <span class="ver-graf" aria-hidden="true">›</span></span><span class="val">${euros(vm.total_cent)}</span><span class="det">${eurosPlano(vm.propios_cent)} propios + ${eurosPlano(vm.recibidos_cent)} recibidos<br>${vm.huevos ? `Vendido: ${docenas(vm.huevos)}` : 'Ninguna venta aún'}</span></a>` : ''}
    </div>
    <div class="acciones${estado.admin ? '' : ' dos'}">
      <button class="btn btn-puesta btn-grande" data-accion="nueva-puesta">+ Puesta</button>
      ${estado.admin ? '' : '<button class="btn btn-venta btn-grande" data-accion="para-casa">🍳 Para casa</button>'}
      ${estado.admin ? '<button class="btn btn-venta btn-grande" data-accion="nueva-venta">+ Salida</button>' : ''}
      ${estado.admin ? '<button class="btn btn-entrada btn-grande" data-accion="nueva-entrada">+ Recibidos</button>' : ''}
      ${estado.admin ? '<button class="btn btn-gasto btn-grande" data-accion="nuevo-gasto">+ Gasto</button>' : ''}
    </div>
    ${r.stock > 0 ? htmlAvisoStock(r.avisos_stock) : ''}
    <div data-aviso-calor></div>
    ${htmlEncargos(pedidos, true)}
    ${htmlCuriosidad('tarjeta')}
    <section class="tarjeta bloque">
      <div class="cabecera-bloque"><h2>Huevos recogidos por semana</h2><a href="#puestas">Ver más</a></div>
      <ul class="lista">${semanas.map((s) => `
        <li class="fila">
          <div class="princ" style="flex:1">
            <strong>${s.titulo}</strong>
            <span class="sub">${rango(s.desde, s.hasta)} · ${s.anotados} ${s.anotados === 1 ? 'día anotado' : 'días anotados'}</span>
            ${s.prevision ? `<div class="barra-prevision"><div class="barra puesta" style="width:${s.huevos / maxSem * 100}%"></div><div class="barra prevista" style="width:${s.prevision.previstos / maxSem * 100}%"></div></div>
            <span class="sub prevision-semana" title="${esc(`Lo que falta, día a día: ${tituloPrev(s.prevision)}`)}">🔮 Previsión: <b>≈ ${huevosTxt(s.prevision.total)}</b>${s.prevision.previstos ? ` · faltan unos ${fmtNum(s.prevision.previstos)}` : ''}</span>`
            : `<div class="barra puesta" style="width:${Math.round(s.huevos / maxSem * 100)}%"></div>`}
          </div>
          <div class="der"><span class="importe">${htmlDocenas(s.huevos)}</span><span class="sub">${huevosDebajo(s.huevos)}</span></div>
        </li>`).join('')}
      </ul>
    </section>
    ${htmlRecordatorioApuestas(juego)}
    ${htmlMiniRanking(juego)}
    ${htmlTareas(r.tareas)}
    ${htmlAvisoPienso(r.pienso)}`;
  // La previsión llega aparte (Open-Meteo) y no retrasa Inicio. El nodo se guarda antes de esperar (refrescar() lo mueve).
  if (r.ubicacion) {
    estado.ubicacion = r.ubicacion;
    const nodo = $('[data-aviso-calor]', el);
    cargarPrevision(r.ubicacion).then((dias) => { if (nodo.parentNode) nodo.outerHTML = htmlAvisoCalor(dias); });
  }
}

/**
 * Inicio: aviso de los huevos que envejecen. avisos: stock_avisos() de stock_lib.php. Los botones de salida abren la ventana con
 * los más antiguos de su origen; con huevos fuera de fecha no salen, porque esos serían los primeros en irse.
 */
function htmlAvisoStock(avisos) {
  if (!avisos?.length) return '';
  const pasados = avisos[0].grado === 'pasados';
  const linea = {
    pasados: (n) => `<b>${n}</b> fuera de fecha preferente (más de 28 días).`,
    pronto: (n, f) => `<b>${n}</b> para consumir pronto. Fecha límite del más antiguo: <b>${f}</b>.`,
    proximos: (n, f) => `<b>${n}</b> a punto de pasar a «consumir pronto», desde el <b>${f}</b>.`,
  };
  const salida = pasados ? '' : estado.admin
    ? `<button class="btn btn-peq btn-venta" data-accion="nueva-venta" data-origen="${esc(avisos[0].origen)}">+ Salida</button>`
    : `<button class="btn btn-peq btn-venta" data-accion="para-casa" data-origen="${esc(avisos[0].origen)}">🍳 Para casa</button>`;
  return `<section class="tarjeta bloque aviso-stock${pasados ? ' pasados' : ''}">
      <h2>${pasados ? '⚠️ Huevos fuera de fecha' : '🥚 Huevos que conviene gastar'}</h2>
      ${avisos.map((a) => `<p>${linea[a.grado](huevosTxt(a.huevos), fmtFechaCorta(a.limite))}</p>`).join('')}
      <div class="botonera"><button class="btn btn-peq" data-accion="ver-stock">Ver stock</button>${salida}</div>
    </section>`;
}

/**
 * Inicio: aviso si hoy (con horas de calor aún por venir) o mañana el ITH llega a la alerta. Una línea por día y el
 * consejo del peor nivel. Vacío si no hace falta.
 */
function htmlAvisoCalor(dias) {
  const h = hoy(), manana = sumarDias(h, 1), hora = new Date().getHours();
  const filas = dias.filter(([f, t]) => t.ith != null && t.ith >= ITH_ALERTA && (f === manana || (f === h && t.estresHasta >= hora)));
  if (!filas.length) return '';
  const horas = (t) => (t.estresDesde === t.estresHasta ? `hacia las ${t.estresDesde} h` : `de ${t.estresDesde} a ${t.estresHasta + 1} h`);
  const peor = nivelIth(Math.max(...filas.map(([, t]) => t.ith)));
  return `<section class="tarjeta bloque aviso-calor">
      <h2>${peor[2]} Calor en el gallinero</h2>
      ${filas.map(([f, t]) => `<p><b>${f === h ? 'Hoy' : 'Mañana'}</b>: ${esc(nivelIth(t.ith)[1])}, ITH máx. ${Math.round(t.ith)} (${horas(t)}) · máx. ${esc(fmtTemp(t.max))}</p>`).join('')}
      <p class="pequeno">${esc(peor[3])}</p>
    </section>`;
}

/** Inicio: aviso si, con el saco abierto y los que hay sin abrir, queda pienso para pocos días. p: prevision_pienso() (solo administradores). */
function htmlAvisoPienso(p) {
  if (!p?.avisar) return '';
  const queda = p.dias > 0 ? `Queda pienso para unos <b>${fmtDias(p.dias)}</b>, hasta el ${fmtFechaCorta(p.hasta)}.`
    : p.pasado ? `El saco de pienso tendría que haberse acabado hacia el ${fmtFechaCorta(p.fin_previsto)}.` : 'El pienso se acaba <b>hoy</b>, según lo previsto.';
  return `<section class="tarjeta bloque aviso-pienso">
      <h2>🌾 Toca comprar pienso</h2>
      <p>${queda} ${p.sin_abrir ? 'Ya cuenta lo que hay sin abrir.' : 'No hay ningún saco sin abrir.'}</p>
      <div class="botonera"><a class="btn btn-peq" href="#almacen">Ver almacén</a>
        <button class="btn btn-peq btn-gasto" data-accion="nuevo-saco" data-id="${p.categoria_id}">+ Pienso comprado</button></div>
    </section>`;
}

function htmlMiniRanking(j) {
  const top = j.semana.clasificacion.filter((f) => f.huevos > 0).slice(0, 3);
  const med = ['🥇', '🥈', '🥉'];
  return `
    <section class="tarjeta bloque">
      <div class="cabecera-bloque"><h2>🏆 Ranking de la semana</h2><a href="#ranking">Ver ranking</a></div>
      ${top.length ? `<ul class="lista">${top.map((f) => `
        <li class="fila"><div class="princ"><strong>${med[f.puesto - 1] ?? ''} ${esc(f.emoji)} ${esc(f.nombre)}</strong></div>
          <div class="der"><span class="importe c-puesta">${huevosTxt(f.huevos)}</span></div></li>`).join('')}</ul>`
        : '<p class="vacio">Nadie ha apuntado huevos esta semana. ¡Sé el primero! 🐣</p>'}
    </section>`;
}
