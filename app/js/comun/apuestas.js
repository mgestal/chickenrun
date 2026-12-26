// Apuestas: adivina de cada día (con la gallina-bot), apuesta semanal y curiosidad del día.
import { api } from '../nucleo/api.js';
import { abrirDialogo } from '../nucleo/componentes.js';
import { estado } from '../nucleo/estado.js';
import { refrescar } from '../nucleo/router.js';
import { $, aviso, dec, deIso, esc, fmtNum, hoy, huevosTxt } from '../nucleo/util.js';
import { celebracion } from './celebraciones.js';
import { CURIOSIDADES } from './curiosidades.js';

/** Cómo calculó el bot su apuesta: «0,52 huevos por gallina y día × 8 gallinas · luz +3 min → 4,3». */
function textoRazonBot(r) {
  if (!r) return '';
  const base = r.gallinas ? `${dec(r.por_gallina, 2)} huevos por gallina y día × ${r.gallinas} ${r.gallinas === 1 ? 'gallina' : 'gallinas'}`
    : `media de ${dec(r.media7)} huevos al día (última semana) y ${dec(r.media14)} (dos semanas)`;
  const luz = r.luz_min ? ` · luz ${r.luz_min > 0 ? '+' : '−'}${Math.abs(r.luz_min)} min que hace una semana` : '';
  return `${base}${luz} → ${dec(r.estimacion)}`;
}

/** Familia contra el bot en un día resuelto: quién quedó más cerca (la mejor apuesta de la familia). */
function dueloBot(u) {
  const b = u.apuestas.find((p) => p.bot);
  const fam = u.apuestas.filter((p) => !p.bot);
  if (!b || !fam.length) return '';
  const db = Math.abs(b.huevos - u.total);
  const df = Math.min(...fam.map((p) => Math.abs(p.huevos - u.total)));
  return df < db ? `👪 ¡La familia gana a ${esc(b.nombre)}!` : df > db ? `🤖 ${esc(b.nombre)} os ha ganado a todos` : `🤝 Empate entre la familia y ${esc(b.nombre)}`;
}

function ganadoresAdivina(u) {
  const max = Math.max(...u.apuestas.map((p) => p.puntos));
  if (max > 0) return { personas: u.apuestas.filter((p) => p.puntos === max), puntos: max, dif: null };
  const dif = Math.min(...u.apuestas.map((p) => Math.abs(p.huevos - u.total)));
  return { personas: u.apuestas.filter((p) => Math.abs(p.huevos - u.total) === dif), puntos: 0, dif };
}

/**
 * Al entrar en la app: anuncia (una vez por día resuelto) cuántos huevos hubo y quién ganó la apuesta,
 * con tu resultado y, si es tu primer acierto exacto, la medalla 🎯. No se anuncia al estar «como» otra persona.
 */
export async function anunciarAdivina(j) {
  const a = j?.adivina, u = a?.ultimo;
  if (!u || !u.apuestas.length || (estado.real && estado.real.id !== estado.id) || $('dialog[open]')) return;
  const clave = `ponedero-adivina-visto-${estado.id}`;
  if ((localStorage.getItem(clave) ?? '') >= u.fecha) return;
  localStorage.setItem(clave, u.fecha);
  const g = ganadoresAdivina(u);
  const exacto = g.puntos === a.reglas.exacto;
  const quien = (p) => `${esc(p.emoji)} <b>${esc(p.nombre)}</b>`;
  const nombres = g.personas.map((p) => esc(p.nombre)).join(' y ');
  const fd = deIso(u.fecha).toLocaleDateString('es-ES', { weekday: 'long', day: 'numeric', month: 'long' });
  const yo = u.apuestas.find((p) => p.id === estado.id);
  const misExactos = a.puntos.find((p) => p.id === estado.id)?.exactos ?? 0;
  const medalla = yo && yo.puntos === a.reglas.exacto && misExactos === 1;
  await celebracion({
    emoji: g.puntos ? (exacto ? '🎯' : '🔮') : '🥚',
    titulo: g.puntos ? `¡${g.personas.length > 1 ? 'Ganan' : 'Gana'} ${nombres}!` : 'Nadie acertó',
    lineas: [
      `El ${esc(fd)} hubo <b>${huevosTxt(u.total)}</b>.`,
      g.puntos
        ? `${g.personas.map((p) => `${quien(p)} dijo ${p.huevos}`).join(' · ')} → <b>+${g.puntos} ${g.puntos === 1 ? 'punto' : 'puntos'}</b>${exacto ? ' ¡exacto!' : ''}`
        : `Lo más cerca: ${g.personas.map((p) => `${quien(p)} dijo ${p.huevos}`).join(' · ')} (a ${g.dif} de distancia).`,
      yo ? (yo.puntos ? `Tú dijiste ${yo.huevos}: <b class="positivo">+${yo.puntos} ${yo.puntos === 1 ? 'punto' : 'puntos'}</b> 🎉`
        : `Tú dijiste ${yo.huevos}. ¡La próxima seguro! 🍀`) : 'Tú no apostaste. ¡Prueba hoy! 🔮',
      medalla ? '🎯 <b>¡Nueva medalla: Adivino!</b>' : '',
      dueloBot(u) ? `<b>${dueloBot(u)}</b>` : '',
    ],
    boton: g.puntos ? '¡Bravo!' : '¡Vale!',
    confeti: g.puntos ? ['🔮', '🎯', '🥚', '✨', '🎉'] : ['🥚', '🔮', '✨'],
  });
}

/**
 * La misma para toda la familia cada día. La lista se recorre en un orden barajado fijo (semilla fija), así que
 * no se repite ninguna hasta haber salido todas. Añadir curiosidades cambia el orden, pero sigue sin repetir.
 */
function curiosidadDelDia(f = hoy()) {
  const lista = CURIOSIDADES;
  if (!lista.length) return null;
  let sem = 20261212;
  const azar = () => {                                    // mulberry32: el mismo resultado en todos los navegadores
    sem = (sem + 0x6D2B79F5) | 0;
    let t = Math.imul(sem ^ (sem >>> 15), 1 | sem);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const orden = lista.map((_, i) => i);
  for (let i = orden.length - 1; i > 0; i--) { const j = Math.floor(azar() * (i + 1)); [orden[i], orden[j]] = [orden[j], orden[i]]; }
  const dia = Math.round((deIso(f) - deIso('2026-01-01')) / 864e5);
  return lista[orden[((dia % lista.length) + lista.length) % lista.length]];
}

export const htmlCuriosidad = (clase = '') => { const c = curiosidadDelDia(); return c ? `<p class="curiosidad ${clase}">🐔 <b>¿Sabías que…?</b> ${esc(c)}</p>` : ''; };

/**
 * Al entrar en la app: si aún no has apostado por mañana, te lo pregunta.
 * «Cancelar» no vuelve a preguntar hasta que se abra la app otra vez; «No preguntar de nuevo hoy», hasta mañana.
 * No se pregunta al estar «como» otra persona.
 */
export function preguntarApuesta(j) {
  const a = j?.adivina;
  if (!a || !a.objetivo || a.mia !== null || (estado.real && estado.real.id !== estado.id) || $('dialog[open]')) return;
  const h = a.objetivo;                                   // «hoy» = esta apuesta (la del día abierto)
  const clave = `ponedero-apuesta-no-${estado.id}`;
  if (localStorage.getItem(clave) === h || sessionStorage.getItem(clave) === h) return;
  sessionStorage.setItem(clave, h);
  const esHoy = a.objetivo === hoy();
  const fd = deIso(a.objetivo).toLocaleDateString('es-ES', { weekday: 'long', day: 'numeric', month: 'long' });
  abrirDialogo({
    titulo: `🔮 ¿Cuántos huevos habrá ${esHoy ? 'hoy' : 'mañana'}?`,
    tono: 'puesta',
    textoGuardar: 'Aceptar',
    html: `
      <p>¿Cuántos huevos recogeremos entre todos el <b>${esc(fd)}</b>?</p>
      <label>Tu apuesta <input type="number" name="huevos" min="0" max="1000" inputmode="numeric" required placeholder="¿?"></label>
      ${a.apostado.length ? `<p class="pequeno suave">Ya han apostado: <span class="caras">${a.apostado.map((p) => `<span title="${esc(p.nombre)}">${esc(p.emoji)}</span>`).join(' ')}</span></p>` : ''}
      ${htmlCuriosidad()}
      <p class="pequeno suave">${a.cambiable ? 'Podrás cambiarla hasta las 23:59 de hoy, en Juegos → Apuestas.' : 'Hoy ya no se podrá cambiar.'} Ganadores a las ${a.reglas.resultado} de ese día. ${textoPuntos(a.reglas)}. Los puntos se ven en Ranking → Adivinos.</p>`,
    alAbrir(form, dlg) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'btn izq';
      b.textContent = 'No preguntar de nuevo hoy';
      b.addEventListener('click', () => { localStorage.setItem(clave, h); dlg.close(); });
      $('.pie-dialogo', dlg).prepend(b);
      form.huevos.focus();
    },
    async guardar(form) {
      await api('juego.php?accion=adivina', { method: 'POST', body: { huevos: Number(form.huevos.value), para: h } });
      aviso('🔮 ¡Apuesta guardada!');
      refrescar();
    },
  });
}

/** Inicio: aviso de una línea por cada apuesta abierta que aún no has hecho (la diaria y la semanal); lleva a Juegos. */
export function htmlRecordatorioApuestas(j) {
  const a = j.adivina, s = j.semanal;
  const fd = (f) => deIso(f).toLocaleDateString('es-ES', { weekday: 'long' });
  const lineas = [];
  if (a?.objetivo && a.mia === null) {
    const esHoy = a.objetivo === hoy();
    lineas.push(`🔮 Aún no has apostado por los huevos de <b>${esHoy ? 'hoy' : 'mañana'}</b> <span class="suave">(cierra ${esHoy ? 'hoy' : `el ${esc(fd(a.objetivo))}`} a las ${esc(a.reglas.cierre)} o con la primera recogida)</span>`);
  }
  if (s?.objetivo && s.mia === null) {
    lineas.push(`🗓️ Aún no has apostado por la <b>semana ${esc(fdSemana(s.objetivo, s.objetivo_domingo))}</b> <span class="suave">(cierra el domingo a las ${esc(s.reglas.cierre)})</span>`);
  }
  if (!lineas.length) return '';
  return `<a class="tarjeta recordatorio-apuesta" href="#apuestas"><span>${lineas.join('<br>')}</span><span class="btn btn-peq btn-puesta">Apostar</span></a>`;
}

/** «Exacto: 3 puntos · Fallar por 1: 1 punto» (los tramos con 0 puntos no salen). */
const textoPuntos = (r) => [['Exacto', r.exacto], ['Fallar por 1', r.a_uno], ['Fallar por 2', r.a_dos]]
  .filter(([, n]) => n > 0).map(([t, n]) => `${t}: ${n} ${n === 1 ? 'punto' : 'puntos'}`).join(' · ');

/** Formulario plegado para cambiar una apuesta ya hecha (tipo: 'adivina' o 'semana'; para: el día o el lunes). */
const htmlCambiar = (tipo, para, mia, max, limite) => `
      <details class="cambiar-apuesta"><summary>✏️ Cambiar mi apuesta</summary>
        <form class="filtro" data-form="${tipo}" data-para="${esc(para)}">
          <label>Nueva apuesta <input type="number" name="huevos" min="0" max="${max}" inputmode="numeric" required value="${esc(mia)}"></label>
          <button class="btn btn-puesta" type="submit">Cambiar</button>
        </form>
      </details>
      <p class="pequeno suave">Puedes cambiarla hasta ${limite}.</p>`;

export function htmlAdivina(a) {
  const fd = (f) => deIso(f).toLocaleDateString('es-ES', { weekday: 'long', day: 'numeric', month: 'short' });
  const caras = (ps) => ps.map((p) => `<span title="${esc(p.nombre)}">${esc(p.emoji)}</span>`).join(' ');
  const u = a.ultimo;
  const r = a.reglas;
  const esHoy = a.objetivo === hoy();
  const titulo = !a.objetivo ? 'Adivina los huevos' : `¿Cuántos huevos habrá ${esHoy ? 'hoy' : 'mañana'}?`;
  let cuerpo;
  if (!a.objetivo) {
    cuerpo = `<p>Apuestas cerradas${a.cerrada_recogida ? ': ya se ha apuntado la primera recogida de hoy' : ''}. 🏆 Ganadores a las <b>${r.resultado}</b>; a las <b>${r.apertura}</b> se abren las de mañana.</p>`;
  } else if (a.mia === null) {
    cuerpo = `
      <form class="filtro" data-form="adivina" data-para="${esc(a.objetivo)}">
        <label>Tu apuesta para ${esHoy ? 'hoy' : 'mañana'}, ${esc(fd(a.objetivo))} <input type="number" name="huevos" min="0" max="1000" inputmode="numeric" required placeholder="¿?"></label>
        <button class="btn btn-puesta" type="submit">Apostar</button>
      </form>
      <p class="pequeno suave">${a.cambiable ? 'Podrás cambiarla hasta las 23:59 de hoy.' : 'Hoy ya no se podrá cambiar.'} Se puede apostar hasta las ${r.cierre} del ${esc(fd(a.objetivo))} o hasta que se apunte la primera recogida de ese día.</p>`;
  } else {
    cuerpo = `<p>Tu apuesta para ${esHoy ? 'hoy' : 'mañana'}, ${esc(fd(a.objetivo))}: <b>${huevosTxt(a.mia)}</b>. ¡Suerte! 🍀</p>${a.cambiable ? htmlCambiar('adivina', a.objetivo, a.mia, 1000, 'las 23:59 de hoy') : ''}`;
  }
  return `
    <section class="tarjeta bloque adivina">
      <div class="cabecera-bloque"><h2>🔮 ${titulo}</h2><a href="#ranking">Puntos</a></div>
      ${cuerpo}
      ${a.apostado.length ? `<p class="pequeno suave">Ya han apostado: <span class="caras">${caras(a.apostado)}</span></p>` : ''}
      ${a.hoy.apuestas.length ? `<p class="pequeno">Apuestas para hoy: ${a.hoy.apuestas.map((p) => `${esc(p.emoji)} ${esc(p.nombre)} <b>${p.huevos}</b>`).join(' · ')}. De momento llevamos <b class="c-puesta">${huevosTxt(a.hoy.llevamos)}</b>. 🏆 Ganadores a las <b>${r.resultado}</b>.</p>` : ''}
      ${a.hoy.bot_razon && a.bot ? `<p class="pequeno suave razon-bot">${esc(a.bot.emoji)} Cómo lo calculó ${esc(a.bot.nombre)}: ${esc(textoRazonBot(a.hoy.bot_razon))}.</p>` : ''}
      ${u && u.apuestas.length ? (() => { const g = ganadoresAdivina(u); return `<p class="ganador-adivina">🏆 ${g.puntos ? `${g.personas.length > 1 ? 'Ganaron' : 'Ganó'}` : 'Nadie acertó; lo más cerca,'} ${g.personas.map((p) => `${esc(p.emoji)} <b>${esc(p.nombre)}</b>`).join(' y ')}${g.puntos ? ` (+${g.puntos}${g.puntos === r.exacto ? ' 🎯' : ''})` : ''}</p>`; })() : ''}
      ${u ? `<p class="pequeno">El ${esc(fd(u.fecha))} hubo <b>${huevosTxt(u.total)}</b>: ${u.apuestas.map((p) => `${esc(p.emoji)} ${esc(p.nombre)} dijo ${p.huevos}${p.puntos ? ` <b class="positivo">+${p.puntos}${p.puntos === a.reglas.exacto ? ' 🎯' : ''}</b>` : ''}`).join(' · ')}${dueloBot(u) ? `. ${dueloBot(u)}` : ''}</p>` : ''}
      <p class="pequeno suave">${textoPuntos(r)}. Por los huevos de cada día se apuesta desde las ${r.apertura} del día anterior hasta las ${r.cierre} de ese día o hasta que se apunte su primera recogida. <b>Anuncio de ganadores: a las ${r.resultado}</b> de ese día.</p>
    </section>`;
}

export function htmlAdivinos(a) {
  return `
    <section class="tarjeta bloque">
      <div class="cabecera-bloque"><h2>🔮 Adivinos</h2><a href="#apuestas">Apostar</a></div>
      ${a.bot?.duelo && (a.bot.duelo.familia + a.bot.duelo.bot + a.bot.duelo.empates) ? `<p class="duelo-bot">👪 Familia <b>${a.bot.duelo.familia}</b> – <b>${a.bot.duelo.bot}</b> ${esc(a.bot.nombre)} ${esc(a.bot.emoji)}${a.bot.duelo.empates ? ` <span class="suave">(${a.bot.duelo.empates} ${a.bot.duelo.empates === 1 ? 'empate' : 'empates'})</span>` : ''}<br><span class="pequeno suave">Días de este mes en que cada uno quedó más cerca</span></p>` : ''}
      ${a.puntos.length ? `<ul class="lista">${a.puntos.map((p) => `
        <li class="fila${p.bot ? ' fila-bot' : ''}"><div class="princ"><strong>${esc(p.emoji)} ${esc(p.nombre)}${p.bot ? ' <span class="estado bot">bot</span>' : ''}</strong>
          <span class="sub">${p.exactos} ${p.exactos === 1 ? 'acierto exacto' : 'aciertos exactos'} · ${p.total} ${p.total === 1 ? 'punto' : 'puntos'} en total</span></div>
          <div class="der"><span class="importe">${p.mes} pts</span><span class="sub">este mes</span></div></li>`).join('')}</ul>`
        : '<p class="vacio">Todavía nadie ha ganado puntos. ¡Apuesta en Juegos → Apuestas cuántos huevos habrá mañana!</p>'}
      <p class="pequeno suave">Cada día puedes apostar cuántos huevos habrá, desde las ${a.reglas.apertura} del día anterior hasta las ${a.reglas.cierre} de ese día (o hasta que se apunte su primera recogida). Una sola apuesta, que se puede cambiar hasta las 23:59 del día anterior. Los ganadores se anuncian a las ${a.reglas.resultado}. ${textoPuntos(a.reglas)}.${a.bot ? ` ${esc(a.bot.emoji)} ${esc(a.bot.nombre)} es la gallina-bot: apuesta cada día con la puesta por gallina de las dos últimas semanas, las gallinas que hay y la luz.` : ''}</p>
    </section>`;
}

const fdSemana = (l, d) => {
  const a = deIso(l), b = deIso(d);
  const mes = (x) => x.toLocaleDateString('es-ES', { month: 'short' }).replace('.', '');
  return a.getMonth() === b.getMonth() ? `del ${a.getDate()} al ${b.getDate()} de ${mes(b)}` : `del ${a.getDate()} de ${mes(a)} al ${b.getDate()} de ${mes(b)}`;
};

/** «Exacto: 10 puntos · a 2 o menos: 5 · a 5 o menos: 2». */
const textoPuntosSemana = (r) => r.puntos.filter((t) => t.puntos > 0)
  .map((t) => `${t.dif ? `a ${t.dif} o menos` : 'Exacto'}: ${t.puntos} ${t.puntos === 1 ? 'punto' : 'puntos'}`).join(' · ');
const ganadoresSemana = (u) => u.apuestas.filter((p) => p.gana);

/** Tarjeta de Juegos → Apuestas: apostar por la semana (sáb.–lun.), la semana en curso con las apuestas y la última resuelta. */
export function htmlApuestaSemana(s) {
  if (!s) return '';
  const caras = (ps) => ps.map((p) => `<span title="${esc(p.nombre)}">${esc(p.emoji)}</span>`).join(' ');
  const r = s.reglas;
  let cuerpo = '';
  if (s.objetivo && s.mia === null) {
    cuerpo = `
      <form class="filtro" data-form="semana" data-para="${esc(s.objetivo)}">
        <label>¿Cuántos huevos recogeremos entre todos ${esc(fdSemana(s.objetivo, s.objetivo_domingo))}? <input type="number" name="huevos" min="0" max="10000" inputmode="numeric" required placeholder="¿?"></label>
        <button class="btn btn-puesta" type="submit">Apostar</button>
      </form>
      <p class="pequeno suave">Se puede apostar, y cambiar la apuesta, hasta el domingo a las ${r.cierre}.</p>`;
  } else if (s.objetivo) {
    cuerpo = `<p>Tu apuesta para la semana ${esc(fdSemana(s.objetivo, s.objetivo_domingo))}: <b>${huevosTxt(s.mia)}</b>. ¡Suerte! 🍀</p>${htmlCambiar('semana', s.objetivo, s.mia, 10000, `el domingo a las ${r.cierre}`)}`;
  }
  const a = s.actual;
  const ritmo = a && a.dia ? Math.round(a.llevamos / a.dia * 7) : null;
  const enCurso = a && a.apuestas.length ? `<p class="pequeno">Semana ${esc(fdSemana(a.lunes, a.domingo))}: llevamos <b class="c-puesta">${huevosTxt(a.llevamos)}</b>${a.dia < 7 && a.llevamos ? ` (a este ritmo, unos ${fmtNum(ritmo)})` : ''}. Apuestas: ${a.apuestas.map((p) => `${esc(p.emoji)} ${esc(p.nombre)} <b>${p.huevos}</b>`).join(' · ')}. 🏆 Se resuelve el domingo a las ${r.resultado}.</p>` : '';
  const u = s.ultima;
  let ultima = '';
  if (u) {
    const g = ganadoresSemana(u);
    ultima = `<p class="ganador-adivina">🏆 Semana ${esc(fdSemana(u.lunes, u.domingo))}: hubo <b>${huevosTxt(u.total)}</b>. ${g.length > 1 ? 'Ganan' : 'Gana'} ${g.map((p) => `${esc(p.emoji)} <b>${esc(p.nombre)}</b>`).join(' y ')} (dijo ${g.map((p) => p.huevos).join(' y ')}${g[0].puntos ? `, +${g[0].puntos}` : ''})</p>
      <p class="pequeno">${u.apuestas.map((p) => `${esc(p.emoji)} ${esc(p.nombre)} dijo ${p.huevos}${p.puntos ? ` <b class="positivo">+${p.puntos}</b>` : ''}`).join(' · ')}</p>`;
  }
  if (!cuerpo && !enCurso && !ultima) cuerpo = `<p>La apuesta de la próxima semana se abre el sábado. 🗓️</p>`;
  return `
    <section class="tarjeta bloque adivina semanal">
      <div class="cabecera-bloque"><h2>🗓️ Apuesta de la semana</h2><a href="#ranking">Puntos</a></div>
      ${cuerpo}
      ${s.objetivo && s.apostado.length ? `<p class="pequeno suave">Ya han apostado: <span class="caras">${caras(s.apostado)}</span></p>` : ''}
      ${enCurso}
      ${ultima}
      <p class="pequeno suave">El total de huevos de lunes a domingo. Se apuesta el sábado y el domingo anteriores, hasta las ${r.cierre}. ${textoPuntosSemana(r)}. Quien más se acerque gana la semana y la medalla 🗓️.</p>
    </section>`;
}

/** Ranking: clasificación de la apuesta semanal (puntos y semanas ganadas). */
export function htmlSemanales(s) {
  if (!s) return '';
  return `
    <section class="tarjeta bloque">
      <div class="cabecera-bloque"><h2>🗓️ Apuesta semanal</h2><a href="#apuestas">Apostar</a></div>
      ${s.puntos.length ? `<ul class="lista">${s.puntos.map((p) => `
        <li class="fila${p.bot ? ' fila-bot' : ''}"><div class="princ"><strong>${esc(p.emoji)} ${esc(p.nombre)}${p.bot ? ' <span class="estado bot">bot</span>' : ''}</strong>
          <span class="sub">${p.ganadas} ${p.ganadas === 1 ? 'semana ganada' : 'semanas ganadas'} de ${p.apuestas}${p.exactas ? ` · ${p.exactas} ${p.exactas === 1 ? 'exacta' : 'exactas'} 🎯` : ''}</span></div>
          <div class="der"><span class="importe">${p.puntos} pts</span></div></li>`).join('')}</ul>`
        : '<p class="vacio">Todavía no se ha resuelto ninguna semana. ¡Apuesta el sábado o el domingo!</p>'}
      <p class="pequeno suave">¿Cuántos huevos recogeremos entre todos de lunes a domingo? Se apuesta el sábado y el domingo anteriores (hasta las ${s.reglas.cierre}) y se resuelve el domingo siguiente a las ${s.reglas.resultado}. ${textoPuntosSemana(s.reglas)}. Quien más se acerque, bot incluido, gana la semana y la medalla 🗓️ Profeta semanal.</p>
    </section>`;
}

/** Al entrar: anuncia una vez el resultado de la última semana resuelta (y la medalla 🗓️ si la ganaste). */
export async function anunciarSemana(j) {
  const s = j?.semanal, u = s?.ultima;
  if (!u || !u.apuestas.length || (estado.real && estado.real.id !== estado.id) || $('dialog[open]')) return;
  const clave = `ponedero-semana-visto-${estado.id}`;
  if ((localStorage.getItem(clave) ?? '') >= u.lunes) return;
  localStorage.setItem(clave, u.lunes);
  const g = ganadoresSemana(u);
  const yo = u.apuestas.find((p) => p.id === estado.id);
  const quien = (p) => `${esc(p.emoji)} <b>${esc(p.nombre)}</b>`;
  const soloBot = g.every((p) => p.bot);
  await celebracion({
    emoji: soloBot ? '🤖' : '🗓️',
    titulo: `¡${g.length > 1 ? 'Ganan' : 'Gana'} ${g.map((p) => esc(p.nombre)).join(' y ')}!`,
    lineas: [
      `La semana ${esc(fdSemana(u.lunes, u.domingo))} recogimos <b>${huevosTxt(u.total)}</b>.`,
      `${g.map((p) => `${quien(p)} dijo ${p.huevos}`).join(' · ')}${g[0].dif ? ` (a ${g[0].dif} de distancia)` : ' ¡exacto! 🎯'}${g[0].puntos ? ` → <b>+${g[0].puntos} puntos</b>` : ''}`,
      yo ? (yo.gana ? '🗓️ <b>¡Te llevas la medalla Profeta semanal!</b>' : `Tú dijiste ${yo.huevos}${yo.puntos ? `: <b class="positivo">+${yo.puntos} puntos</b>` : ''}. ¡La próxima! 🍀`) : 'Tú no apostaste. ¡El sábado se abre la siguiente! 🗓️',
    ],
    boton: '¡Vale!',
    confeti: ['🗓️', '🥚', '🔮', '✨', '🎉'],
  });
}
