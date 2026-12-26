// Puestas → Huevos por día de la semana: diagrama de bigotes del último año (puesta_por_dia_semana() de gallinas_lib.php).
import { escalaNice, registrarGrafica } from '../nucleo/graficas.js';
import { $, diasEntre, esc, fmtFecha, fmtNum } from '../nucleo/util.js';

const DIAS = ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo'];
const CORTOS = ['L', 'M', 'X', 'J', 'V', 'S', 'D'];
const DIAS_ANIO = 365;
const num = (v) => v.toLocaleString('es-ES', { maximumFractionDigits: 1 });

/** Tarjeta entera. s: null si aún no hay días terminados con puestas (entonces no sale). */
export function htmlDiaSemana(s) {
  if (!s) return '';
  const dias = diasEntre(s.desde, s.hasta) + 1;
  const id = registrarGrafica({ dibujar: dibujarBigotes, dias: s.dias });
  const resumen = s.dias.map((d, i) => d && `${DIAS[i]}: mediana ${num(d.mediana)}, media ${num(d.media)}`).filter(Boolean).join('; ');
  return `
    <section class="tarjeta bloque">
      <h2>📦 Huevos por día de la semana</h2>
      <p class="g-sub">${dias >= DIAS_ANIO ? 'Último año' : `Todos los datos que hay (${fmtNum(dias)} días)`}: ${fmtFecha(s.desde)} – ${fmtFecha(s.hasta)}. No cambia con las fechas elegidas arriba.</p>
      <div class="grafico" data-grafico="${id}" role="img" aria-label="${esc(`Huevos por día de la semana. ${resumen}`)}"></div>
      <div class="g-leyenda bigotes-ley"><span><i class="b-caja"></i>la mitad central de los días</span><span><i class="b-mediana"></i>mediana</span>
        <span><i class="b-media"></i>media</span>${s.dias.some((d) => d?.atipicos.length) ? '<span><i class="b-atipico"></i>día fuera de lo normal</span>' : ''}</div>
      <p class="pequeno suave">Las líneas finas (bigotes) llegan hasta los días normales con menos y con más huevos. Un día sin recogida cuenta como 0,
        y esos huevos suelen sumarse al día siguiente.${dias < DIAS_ANIO ? ' Con menos de un año de datos, las diferencias pueden ser casualidad.' : ''}</p>
    </section>`;
}

function dibujarBigotes(cont, { dias }) {
  const W = Math.max(240, cont.clientWidth || 320), H = 230;
  const m = { l: 36, r: 10, t: 12, b: 24 };
  const pw = W - m.l - m.r, ph = H - m.t - m.b, slot = pw / 7, ancho = Math.min(44, slot * 0.6);
  const { paso, tope } = escalaNice(Math.max(1, ...dias.flatMap((d) => (d ? [d.alto, ...d.atipicos] : []))), 4, 1);
  const y = (v) => m.t + ph - (v / tope) * ph;
  const xc = (i) => m.l + slot * (i + 0.5);

  let s = `<svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" aria-hidden="true">`;
  for (let v = 0; v <= tope + 1e-9; v += paso) {
    s += `<line class="${v === 0 ? 'g-base' : 'g-grid'}" x1="${m.l}" x2="${W - m.r}" y1="${y(v)}" y2="${y(v)}"/>`
      + `<text class="g-eje" x="${m.l - 6}" y="${y(v) + 4}" text-anchor="end">${esc(fmtNum(v))}</text>`;
  }
  s += `<rect class="g-hover" y="${m.t}" height="${ph}" width="${slot}" x="0" visibility="hidden"/>`;
  dias.forEach((d, i) => {
    const x = xc(i), x0 = x - ancho / 2;
    s += `<text class="g-eje" x="${x}" y="${H - 6}" text-anchor="middle">${CORTOS[i]}</text>`;
    if (!d) return;
    const tapa = (v) => `<line class="b-bigote" x1="${x - ancho / 4}" x2="${x + ancho / 4}" y1="${y(v)}" y2="${y(v)}"/>`;
    s += `<line class="b-bigote" x1="${x}" x2="${x}" y1="${y(d.alto)}" y2="${y(d.q3)}"/><line class="b-bigote" x1="${x}" x2="${x}" y1="${y(d.q1)}" y2="${y(d.bajo)}"/>${tapa(d.alto)}${tapa(d.bajo)}`
      + `<rect class="b-caja" x="${x0}" width="${ancho}" y="${y(d.q3)}" height="${Math.max(2, y(d.q1) - y(d.q3))}" rx="3"/>`
      + `<line class="b-mediana" x1="${x0}" x2="${x0 + ancho}" y1="${y(d.mediana)}" y2="${y(d.mediana)}"/>`
      + [...new Set(d.atipicos)].map((v) => `<circle class="b-atipico" cx="${x}" cy="${y(v)}" r="3.5"/>`).join('')
      + `<circle class="b-media" cx="${x}" cy="${y(d.media)}" r="4"/>`;
  });
  cont.innerHTML = `${s}</svg><div class="g-tip" hidden></div>`;

  const svg = $('svg', cont), tip = $('.g-tip', cont), hov = $('.g-hover', svg);
  const ocultar = () => { tip.hidden = true; hov.setAttribute('visibility', 'hidden'); };
  const mover = (ev) => {
    const i = Math.floor((ev.clientX - svg.getBoundingClientRect().left - m.l) / slot);
    const d = dias[i];
    if (!d) return ocultar();
    hov.setAttribute('x', m.l + slot * i);
    hov.setAttribute('visibility', 'visible');
    const at = [...new Set(d.atipicos)];
    tip.innerHTML = `<b>${DIAS[i]}</b> · ${fmtNum(d.n)} ${d.n === 1 ? 'día' : 'días'}<br>Mediana: ${num(d.mediana)} · media: ${num(d.media)}<br>La mitad de los días: de ${num(d.q1)} a ${num(d.q3)}<br>Bigotes: de ${fmtNum(d.bajo)} a ${fmtNum(d.alto)}`
      + (at.length ? `<br>Fuera de lo normal: ${at.length > 5 ? `${fmtNum(d.atipicos.length)} días` : at.map(fmtNum).join(', ')}` : '');
    tip.hidden = false;
    tip.style.left = `${Math.min(W - tip.offsetWidth, Math.max(0, xc(i) - tip.offsetWidth / 2))}px`;
    tip.style.top = `${m.t}px`;
  };
  svg.addEventListener('pointermove', mover);
  svg.addEventListener('pointerdown', mover);
  svg.addEventListener('pointerleave', ocultar);
}
