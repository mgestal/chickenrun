// Pantalla Juegos: apuestas, Arcade y ranking.
import { api } from '../nucleo/api.js';
import { estado } from '../nucleo/estado.js';
import {
  docenas, esc, fmtFecha, hoy, huevosTxt, inicioMes, lunesDe, nombreMes, sumarDias, sumarMeses,
} from '../nucleo/util.js';
import { htmlAdivina, htmlAdivinos, htmlApuestaSemana, htmlSemanales } from '../comun/apuestas.js';
import { htmlArcade } from '../comun/arcade.js';

export const JUEGOS_TABS = { apuestas: '🔮 Apuestas', arcade: '🕹️ Arcade', ranking: '🏆 Ranking' };

export async function vistaJuegos(el) {
  const tab = JUEGOS_TABS[estado.juegosTab] ? estado.juegosTab : 'apuestas';
  const chips = `<div class="chips juegos-tabs">${Object.entries(JUEGOS_TABS).map(([k, t]) =>
    `<a class="chip ${k === tab ? 'activo' : ''}" href="#${k}">${t}</a>`).join('')}</div>`;
  if (tab === 'ranking') {
    await vistaRanking(el);
    el.insertAdjacentHTML('afterbegin', chips);
    return;
  }
  if (tab === 'arcade') {
    el.innerHTML = chips + await htmlArcade();
    return;
  }
  const j = await api('juego.php');
  el.innerHTML = `${chips}
    ${htmlAdivina(j.adivina)}
    ${htmlApuestaSemana(j.semanal)}`;
}

async function vistaRanking(el) {
  const modo = estado.rankingModo;
  const desp = modo === 'siempre' ? 0 : estado.rankingDesp;
  // Periodo que se ve: el actual o uno anterior (semana, mes o año completos).
  const h = hoy();
  const desde = modo === 'semana' ? sumarDias(lunesDe(h), 7 * desp)
    : modo === 'mes' ? sumarMeses(inicioMes(h), desp)
    : `${Number(h.slice(0, 4)) + desp}-01-01`;
  const hasta = modo === 'semana' ? sumarDias(desde, 6)
    : modo === 'mes' ? sumarDias(sumarMeses(desde, 1), -1)
    : `${desde.slice(0, 4)}-12-31`;
  const [j, pasado] = await Promise.all([
    api('juego.php'),
    desp ? api(`juego.php?accion=periodo&desde=${desde}&hasta=${hasta}`) : null,
  ]);
  const per = pasado ?? j[modo];
  const clas = per.clasificacion;
  const max = Math.max(1, ...clas.map((f) => f.huevos));
  const personas = new Map(j.personas.map((p) => [p.id, p]));
  const med = ['🥇', '🥈', '🥉'];
  const rango = modo === 'siempre' ? `Desde el ${fmtFecha(per.desde)}` : `${fmtFecha(per.desde)} – ${fmtFecha(per.hasta)}`;
  const PERIODOS = { semana: ['Semana', 'de la semana', 'esta semana'], mes: ['Mes', 'del mes', 'este mes'],
    anio: ['Año', 'del año', 'este año'], siempre: ['Siempre', 'de siempre', 'todavía'] };
  const cuando = desp ? (modo === 'semana' ? 'esa semana' : modo === 'mes' ? 'ese mes' : 'ese año') : PERIODOS[modo][2];
  const etiqueta = modo === 'semana' ? (desp === 0 ? 'Esta semana' : desp === -1 ? 'Semana pasada' : `Semana del ${fmtFecha(desde)}`)
    : modo === 'mes' ? nombreMes(desde).replace(/^./, (c) => c.toUpperCase())
    : modo === 'anio' ? desde.slice(0, 4) : '';
  const hayAntes = desde > (j.siempre.desde ?? h);
  const navPeriodo = modo === 'siempre' ? '' : `<div class="ranking-nav">
      <button class="btn btn-icono" data-accion="ranking-mover" data-dir="-1" ${hayAntes ? '' : 'disabled'} aria-label="Periodo anterior">‹</button>
      <b>${esc(etiqueta)}</b>
      <button class="btn btn-icono" data-accion="ranking-mover" data-dir="1" ${desp < 0 ? '' : 'disabled'} aria-label="Periodo siguiente">›</button>
    </div>`;

  // Podio: puestos 1, 2 y 3 (los empates comparten escalón). Orden visual: 2 · 1 · 3.
  const escalon = (n) => clas.filter((f) => f.puesto === n);
  const htmlEscalon = (n) => {
    const fs = escalon(n);
    return `<div class="escalon e${n}">
      <div class="quienes">${fs.map((f) => `<div class="quien"><span class="av">${esc(f.emoji)}</span><b>${esc(f.nombre)}</b><span>${huevosTxt(f.huevos)}</span></div>`).join('') || '<div class="quien vacio-podio">—</div>'}</div>
      <div class="peana">${med[n - 1]}</div></div>`;
  };
  const hayDatos = clas.some((f) => f.huevos > 0);
  estado.cache.podio = { titulo: `Participantes ${PERIODOS[modo][1]}`, rango, clas };

  const vitrina = (p) => {
    const t = p.trofeos;
    return [
      p.racha > 1 ? `<span class="chip-dato" title="Días seguidos recogiendo">🔥 ${p.racha}</span>` : '',
      t.semanas ? `<span class="chip-dato" title="Semanas ganadas">🏅 ×${t.semanas}</span>` : '',
      t.meses ? `<span class="chip-dato" title="Meses ganados">🏆 ×${t.meses}</span>` : '',
      p.oros ? `<span class="chip-dato oro" title="Huevos de oro"><span class="oro-ico">🥚</span> ×${p.oros}</span>` : '',
      ...p.medallas.map((m) => m === 'centenario'
        ? `<span class="chip-dato" title="${esc(j.medallas[m].nombre)}: n.º ${p.centenarios.join(', ')}">${j.medallas[m].emoji}${p.centenarios.length > 1 ? ` ×${p.centenarios.length}` : ''}</span>`
        : m === 'profeta'
        ? `<span class="chip-dato" title="${esc(j.medallas[m].nombre)}: ${p.profeta} ${p.profeta === 1 ? 'semana ganada' : 'semanas ganadas'}">${j.medallas[m].emoji}${p.profeta > 1 ? ` ×${p.profeta}` : ''}</span>`
        : `<span class="chip-dato" title="${esc(j.medallas[m].nombre)}">${j.medallas[m].emoji}</span>`),
    ].join('');
  };

  const campeon = (c, txt, trofeo) => (c ? `<li class="fila"><div class="princ"><strong>${trofeo} ${txt}</strong>
      <span class="sub">${fmtFecha(c.desde)} – ${fmtFecha(c.hasta)}</span></div>
      <div class="der"><span>${c.ganadores.map((g) => `${esc(g.emoji)} ${esc(g.nombre)}`).join(' · ')}</span><span class="sub">${huevosTxt(c.huevos)}</span></div></li>` : '');

  // Huevos centenarios: uno a uno mientras son pocos; después, cuántos lleva cada persona y el último (la lista no cabría).
  const txtCentenarios = (con) => {
    const lista = con.flatMap((p) => p.centenarios.map((n) => [n, p])).sort((a, b) => a[0] - b[0]);
    const uno = ([n, p]) => `n.º ${n}: ${esc(p.nombre)}`;
    return lista.length <= 6 ? lista.map(uno).join(' · ')
      : `${con.map((p) => `${esc(p.nombre)} ×${p.centenarios.length}`).join(' · ')}<br>último, ${uno(lista.at(-1))}`;
  };

  el.innerHTML = `
    <div class="chips">${Object.entries(PERIODOS).map(([k, [t]]) =>
      `<button class="chip ${modo === k ? 'activo' : ''}" data-accion="ranking-modo" data-modo="${k}">${t}</button>`).join('')}</div>
    <section class="tarjeta bloque">
      <h2>Podio ${PERIODOS[modo][1]}</h2>
      ${navPeriodo}
      <p class="g-sub">${rango}</p>
      ${hayDatos ? `<div class="podio">${htmlEscalon(2)}${htmlEscalon(1)}${htmlEscalon(3)}</div>
        <button type="button" class="btn btn-peq ver-todos" data-accion="ver-participantes">Ver a todos los participantes (${clas.length})</button>`
        : `<p class="vacio">Nadie ha apuntado huevos ${cuando}.${desp ? '' : ' ¡Sé el primero! 🐣'}</p>`}
    </section>
    <section class="tarjeta bloque">
      <h2>Clasificación</h2>
      <ul class="lista">${clas.map((f) => `
        <li class="fila">
          <div class="princ" style="flex:1">
            <strong>${f.puesto ? `${med[f.puesto - 1] ?? f.puesto + '.º'} ` : ''}${esc(f.emoji)} ${esc(f.nombre)}${f.id === estado.id ? ' <span class="suave pequeno">(tú)</span>' : ''}</strong>
            <div class="barra puesta" style="width:${Math.round(f.huevos / max * 100)}%"></div>
            <div class="vitrina">${vitrina(personas.get(f.id))}</div>
          </div>
          <div class="der"><span class="importe c-puesta">${huevosTxt(f.huevos)}</span><span class="sub">${docenas(f.huevos)}</span></div>
        </li>`).join('')}
      </ul>
      <p class="pequeno suave">🔥 racha de días seguidos · 🏅 semanas ganadas · 🏆 meses ganados · <span class="oro-ico">🥚</span> huevos de oro. Solo cuentan los huevos apuntados por cada uno desde que hay usuarios.</p>
    </section>
    ${htmlAdivinos(j.adivina)}
    ${htmlSemanales(j.semanal)}
    <section class="tarjeta bloque">
      <h2>📅 Resumen mes actual y anterior</h2>
      <div class="botonera">
        <button class="btn" data-accion="resumen" data-mes="${hoy().slice(0, 7)}">${esc(nombreMes(hoy()))} (en curso)</button>
        <button class="btn" data-accion="resumen" data-mes="${sumarMeses(inicioMes(hoy()), -1).slice(0, 7)}">${esc(nombreMes(sumarMeses(inicioMes(hoy()), -1)))}</button>
      </div>
    </section>
    ${j.semana_pasada || j.mes_pasado ? `<section class="tarjeta bloque">
      <h2>Campeones anteriores</h2>
      <ul class="lista">${campeon(j.semana_pasada, 'Semana pasada', '🏅')}${campeon(j.mes_pasado, 'Mes pasado', '🏆')}</ul>
    </section>` : ''}
    <section class="tarjeta bloque">
      <h2>Medallas</h2>
      <ul class="lista">${Object.entries(j.medallas).map(([k, m]) => {
        const con = j.personas.filter((p) => p.medallas.includes(k));
        const t = j.titulos?.[k];
        const der = k === 'centenario'
          ? (con.length ? `<span class="medallistas">${con.map((p) => `<span title="${esc(p.nombre)}">${esc(p.emoji)}</span>`).join('')}</span>
              <span class="sub">${txtCentenarios(con)}</span>` : '<span class="suave pequeno">nadie aún</span>')
          : k === 'profeta'
          ? (con.length ? `<span class="medallistas">${con.map((p) => `<span title="${esc(p.nombre)}">${esc(p.emoji)}</span>`).join('')}</span>
              <span class="sub">${con.map((p) => `${esc(p.nombre)}${p.profeta > 1 ? ` ×${p.profeta}` : ''}`).join(' · ')}</span>` : '<span class="suave pequeno">nadie aún</span>')
          : m.unica
          ? (con.length ? `<span class="medallistas">${con.map((p) => `<span title="${esc(p.nombre)}">${esc(p.emoji)}</span>`).join('')}</span>
              <span class="sub">${con.map((p) => esc(p.nombre)).join(' · ')} · ${esc(t.valor)}</span>` : '<span class="suave pequeno">nadie aún</span>')
          : `<span class="medallistas">${con.map((p) => `<span title="${esc(p.nombre)}">${esc(p.emoji)}</span>`).join('') || '<span class="suave pequeno">nadie aún</span>'}</span>`;
        return `<li class="fila"><div class="princ"><strong>${m.emoji} ${esc(m.nombre)}</strong><span class="sub">${m.unica ? '<span class="chip-unica">única</span> ' : ''}${esc(m.texto)}</span></div>
          <div class="der">${der}</div></li>`;
      }).join('')}</ul>
      <p class="pequeno suave">Las medallas <b>únicas</b> solo las tiene una persona: pasan a quien supere la marca. En empate, la conserva quien llegó antes.</p>
    </section>`;
}
