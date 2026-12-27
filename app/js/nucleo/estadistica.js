// Cálculos estadísticos, sin interfaz: correlación, su intervalo y recta de regresión. Se prueban en tests/calculos.js.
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
