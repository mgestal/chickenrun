// Puestas → Puestas, temperatura y luz: violines de la puesta según la lluvia o la temperatura del día (F11-S16 a S18).
import { agruparPorTiempo, densidad, FORMA_MIN_DIAS, GRUPOS_TIEMPO, mediana } from '../nucleo/estadistica.js';
import { estado } from '../nucleo/estado.js';
import { escalaNice, registrarGrafica } from '../nucleo/graficas.js';
import { $, $$, esc, fmtDias, fmtFecha, fmtNum, huevosTxt } from '../nucleo/util.js';

const num = (v, d = 1) => v.toLocaleString('es-ES', { maximumFractionDigits: d });
const AVISOS = {
  lluvia: '',
  temperatura: '⚠️ Los días fríos son también los de menos luz, y la luz influye mucho en la puesta: una diferencia entre grupos puede venir de la época del año y no de la temperatura.',
};
/** Opciones elegidas: el factor y si se mira la puesta del mismo día (0) o la del siguiente (1). */
const elegido = () => estado.violin;

/** dias: los de diasDeReparto(); gallinas: las de ahora, para decir las medianas en huevos. '' sin días. */
export function htmlViolines(dias, gallinas) {
  if (!dias.length) return '';
  const cfg = { dibujar: dibujarViolines, dias, gallinas };
  const { factor, retraso } = elegido();
  return `<div class="violines" data-violines>
      <h3 class="clima-estres-t">🎻 La puesta según el tiempo</h3>
      <p class="pequeno">Huevos por cada 10 gallinas. Cada punto es un día; donde el violín es más ancho hay más días. La raya es la mediana. Del ${fmtFecha(dias[0].fecha)} al ${fmtFecha(dias.at(-1).fecha)}, sin cambiar con las fechas elegidas arriba.</p>
      <div class="violin-mandos">
        <select data-violin-factor aria-label="Comparar según">${Object.entries(GRUPOS_TIEMPO).map(([k, g]) => `<option value="${k}" ${k === factor ? 'selected' : ''}>${esc(g.nombre)}</option>`).join('')}</select>
        <div class="chips">${['El mismo día', 'Al día siguiente'].map((t, i) => `<button type="button" class="chip ${i === retraso ? 'activo' : ''}" data-violin-retraso="${i}" aria-pressed="${i === retraso}">${t}</button>`).join('')}</div>
      </div>
      <div class="grafico" data-grafico="${registrarGrafica(cfg)}" role="img" aria-label="Huevos por cada 10 gallinas según el tiempo"></div>
      <div data-violin-pie></div>
    </div>`;
}

/** Desplegable y botones: redibujan en el sitio. Después de insertar el HTML. */
export function activarViolines(raiz, dibujar) {
  const sec = $('[data-violines]', raiz);
  if (!sec) return;
  $('[data-violin-factor]', sec).addEventListener('change', (e) => { estado.violin.factor = e.target.value; dibujar(sec); });
  $$('[data-violin-retraso]', sec).forEach((b) => b.addEventListener('click', () => {
    estado.violin.retraso = Number(b.dataset.violinRetraso);
    $$('[data-violin-retraso]', sec).forEach((x) => { x.classList.toggle('activo', x === b); x.setAttribute('aria-pressed', x === b); });
    dibujar(sec);
  }));
}

function htmlPie(grupos, { factor, retraso }, total) {
  const { grupos: nombres } = GRUPOS_TIEMPO[factor];
  const pocos = grupos.map((g, i) => (g.length && g.length < FORMA_MIN_DIAS ? nombres[i][0] : null)).filter(Boolean);
  const sin = total - grupos.reduce((a, g) => a + g.length, 0);
  return [
    AVISOS[factor] ? `<p class="pequeno cr-aviso">${AVISOS[factor]}</p>` : '',
    `<p class="pequeno suave">${[
      retraso ? 'Cada día se agrupa por el tiempo que hizo el día anterior, por si el efecto llega con retraso.' : '',
      pocos.length ? `Con menos de ${FORMA_MIN_DIAS} días (${esc(pocos.join(', '))}) solo salen los puntos, sin violín ni conclusiones.` : '',
      sin ? `Fuera por no conocerse el tiempo: ${fmtDias(sin)}.` : '',
      'No cuentan hoy, los días sin recogida ni los siguientes.',
    ].filter(Boolean).join(' ')}</p>`,
  ].join('');
}

function dibujarViolines(cont, { dias, gallinas }) {
  const op = elegido();
  const grupos = agruparPorTiempo(dias, estado.tiempo, op.factor, op.retraso);
  const nombres = GRUPOS_TIEMPO[op.factor].grupos;
  const W = Math.max(240, cont.clientWidth || 320), H = 290;
  const m = { l: 30, r: 6, t: 12, b: 54 };
  const slot = (W - m.l - m.r) / 3, ph = H - m.t - m.b, medio = Math.min(70, slot * 0.46);
  const { paso, tope } = escalaNice(Math.max(1, ...dias.map((d) => d.v)) + 0.5, 6, 1);
  const y = (v) => m.t + ph - v / tope * ph;
  const xc = (i) => m.l + slot * (i + 0.5);

  const N = 90, formas = grupos.map((g) => {
    if (g.length < FORMA_MIN_DIAS) return null;
    // De medio huevo por debajo del peor día a medio por encima del mejor: no enseña puestas que no ha habido.
    const v = g.map((d) => d.v), huevo = 5 / mediana(g.map((d) => d.gallinas)), f = densidad(g);
    const a = Math.max(0, Math.min(...v) - huevo), z = Math.min(tope, Math.max(...v) + huevo);
    return { f, pts: Array.from({ length: N + 1 }, (_, i) => { const x = a + (z - a) * i / N; return [x, f(x)]; }) };
  });
  const pico = Math.max(1e-9, ...formas.flatMap((f) => (f ? f.pts.map((p) => p[1]) : [])));
  const ancho = (d) => d / pico * medio;   // la misma escala en los tres: todos tienen la misma superficie

  let s = `<svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" aria-hidden="true">`;
  for (let v = 0; v <= tope + 1e-9; v += paso) {
    s += `<line class="${v === 0 ? 'g-base' : 'g-grid'}" x1="${m.l}" x2="${W - m.r}" y1="${y(v)}" y2="${y(v)}"/>`
      + `<text class="g-eje" x="${m.l - 6}" y="${y(v) + 4}" text-anchor="end">${esc(fmtNum(v))}</text>`;
  }
  s += `<rect class="g-hover" y="${m.t}" height="${ph}" width="${slot}" x="0" visibility="hidden"/>`;
  grupos.forEach((g, i) => {
    const x = xc(i), F = formas[i];
    s += `<text class="v-nombre" x="${x}" y="${H - 36}" text-anchor="middle">${esc(nombres[i][0])}</text>`
      + `<text class="g-eje" x="${x}" y="${H - 21}" text-anchor="middle">${esc(nombres[i][1])}</text>`
      + `<text class="g-eje" x="${x}" y="${H - 6}" text-anchor="middle">${g.length ? fmtDias(g.length) : 'sin días'}</text>`;
    if (F) {
      const lado = (sg) => F.pts.map(([v, d]) => `${(x + sg * ancho(d)).toFixed(1)},${y(v).toFixed(1)}`);
      s += `<path class="v-forma v-${op.factor}-${i}" d="M${[...lado(-1), ...lado(1).reverse()].join('L')}Z"/>`;
    }
    // Puntos del mismo valor, uno al lado del otro y centrados, sin salirse del violín; si no caben, hasta en tres filas.
    const filas = new Map();
    for (const d of g) { const k = d.v.toFixed(2); filas.set(k, [...(filas.get(k) ?? []), d]); }
    for (const f of filas.values()) {
      const sitio = F ? Math.max(0, ancho(F.f(f[0].v)) - 3) * 2 : medio * 1.6;
      const nf = Math.min(3, Math.ceil(f.length / (Math.floor(sitio / 4.6) + 1))), por = Math.ceil(f.length / nf);
      f.forEach((d, k) => {
        const r = Math.floor(k / por), enFila = Math.min(por, f.length - r * por), sep = enFila > 1 ? Math.min(7, sitio / (enFila - 1)) : 0;
        s += `<circle class="v-punto" cx="${(x + (k % por - (enFila - 1) / 2) * sep).toFixed(1)}" cy="${(y(d.v) + (r - (nf - 1) / 2) * 4.6).toFixed(1)}" r="2"/>`;
      });
    }
    if (F) {
      const md = mediana(g.map((d) => d.v)), w = Math.max(10, ancho(F.f(md)));
      s += `<line class="v-mediana" x1="${x - w}" x2="${x + w}" y1="${y(md)}" y2="${y(md)}"/>`;
    }
  });
  cont.innerHTML = `${s}</svg><div class="g-tip" hidden></div>`;
  const pie = cont.parentElement.querySelector('[data-violin-pie]');
  if (pie) pie.innerHTML = htmlPie(grupos, op, dias.length);

  const svg = $('svg', cont), tip = $('.g-tip', cont), hov = $('.g-hover', svg);
  const ocultar = () => { tip.hidden = true; hov.setAttribute('visibility', 'hidden'); };
  const mover = (ev) => {
    const i = Math.floor((ev.clientX - svg.getBoundingClientRect().left - m.l) / slot), g = grupos[i];
    if (!g?.length) return ocultar();
    hov.setAttribute('x', m.l + slot * i);
    hov.setAttribute('visibility', 'visible');
    const v = g.map((d) => d.v), md = mediana(v), hs = g.map((d) => d.huevos);
    tip.innerHTML = `<b>${esc(nombres[i][0])}</b> · ${fmtDias(g.length)}<br>Mediana: ${num(md)} por cada 10 gallinas`
      + (gallinas ? `<br>Con las ${fmtNum(gallinas)} de ahora: ${num(md * gallinas / 10)} al día` : '')
      + `<br>De ${fmtNum(Math.min(...hs))} a ${huevosTxt(Math.max(...hs))} al día`;
    tip.hidden = false;
    tip.style.left = `${Math.min(W - tip.offsetWidth, Math.max(0, xc(i) - tip.offsetWidth / 2))}px`;
    tip.style.top = `${m.t}px`;
  };
  svg.addEventListener('pointermove', mover);
  svg.addEventListener('pointerdown', mover);
  svg.addEventListener('pointerleave', ocultar);
}
