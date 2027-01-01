// Puestas → Huevos por semana → Velas: la media de cada semana frente a la anterior (F08-S24 a S26).
import { velasSemanales } from '../nucleo/estadistica.js';
import { estado } from '../nucleo/estado.js';
import { dibujarGraficos, registrarGrafica } from '../nucleo/graficas.js';
import { $, $$, deIso, diaMes, esc, fmtNum, hoy, sumarDias } from '../nucleo/util.js';
import { fmtLuz, fmtTemp } from './tiempo.js';

const VELAS_MIN = 12;   // semanas que se enseñan aunque las fechas elegidas abarquen menos
const num = (v) => v.toLocaleString('es-ES', { maximumFractionDigits: 1 });
const TIPOS = { sube: ['▲', 'alcista'], baja: ['▼', 'bajista'], igual: ['', 'sin cambio claro'] };
const semanaTxt = (v) => `${diaMes(v.lunes)} – ${diaMes(sumarDias(v.lunes, 6))}`;

/** Botones y huecos del bloque: barras es el HTML de siempre; las velas se rellenan con rellenarVelas(). */
export const htmlVistasSemana = (barras) => `
  <div class="chips">${[['barras', '📊 Barras'], ['velas', '🕯️ Velas']].map(([k, t]) => `<button type="button" class="chip ${k === estado.semanaVista ? 'activo' : ''}" data-semana-vista="${k}" aria-pressed="${k === estado.semanaVista}">${t}</button>`).join('')}</div>
  <div data-semana="barras" ${estado.semanaVista === 'barras' ? '' : 'hidden'}>${barras}</div>
  <div data-semana="velas" ${estado.semanaVista === 'velas' ? '' : 'hidden'}><p class="pequeno suave">Cargando…</p></div>`;

/** sec: el bloque de las semanas (null si no sale). clima: promesa de cargarClima(). f: las fechas elegidas. */
export async function rellenarVelas(sec, clima, f) {
  if (!sec) return;
  const botones = $$('[data-semana-vista]', sec), hueco = $('[data-semana="velas"]', sec);
  botones.forEach((b) => b.addEventListener('click', () => {
    estado.semanaVista = b.dataset.semanaVista;
    botones.forEach((x) => { x.classList.toggle('activo', x === b); x.setAttribute('aria-pressed', x === b); });
    $$('[data-semana]', sec).forEach((d) => { d.hidden = d.dataset.semana !== estado.semanaVista; });
    dibujarGraficos(sec);   // oculta no tenía ancho
  }));
  let cl;
  try { cl = await clima; } catch (e) {
    if (e.status !== 401) hueco.innerHTML = `<p class="error">${esc(e.message)}</p>`;
    return;
  }
  const ayer = sumarDias(hoy(), -1), ultima = cl.ultima_puesta && cl.ultima_puesta < ayer ? cl.ultima_puesta : ayer;
  const fechas = Object.keys(cl.dias).sort();
  const todas = fechas.length ? velasSemanales(cl.dias, fechas[0], ultima) : [];
  const hasta = todas.filter((v) => v.lunes <= f.hasta);   // las del periodo y, si son pocas, también las anteriores
  const velas = hasta.slice(-Math.max(VELAS_MIN, hasta.filter((v) => sumarDias(v.lunes, 6) >= f.desde).length));
  if (!velas.length) { hueco.innerHTML = '<p class="vacio">Las velas salen a partir de dos semanas terminadas, de lunes a domingo.</p>'; return; }
  for (const v of velas) {
    const t = Array.from({ length: 7 }, (_, i) => estado.tiempo.get(sumarDias(v.lunes, i))).filter(Boolean);
    const media = (de) => { const l = t.map(de).filter((x) => x != null); return l.length ? l.reduce((a, b) => a + b, 0) / l.length : null; };
    v.temp = media((x) => x.media ?? (x.max == null || x.min == null ? null : (x.max + x.min) / 2));
    v.luz = media((x) => x.luz);   // segundos
  }
  const g = Object.entries(cl.dias).sort(([a], [b]) => (a < b ? -1 : 1)).at(-1)[1][1] || velas.at(-1).gallinas;
  const u = velas.at(-1), dif = (u.a - u.de) * g;
  hueco.innerHTML = `
    <p class="g-sub">El cuerpo va de la media de la semana anterior a la de esta; la línea fina, del peor al mejor día. En huevos al día con ${g === 1 ? 'la gallina' : `las ${fmtNum(g)} gallinas`} de ahora. Solo semanas terminadas${velas.length <= VELAS_MIN ? `, y hasta ${VELAS_MIN} aunque las fechas elegidas sean menos` : ''}.</p>
    <p class="control-estado ${{ sube: 'alto', baja: 'bajo', igual: '' }[u.sentido]}"><b>Semana del ${semanaTxt(u)}: ${TIPOS[u.sentido].join(' ').trim()}.</b> ${num(u.a * g)} huevos al día, frente a ${num(u.de * g)} la anterior (${dif < 0 ? '−' : '+'}${num(Math.abs(dif))}).</p>
    <div class="grafico velas" data-grafico="${registrarGrafica({ dibujar: dibujarVelas, velas, g })}" role="img" aria-label="${esc(`Velas por semana. ${velas.map((v) => `${semanaTxt(v)}: ${TIPOS[v.sentido][1]}, ${num(v.a * g)} huevos al día`).join('; ')}`)}"></div>
    <div class="g-leyenda control-ley"><span><i class="ve-sube"></i>▲ alcista</span><span><i class="ve-baja"></i>▼ bajista</span><span><i class="ve-igual"></i>sin cambio claro</span></div>
    <p class="pequeno suave">${velas.some((v) => v.temp !== null || v.luz !== null) ? 'Debajo, las medias de la semana: 🌡️ temperatura y ☀️ horas de luz (9,5 son 9 h y media). ' : ''}En gris, las que cambian menos de ${u.umbral === 1 ? 'un huevo' : `${num(u.umbral)} huevos`} al día: puede ser casualidad. Aun sin ningún cambio real, más o menos una de cada cuatro sale con color: fíjate en dos o tres seguidas iguales. Se mide por gallina: comprar o perder gallinas no cuenta.</p>`;
  dibujarGraficos(hueco);
}

function dibujarVelas(cont, { velas, g }) {
  const W = Math.max(240, cont.clientWidth || 320), n = velas.length, hayTemp = velas.some((v) => v.temp !== null), hayLuz = velas.some((v) => v.luz !== null);
  const m = { l: 30, r: 8, t: 18, b: 24 + (hayTemp ? 16 : 0) + (hayLuz ? 16 : 0) }, H = 220 + m.b;
  const pw = W - m.l - m.r, ph = H - m.t - m.b, slot = Math.min(46, pw / n), ancho = Math.max(2, Math.min(20, slot * 0.62));
  const vals = velas.flatMap((v) => [v.min, v.max, v.de, v.a]).map((v) => v * g);
  const lo = Math.max(0, Math.floor(Math.min(...vals))), alto = Math.max(lo + 1, Math.ceil(Math.max(...vals) - 1e-9));
  const paso = Math.max(1, Math.ceil((alto - lo) / 8)), hi = lo + Math.ceil((alto - lo) / paso) * paso;
  const y = (v) => m.t + ph - (v - lo) / (hi - lo) * ph;
  const xc = (i) => m.l + slot * (i + 0.5);

  let s = `<svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" aria-hidden="true">`;
  for (let v = lo; v <= hi; v += paso) {
    s += `<line class="${v === lo ? 'g-base' : 'g-grid'}" x1="${m.l}" x2="${W - m.r}" y1="${y(v)}" y2="${y(v)}"/><text class="g-eje" x="${m.l - 6}" y="${y(v) + 4}" text-anchor="end">${fmtNum(v)}</text>`;
  }
  s += `<rect class="g-hover" y="${m.t}" height="${ph}" width="${slot}" x="0" visibility="hidden"/>`;
  const cadaF = Math.ceil(36 / slot), cadaT = Math.ceil(24 / slot), yLuz = H - 6, yTemp = yLuz - (hayLuz ? 16 : 0);
  velas.forEach((v, i) => {
    const x = xc(i), [arriba, abajo] = [y(Math.max(v.de, v.a) * g), y(Math.min(v.de, v.a) * g)], alto = Math.max(3, abajo - arriba);
    s += `<g class="vela ve-${v.sentido}"><line class="ve-mecha" x1="${x}" x2="${x}" y1="${y(v.max * g).toFixed(1)}" y2="${y(v.min * g).toFixed(1)}"/>`
      + `<rect class="ve-cuerpo" x="${(x - ancho / 2).toFixed(1)}" width="${ancho.toFixed(1)}" y="${((arriba + abajo - alto) / 2).toFixed(1)}" height="${alto.toFixed(1)}" rx="1.5"/>`
      + (v.sentido !== 'igual' && slot >= 12 ? `<text class="ve-signo" x="${x}" y="${(Math.min(arriba, y(v.max * g)) - 4).toFixed(1)}" text-anchor="middle">${TIPOS[v.sentido][0]}</text>` : '') + '</g>';
    const d = deIso(v.lunes);
    if ((n - 1 - i) % cadaF === 0) s += `<text class="g-eje" x="${x}" y="${m.t + ph + 15}" text-anchor="middle">${d.getDate()}/${d.getMonth() + 1}</text>`;
    if (v.temp !== null && (n - 1 - i) % cadaT === 0) s += `<text class="ve-temp" x="${x}" y="${yTemp}" text-anchor="middle">${esc(fmtTemp(v.temp))}</text>`;
    if (v.luz !== null && (n - 1 - i) % cadaT === 0) s += `<text class="ve-luz" x="${x}" y="${yLuz}" text-anchor="middle">${num(v.luz / 3600)}</text>`;
  });
  if (hayTemp) s += `<text class="g-eje" x="2" y="${yTemp}">🌡️</text>`;
  if (hayLuz) s += `<text class="g-eje" x="2" y="${yLuz}">☀️</text>`;
  cont.innerHTML = `${s}</svg><div class="g-tip" hidden></div>`;

  const svg = $('svg', cont), tip = $('.g-tip', cont), hov = $('.g-hover', svg);
  const ocultar = () => { tip.hidden = true; hov.setAttribute('visibility', 'hidden'); };
  const mover = (ev) => {
    const i = Math.floor((ev.clientX - svg.getBoundingClientRect().left - m.l) / slot), v = velas[i];
    if (!v) return ocultar();
    hov.setAttribute('x', m.l + slot * i);
    hov.setAttribute('visibility', 'visible');
    tip.innerHTML = `<b>${esc(semanaTxt(v))}</b><br>${TIPOS[v.sentido].join(' ').trim()}<br>Esta semana: ${num(v.a * g)} al día<br>La anterior: ${num(v.de * g)}<br>Peor y mejor día: ${num(v.min * g)} y ${num(v.max * g)}${v.temp === null ? '' : `<br>🌡️ media ${esc(fmtTemp(v.temp))}`}${v.luz === null ? '' : `<br>☀️ ${esc(fmtLuz(v.luz))} de luz`}`;
    tip.hidden = false;
    tip.style.left = `${Math.min(W - tip.offsetWidth, Math.max(0, i < n / 2 ? xc(i) + slot : xc(i) - slot - tip.offsetWidth))}px`;   // al lado: no tapa la vela
    tip.style.top = `${m.t}px`;
  };
  svg.addEventListener('pointermove', mover);
  svg.addEventListener('pointerdown', mover);
  svg.addEventListener('pointerleave', ocultar);
}
