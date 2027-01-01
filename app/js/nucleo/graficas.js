// Gráficas SVG propias, con tooltip al pasar o tocar, y agrupación por día, semana o mes.
import {
  $, $$, deIso, diasEntre, esc, fmtFecha, fmtFechaCorta, hoy, inicioMes, lunesDe, sumarDias, sumarMeses,
} from './util.js';

export const GRAF = new Map();
let grafSeq = 0;

export function escalaNice(max, n = 4, pasoMin = 1) {
  if (!(max > 0)) return { paso: pasoMin, tope: pasoMin * n };
  const bruto = max / n;
  const mag = 10 ** Math.floor(Math.log10(bruto));
  const f = bruto / mag;
  const paso = Math.max(pasoMin, (f <= 1 ? 1 : f <= 2 ? 2 : f <= 5 ? 5 : 10) * mag);
  return { paso, tope: Math.ceil(max / paso - 1e-9) * paso };
}

export function claveGrupo(f, gran) {
  if (gran === 'dia') return f;
  if (gran === 'semana') return lunesDe(f);
  return f.slice(0, 7) + '-01';
}

const siguienteGrupo = (k, gran) => (gran === 'dia' ? sumarDias(k, 1) : gran === 'semana' ? sumarDias(k, 7) : sumarMeses(k, 1));

export function etiquetasGrupo(k, gran, variosMeses, variosAnios) {
  const d = deIso(k);
  if (gran === 'dia') return { corto: variosMeses ? `${d.getDate()}/${d.getMonth() + 1}` : String(d.getDate()), largo: fmtFechaCorta(k) };
  if (gran === 'semana') return { corto: `${d.getDate()}/${d.getMonth() + 1}`, largo: `Semana del ${fmtFecha(k)}` };
  const mes = d.toLocaleDateString('es-ES', { month: 'short' }).replace('.', '');
  const largo = d.toLocaleDateString('es-ES', { month: 'long', year: 'numeric' });
  return { corto: variosAnios ? `${mes} ${String(d.getFullYear()).slice(2)}` : mes, largo: largo.charAt(0).toUpperCase() + largo.slice(1) };
}

/** Agrupa registros {fecha,...} en cubetas continuas entre desde y hasta. acumular(cubeta, registro). */
export function serieTemporal(desde, hasta, gran, registros, acumular) {
  const cubetas = new Map();
  for (let k = claveGrupo(desde, gran); k <= hasta; k = siguienteGrupo(k, gran)) cubetas.set(k, { valor: 0, n: 0 });
  for (const r of registros) {
    const c = cubetas.get(claveGrupo(r.fecha, gran));
    if (c) acumular(c, r);
  }
  const variosMeses = desde.slice(0, 7) !== hasta.slice(0, 7);
  const variosAnios = desde.slice(0, 4) !== hasta.slice(0, 4);
  return [...cubetas].map(([k, c]) => ({ clave: k, ...etiquetasGrupo(k, gran, variosMeses, variosAnios), ...c }));
}

/** Granularidad automática según la longitud del periodo. */
export const granularidad = (desde, hasta) => { const d = diasEntre(desde, hasta); return d <= 62 ? 'dia' : d <= 370 ? 'semana' : 'mes'; };

/** Guarda la configuración de una gráfica (se dibuja al insertarse y al cambiar el ancho) y devuelve su id. */
export function registrarGrafica(cfg) {
  const id = 'g' + (++grafSeq);
  GRAF.set(id, cfg);
  return id;
}

/**
 * Devuelve el HTML de una gráfica; se dibuja tras insertarse (necesita el ancho real).
 * cfg: { titulo, puntos:[{corto, largo, valor, extra?}], fmt(v), fmtEje(v), pasoMin, colEtq, colValor, tono? }
 * También: media (nombre de una línea con p.media, null = sin dato) e hitos: [{i (punto), pos (posición en puntos, con decimales),
 * clase, emoji, texto}], líneas verticales con su emoji arriba y su texto en el recuadro del punto. valor null = sin dato.
 * apilada: valor y valor2, uno encima del otro en columnas seguidas; la etiqueta del máximo y el recuadro llevan la suma.
 * tono: 'venta' (verde); por defecto, el naranja de las puestas.
 */
export function htmlGrafico(cfg) {
  const id = registrarGrafica(cfg);
  return `
    <div class="grafico${cfg.tono ? ' ' + cfg.tono : ''}" data-grafico="${id}" role="img" aria-label="${esc(cfg.titulo)}"></div>
    ${cfg.serie2 ? `<div class="g-leyenda${cfg.tono ? ' ' + cfg.tono : ''}"><span><i class="m1"></i>${esc(cfg.colValor)}</span><span><i class="m2"></i>${esc(cfg.serie2)}</span>${cfg.serie3 ? `<span><i class="m3"></i>${esc(cfg.serie3)}</span>` : ''}${cfg.serie4 ? `<span><i class="m4"></i>${esc(cfg.serie4)}</span>` : ''}</div>` : ''}`;
}

export function dibujarGraficos(raiz = document) {
  $$('[data-grafico]', raiz).forEach((c) => {
    const cfg = GRAF.get(c.dataset.grafico);
    if (cfg) (cfg.dibujar ?? dibujarGrafico)(c, cfg);   // cfg.dibujar: gráficas propias (dibujarClima)
  });
}

export function rutaBarra(x, yTop, w, yBase) {
  const r = Math.min(4, w / 2, yBase - yTop);
  return `M${x},${yBase}V${yTop + r}Q${x},${yTop} ${x + r},${yTop}H${x + w - r}Q${x + w},${yTop} ${x + w},${yTop + r}V${yBase}Z`;
}

/** Ruta de una línea que se corta donde no hay dato (y: null). */
export const rutaConHuecos = (pts) => pts.map(([x, y], i) => (y === null ? '' : `${i && pts[i - 1][1] !== null ? 'L' : 'M'}${x.toFixed(1)},${y.toFixed(1)}`)).join('');

const FILAS_HITOS = 3;   // filas de emojis sobre la gráfica; los que no caben se quedan sin emoji, pero con su línea

/** Una línea por hito (los repetidos del mismo tipo y sitio, una vez), con la fila de su emoji para que no se pisen (null: no cabe). */
export function colocarHitos(hitos, slot) {
  const ultimo = [];   // x del último emoji de cada fila
  const vistos = new Set();
  return hitos.filter((h) => { const k = `${h.pos}|${h.clase}`; return !vistos.has(k) && vistos.add(k); })
    .sort((a, b) => a.pos - b.pos).map((h) => {
      const x = h.pos * slot;
      let fila = 0;
      while (fila < FILAS_HITOS && x - (ultimo[fila] ?? -1e9) < 17) fila++;
      if (fila < FILAS_HITOS) ultimo[fila] = x;
      return { ...h, x, fila: fila < FILAS_HITOS ? fila : null };
    });
}

function dibujarGrafico(cont, cfg) {
  const W = Math.max(240, cont.clientWidth || 320);
  const m = { l: 46, r: 10, t: 20, b: 24 };
  const pw = W - m.l - m.r;
  const P = cfg.puntos, n = P.length;
  const slot = pw / Math.max(1, n);
  const hitos = colocarHitos(cfg.hitos ?? [], slot);
  const altoHitos = 16 * Math.max(0, ...hitos.map((h) => (h.fila ?? 0) + 1));   // sitio para los emojis, encima de la gráfica
  m.t += altoHitos;
  const H = (cfg.alto || 210) + altoHitos;
  const ph = H - m.t - m.b;
  const dos = !!cfg.serie2;                     // segunda serie (valor2): barra al lado, más clara
  const tres = dos && !!cfg.serie3;             // tercera serie (valor3), otra barra al lado
  const cuatro = dos && !!cfg.serie4;           // cuarta serie (valor4), solo en gráficas de líneas
  const k = tres ? 3 : dos ? 2 : 1;             // barras por punto
  const alto = (p) => (cfg.apilada ? p.valor + (p.valor2 ?? 0) : p.valor);
  const max = Math.max(0, ...P.map(alto));
  const maxEje = Math.max(max, ...(dos ? P.map((p) => p.valor2 ?? 0) : []), ...(tres ? P.map((p) => p.valor3 ?? 0) : []), ...(cuatro ? P.map((p) => p.valor4 ?? 0) : []));
  const { paso, tope } = escalaNice(maxEje, 4, cfg.pasoMin ?? 1);
  const y = (v) => m.t + ph - (tope ? (v / tope) * ph : 0);
  const barW = k > 1 ? Math.min(k === 3 ? 11 : 14, (slot - 1.5) / k) : Math.min(24, slot - 2);
  const linea = cfg.lineas || barW < (k > 1 ? 1.5 : 3);       // demasiados puntos para barras (o cfg.lineas) → línea con área
  const xc = (i) => m.l + slot * i + slot / 2;
  const base = y(0);

  let s = `<svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" aria-hidden="true">`;
  for (let v = 0; v <= tope + 1e-9; v += paso) {
    s += `<line class="${v === 0 ? 'g-base' : 'g-grid'}" x1="${m.l}" x2="${W - m.r}" y1="${y(v)}" y2="${y(v)}"/>`;
    s += `<text class="g-eje" x="${m.l - 6}" y="${y(v) + 4}" text-anchor="end">${esc(cfg.fmtEje(v))}</text>`;
  }
  const cada = Math.max(1, Math.ceil(n / Math.max(1, Math.floor(pw / 46))));
  if (cfg.ejeMarcas) {                          // solo los puntos con marca (p. ej., el día 1 de cada mes), sin solaparse
    let ultX = -1e9;
    P.forEach((p, i) => { if (p.marca && xc(i) - ultX >= 30) { ultX = xc(i); s += `<text class="g-eje" x="${xc(i)}" y="${H - 6}" text-anchor="middle">${esc(p.marca)}</text>`; } });
  } else {
    P.forEach((p, i) => { if (i % cada === 0) s += `<text class="g-eje" x="${xc(i)}" y="${H - 6}" text-anchor="middle">${esc(p.corto)}</text>`; });
  }
  s += `<rect class="g-hover" y="${m.t}" height="${ph}" width="${slot}" x="0" visibility="hidden"/>`;

  if (cfg.apilada) {
    const paso = (f) => P.map((p, i) => `${i ? 'V' : 'M' + m.l + ','}${y(f(p)).toFixed(1)}H${(m.l + slot * (i + 1)).toFixed(1)}`).join('');
    const suelo = `V${base}H${m.l}Z`;
    s += `<path class="g-bar2" d="${paso(alto)}${suelo}"/><path class="g-bar" d="${paso((p) => p.valor)}${suelo}"/>`;
  } else if (linea) {
    const pts = P.map((p, i) => `${xc(i).toFixed(1)},${y(p.valor).toFixed(1)}`);
    const trazo = rutaConHuecos(P.map((p, i) => [xc(i), p.valor === null ? null : y(p.valor)]));
    s += `<path class="g-area" d="M${xc(0)},${base}L${pts.join('L')}L${xc(n - 1)},${base}Z"/>`;
    s += `<path class="g-linea${cfg.media ? ' tenue' : ''}" d="${trazo}"/>`;
    if (dos) s += `<path class="g-linea2" d="M${P.map((p, i) => `${xc(i).toFixed(1)},${y(p.valor2 ?? 0).toFixed(1)}`).join('L')}"/>`;
    if (tres) s += `<path class="g-linea3" d="M${P.map((p, i) => `${xc(i).toFixed(1)},${y(p.valor3 ?? 0).toFixed(1)}`).join('L')}"/>`;
    if (cuatro) s += `<path class="g-linea4" d="M${P.map((p, i) => `${xc(i).toFixed(1)},${y(p.valor4 ?? 0).toFixed(1)}`).join('L')}"/>`;
    s += '<circle class="g-mk" r="4" visibility="hidden"/>';
  } else {
    P.forEach((p, i) => {
      const x0 = xc(i) - (k * barW + (k - 1)) / 2;            // barras de la misma fecha juntas, separadas 1 px
      const xs = (j) => x0 + j * (barW + 1);
      if (p.valor > 0) s += `<path class="g-bar" d="${rutaBarra(xs(0), y(p.valor), barW, base)}"/>`;
      if (dos && p.valor2 > 0) s += `<path class="g-bar2" d="${rutaBarra(xs(1), y(p.valor2), barW, base)}"/>`;
      if (tres && p.valor3 > 0) s += `<path class="g-bar3" d="${rutaBarra(xs(2), y(p.valor3), barW, base)}"/>`;
    });
  }
  if (cfg.media) s += `<path class="g-media" d="${rutaConHuecos(P.map((p, i) => [xc(i), p.media == null ? null : y(p.media)]))}"/>`;
  hitos.forEach((h, j) => {
    const x = m.l + h.x + (j && hitos[j - 1].pos === h.pos ? 2 : 0);   // dos tipos el mismo día: una línea al lado de la otra
    s += `<line class="g-hito ${h.clase}" x1="${x}" x2="${x}" y1="${altoHitos - 16 * (h.fila ?? 0) + 2}" y2="${base}"/>`;
    if (h.fila !== null) s += `<text class="g-hito-emoji" x="${x}" y="${altoHitos - 16 * h.fila - 3}" text-anchor="middle">${h.emoji}</text>`;
  });
  // Etiqueta selectiva: solo el máximo.
  const iMax = P.findIndex((p) => alto(p) === max);
  if (max > 0 && iMax >= 0) {
    const medio = cfg.fmt(max).length * 3.6;   // la mitad de su ancho, más o menos: que no se salga por la derecha
    const tx = Math.min(W - Math.max(m.r + 4, medio), Math.max(m.l + 4, xc(iMax)));
    s += `<text class="g-val" x="${tx}" y="${y(max) - 6}" text-anchor="middle">${esc(cfg.fmt(max))}</text>`;
  }
  s += '</svg><div class="g-tip" hidden></div>';
  cont.innerHTML = s;

  const svg = $('svg', cont), tip = $('.g-tip', cont), hov = $('.g-hover', svg), mk = $('.g-mk', svg);
  const ocultar = () => { tip.hidden = true; hov.setAttribute('visibility', 'hidden'); mk?.setAttribute('visibility', 'hidden'); };
  const mover = (ev) => {
    const r = svg.getBoundingClientRect();
    const i = Math.floor((ev.clientX - r.left - m.l) / slot);
    if (i < 0 || i >= n) return ocultar();
    const p = P[i];
    hov.setAttribute('x', m.l + slot * i);
    hov.setAttribute('visibility', 'visible');
    if (mk) { mk.setAttribute('cx', xc(i)); mk.setAttribute('cy', y(p.valor)); mk.setAttribute('visibility', 'visible'); }
    tip.innerHTML = dos
      ? `<b>${esc(p.largo)}</b><br>${esc(cfg.colValor)}: ${esc(cfg.fmt(p.valor))}<br>${esc(cfg.serie2)}: ${esc(cfg.fmt(p.valor2 ?? 0))}${cfg.apilada ? `<br>Total: <b>${esc(cfg.fmt(alto(p)))}</b>` : ''}${tres ? `<br>${esc(cfg.serie3)}: ${esc(cfg.fmt(p.valor3 ?? 0))}` : ''}${cuatro ? `<br>${esc(cfg.serie4)}: ${esc(cfg.fmt(p.valor4 ?? 0))}` : ''}${p.extra && cfg.extraEnVarias ? `<br>${p.extra}` : ''}`
      : `<b>${esc(p.largo)}</b><br>${esc(cfg.fmt(p.valor))}${[p.extra ?? []].flat().map((t) => `<br>${esc(t)}`).join('')}`;
    tip.innerHTML += (cfg.hitos ?? []).filter((x) => x.i === i).map((x) => `<br>${x.emoji} ${esc(x.texto)}`).join('');
    tip.hidden = false;
    const left = Math.min(W - tip.offsetWidth, Math.max(0, xc(i) - tip.offsetWidth / 2));
    tip.style.left = `${left}px`;
    tip.style.top = `${Math.max(0, y(alto(p)) - tip.offsetHeight - 10)}px`;
  };
  svg.addEventListener('pointermove', mover);
  svg.addEventListener('pointerdown', mover);
  svg.addEventListener('pointerleave', ocultar);
}

let tRedibujo;

window.addEventListener('resize', () => { clearTimeout(tRedibujo); tRedibujo = setTimeout(() => dibujarGraficos($('#vista')), 150); });

export const fmtDoc = (v) => `${(Math.round(v * 2) / 2).toLocaleString('es-ES')} doc.`;
export const fmtEurosEje = (c) => (c / 100).toLocaleString('es-ES', { maximumFractionDigits: c % 100 ? 2 : 0 }) + ' €';

/** Recorta un periodo muy largo ("Todo", "Este año") al tramo con datos y sin pasar de hoy. */
export function periodoEfectivo(f, fechas, { hastaHoy = true } = {}) {
  let desde = f.desde, hasta = f.hasta;
  const h = hoy();
  if (fechas.length) {
    const minD = fechas.reduce((a, b) => (a < b ? a : b));
    const maxD = fechas.reduce((a, b) => (a > b ? a : b));
    if (diasEntre(desde, hasta) > 62 && minD > desde) desde = inicioMes(minD);
    const limite = hastaHoy ? (maxD > h ? maxD : h) : maxD;
    if (hasta > limite) hasta = limite;
  } else if (hastaHoy && hasta > h) {
    hasta = h;
  }
  return [desde, hasta];
}
