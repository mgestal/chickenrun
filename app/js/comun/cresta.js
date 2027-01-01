// Puestas → Reparto de la puesta → Por meses: una curva por mes con datos, con el color de su temperatura o de sus horas de luz (F08-S16 a S18).
import { densidad, diasDeReparto, FORMA_MIN_DIAS, mediana, porMeses } from '../nucleo/estadistica.js';
import { estado } from '../nucleo/estado.js';
import { dibujarGraficos, escalaNice, registrarGrafica } from '../nucleo/graficas.js';
import { $, $$, deIso, esc, fmtDias, fmtNum, hoy, nombreMes, sumarDias } from '../nucleo/util.js';
import { fmtLuz, fmtTemp } from './tiempo.js';

const num = (v, d = 1) => v.toLocaleString('es-ES', { maximumFractionDigits: d });
const mayus = (t) => t.charAt(0).toUpperCase() + t.slice(1);
/** Color de cada mes. escala: [valor, [r, g, b]], fija para que un mes no cambie de color al llegar otros. */
const COLORES = {
  temp: { nombre: '🌡️ Temperatura', de: (t) => t.media ?? (t.max == null || t.min == null ? null : (t.max + t.min) / 2), fmt: fmtTemp, det: 'Temperatura media',
    escala: [[2, [46, 109, 164]], [14, [245, 215, 140]], [26, [192, 57, 43]]], extremos: ['2° o menos', '26° o más'] },
  luz: { nombre: '☀️ Horas de luz', de: (t) => (t.luz == null ? null : t.luz / 3600), fmt: (v) => fmtLuz(v * 3600), corto: (v) => `${num(v)} h`, det: 'Horas de luz',
    escala: [[9, [74, 58, 122]], [12, [176, 124, 158]], [15, [250, 205, 90]]], extremos: ['9 h o menos', '15 h o más'] },
};
const rgb = (c) => `rgb(${c.map(Math.round).join(',')})`;
function color(escala, v) {
  if (v === null) return '#CFC6BA';
  if (v <= escala[0][0]) return rgb(escala[0][1]);
  const i = escala.findIndex(([x]) => v <= x);
  if (i < 0) return rgb(escala.at(-1)[1]);
  const [[a, ca], [b, cb]] = [escala[i - 1], escala[i]], p = (v - a) / (b - a);
  return rgb(ca.map((x, k) => x + (cb[k] - x) * p));
}

/** Botones y huecos de la tarjeta del reparto: conjunto es el HTML de siempre; los meses se rellenan con rellenarCresta(). */
export const htmlVistasReparto = (conjunto) => `
  <div class="chips">${[['conjunto', 'Todo junto'], ['meses', '⛰️ Por meses']].map(([k, t]) => `<button type="button" class="chip ${k === estado.repartoVista ? 'activo' : ''}" data-reparto-vista="${k}" aria-pressed="${k === estado.repartoVista}">${t}</button>`).join('')}</div>
  <div data-reparto="conjunto" ${estado.repartoVista === 'conjunto' ? '' : 'hidden'}>${conjunto}</div>
  <div data-reparto="meses" ${estado.repartoVista === 'meses' ? '' : 'hidden'}><p class="pequeno suave">Cargando…</p></div>`;

/** sec: la tarjeta del reparto (null si no sale). clima: promesa de cargarClima(). */
export async function rellenarCresta(sec, clima) {
  if (!sec) return;
  const marcar = (botones, b) => botones.forEach((x) => { x.classList.toggle('activo', x === b); x.setAttribute('aria-pressed', x === b); });
  const vistas = $$('[data-reparto-vista]', sec), hueco = $('[data-reparto="meses"]', sec);
  vistas.forEach((b) => b.addEventListener('click', () => {
    estado.repartoVista = b.dataset.repartoVista;
    marcar(vistas, b);
    $$('[data-reparto]', sec).forEach((d) => { d.hidden = d.dataset.reparto !== estado.repartoVista; });
    dibujarGraficos(sec);   // oculta no tenía ancho
  }));
  let cl;
  try { cl = await clima; } catch (e) {
    if (e.status !== 401) hueco.innerHTML = `<p class="error">${esc(e.message)}</p>`;
    return;
  }
  const ayer = sumarDias(hoy(), -1);
  const hasta = cl.anual && cl.anual.hasta < ayer ? cl.anual.hasta : ayer;
  const meses = cl.anual ? porMeses(diasDeReparto(cl.dias, cl.anual.desde, hasta)) : [];
  if (!meses.length) { hueco.innerHTML = '<p class="vacio">Aún no hay días terminados con puestas.</p>'; return; }
  for (const m of meses) {
    // El tiempo del mes, de todos sus días con datos de puesta: también los que no cuentan en la curva.
    const t = Object.keys(cl.dias).filter((f) => f.startsWith(m.mes) && f >= cl.anual.desde && f <= hasta).map((f) => estado.tiempo.get(f)).filter(Boolean);
    for (const [k, c] of Object.entries(COLORES)) {
      const v = t.map(c.de).filter((x) => x !== null);
      m[k] = v.length ? v.reduce((a, b) => a + b, 0) / v.length : null;
    }
    m.forma = m.dias.length >= FORMA_MIN_DIAS ? densidad(m.dias) : null;
    m.mediana = mediana(m.dias.map((d) => d.v));
  }
  const hayTiempo = meses.some((m) => m.temp !== null);
  const pocos = meses.some((m) => !m.forma);
  const cfg = { dibujar: dibujarCresta, meses, gallinas: cl.dias[hasta]?.[1] ?? 0 };
  hueco.innerHTML = `
    <p class="g-sub">Una curva por cada mes con datos, en huevos por cada 10 gallinas: cuanto más a la derecha, más días de puesta alta. La raya es la mediana del mes.${meses.length < 12 ? ' Los meses se irán sumando, hasta 12.' : ''} No cambia con las fechas elegidas arriba.</p>
    ${hayTiempo ? `<div class="chips">${Object.entries(COLORES).map(([k, c]) => `<button type="button" class="chip ${k === estado.crestaColor ? 'activo' : ''}" data-cresta-color="${k}" aria-pressed="${k === estado.crestaColor}">${c.nombre}</button>`).join('')}</div>` : ''}
    <div class="grafico cresta" data-grafico="${registrarGrafica(cfg)}" role="img" aria-label="${esc(`Reparto de la puesta por meses. ${meses.map((m) => `${nombreMes(m.mes)}: mediana ${num(m.mediana)}`).join('; ')}`)}"></div>
    ${hayTiempo ? '<div class="cresta-ley pequeno suave" data-cresta-ley></div>' : '<p class="pequeno suave">Sin los datos del tiempo, las curvas salen sin color.</p>'}
    <p class="pequeno suave">${pocos ? `Con menos de ${FORMA_MIN_DIAS} días, un mes enseña solo sus días, como puntos. ` : ''}Las curvas están suavizadas: fíjate en hacia dónde se mueven, no en cada bulto.${hayTiempo ? ' Los meses fríos son también los de menos luz: el color no dice cuál de las dos cosas cambia la puesta.' : ''}</p>`;
  const botones = $$('[data-cresta-color]', hueco);
  botones.forEach((b) => b.addEventListener('click', () => { estado.crestaColor = b.dataset.crestaColor; marcar(botones, b); dibujarGraficos(hueco); }));
  dibujarGraficos(hueco);
}

function dibujarCresta(cont, { meses, gallinas }) {
  const C = COLORES[estado.crestaColor], clave = estado.crestaColor;
  const W = Math.max(240, cont.clientWidth || 320), n = meses.length;
  const fila = 38, alto = 62, m = { l: 48, r: 46, t: alto - fila + 12, b: 38 };   // cada curva puede subir sobre la fila de arriba
  const H = m.t + fila * n + m.b, pw = W - m.l - m.r;
  const todos = meses.flatMap((x) => x.dias);
  const { paso, tope } = escalaNice(Math.max(1, ...todos.map((d) => d.v)) + 0.5, 6, 1);
  const x = (v) => m.l + v / tope * pw;
  const base = (i) => m.t + fila * (i + 1);
  const N = 120;
  const curvas = meses.map((q) => (q.forma ? Array.from({ length: N + 1 }, (_, i) => { const v = tope * i / N; return [v, q.forma(v)]; }) : null));
  const pico = Math.max(1e-9, ...curvas.flatMap((c) => (c ? c.map((p) => p[1]) : [])));
  const sube = (d) => d / pico * alto;
  const variosAnios = meses[0].mes.slice(0, 4) !== meses[n - 1].mes.slice(0, 4);

  let s = `<svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" aria-hidden="true">`;
  for (let v = 0; v <= tope + 1e-9; v += paso) {
    s += `<line class="g-grid" x1="${x(v)}" x2="${x(v)}" y1="${m.t}" y2="${base(n - 1)}"/><text class="g-eje" x="${x(v)}" y="${H - 22}" text-anchor="middle">${esc(fmtNum(v))}</text>`;
  }
  s += `<text class="g-eje" x="${m.l + pw / 2}" y="${H - 5}" text-anchor="middle">huevos por cada 10 gallinas</text>`
    + `<rect class="g-hover" x="0" width="${W}" height="${fila}" y="0" visibility="hidden"/>`;
  meses.forEach((q, i) => {
    const y = base(i), c = curvas[i], f = deIso(`${q.mes}-01`);
    s += `<text class="v-nombre" x="0" y="${y - 3}">${esc(mayus(f.toLocaleDateString('es-ES', { month: 'short' }).replace('.', '')))}${variosAnios ? `<tspan class="g-eje"> ${q.mes.slice(2, 4)}</tspan>` : ''}</text>`
      + `<line class="g-base" x1="${m.l}" x2="${W - m.r}" y1="${y}" y2="${y}"/>`;
    if (c) {
      const pts = c.map(([v, d]) => `${x(v).toFixed(1)},${(y - sube(d)).toFixed(1)}`).join('L');
      s += `<path class="cresta-mes" style="fill:${color(C.escala, q[clave])}" d="M${x(0)},${y}L${pts}L${x(tope)},${y}Z"/>`
        + `<line class="v-mediana" x1="${x(q.mediana)}" x2="${x(q.mediana)}" y1="${y}" y2="${(y - sube(q.forma(q.mediana))).toFixed(1)}"/>`;
    } else {
      const veces = new Map();
      for (const d of q.dias) {
        const k = d.v.toFixed(2), j = veces.get(k) ?? 0;
        veces.set(k, j + 1);
        s += `<circle class="cresta-dia" style="fill:${color(C.escala, q[clave])}" cx="${x(d.v).toFixed(1)}" cy="${y - 5 - j * 4}" r="3.5"/>`;   // como mucho 7: caben en la fila
      }
    }
    if (q[clave] !== null) s += `<text class="g-eje" x="${W}" y="${y - 3}" text-anchor="end">${esc((C.corto ?? C.fmt)(q[clave]))}</text>`;
  });
  cont.innerHTML = `${s}</svg><div class="g-tip" hidden></div>`;
  const ley = cont.parentElement.querySelector('[data-cresta-ley]');
  if (ley) ley.innerHTML = `<span>${C.extremos[0]}</span><i style="background:linear-gradient(90deg, ${C.escala.map(([, c]) => rgb(c)).join(', ')})"></i><span>${C.extremos[1]}</span>`;

  const svg = $('svg', cont), tip = $('.g-tip', cont), hov = $('.g-hover', svg);
  const ocultar = () => { tip.hidden = true; hov.setAttribute('visibility', 'hidden'); };
  const mover = (ev) => {
    const i = Math.floor((ev.clientY - svg.getBoundingClientRect().top - m.t) / fila), q = meses[i];
    if (!q) return ocultar();
    hov.setAttribute('y', base(i) - fila);
    hov.setAttribute('visibility', 'visible');
    tip.innerHTML = `<b>${esc(mayus(nombreMes(q.mes)))}</b> · ${fmtDias(q.dias.length)}<br>Mediana: ${num(q.mediana)} por cada 10 gallinas`
      + (gallinas ? `<br>Con las ${fmtNum(gallinas)} de ahora: ${num(q.mediana * gallinas / 10)} al día` : '')
      + Object.entries(COLORES).map(([k, c]) => (q[k] === null ? '' : `<br>${c.det}: ${esc(c.fmt(q[k]))}`)).join('');
    tip.hidden = false;
    tip.style.left = `${Math.max(0, (W - tip.offsetWidth) / 2)}px`;
    // Debajo de la fila; si no cabe, encima: no tapa la curva que se mira.
    tip.style.top = `${base(i) + 6 + tip.offsetHeight <= H ? base(i) + 6 : Math.max(0, base(i) - alto - tip.offsetHeight)}px`;
  };
  svg.addEventListener('pointermove', mover);
  svg.addEventListener('pointerdown', mover);
  svg.addEventListener('pointerleave', ocultar);
}
