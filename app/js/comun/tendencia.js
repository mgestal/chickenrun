// Puestas → Tendencia de la puesta: escalera sobre el calendario (tendencia_puesta() de gallinas_lib.php). F08-S19 a S23.
import { registrarGrafica, rutaConHuecos } from '../nucleo/graficas.js';
import { $, deIso, diaMes, diasEntre, esc, fmtFecha, fmtFechaCorta, fmtNum } from '../nucleo/util.js';

const num = (v) => v.toLocaleString('es-ES', { maximumFractionDigits: 1 });
const ESTADOS = { sube: ['📈 Subiendo desde el', 'alto'], baja: ['📉 Bajando desde el', 'bajo'], estable: ['➡️ Estable: sin cambios desde el', ''] };
const umbralTxt = (u) => (u === 1 ? 'un huevo' : `${num(u)} huevos`);

/** Tarjeta entera. t: null si no hay días terminados con puestas (entonces no sale). Los valores llegan por gallina. */
export function htmlTendencia(t) {
  if (!t) return '';
  const cab = '<h2>🪜 Tendencia de la puesta</h2>';
  if (!t.estado) {
    return `<section class="tarjeta bloque tendencia">${cab}<p class="control-estado">⏳ La tendencia sale a partir de ${t.ventana} días seguidos con gallinas.</p></section>`;
  }
  const g = t.gallinas, h = (v) => num(v * g), [texto, clase] = ESTADOS[t.estado.sentido];
  const con = g === 1 ? 'la gallina que tenéis' : `las ${fmtNum(g)} gallinas que tenéis`;
  const ultimo = t.dias.findLast((d) => d.nivel !== null), cambios = t.escalones.slice(-4).reverse();
  return `
    <section class="tarjeta bloque tendencia">
      ${cab}
      <p class="g-sub">Solo sube o baja un escalón cuando la media de ${t.ventana} días cambia de verdad; lo demás es ruido. En huevos al día con ${con} ahora. ${fmtFecha(t.desde)} – ${fmtFecha(t.hasta)}, sin contar hoy.</p>
      <p class="control-estado ${clase}"><b>${texto} ${diaMes(t.estado.desde)}.</b> Escalón actual: ${h(ultimo.nivel)} huevos al día.</p>
      <div class="grafico" data-grafico="${registrarGrafica({ dibujar: dibujarTendencia, t })}" role="img" aria-label="${esc(`Tendencia de la puesta: ${t.escalones.length} escalones`)}"></div>
      <div class="g-leyenda control-ley"><span><i class="t-nivel"></i>tendencia</span><span><i class="t-sube"></i>sube</span><span><i class="t-baja"></i>baja</span><span><i class="t-media"></i>media de ${t.ventana} días</span></div>
      ${cambios.length ? `<h3 class="clima-estres-t">Últimos escalones</h3><ul class="pequeno tendencia-lista">${cambios.map((e) => `<li><b class="${e.sentido}">${e.sentido === 'sube' ? '▲' : '▼'} ${fmtFecha(e.fecha)}</b>: de ${h(e.de)} a ${h(e.a)} huevos al día</li>`).join('')}</ul>`
        : '<p class="pequeno">Todavía no hay ningún escalón: la puesta no ha cambiado de tendencia.</p>'}
      <p class="pequeno suave">Cada escalón es de ${umbralTxt(t.umbral)} al día con las gallinas que había; para cambiar de sentido hacen falta dos. Se mide por gallina: comprar o perder gallinas no cuenta como tendencia. El escalón sale una o dos semanas después de que empiece el cambio. Alguno puede salir por casualidad, más o menos uno al año.</p>
    </section>`;
}

function dibujarTendencia(cont, { t }) {
  const D = t.dias, n = D.length, g = t.gallinas;
  const W = Math.max(240, cont.clientWidth || 320), H = 230, m = { l: 30, r: 10, t: 20, b: 36 };
  const pw = W - m.l - m.r, ph = H - m.t - m.b, slot = pw / n;
  const vals = D.flatMap((d) => [d.media, d.nivel]).filter((v) => v !== null).map((v) => v * g);
  const lo = Math.max(0, Math.floor(Math.min(...vals) - 0.5)), alto = Math.ceil(Math.max(...vals) + 0.5);
  const paso = Math.max(1, Math.ceil((alto - lo) / 7)), hi = lo + Math.ceil((alto - lo) / paso) * paso;
  const y = (v) => m.t + ph - (v - lo) / (hi - lo) * ph;
  const xc = (i) => m.l + slot * (i + 0.5);

  let s = `<svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" aria-hidden="true">`;
  for (let v = lo; v <= hi; v += paso) {
    s += `<line class="${v === lo ? 'g-base' : 'g-grid'}" x1="${m.l}" x2="${W - m.r}" y1="${y(v)}" y2="${y(v)}"/><text class="g-eje" x="${m.l - 6}" y="${y(v) + 4}" text-anchor="end">${fmtNum(v)}</text>`;
  }
  let libre = -Infinity;   // los meses, donde caben
  D.forEach((d, i) => {
    if (d.fecha.slice(8) !== '01' && i) return;
    const x = i ? m.l + slot * i : m.l;
    if (i) s += `<line class="g-base" x1="${x}" x2="${x}" y1="${y(lo)}" y2="${y(lo) + 4}"/>`;
    if (x < libre || x > W - 30) return;
    if (!i && n - i > 31 && Number(d.fecha.slice(8)) > 15) return;   // queda poco mes: el sitio, para el siguiente
    s += `<text class="g-eje" x="${x}" y="${H - 18}">${esc(deIso(d.fecha).toLocaleDateString('es-ES', { month: 'short' }).replace('.', ''))}</text>`;
    libre = x + 34;
  });
  s += `<text class="g-eje" x="${m.l}" y="${H - 3}">huevos al día con ${g === 1 ? 'la gallina' : `las ${fmtNum(g)} gallinas`} de ahora</text>`
    + `<rect class="g-hover" y="${m.t}" height="${ph}" width="${Math.max(2, slot)}" x="0" visibility="hidden"/>`
    + `<path class="t-media" d="${rutaConHuecos(D.map((d, i) => [xc(i), d.media === null ? null : y(d.media * g)]))}"/>`;
  // Escalera: un tramo plano por nivel y, en cada escalón, su subida o bajada en color.
  const iDe = (f) => diasEntre(t.desde, f), E = t.escalones;
  const ini = D.findIndex((d) => d.nivel !== null), fin = D.findLastIndex((d) => d.nivel !== null);
  let x0 = m.l + slot * ini;
  const plano = (x1, v) => { s += `<line class="t-nivel" x1="${x0.toFixed(1)}" x2="${x1.toFixed(1)}" y1="${y(v * g).toFixed(1)}" y2="${y(v * g).toFixed(1)}"/>`; };
  const rotulos = { sube: -Infinity, baja: -Infinity };
  for (const e of E) {
    const x = xc(iDe(e.fecha));
    plano(x, e.de);
    x0 = x;
  }
  plano(m.l + slot * (fin + 1), D[fin].nivel);
  for (const e of E) {
    const x = xc(iDe(e.fecha));
    s += `<line class="t-${e.sentido}" x1="${x.toFixed(1)}" x2="${x.toFixed(1)}" y1="${y(e.de * g).toFixed(1)}" y2="${y(e.a * g).toFixed(1)}"/>`;
    // La fecha, a la izquierda de donde llega el escalón: ahí no hay escalera. Junto al borde, encima o debajo.
    const cabe = x - m.l > 48, sube = e.sentido === 'sube', ty = y(e.a * g) + (cabe ? 4 : sube ? -7 : 15);
    if (x - rotulos[e.sentido] < 46) continue;   // el resto, en la lista y al tocar
    rotulos[e.sentido] = x;
    s += `<text class="t-fecha ${e.sentido}" x="${(cabe ? x - 6 : x).toFixed(1)}" y="${Math.min(y(lo) - 4, ty).toFixed(1)}" text-anchor="${cabe ? 'end' : 'start'}">${esc(diaMes(e.fecha))}</text>`;
  }
  cont.innerHTML = `${s}</svg><div class="g-tip" hidden></div>`;

  const svg = $('svg', cont), tip = $('.g-tip', cont), hov = $('.g-hover', svg);
  const ocultar = () => { tip.hidden = true; hov.setAttribute('visibility', 'hidden'); };
  const mover = (ev) => {
    const i = Math.floor((ev.clientX - svg.getBoundingClientRect().left - m.l) / slot), d = D[i];
    if (!d) return ocultar();
    const cerca = E.filter((e) => Math.abs(iDe(e.fecha) - i) * slot <= 6);   // con el dedo no se acierta en el día justo
    hov.setAttribute('x', m.l + slot * i);
    hov.setAttribute('visibility', 'visible');
    tip.innerHTML = `<b>${esc(fmtFechaCorta(d.fecha))}</b>${d.media === null ? '<br>Aún sin media' : `<br>Media de ${t.ventana} días: ${num(d.media * g)} huevos al día`}`
      + (d.nivel === null ? '' : `<br>Tendencia: ${num(d.nivel * g)}`)
      + cerca.map((e) => `<br>${e.sentido === 'sube' ? '▲' : '▼'} ${esc(diaMes(e.fecha))}: de ${num(e.de * g)} a ${num(e.a * g)}`).join('');
    tip.hidden = false;
    tip.style.left = `${Math.min(W - tip.offsetWidth, Math.max(0, xc(i) - tip.offsetWidth / 2))}px`;
    tip.style.top = `${d.nivel !== null && y(d.nivel * g) < m.t + ph / 2 ? m.t + ph - tip.offsetHeight : m.t}px`;   // no tapa la escalera
  };
  svg.addEventListener('pointermove', mover);
  svg.addEventListener('pointerdown', mover);
  svg.addEventListener('pointerleave', ocultar);
}
