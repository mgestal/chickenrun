// Puestas → 🌤️ Puestas, temperatura y luz: gráfica de puntos de un factor con los huevos por gallina, y su recta de regresión.
import { abrirVentana } from '../nucleo/componentes.js';
import { formulaRecta, rectaRegresion } from '../nucleo/estadistica.js';
import { escalaNice } from '../nucleo/graficas.js';
import { $, esc, fmtFecha, fmtNum, huevosTxt } from '../nucleo/util.js';

const num = (v, d = 2) => v.toLocaleString('es-ES', { maximumFractionDigits: d }).replace('-', '−');
const num2 = (v) => v.toLocaleString('es-ES', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).replace('-', '−');

/**
 * factor: {nombre, eje, texto (con artículo, para la explicación), unidad (« en mm», si hace falta), fmt(v), fmtEje(v), pasos (separaciones posibles entre las marcas del eje), salto (cuánto cambia el factor en la frase de la recta), saltoTxt};
 * puntos: [{fecha, x, tasa, huevos, gallinas}], los mismos días que la correlación c; claro: si c es concluyente.
 */
export function abrirDispersion({ factor, puntos, c, claro, tramo }) {
  const recta = rectaRegresion(puntos.map((p) => p.x), puntos.map((p) => p.tasa));
  const cambio = recta.pendiente * factor.salto;
  const cifra = Math.abs(cambio) < 0.005 ? 'casi no cambian' : `<b>${num(Math.abs(cambio))} huevos por gallina ${cambio > 0 ? 'más' : 'menos'}</b> al día`;
  const explica = Math.round(c.r * c.r * 100);   // R² en %
  const dlg = abrirVentana({
    titulo: `${factor.nombre} y puesta`,
    sub: `${esc(tramo)} · ${fmtNum(c.n)} días · cada punto es un día`,
    html: `
      <div class="grafico" role="img" aria-label="${esc(`Huevos por gallina según ${factor.eje}: ${puntos.length} días. R = ${num2(c.r)}. Recta: ${formulaRecta(recta)}`)}"></div>
      <div class="g-leyenda disp-ley"><span><i class="d-punto"></i>un día</span><span><i class="d-recta${claro ? '' : ' dudosa'}"></i>recta de regresión</span></div>
      <p class="pequeno suave">En la fórmula de la recta, Y son los huevos por gallina y x, ${esc(factor.texto)}${esc(factor.unidad ?? '')}.</p>
      <p>Por cada ${esc(factor.saltoTxt)}: ${cifra}.</p>
      <p class="pequeno"><b>R de Pearson = ${num2(c.r)}</b> (intervalo del 95 %: de ${num2(c.desde)} a ${num2(c.hasta)}). Mide la relación lineal, de −1 a +1; 0 es ninguna.</p>
      <p class="pequeno"><b>Varianza explicada (R² = ${num2(explica / 100)}).</b> Un valor de R = ${num2(c.r)} significa que el ${explica} % de la variabilidad de los huevos por gallina puede explicarse por su relación lineal con ${esc(factor.texto)}, mientras que el ${100 - explica} % restante se debe a otros factores o al azar.</p>
      <p class="pequeno suave">${claro ? '' : 'No es concluyente: la recta puede ser casualidad. '}Que dos cosas vayan juntas no quiere decir que una cause la otra.</p>`,
  });
  dlg.classList.add('dispersion');
  const cont = $('.grafico', dlg);
  const pintar = () => dibujar(cont, { factor, puntos, recta, claro });
  pintar();
  let ancho = cont.clientWidth;
  const ro = new ResizeObserver(() => { if (cont.clientWidth && cont.clientWidth !== ancho) { ancho = cont.clientWidth; pintar(); } });   // al girar el móvil
  ro.observe(cont);
  dlg.addEventListener('close', () => ro.disconnect());
}

function dibujar(cont, { factor, puntos, recta, claro }) {
  const W = Math.max(240, cont.clientWidth || 320), H = 290;
  const m = { l: 36, r: 16, t: 22, b: 40 };
  const pw = W - m.l - m.r, ph = H - m.t - m.b;
  const xs = puntos.map((p) => p.x), xMin = Math.min(...xs), xMax = Math.max(...xs);
  const { paso: pY, tope } = escalaNice(Math.max(0.1, ...puntos.map((p) => p.tasa)), 5, 0.05);
  const margen = (xMax - xMin) * 0.04, x0 = xMin - margen, x1 = xMax + margen;   // el eje se ajusta a los datos, sin redondear
  const pX = factor.pasos.find((p) => (x1 - x0) / p <= pw / 46) ?? factor.pasos.at(-1);
  const x = (v) => m.l + ((v - x0) / (x1 - x0)) * pw;
  const y = (v) => m.t + ph - (v / tope) * ph;

  let s = `<svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" aria-hidden="true"><defs><clipPath id="disp-marco"><rect x="${m.l}" y="${m.t}" width="${pw}" height="${ph}"/></clipPath></defs>`
    + '<text class="g-eje" x="2" y="11">Huevos por gallina</text>'
    + `<text class="g-eje d-formula" x="${W - m.r}" y="11" text-anchor="end">${esc(formulaRecta(recta))}</text>`
    + `<text class="g-eje" x="${m.l + pw / 2}" y="${H - 4}" text-anchor="middle">${esc(factor.eje)}</text>`;
  for (let v = 0; v <= tope + 1e-9; v += pY) {
    s += `<line class="${v === 0 ? 'g-base' : 'g-grid'}" x1="${m.l}" x2="${W - m.r}" y1="${y(v)}" y2="${y(v)}"/>`
      + `<text class="g-eje" x="${m.l - 5}" y="${y(v) + 4}" text-anchor="end">${esc(num(v))}</text>`;
  }
  for (let i = Math.ceil(x0 / pX); i * pX <= x1; i++) {
    const v = i * pX + 0;   // + 0: que −0 no salga como «-0»
    s += `<line class="g-grid" x1="${x(v)}" x2="${x(v)}" y1="${m.t}" y2="${y(0)}"/>`
      + `<text class="g-eje" x="${x(v)}" y="${H - m.b + 15}" text-anchor="middle">${esc(factor.fmtEje(v).replace('-', '−'))}</text>`;
  }
  s += puntos.map((p) => `<circle class="d-punto" cx="${x(p.x).toFixed(1)}" cy="${y(p.tasa).toFixed(1)}" r="4"/>`).join('');
  const enRecta = (v) => y(recta.corte + recta.pendiente * v);   // solo entre el primer y el último valor: fuera no hay datos
  s += `<line class="d-recta${claro ? '' : ' dudosa'}" clip-path="url(#disp-marco)" x1="${x(xMin)}" x2="${x(xMax)}" y1="${enRecta(xMin)}" y2="${enRecta(xMax)}"/>`
    + '<circle class="d-sel" r="6" visibility="hidden"/>';
  cont.innerHTML = `${s}</svg><div class="g-tip" hidden></div>`;

  const svg = $('svg', cont), tip = $('.g-tip', cont), sel = $('.d-sel', svg);
  const ocultar = () => { tip.hidden = true; sel.setAttribute('visibility', 'hidden'); };
  const mover = (ev) => {
    const r = svg.getBoundingClientRect(), px = ev.clientX - r.left, py = ev.clientY - r.top;
    let p = null, mejor = 30;   // el punto más cercano, a menos de 30 px
    for (const q of puntos) { const d = Math.hypot(x(q.x) - px, y(q.tasa) - py); if (d < mejor) { mejor = d; p = q; } }
    if (!p) return ocultar();
    const cx = x(p.x), cy = y(p.tasa);
    sel.setAttribute('cx', cx);
    sel.setAttribute('cy', cy);
    sel.setAttribute('visibility', 'visible');
    tip.innerHTML = `<b>${esc(fmtFecha(p.fecha))}</b><br>${esc(factor.nombre)}: ${esc(factor.fmt(p.x))}<br>🥚 ${esc(num(p.tasa))} por gallina<br><span class="suave">${esc(huevosTxt(p.huevos))} · ${fmtNum(p.gallinas)} ${p.gallinas === 1 ? 'gallina' : 'gallinas'}</span>`;
    tip.hidden = false;
    tip.style.left = `${Math.min(W - tip.offsetWidth, Math.max(0, cx - tip.offsetWidth / 2))}px`;
    tip.style.top = `${cy - tip.offsetHeight - 12 >= 0 ? cy - tip.offsetHeight - 12 : cy + 14}px`;
  };
  svg.addEventListener('pointermove', mover);
  svg.addEventListener('pointerdown', mover);
  svg.addEventListener('pointerleave', ocultar);
}
