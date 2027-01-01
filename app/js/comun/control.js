// Puestas → ¿Es normal la puesta?: gráfico de control (control_puesta() de gallinas_lib.php).
import { colocarHitos, escalaNice, etiquetasGrupo, registrarGrafica, rutaConHuecos } from '../nucleo/graficas.js';
import { $, esc, fmtFecha, fmtFechaCorta, fmtNum, huevosTxt } from '../nucleo/util.js';
import { hitosEnPuntos, leyendaHitos } from './hitos.js';

const num = (v) => (10 * v).toLocaleString('es-ES', { maximumFractionDigits: 1 });   // por cada 10 gallinas
/** Huevos al día con las gallinas de ese día. */
const enHuevos = (v, d) => (v * d.gallinas).toLocaleString('es-ES', { maximumFractionDigits: 1 });
const normalTxt = (d) => `con ${fmtNum(d.gallinas)} ${d.gallinas === 1 ? 'gallina' : 'gallinas'}, de ${enHuevos(d.bajo, d)} a ${enHuevos(d.alto, d)}`;

/** Cómo está la puesta el último día con banda, en una frase. */
function estadoActual(dias) {
  const d = dias.at(-1);
  if (d.centro === null) return '<p class="control-estado">⏳ Aún no tenéis días suficientes para saber qué es lo normal: hacen falta unos 17 días seguidos con puestas.</p>';
  let n = 0;
  while (d.fuera && dias.at(-1 - n)?.fuera === d.fuera) n++;
  const desde = n > 1 ? `, desde hace ${n} días` : '';
  const [clase, texto] = d.fuera === 'bajo' ? ['bajo', `⚠️ Vuestras gallinas ponen menos de lo normal${desde}`] : d.fuera === 'alto' ? ['alto', `📈 Vuestras gallinas ponen más de lo normal${desde}`] : ['', '✅ Vuestras gallinas ponen lo normal'];
  return `<p class="control-estado ${clase}"><b>${texto}.</b> Media de los últimos 3 días: ${enHuevos(d.media3, d)} huevos al día. Lo normal ${normalTxt(d)}.</p>`;
}

/** Tarjeta entera. c: null si no hay días terminados con puestas (entonces no sale). */
export function htmlControl(c) {
  if (!c) return '';
  const variosMeses = c.desde.slice(0, 7) !== c.hasta.slice(0, 7);
  const puntos = c.dias.map((d) => ({ ...d, clave: d.fecha, corto: etiquetasGrupo(d.fecha, 'dia', variosMeses).corto }));
  const fuera = c.dias.filter((d) => d.fuera).length;
  const id = registrarGrafica({ dibujar: dibujarControl, puntos, hitos: hitosEnPuntos(c.hitos, puntos, 1) });
  return `
    <section class="tarjeta bloque control-puesta">
      <h2>🚦 ¿Es normal la puesta?</h2>
      <p class="g-sub">Media de 3 días frente a lo normal. El eje va en huevos por cada 10 gallinas, para comparar aunque cambie su número. ${fmtFecha(c.desde)} – ${fmtFecha(c.hasta)}, sin contar hoy.</p>
      ${estadoActual(c.dias)}
      ${leyendaHitos(c.hitos)}
      <div class="grafico" data-grafico="${id}" role="img" aria-label="${esc(`Gráfico de control de la puesta: ${fuera} de ${c.dias.length} días fuera de lo normal`)}"></div>
      <div class="g-leyenda control-ley"><span><i class="c-banda"></i>lo normal</span><span><i class="c-centro"></i>media de 4 semanas</span><span><i class="c-media"></i>media de 3 días</span>
        <span><i class="c-dia"></i>cada día</span><span><i class="c-fuera"></i>fuera de lo normal</span></div>
      <p class="pequeno suave">Si un día no se recoge, los huevos del siguiente se reparten entre los dos. Lo normal sale de las 4 semanas anteriores y de cuánto cambia la puesta de un día a otro. Unos 2 de cada 100 días se salen por casualidad:
        importa más si dura varios días. Si una bajada se alarga semanas, la banda se acostumbra a ella.</p>
    </section>`;
}

function dibujarControl(cont, { puntos: P, hitos: H0 }) {
  const W = Math.max(240, cont.clientWidth || 320), n = P.length;
  const m = { l: 36, r: 10, t: 12, b: 24 };
  const pw = W - m.l - m.r, slot = pw / n;
  const hitos = colocarHitos(H0, slot);
  const altoHitos = 16 * Math.max(0, ...hitos.map((h) => (h.fila ?? 0) + 1));
  m.t += altoHitos;
  const H = 220 + altoHitos, ph = H - m.t - m.b;
  const dia = (p) => p.huevos / p.gallinas;
  const { paso, tope } = escalaNice(10 * Math.max(0.1, ...P.flatMap((p) => [dia(p), p.alto ?? 0])), 4, 1);
  const y = (v) => m.t + ph - (10 * v / tope) * ph;
  const xc = (i) => m.l + slot * (i + 0.5);

  let s = `<svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" aria-hidden="true">`;
  // La banda, a trozos: se corta donde falta.
  for (let i = 0; i < n; i++) {
    if (P[i].centro === null) continue;
    let j = i;
    while (j + 1 < n && P[j + 1].centro !== null) j++;
    const lado = (k) => P.slice(i, j + 1).map((p, a) => `${xc(i + a).toFixed(1)},${y(p[k]).toFixed(1)}`);
    const [arriba, abajo] = i === j ? [[`${m.l + slot * i},${y(P[i].alto)}`, `${m.l + slot * (i + 1)},${y(P[i].alto)}`], [`${m.l + slot * i},${y(P[i].bajo)}`, `${m.l + slot * (i + 1)},${y(P[i].bajo)}`]] : [lado('alto'), lado('bajo')];
    s += `<path class="c-banda" d="M${arriba.join('L')}L${abajo.reverse().join('L')}Z"/>`;
    i = j;
  }
  for (let v = 0; v <= tope + 1e-9; v += paso) {
    s += `<line class="${v === 0 ? 'g-base' : 'g-grid'}" x1="${m.l}" x2="${W - m.r}" y1="${y(v / 10)}" y2="${y(v / 10)}"/>`
      + `<text class="g-eje" x="${m.l - 6}" y="${y(v / 10) + 4}" text-anchor="end">${esc(fmtNum(v))}</text>`;
  }
  const cada = Math.max(1, Math.ceil(n / Math.max(1, Math.floor(pw / 46))));
  P.forEach((p, i) => { if (i % cada === 0) s += `<text class="g-eje" x="${xc(i)}" y="${H - 6}" text-anchor="middle">${esc(p.corto)}</text>`; });
  s += `<rect class="g-hover" y="${m.t}" height="${ph}" width="${Math.max(2, slot)}" x="0" visibility="hidden"/>`;
  hitos.forEach((h, j) => {
    const x = m.l + h.x + (j && hitos[j - 1].pos === h.pos ? 2 : 0);
    s += `<line class="g-hito ${h.clase}" x1="${x}" x2="${x}" y1="${altoHitos - 16 * (h.fila ?? 0) + 2}" y2="${y(0)}"/>`;
    if (h.fila !== null) s += `<text class="g-hito-emoji" x="${x}" y="${altoHitos - 16 * h.fila - 3}" text-anchor="middle">${h.emoji}</text>`;
  });
  const ruta = (k) => rutaConHuecos(P.map((p, i) => [xc(i), p[k] === null ? null : y(p[k])]));
  s += P.map((p, i) => `<circle class="c-dia" cx="${xc(i).toFixed(1)}" cy="${y(dia(p)).toFixed(1)}" r="${slot < 5 ? 1.2 : 2.2}"/>`).join('')
    + `<path class="c-centro" d="${ruta('centro')}"/><path class="g-media" d="${ruta('media3')}"/>`
    + P.map((p, i) => (p.fuera ? `<circle class="c-fuera" cx="${xc(i).toFixed(1)}" cy="${y(p.media3).toFixed(1)}" r="${slot < 5 ? 3 : 4.5}"/>` : '')).join('');
  cont.innerHTML = `${s}</svg><div class="g-tip" hidden></div>`;

  const svg = $('svg', cont), tip = $('.g-tip', cont), hov = $('.g-hover', svg);
  const ocultar = () => { tip.hidden = true; hov.setAttribute('visibility', 'hidden'); };
  const mover = (ev) => {
    const i = Math.floor((ev.clientX - svg.getBoundingClientRect().left - m.l) / slot);
    const p = P[i];
    if (!p) return ocultar();
    hov.setAttribute('x', m.l + slot * i);
    hov.setAttribute('visibility', 'visible');
    tip.innerHTML = `<b>${esc(fmtFechaCorta(p.fecha))}</b><br>${huevosTxt(p.huevos)} · ${fmtNum(p.gallinas)} ${p.gallinas === 1 ? 'gallina' : 'gallinas'}`
      + (p.media3 === null ? '' : `<br>Media de 3 días: ${enHuevos(p.media3, p)} huevos al día`)
      + (p.centro === null ? '<br>Aún sin banda' : `<br>Lo normal ${normalTxt(p)}`)
      + (p.fuera ? `<br><b>Por ${p.fuera === 'bajo' ? 'debajo' : 'encima'} de lo normal</b>` : '')
      + (p.media3 === null ? '' : `<br><span class="suave">(${num(p.media3)} por cada 10 gallinas)</span>`)
      + H0.filter((h) => h.i === i).map((h) => `<br>${h.emoji} ${esc(h.texto)}`).join('');
    tip.hidden = false;
    tip.style.left = `${Math.min(W - tip.offsetWidth, Math.max(0, xc(i) - tip.offsetWidth / 2))}px`;
    tip.style.top = `${m.t}px`;
  };
  svg.addEventListener('pointermove', mover);
  svg.addEventListener('pointerdown', mover);
  svg.addEventListener('pointerleave', ocultar);
}
