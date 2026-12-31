// Dibujo de los huevos de una venta en sus hueveras: lo usan la página pública (huevera.js) y la ventana del enlace (enlace.js).
import { esc } from '../nucleo/util.js';
import { gradoFrescura, edadHuevo, edadTxt, FRESCURA } from './frescura.js';

const HUEVERA = 12;   // 6 columnas × 2 filas
/** Días de un grado: «0-2», «más de 28». */
const rango = (g) => { const i = FRESCURA.indexOf(g), desde = i ? FRESCURA[i - 1].hasta + 1 : 0; return g.hasta === Infinity ? `más de ${desde - 1}` : `${desde}-${g.hasta}`; };

/** De dónde sale cada límite. Comprobado el 27 dic 2026 en el BOE y en la web de AESAN. */
const NORMA = `<details class="hv-norma pequeno"><summary>¿De dónde salen estos días?</summary>
        <ul>
          <li><b>9 días:</b> los huevos solo se pueden vender como «extra» o «extra frescos» hasta el noveno día después de la puesta. Artículo 12 del <a href="https://www.boe.es/buscar/doc.php?id=DOUE-L-2023-81561" target="_blank" rel="noopener">Reglamento Delegado (UE) 2023/2465</a>, recogido en España por el <a href="https://www.boe.es/buscar/doc.php?id=BOE-A-2024-20403" target="_blank" rel="noopener">Real Decreto 1027/2024</a>.</li>
          <li><b>28 días:</b> plazo máximo desde la puesta para venderlos y para su consumo preferente. Reglamento (CE) 853/2004, anexo III, sección X, explicado por la <a href="https://www.aesan.gob.es/eu/seguridad-alimentaria/higiene-alimentos/huevos-ovoproductos" target="_blank" rel="noopener">AESAN</a>.</li>
          <li><b>21 días:</b> era el plazo máximo de venta hasta diciembre de 2022, cuando el Reglamento Delegado (UE) 2022/2258 lo amplió a 28. Aquí separa los «frescos estándar» de los de «consumir pronto».</li>
        </ul></details>`;

/** Etiqueta del huevo que entró en casa el día f, visto el día ref; en .hv-resumen, delante de su frase. */
export const chipHuevo = (f, ref) => `<span class="chip-fr ${gradoFrescura(f, ref).clase}">${esc(gradoFrescura(f, ref).txt)}</span>`;

/** Hueveras con los días y la frescura de cada huevo el día `ref`. lotes: [[día en que entraron en casa, huevos], …], los más antiguos primero. */
export function htmlCartones(lotes, ref, cuando) {
  const huevos = lotes.flatMap(([f, n]) => Array(n).fill(f));
  const cajas = Array.from({ length: Math.ceil(huevos.length / HUEVERA) }, (_, i) => huevos.slice(i * HUEVERA, (i + 1) * HUEVERA));
  const cuenta = FRESCURA.map((g) => [g, huevos.filter((f) => gradoFrescura(f, ref) === g).length]);
  // Por columnas: el huevo i va en la columna ⌊i / 2⌋ y la fila i mod 2 (grid-auto-flow: column en el CSS).
  const celda = (f) => (f ? `<li class="${gradoFrescura(f, ref).clase}" aria-label="${esc(`${cuando}, ${edadTxt(edadHuevo(f, ref))}: ${gradoFrescura(f, ref).txt}`)}">
        <span class="hv-huevo">${edadHuevo(f, ref)}</span></li>` : '<li class="hv-vacio" aria-hidden="true"></li>');
  return `<p class="pequeno suave">En cada huevo, los días que ${cuando === 'hoy' ? 'tiene hoy' : 'tenía al entregarlo'}.</p>
      ${cajas.length > 1 ? '<p class="pequeno">La huevera 1 tiene los huevos más antiguos.</p>' : ''}
      ${cajas.map((c, i) => `${cajas.length > 1 ? `<h3 class="hv-num"><span class="num-caja" aria-hidden="true">${i + 1}</span> Huevera ${i + 1} de ${cajas.length}</h3>` : ''}
      <ol class="hv-caja">${Array.from({ length: HUEVERA }, (_, k) => celda(c[k])).join('')}</ol>`).join('')}
      <table class="hv-leyenda"><thead><tr><th>Etiqueta</th><th>Días</th><th>Huevos</th></tr></thead>
        <tbody>${cuenta.map(([g, n]) => `<tr><td><span class="chip-fr ${g.clase}">${esc(g.txt)}</span></td><td>${rango(g)}</td><td>${n ? `<b>${n}</b>` : '<span class="suave" aria-label="ninguno">–</span>'}</td></tr>`).join('')}</tbody></table>
      ${NORMA}`;
}
