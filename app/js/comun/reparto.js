// Puestas → Reparto de la puesta: histograma del último año y su parecido con la normal (reparto_puesta() de gallinas_lib.php).
import { NORMAL_MIN_DIAS, repartoPuesta } from '../nucleo/estadistica.js';
import { escalaNice, registrarGrafica, rutaBarra } from '../nucleo/graficas.js';
import { $, esc, fmtFecha, fmtNum } from '../nucleo/util.js';
import { htmlVistasReparto } from './cresta.js';

const num = (v, d = 1) => v.toLocaleString('es-ES', { maximumFractionDigits: d });
const pct = (v) => `${Math.round(v * 100)} %`;
const diasTxt = (n) => `${fmtNum(n)} ${n === 1 ? 'día' : 'días'}`;

/** En qué se aparta de la normal, en palabras. */
function diferencia({ asimetria: a, curtosis: k }) {
  if (Math.abs(a) >= Math.abs(k) / 2) return a < 0 ? 'se alarga hacia los días con pocos huevos' : 'se alarga hacia los días con muchos huevos';
  return k > 0 ? 'tiene más días extremos que una normal' : 'es más plano que una normal, como si mezclara épocas distintas';
}

function htmlAjuste(r) {
  const a = r.ajuste;
  if (!a) return `<p class="pequeno suave">${r.n < NORMAL_MIN_DIAS ? `La comparación con la curva normal sale a partir de ${NORMAL_MIN_DIAS} días.` : 'Todos los días son iguales: no hay nada que comparar con la curva normal.'}</p>`;
  return `
    <p class="reparto-veredicto"><b>${a.normal ? '🔔 Compatible con una normal' : '↔️ No sigue una normal'}</b>${a.normal ? '' : `: ${diferencia(a)}`}.</p>
    <dl class="reparto-datos">
      <div><dt>Normal de referencia</dt><dd>N(${num(r.media)}; ${num(r.desv)})</dd></div>
      <div><dt>Parecido con la curva</dt><dd>${pct(a.parecido)}</dd></div>
      <div><dt>Días a ±1 desviación</dt><dd>${pct(a.dentro)} <small>(normal: 68 %)</small></dd></div>
      <div><dt>Jarque-Bera</dt><dd>p ${a.p < 0.001 ? '&lt; 0,001' : `= ${num(a.p, a.p < 0.1 ? 3 : 2)}`}</dd></div>
    </dl>
    <p class="pequeno suave">N(media; desviación típica). El valor p dice si las diferencias con la curva pueden ser casualidad: por debajo de 0,05, no lo parecen.
      «Compatible» no demuestra que sea normal${r.n < 100 ? `, y con ${diasTxt(r.n)} aún es fácil que salga compatible` : ''}. Los días seguidos se parecen entre sí: tómalo como orientación.</p>`;
}

/** Tarjeta entera. d: null si aún no hay días terminados con puestas (entonces no sale). */
export function htmlReparto(d) {
  if (!d) return '';
  const r = repartoPuesta(d.dias, d.gallinas);
  const id = registrarGrafica({ dibujar: dibujarReparto, r, gallinas: d.gallinas });
  return `
    <section class="tarjeta bloque reparto-puesta">
      <h2>🔔 Reparto de la puesta</h2>
      ${htmlVistasReparto(`
      <p class="g-sub">Cuántos días se recogió cada cantidad, en huevos por cada 10 gallinas. ${diasTxt(r.n)}, ${fmtFecha(d.desde)} – ${fmtFecha(d.hasta)}. No cambia con las fechas elegidas arriba.</p>
      <div class="grafico" data-grafico="${id}" role="img" aria-label="${esc(`Reparto de la puesta: media ${num(r.media)} y desviación típica ${num(r.desv)} huevos por cada 10 gallinas`)}"></div>
      <div class="g-leyenda reparto-ley"><span><i class="m1"></i>días</span>${r.ajuste ? '<span><i class="r-curva"></i>curva normal</span>' : ''}<span><i class="r-media"></i>media</span></div>
      ${htmlAjuste(r)}
      ${d.quitados ? `<p class="pequeno suave">${d.quitados === 1 ? 'Se ha dejado fuera 1 día' : `Se han dejado fuera ${fmtNum(d.quitados)} días`}: los que no tienen recogida y los siguientes, que suelen llevar los huevos de los dos.</p>` : ''}`)}
    </section>`;
}

function dibujarReparto(cont, { r, gallinas }) {
  const W = Math.max(240, cont.clientWidth || 320), H = 230;
  const m = { l: 36, r: 10, t: 16, b: 38 };
  const pw = W - m.l - m.r, ph = H - m.t - m.b, B = r.barras, slot = pw / B.length;
  const x0 = B[0].centro - r.ancho / 2;
  const x = (v) => m.l + (v - x0) / r.ancho * slot;
  const curva = (v) => r.n * r.ancho * Math.exp(-(((v - r.media) / r.desv) ** 2) / 2) / (r.desv * Math.sqrt(2 * Math.PI));   // en días, como las barras
  const { paso, tope } = escalaNice(Math.max(1, ...B.map((b) => b.n), r.ajuste ? curva(r.media) : 0), 4, 1);
  const y = (v) => m.t + ph - (v / tope) * ph;

  let s = `<svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" aria-hidden="true">`;
  for (let v = 0; v <= tope + 1e-9; v += paso) {
    s += `<line class="${v === 0 ? 'g-base' : 'g-grid'}" x1="${m.l}" x2="${W - m.r}" y1="${y(v)}" y2="${y(v)}"/>`
      + `<text class="g-eje" x="${m.l - 6}" y="${y(v) + 4}" text-anchor="end">${esc(fmtNum(v))}</text>`;
  }
  s += `<rect class="g-hover" y="${m.t}" height="${ph}" width="${slot}" x="0" visibility="hidden"/>`;
  const cada = Math.ceil(30 / slot), ancho = Math.max(2, slot - 2);
  B.forEach((b, i) => {
    if (b.n) s += `<path class="g-bar" d="${rutaBarra(m.l + slot * i + (slot - ancho) / 2, y(b.n), ancho, y(0))}"/>`;
    if (i % cada === 0) s += `<text class="g-eje" x="${x(b.centro)}" y="${H - 22}" text-anchor="middle">${num(b.centro)}</text>`;
  });
  s += `<text class="g-eje" x="${m.l + pw / 2}" y="${H - 5}" text-anchor="middle">huevos por cada 10 gallinas</text>`
    + `<line class="r-media" x1="${x(r.media)}" x2="${x(r.media)}" y1="${m.t}" y2="${y(0)}"/>`;
  if (r.ajuste) s += `<path class="r-curva" d="M${Array.from({ length: 81 }, (_, i) => { const v = x0 + i / 80 * B.length * r.ancho; return `${x(v).toFixed(1)},${y(curva(v)).toFixed(1)}`; }).join('L')}"/>`;
  cont.innerHTML = `${s}</svg><div class="g-tip" hidden></div>`;

  const svg = $('svg', cont), tip = $('.g-tip', cont), hov = $('.g-hover', svg);
  const ocultar = () => { tip.hidden = true; hov.setAttribute('visibility', 'hidden'); };
  const mover = (ev) => {
    const i = Math.floor((ev.clientX - svg.getBoundingClientRect().left - m.l) / slot), b = B[i];
    if (!b) return ocultar();
    hov.setAttribute('x', m.l + slot * i);
    hov.setAttribute('visibility', 'visible');
    const [a, z] = b.huevos;
    tip.innerHTML = `<b>${num(b.centro)} por cada 10 gallinas</b><br>${a === z ? `${fmtNum(a)} ${a === 1 ? 'huevo' : 'huevos'}` : `De ${fmtNum(a)} a ${fmtNum(z)} huevos`} con ${gallinas === 1 ? 'la gallina' : `las ${fmtNum(gallinas)} gallinas`} de ahora<br>${diasTxt(Math.round(b.n))} (${pct(b.n / r.n)})`
      + (r.ajuste ? `<br>Con la curva normal: ${num(curva(b.centro))}` : '');
    tip.hidden = false;
    tip.style.left = `${Math.min(W - tip.offsetWidth, Math.max(0, x(b.centro) - tip.offsetWidth / 2))}px`;
    tip.style.top = `${m.t}px`;
  };
  svg.addEventListener('pointermove', mover);
  svg.addEventListener('pointerdown', mover);
  svg.addEventListener('pointerleave', ocultar);
}
