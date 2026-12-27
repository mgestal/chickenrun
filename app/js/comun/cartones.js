// Dibujo de los huevos de una venta en sus hueveras: lo usan la página pública (huevera.js) y la ventana del enlace (enlace.js).
import { deIso, esc, huevosTxt } from '../nucleo/util.js';
import { gradoFrescura, edadHuevo, edadTxt, FRESCURA } from './frescura.js';

const HUEVERA = 12;   // 6 columnas × 2 filas
const corta = (f) => deIso(f).toLocaleDateString('es-ES', { day: 'numeric', month: 'short' });
/** Días de un grado: «0-3 días», «más de 28». */
const rango = (g) => { const i = FRESCURA.indexOf(g), desde = i ? FRESCURA[i - 1].hasta + 1 : 0; return g.hasta === Infinity ? `más de ${desde - 1}` : `${desde}-${g.hasta} días`; };

/** De dónde sale cada límite. Comprobado el 27 dic 2026 en el BOE y en la web de AESAN. */
const NORMA = `<details class="hv-norma pequeno"><summary>¿De dónde salen estos días?</summary>
        <ul>
          <li><b>9 días:</b> los huevos solo se pueden vender como «extra» o «extra frescos» hasta el noveno día después de la puesta. Artículo 12 del <a href="https://www.boe.es/buscar/doc.php?id=DOUE-L-2023-81561" target="_blank" rel="noopener">Reglamento Delegado (UE) 2023/2465</a>, recogido en España por el <a href="https://www.boe.es/buscar/doc.php?id=BOE-A-2024-20403" target="_blank" rel="noopener">Real Decreto 1027/2024</a>.</li>
          <li><b>28 días:</b> plazo máximo desde la puesta para venderlos y para su consumo preferente. Reglamento (CE) 853/2004, anexo III, sección X, explicado por la <a href="https://www.aesan.gob.es/eu/seguridad-alimentaria/higiene-alimentos/huevos-ovoproductos" target="_blank" rel="noopener">AESAN</a>.</li>
          <li><b>21 días:</b> era el plazo máximo de venta hasta diciembre de 2022, cuando el Reglamento Delegado (UE) 2022/2258 lo amplió a 28. Aquí separa los «frescos estándar» de los de «consumir pronto».</li>
          <li><b>3 días:</b> no sale de ninguna norma: es una división nuestra.</li>
        </ul>
        <p>Las normas cuentan desde la puesta; aquí se cuenta desde que el huevo está en casa. Las etiquetas son orientativas.</p></details>`;

/** Grado del huevo que entró en casa el día f, visto el día ref. */
export const chipHuevo = (f, ref) => `<span class="chip-fr ${gradoFrescura(f, ref).clase}">${esc(gradoFrescura(f, ref).txt)}</span>`;

/** Hueveras con los días y la frescura de cada huevo el día `ref`. lotes: [[día en que entraron en casa, huevos], …], los más antiguos primero. */
export function htmlCartones(lotes, ref, cuando) {
  const huevos = lotes.flatMap(([f, n]) => Array(n).fill(f));
  const cajas = Array.from({ length: Math.ceil(huevos.length / HUEVERA) }, (_, i) => huevos.slice(i * HUEVERA, (i + 1) * HUEVERA));
  const cuenta = FRESCURA.map((g) => [g, huevos.filter((f) => gradoFrescura(f, ref) === g).length]);
  // Por columnas: el huevo i va en la columna ⌊i / 2⌋ y la fila i mod 2 (grid-auto-flow: column en el CSS).
  const celda = (f) => (f ? `<li class="${gradoFrescura(f, ref).clase}" aria-label="${esc(`En casa desde el ${corta(f)}, ${cuando} ${edadTxt(edadHuevo(f, ref))}: ${gradoFrescura(f, ref).txt}`)}">
        <span class="hv-huevo">${edadHuevo(f, ref)}</span><span class="hv-fecha">${esc(corta(f))}</span></li>` : '<li class="hv-vacio" aria-hidden="true"></li>');
  return `${cajas.map((c, i) => `${cajas.length > 1 ? `<h3>Huevera ${i + 1} de ${cajas.length}</h3>` : ''}
      <ol class="hv-caja">${Array.from({ length: HUEVERA }, (_, k) => celda(c[k])).join('')}</ol>`).join('')}
      <p class="pequeno suave">En cada huevo, los días que ${cuando === 'hoy' ? 'tiene hoy' : 'tenía al entregarlo'}. Debajo, el día desde el que ${cuando === 'hoy' ? 'está' : 'estaba'} en casa.</p>
      <ul class="hv-leyenda" aria-label="Qué significa cada etiqueta">${cuenta.map(([g, n]) => `<li><span class="chip-fr ${g.clase}">${esc(g.txt)}</span><span>${rango(g)}</span>${n ? `<b>${huevosTxt(n)}</b>` : '<span></span>'}</li>`).join('')}</ul>
      ${NORMA}`;
}
