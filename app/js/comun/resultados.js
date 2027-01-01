// Informes → Dinero: ingresos, gastos y beneficio de cada mes o semana (resultados_periodos() de sacos_lib.php). F02-S23 a S25.
import { estado } from '../nucleo/estado.js';
import { dibujarGraficos, escalaNice, fmtEurosEje, registrarGrafica } from '../nucleo/graficas.js';
import { $, $$, deIso, diaMes, esc, euros, nombreMes } from '../nucleo/util.js';

const VISTAS = { meses: 'Por meses', semanas: 'Por semanas' };
const mayus = (t) => t.charAt(0).toUpperCase() + t.slice(1);
const firmado = (c) => `${c > 0 ? '+\u00a0' : c < 0 ? '−\u00a0' : ''}${euros(Math.abs(c))}`;
const tono = (c) => (c > 0 ? 'positivo' : c < 0 ? 'negativo' : '');
const nombre = (x, vista) => (vista === 'meses' ? mayus(nombreMes(x.desde.slice(0, 7))) : `Semana del ${diaMes(x.desde)}`);

function htmlResumen(l, vista) {
  const fin = l.filter((x) => !x.en_curso).at(-1), ahora = l.find((x) => x.en_curso);
  const frase = (x, t) => `<b>${esc(t)}: <span class="${tono(x.resultado_cent)}">${firmado(x.resultado_cent)}</span></b> (cobrado ${euros(x.ingresos_cent)}, gastado ${euros(x.coste_cent)})`;
  return `<p class="control-estado">${[fin && frase(fin, nombre(fin, vista)), ahora && frase(ahora, `${vista === 'meses' ? 'Este mes' : 'Esta semana'}, hasta hoy`)].filter(Boolean).join('<br>')}</p>`;
}

/** Tarjeta entera; '' si no han llegado los datos o aún no hay puestas. */
export function htmlResultados(r) {
  if (!r?.meses.length) return '';
  return `
    <section class="tarjeta bloque resultados">
      <h2>💶 Ingresos y beneficio</h2>
      <p class="g-sub">Los 12 últimos meses o semanas con datos. No cambia con las fechas elegidas.</p>
      <div class="chips">${Object.entries(VISTAS).map(([k, t]) => `<button type="button" class="chip ${k === estado.resultadosVista ? 'activo' : ''}" data-resultados-vista="${k}" aria-pressed="${k === estado.resultadosVista}">${t}</button>`).join('')}</div>
      <div data-resultados-resumen>${htmlResumen(r[estado.resultadosVista], estado.resultadosVista)}</div>
      <div class="grafico" data-grafico="${registrarGrafica({ dibujar: dibujarResultados, r })}" role="img" aria-label="Ingresos, gastos y beneficio por meses o semanas"></div>
      <div class="g-leyenda control-ley"><span><i class="re-ingreso"></i>cobrado</span><span><i class="re-coste"></i>gastado</span><span><i class="re-neto"></i>beneficio o pérdida</span></div>
      <p class="pequeno suave">La última fila es el beneficio en euros, redondeado. Más claro, lo que aún no ha terminado. Como en el semáforo: cuentan todas las ventas, los sacos según se gastan y sin el inmovilizado. Una semana sin ventas sale en pérdida aunque todo vaya bien: para saber cómo vais, mirad los meses.</p>
    </section>`;
}

/** Botones: cambian la gráfica en el sitio. Después de insertar el HTML. */
export function activarResultados(raiz, r) {
  const sec = $('.resultados', raiz);
  if (!sec) return;
  const botones = $$('[data-resultados-vista]', sec);
  botones.forEach((b) => b.addEventListener('click', () => {
    estado.resultadosVista = b.dataset.resultadosVista;
    botones.forEach((x) => { x.classList.toggle('activo', x === b); x.setAttribute('aria-pressed', x === b); });
    $('[data-resultados-resumen]', sec).innerHTML = htmlResumen(r[estado.resultadosVista], estado.resultadosVista);
    dibujarGraficos(sec);
  }));
}

function dibujarResultados(cont, { r }) {
  const vista = estado.resultadosVista, L = r[vista], n = L.length;
  const W = Math.max(240, cont.clientWidth || 320), H = 260, m = { l: 44, r: 6, t: 12, b: 42 };
  const pw = W - m.l - m.r, ph = H - m.t - m.b, slot = Math.min(64, pw / n), ancho = Math.min(26, slot * 0.6);
  const sube = Math.max(0, ...L.map((x) => Math.max(x.ingresos_cent, x.resultado_cent))), baja = Math.max(0, ...L.map((x) => Math.max(x.coste_cent, -x.resultado_cent)));
  const { paso } = escalaNice(Math.max(100, sube + baja), 6, 100);
  const arriba = Math.ceil(sube / paso) * paso, abajo = Math.max(arriba ? 0 : paso, Math.ceil(baja / paso) * paso);
  const y = (c) => m.t + (arriba - c) / (arriba + abajo) * ph;
  const xc = (i) => m.l + slot * (i + 0.5);

  let s = `<svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" aria-hidden="true">`;
  for (let c = -abajo; c <= arriba; c += paso) {
    s += `<line class="${c === 0 ? 'g-base' : 'g-grid'}" x1="${m.l}" x2="${W - m.r}" y1="${y(c)}" y2="${y(c)}"/><text class="g-eje" x="${m.l - 5}" y="${y(c) + 4}" text-anchor="end">${c < 0 ? '−' : ''}${esc(fmtEurosEje(Math.abs(c)))}</text>`;
  }
  s += `<rect class="g-hover" y="${m.t}" height="${ph}" width="${slot}" x="0" visibility="hidden"/>`;
  const cada = Math.ceil((vista === 'meses' ? 26 : 34) / slot);
  const cifra = (c) => { const e = Math.round(c / 100); return `${e > 0 ? '+' : e < 0 ? '−' : ''}${Math.abs(e)}`; };
  const letra = slot < 30 ? 10 : 11, cadaC = Math.ceil((Math.max(...L.map((x) => cifra(x.resultado_cent).length)) * letra * 0.66 + 3) / slot);   // si no caben todas, una de cada dos
  L.forEach((x, i) => {
    const cx = xc(i), x0 = (cx - ancho / 2).toFixed(1), d = deIso(x.desde), neto = Math.round(x.resultado_cent / 100);
    const barra = (clase, a, b) => (a === b ? '' : `<rect class="${clase}" x="${x0}" width="${ancho.toFixed(1)}" y="${y(a).toFixed(1)}" height="${(y(b) - y(a)).toFixed(1)}" rx="2"/>`);
    s += `<g class="re-grupo${x.en_curso ? ' en-curso' : ''}">${barra('re-ingreso', x.ingresos_cent, 0)}${barra('re-coste', 0, -x.coste_cent)}</g>`
      + `<path class="re-neto" d="M${cx},${y(x.resultado_cent) - 5}l5,5l-5,5l-5,-5Z"/>`
      + ((n - 1 - i) % cadaC ? '' : `<text class="re-cifra ${tono(neto)}" style="font-size:${letra}px" x="${cx}" y="${H - 5}" text-anchor="middle">${cifra(x.resultado_cent)}</text>`);
    if ((n - 1 - i) % cada === 0) s += `<text class="g-eje" x="${cx}" y="${H - 24}" text-anchor="middle">${esc(vista === 'meses' ? d.toLocaleDateString('es-ES', { month: 'short' }).replace('.', '') : `${d.getDate()}/${d.getMonth() + 1}`)}</text>`;
  });
  s += `<text class="g-eje" x="${m.l - 5}" y="${H - 5}" text-anchor="end">± €</text>`;
  cont.innerHTML = `${s}</svg><div class="g-tip" hidden></div>`;

  const svg = $('svg', cont), tip = $('.g-tip', cont), hov = $('.g-hover', svg);
  const ocultar = () => { tip.hidden = true; hov.setAttribute('visibility', 'hidden'); };
  const mover = (ev) => {
    const i = Math.floor((ev.clientX - svg.getBoundingClientRect().left - m.l) / slot), x = L[i];
    if (!x) return ocultar();
    hov.setAttribute('x', m.l + slot * i);
    hov.setAttribute('visibility', 'visible');
    tip.innerHTML = `<b>${esc(nombre(x, vista))}</b>${x.en_curso ? ' (hasta hoy)' : ''}<br>Cobrado: ${euros(x.ingresos_cent)}<br>Gastado: ${euros(x.coste_cent)}<br><b>${x.resultado_cent < 0 ? 'Pérdida' : 'Beneficio'}: ${euros(Math.abs(x.resultado_cent))}</b>`;
    tip.hidden = false;
    tip.style.left = `${Math.min(W - tip.offsetWidth, Math.max(0, i < n / 2 ? xc(i) + slot / 2 + 4 : xc(i) - slot / 2 - 4 - tip.offsetWidth))}px`;
    tip.style.top = `${m.t}px`;
  };
  svg.addEventListener('pointermove', mover);
  svg.addEventListener('pointerdown', mover);
  svg.addEventListener('pointerleave', ocultar);
}
