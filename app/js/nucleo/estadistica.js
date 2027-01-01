// Cálculos estadísticos, sin interfaz: correlación, su intervalo, recta de regresión y parecido con la normal. Se prueban en tests/calculos.js.
import { sumarDias } from './util.js';

/** Medias y sumas de cuadrados y productos de dos listas (null con menos de 3 pares). */
function sumas(xs, ys) {
  const n = xs.length;
  if (n < 3) return null;
  const mx = xs.reduce((a, b) => a + b, 0) / n, my = ys.reduce((a, b) => a + b, 0) / n;
  let sxy = 0, sxx = 0, syy = 0;
  for (let i = 0; i < n; i++) { const dx = xs[i] - mx, dy = ys[i] - my; sxy += dx * dy; sxx += dx * dx; syy += dy * dy; }
  return { mx, my, sxy, sxx, syy };
}

/** Correlación de Pearson entre dos listas (null si no hay variación o hay pocos datos). */
function correlacion(xs, ys) {
  const s = sumas(xs, ys);
  return s && s.sxx && s.syy ? s.sxy / Math.sqrt(s.sxx * s.syy) : null;
}

/** Recta de regresión por mínimos cuadrados, y = corte + pendiente · x (null si x no varía o hay pocos datos). */
export function rectaRegresion(xs, ys) {
  const s = sumas(xs, ys);
  if (!s || !s.sxx) return null;
  const pendiente = s.sxy / s.sxx;
  return { pendiente, corte: s.my - pendiente * s.mx };
}

/** Fórmula de la recta: «Y = 0,08 + 0,04 · x». La pendiente lleva hasta cuatro decimales porque suele ser muy pequeña. */
export function formulaRecta({ corte, pendiente }) {
  const num = (v, d) => Math.abs(v).toLocaleString('es-ES', { maximumFractionDigits: d });
  return `Y = ${corte < 0 ? '−' : ''}${num(corte, 3)} ${pendiente < 0 ? '−' : '+'} ${num(pendiente, 4)} · x`;
}

/**
 * Correlación de dos listas diarias con su intervalo de confianza del 95 % (transformación z de Fisher): {r, n, desde, hasta}.
 * Los días seguidos se parecen entre sí y aportan menos que días sueltos: el intervalo usa el número efectivo de días,
 * n · (1 − a·b) / (1 + a·b), con a y b la autocorrelación de un día para otro de cada lista. null si no se puede calcular.
 */
export function correlacionIntervalo(fechas, xs, ys) {
  const r = correlacion(xs, ys);
  if (r === null) return null;
  const n = xs.length;
  const seguidos = fechas.map((f, i) => i).filter((i) => i && fechas[i] === sumarDias(fechas[i - 1], 1));
  const auto = (l) => correlacion(seguidos.map((i) => l[i - 1]), seguidos.map((i) => l[i])) ?? 0;
  const ab = Math.min(0.99, Math.max(0, auto(xs) * auto(ys)));
  const efectivos = n * (1 - ab) / (1 + ab);
  const z = Math.atanh(Math.max(-0.999, Math.min(0.999, r))), margen = 1.96 / Math.sqrt(Math.max(1, efectivos - 3));
  return { r, n, desde: Math.tanh(z - margen), hasta: Math.tanh(z + margen) };
}

/** Probabilidad de quedar por debajo de z en la normal N(0, 1) (Abramowitz y Stegun 26.2.17, error < 1e-7). */
function normalAcumulada(z) {
  const t = 1 / (1 + 0.2316419 * Math.abs(z));
  const cola = Math.exp(-z * z / 2) / Math.sqrt(2 * Math.PI) * t * (0.319381530 + t * (-0.356563782 + t * (1.781477937 + t * (-1.821255978 + t * 1.330274429))));
  return z > 0 ? 1 - cola : cola;
}

export const NORMAL_MIN_DIAS = 30;

/**
 * Reparto de la puesta en huevos por cada 10 gallinas, y su parecido con la normal de la misma media y desviación típica.
 * dias: [[huevos, gallinas]]; gallinas: las habituales. Cada barra es un huevo más con esas gallinas (o varios, para no pasar de 14 barras):
 * con otro ancho saldrían huecos, porque los huevos son enteros. Por lo mismo, un día con otro número de gallinas se reparte entre las barras que
 * abarca su huevo (n puede llevar decimales).
 * → {n, media, desv, ancho, barras: [{centro, n, huevos: [de, a]}], ajuste}. ajuste (null con menos de NORMAL_MIN_DIAS días o sin variación):
 *   {p (test de Jarque-Bera), normal (p ≥ 0,05), asimetria, curtosis (exceso), parecido (parte común de las barras y la curva, 0-1), dentro (días a ±1 desviación, 0-1)}.
 */
export function repartoPuesta(dias, gallinas) {
  const v = dias.map(([h, g]) => 10 * h / g), n = v.length;
  const media = v.reduce((a, b) => a + b, 0) / n;
  const momento = (k) => v.reduce((a, x) => a + (x - media) ** k, 0) / n;
  const m2 = momento(2), desv = n > 1 ? Math.sqrt(m2 * n / (n - 1)) : 0;
  const enteros = dias.map(([h, g]) => Math.round(h / g * gallinas + 1e-9));
  const junta = Math.ceil((Math.max(...enteros) + 1) / 14), paso = 10 / gallinas, ancho = junta * paso;
  const barras = Array.from({ length: Math.floor(Math.max(...enteros) / junta) + 1 }, (_, i) => ({ centro: (i * junta + (junta - 1) / 2) * paso, n: 0, huevos: [i * junta, i * junta + junta - 1] }));
  for (const [h, g] of dias) {
    const a = (h - 0.5) * 10 / g, z = (h + 0.5) * 10 / g;
    barras.forEach((b, i) => {
      const de = i ? b.centro - ancho / 2 : -Infinity, hasta = i < barras.length - 1 ? b.centro + ancho / 2 : Infinity;
      b.n += Math.max(0, Math.min(z, hasta) - Math.max(a, de)) / (z - a);
    });
  }
  let ajuste = null;
  if (n >= NORMAL_MIN_DIAS && m2 > 1e-9) {
    const asimetria = momento(3) / m2 ** 1.5, curtosis = momento(4) / m2 ** 2 - 3;
    const p = Math.exp(-n / 12 * (asimetria ** 2 + curtosis ** 2 / 4));   // chi cuadrado con 2 grados de libertad
    const masa = (b) => normalAcumulada((b.centro + ancho / 2 - media) / desv) - normalAcumulada((b.centro - ancho / 2 - media) / desv);
    ajuste = { p, normal: p >= 0.05, asimetria, curtosis, parecido: barras.reduce((a, b) => a + Math.min(b.n / n, masa(b)), 0),
      dentro: v.filter((x) => Math.abs(x - media) <= desv).length / n };
  }
  return { n, media, desv, ancho, barras, ajuste };
}
