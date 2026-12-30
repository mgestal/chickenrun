// Resumen del mes.
import { api } from '../nucleo/api.js';
import { estado } from '../nucleo/estado.js';
import { docenas, esc, euros, fmtFechaCorta, fmtNum, hoy, huevosTxt, nombreMes, sumarMeses } from '../nucleo/util.js';
import { htmlParticipantes } from './participantes.js';

export async function abrirResumen(mes) {
  const r = await api(`juego.php?accion=resumen&mes=${mes}`);
  const hoyMes = hoy().slice(0, 7);
  const p = (x) => `${esc(x.emoji)} <b>${esc(x.nombre)}</b>`;
  const varPct = r.total_anterior ? Math.round((r.total - r.total_anterior) / r.total_anterior * 100) : null;
  const item = (emoji, titulo, cuerpo) => (cuerpo ? `<div class="res-item"><span class="res-emoji">${emoji}</span><div><div class="res-tit">${titulo}</div><div>${cuerpo}</div></div></div>` : '');
  const t = r.tu;
  const dlg = document.createElement('dialog');
  dlg.className = 'resumen';
  dlg.innerHTML = `
    <div class="res-cab">
      <button type="button" class="btn btn-icono" data-r="ant" aria-label="Mes anterior" ${!r.primer_mes || mes <= r.primer_mes ? 'disabled' : ''}>‹</button>
      <h2>${esc(nombreMes(r.desde).replace(/^./, (c) => c.toUpperCase()))}${r.en_curso ? ' <span class="suave pequeno">(en curso)</span>' : ''}</h2>
      <button type="button" class="btn btn-icono" data-r="sig" aria-label="Mes siguiente" ${mes >= hoyMes ? 'disabled' : ''}>›</button>
    </div>
    <div class="res-cuerpo">
      <div class="res-grande"><div class="val c-puesta">${fmtNum(r.total)}</div><div>huevos · ${docenas(r.total)}</div>
        ${varPct !== null ? `<div class="pequeno ${varPct >= 0 ? 'positivo' : 'negativo'}">${varPct >= 0 ? '▲' : '▼'} ${Math.abs(varPct)} % respecto al mes anterior</div>` : ''}</div>
      ${item('📅', 'Días', `${r.dias_anotados} días con huevos · media de <b>${r.media.toLocaleString('es-ES')}</b> al día`)}
      ${item('🏅', 'Mejor día', r.mejor_dia && `${esc(fmtFechaCorta(r.mejor_dia.fecha))}: <b>${huevosTxt(r.mejor_dia.huevos)}</b>`)}
      ${item('🏆', 'Podio y participantes', r.podio.length && htmlParticipantes(r.clasificacion))}
      ${item('🔥', 'Racha más larga', r.racha && `${r.racha.personas.map(p).join(', ')}: <b>${r.racha.dias} días seguidos</b>`)}
      ${item('🐓', 'El más madrugador', r.madrugador && `${p(r.madrugador)} a las <b>${esc(r.madrugador.hora)}</b>`)}
      ${item('<span class="oro-ico">🥚</span>', 'Huevos de oro', r.oros.length && r.oros.map((o) => `${p(o)} ×${o.n}`).join(' · '))}
      ${item('🔮', 'Mejor adivino', r.adivino && `${r.adivino.personas.map(p).join(', ')}: <b>${r.adivino.puntos} puntos</b>`)}
      ${item('📦', 'Salidas', `${docenas(r.salidas.vendidos)} vendidas · ${docenas(r.salidas.regalados)} regaladas · ${docenas(r.salidas.autoconsumo)} de autoconsumo${r.salidas.descartados ? ` · ${huevosTxt(r.salidas.descartados)} descartados` : ''}`)}
      ${r.dinero ? item('💶', 'Dinero', `Ingresos <b class="positivo">${euros(r.dinero.ingresos_cent)}</b> · gastos <b class="negativo">${euros(r.dinero.gastos_cent)}</b> · balance <b class="${r.dinero.balance_cent >= 0 ? 'positivo' : 'negativo'}">${euros(r.dinero.balance_cent)}</b>`) : ''}
      <div class="res-tu">
        <h3>${esc(estado.emoji)} Tu mes</h3>
        ${t.huevos ? `<p>Recogiste <b>${huevosTxt(t.huevos)}</b> en ${t.dias} ${t.dias === 1 ? 'día' : 'días'}${t.puesto ? ` y quedaste <b>${t.puesto}.º</b>` : ''}.</p>
          ${t.mejor_dia ? `<p>Tu mejor día: ${esc(fmtFechaCorta(t.mejor_dia.fecha))} con ${huevosTxt(t.mejor_dia.huevos)}.</p>` : ''}
          ${t.racha >= 2 ? `<p>Tu mejor racha: ${t.racha} días seguidos 🔥</p>` : ''}
          ${t.oros ? `<p>Huevos de oro: ${t.oros} ✨</p>` : ''}`
        : '<p>Este mes no apuntaste ninguna recogida. ¡El próximo será tuyo! 🐣</p>'}
      </div>
    </div>
    <div class="pie-dialogo"><button type="button" class="btn btn-puesta" data-r="cerrar">Cerrar</button></div>`;
  document.body.append(dlg);
  dlg.addEventListener('close', () => dlg.remove());
  dlg.addEventListener('click', (ev) => {
    const b = ev.target.closest('[data-r]');
    if (!b || b.disabled) return;
    dlg.close();
    if (b.dataset.r === 'ant') abrirResumen(sumarMeses(mes + '-01', -1).slice(0, 7));
    if (b.dataset.r === 'sig') abrirResumen(sumarMeses(mes + '-01', 1).slice(0, 7));
  });
  dlg.showModal();
}
