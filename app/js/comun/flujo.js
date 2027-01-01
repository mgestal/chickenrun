// Salidas → Destino de los huevos: diagrama de flujo (Sankey) de las entradas a los destinos, pasando por el origen.
import { registrarGrafica } from '../nucleo/graficas.js';
import { $, $$, esc, fmtNum, huevosTxt } from '../nucleo/util.js';

const ORIGENES = [['propios', 'Propios'], ['recibidos', 'Recibidos']];

/**
 * grupos: {propios, recibidos: {ini (en casa al empezar), entran, partes: {destino: huevos}}}; destinos: [[clave, nombre]].
 * Devuelve '' si no hay huevos. Solo salen los nodos y las ramas con huevos.
 */
export function htmlFlujo(grupos, destinos) {
  const nodos = new Map(), ramas = [];
  const nodo = (id, col, nombre) => nodos.get(id) ?? nodos.set(id, { id, col, nombre, entra: 0, sale: 0 }).get(id);
  const une = (a, b, n, clase) => { if (n > 0) { ramas.push({ a, b, n, clase }); a.sale += n; b.entra += n; } };
  const hay = ORIGENES.filter(([o]) => grupos[o].base > 0);
  if (!hay.length) return '';
  // El orden en que se crean es el de arriba abajo: «En casa al empezar» va entre los dos orígenes y así no se cruzan las ramas.
  const [P, R] = [grupos.propios, grupos.recibidos];
  if (P.entran > 0) une(nodo('puestos', 0, 'Puestos'), nodo('propios', 1, 'Propios'), P.entran, 'f-prop');
  for (const [o, nombre] of hay) if (grupos[o].ini > 0) une(nodo('ini', 0, 'En casa al empezar'), nodo(o, 1, nombre), grupos[o].ini, 'f-ini');
  if (R.entran > 0) une(nodo('entradas', 0, 'Recibidos'), nodo('recibidos', 1, 'Recibidos'), R.entran, 'f-rec');
  for (const [k, nombre] of destinos) for (const [o, nomOri] of hay) if (grupos[o].partes[k] > 0) une(nodo(o, 1, nomOri), nodo(k, 2, nombre), grupos[o].partes[k], `f-${k}`);
  const id = registrarGrafica({ dibujar: dibujarFlujo, nodos: [...nodos.values()], ramas });
  const lista = (col) => [...nodos.values()].filter((x) => x.col === col).map((x) => `${x.nombre}: ${huevosTxt(Math.max(x.entra, x.sale))}`).join(', ');
  return `
    <div class="flujo">
      <h3 class="pequeno">Flujo de los huevos</h3>
      <div class="grafico" data-grafico="${id}" role="img" aria-label="${esc(`Flujo de los huevos. Entran: ${lista(0)}. Destino: ${lista(2)}`)}"></div>
      <p class="pequeno suave">De izquierda a derecha: de dónde vienen, de quién son y adónde van. Cuanto más ancha la rama, más huevos. Toca una para ver cuántos.</p>
    </div>`;
}

function dibujarFlujo(cont, { nodos, ramas }) {
  const W = Math.max(240, cont.clientWidth || 320), H = W < 600 ? 330 : 360;
  const ANCHO = 12, MIN = 34;                    // MIN: sitio de las dos líneas de texto de cada nodo
  const m = { t: 8, b: 8 };
  const valor = (x) => Math.max(x.entra, x.sale);
  const cols = [0, 1, 2].map((c) => nodos.filter((x) => x.col === c));
  const total = Math.max(...cols.map((c) => c.reduce((a, x) => a + valor(x), 0)));
  // Una sola escala para las tres columnas: la mayor con la que caben todas, contando el sitio mínimo de cada nodo.
  const alto = (c, k) => c.reduce((a, x) => a + Math.max(MIN, valor(x) * k + 8), 0);
  let [k, tope] = [0, (H - m.t - m.b) / total];
  for (let i = 0; i < 30; i++) { const z = (k + tope) / 2; if (cols.every((c) => alto(c, z) <= H - m.t - m.b)) k = z; else tope = z; }
  const xs = [0, W * 0.42, W - ANCHO];
  for (const c of cols) {
    const aire = (H - m.t - m.b - alto(c, k)) / c.length;
    let y = m.t;
    for (const x of c) {
      const sitio = Math.max(MIN, valor(x) * k + 8) + aire;
      Object.assign(x, { x: xs[x.col], h: Math.max(1.5, valor(x) * k), yc: y + sitio / 2, usaE: 0, usaS: 0 });
      x.y = x.yc - x.h / 2;
      y += sitio;
    }
  }
  const orden = (x) => nodos.indexOf(x);
  const puestas = ramas.map((r) => ({ ...r, h: r.n * k }));
  for (const r of [...puestas].sort((p, q) => orden(p.b) - orden(q.b))) { r.y0 = r.a.y + r.a.usaS + r.h / 2; r.a.usaS += r.h; }
  for (const r of [...puestas].sort((p, q) => orden(p.a) - orden(q.a))) { r.y1 = r.b.y + r.b.usaE + r.h / 2; r.b.usaE += r.h; }

  let s = `<svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" aria-hidden="true">`;
  puestas.forEach((r, i) => {
    const x0 = r.a.x + ANCHO, x1 = r.b.x, xm = (x0 + x1) / 2;
    s += `<path class="f-rama ${r.clase}" data-i="${i}" d="M${x0},${r.y0.toFixed(1)}C${xm},${r.y0.toFixed(1)} ${xm},${r.y1.toFixed(1)} ${x1},${r.y1.toFixed(1)}" stroke-width="${Math.max(1.5, r.h).toFixed(1)}"/>`;
  });
  for (const x of nodos) {
    s += `<rect class="f-nodo f-n-${x.id}" x="${x.x}" y="${x.y.toFixed(1)}" width="${ANCHO}" height="${x.h.toFixed(1)}" rx="2"/>`;
    const [tx, ancla] = x.col === 2 ? [x.x - 6, 'end'] : [x.x + ANCHO + 6, 'start'];
    s += `<text class="f-txt" x="${tx}" y="${(x.yc - 3).toFixed(1)}" text-anchor="${ancla}">${esc(x.nombre)}</text>`
      + `<text class="f-num" x="${tx}" y="${(x.yc + 12).toFixed(1)}" text-anchor="${ancla}" data-n="${valor(x)}" data-col="${x.col}">${fmtNum(valor(x))}${x.col === 2 ? ` · ${Math.round(valor(x) * 100 / total)} %` : ''}</text>`;
  }
  cont.innerHTML = `${s}</svg><div class="g-tip" hidden></div>`;

  const svg = $('svg', cont), tip = $('.g-tip', cont);
  const ocultar = () => { tip.hidden = true; $$('.f-rama.sel', svg).forEach((e) => e.classList.remove('sel')); };
  const mover = (ev) => {
    ocultar();
    const el = ev.target.closest('.f-rama');
    if (!el) return;
    const r = puestas[el.dataset.i], caja = svg.getBoundingClientRect();
    el.classList.add('sel');
    const de = r.b.col === 2 ? r.a : r.b;        // el porcentaje, siempre de los propios o de los recibidos
    tip.innerHTML = `<b>${esc(r.a.nombre)} → ${esc(r.b.nombre)}</b><br>${huevosTxt(r.n)}<br>${Math.round(r.n * 100 / valor(de))} % de los ${esc(de.nombre.toLowerCase())}`;
    tip.hidden = false;
    tip.style.left = `${Math.min(W - tip.offsetWidth, Math.max(0, ev.clientX - caja.left - tip.offsetWidth / 2))}px`;
    tip.style.top = `${Math.max(0, ev.clientY - caja.top - tip.offsetHeight - 14)}px`;
  };
  svg.addEventListener('pointermove', mover);
  svg.addEventListener('pointerdown', mover);
  svg.addEventListener('pointerleave', ocultar);
}
