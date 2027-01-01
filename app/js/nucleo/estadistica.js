// Cálculos estadísticos, sin interfaz: correlación, su intervalo, recta de regresión y parecido con la normal. Se prueban en tests/calculos.js.
import { lunesDe, sumarDias } from './util.js';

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
 * dias: [[huevos, gallinas]]; gallinas: las de hoy. Cada barra es un huevo más con esas gallinas (o varios, para no pasar de 14 barras):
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

/** Mínimo de días para dibujar la forma de un grupo (curva o violín); con menos, solo sus puntos. */
export const FORMA_MIN_DIAS = 8;

export function mediana(v) {
  const l = [...v].sort((a, b) => a - b), m = l.length >> 1;
  return !l.length ? null : l.length % 2 ? l[m] : (l[m - 1] + l[m]) / 2;
}

/**
 * Días terminados que valen para ver el reparto, como en reparto_puesta() del servidor: sin los que no tienen recogida, sin los
 * siguientes (suelen llevar los huevos de los dos) y sin días sin gallinas. dias: {fecha: [huevos, gallinas]}, de informes.php?tipo=clima.
 * hasta: el último que cuenta. → [{fecha, huevos, gallinas, v (huevos por cada 10 gallinas)}]
 */
export function diasDeReparto(dias, desde, hasta) {
  const out = [];
  let antes = 1;
  for (let f = desde; f <= hasta; f = sumarDias(f, 1)) {
    const [huevos, gallinas] = dias[f] ?? [0, 0];
    if (huevos && gallinas && antes) out.push({ fecha: f, huevos, gallinas, v: 10 * huevos / gallinas });
    antes = huevos;
  }
  return out;
}

/** Los meses con días, del más antiguo al más reciente y como mucho los 12 últimos: [{mes: 'AAAA-MM', dias}]. */
export function porMeses(dias) {
  const m = new Map();
  for (const d of dias) {
    const k = d.fecha.slice(0, 7);
    if (!m.has(k)) m.set(k, []);
    m.get(k).push(d);
  }
  return [...m].sort(([a], [b]) => (a < b ? -1 : 1)).slice(-12).map(([mes, l]) => ({ mes, dias: l }));
}

/**
 * Curva suavizada de un grupo de días (densidad con núcleo normal): función de huevos por cada 10 gallinas, de superficie 1.
 * El ancho es el de Silverman, pero al menos medio huevo: los huevos son enteros y con menos saldría un pico por cada uno.
 * Lo que cae por debajo de 0 se refleja hacia arriba: no hay puestas negativas.
 */
export function densidad(dias) {
  const v = dias.map((d) => d.v), n = v.length;
  const media = v.reduce((a, b) => a + b, 0) / n;
  const desv = n > 1 ? Math.sqrt(v.reduce((a, x) => a + (x - media) ** 2, 0) / (n - 1)) : 0;
  const huevo = 10 / mediana(dias.map((d) => d.gallinas));
  const h = Math.max(huevo / 2, 0.9 * desv * n ** -0.2);
  const nucleo = (z) => Math.exp(-z * z / 2);
  return (x) => (x < 0 ? 0 : v.reduce((a, xi) => a + nucleo((x - xi) / h) + nucleo((x + xi) / h), 0) / (n * h * Math.sqrt(2 * Math.PI)));
}

/** Grupos de los violines. de(t): en cuál cae un día según su tiempo, o null si no se sabe. */
export const GRUPOS_TIEMPO = {
  lluvia: { nombre: '🌧️ Lluvia', grupos: [['Secos', 'menos de 1 mm'], ['Lluvia débil', 'de 1 a 10 mm'], ['Lluvia fuerte', 'más de 10 mm']],
    de: (t) => (t?.lluvia == null ? null : t.lluvia < 1 ? 0 : t.lluvia <= 10 ? 1 : 2) },
  temperatura: { nombre: '🌡️ Temperatura', grupos: [['Con helada', 'mín. 0° o menos'], ['Templados', 'el resto'], ['Calor', 'máx. 24° o más']],
    de: (t) => (t?.min == null || t.max == null ? null : t.min <= 0 ? 0 : t.max >= 24 ? 2 : 1) },
};

/** Reparte los días en los tres grupos. tiempo: Map fecha → {lluvia, max, min}; retraso: 0, el tiempo del mismo día; 1, el del día anterior. */
export function agruparPorTiempo(dias, tiempo, factor, retraso = 0) {
  const out = [[], [], []];
  for (const d of dias) {
    const g = GRUPOS_TIEMPO[factor].de(tiempo.get(sumarDias(d.fecha, -retraso)));
    if (g !== null) out[g].push(d);
  }
  return out;
}

/**
 * Velas de las semanas terminadas (de lunes a domingo) entre dos fechas, cada una frente a la anterior. dias: {fecha: [huevos, gallinas]}.
 * Lo recogido tras días sin recogida se reparte entre todos, como en repartir_huecos() del servidor. Una semana con algún día sin gallinas no cuenta.
 * sentido: sube o baja si la media cambia un escalón (umbral, en huevos al día: uno hasta 10 gallinas; con más crece, como tendencia_umbral()); si no, igual.
 * → [{lunes, de (media de la semana anterior), a (la de esta), min, max (peor y mejor día), gallinas, umbral, sentido}], los valores por gallina.
 */
export function velasSemanales(dias, desde, hasta) {
  const serie = [];
  let hueco = 0;
  for (let f = desde; f <= hasta; f = sumarDias(f, 1)) {
    const [h, g] = dias[f] ?? [0, 0];
    serie.push({ f, h, g });
    if (!h) { hueco++; continue; }
    for (const d of serie.slice(-hueco - 1)) d.h = h / (hueco + 1);
    hueco = 0;
  }
  const semanas = new Map();
  for (const d of serie) { const k = lunesDe(d.f); semanas.set(k, [...(semanas.get(k) ?? []), d]); }
  const media = (l) => (l?.length === 7 && l.every((d) => d.g > 0) ? l.reduce((a, d) => a + d.h, 0) / l.reduce((a, d) => a + d.g, 0) : null);
  const out = [];
  for (const [lunes, l] of semanas) {
    const de = media(semanas.get(sumarDias(lunes, -7))), a = media(l);
    if (de === null || a === null) continue;
    const gallinas = l[6].g, umbral = Math.max(1, Math.sqrt(gallinas / 10)), cambio = (a - de) * gallinas;
    out.push({ lunes, de, a, min: Math.min(...l.map((d) => d.h / d.g)), max: Math.max(...l.map((d) => d.h / d.g)), gallinas, umbral,
      sentido: cambio >= umbral - 1e-9 ? 'sube' : cambio <= -umbral + 1e-9 ? 'baja' : 'igual' });
  }
  return out;
}
