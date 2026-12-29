// Tiempo por día (estación del gallinero; si falta, Open-Meteo), ITH y sus textos.
import { api } from '../nucleo/api.js';
import { estado } from '../nucleo/estado.js';
import { hoy, sumarDias } from '../nucleo/util.js';

/**
 * Llena estado.tiempo entre dos fechas. Primero, lo medido por la estación meteorológica del gallinero (tiempo.php,
 * que envía la Raspberry desde WeeWX); los días que falten, de Open-Meteo (sin clave). Hoy se vuelve a pedir
 * siempre: la estación lo va completando.
 */
export async function cargarTiempo(ub, desde, hasta) {
  const h = hoy();
  if (hasta > h) hasta = h;
  if (!ub || desde > hasta) return;
  const faltan = () => { const l = []; for (let d = desde; d <= hasta; d = sumarDias(d, 1)) if (!estado.tiempo.has(d) || d === h) l.push(d); return l; };
  let f = faltan();
  if (!f.length) return;
  try {
    const r = await api(`tiempo.php?desde=${f[0]}&hasta=${f[f.length - 1]}`);
    for (const [d, t] of Object.entries(r.dias)) {
      estado.tiempo.set(d, { max: t.max, min: t.min, media: t.media, lluvia: t.lluvia, luz: t.luz, ith: t.ith, estres: t.estres,
        estresDesde: t.desde, estresHasta: t.hasta, fuente: 'estacion', horas: t.horas, horasSensor: t.horas_sensor, parcial: d === h });
    }
  } catch (e) { if (e.status === 401) throw e; /* sin la estación: todo de Open-Meteo */ }
  f = faltan().filter((d) => !(d === h && estado.tiempo.get(d)?.fuente === 'estacion'));
  if (!f.length) return;
  desde = f[0]; hasta = f[f.length - 1];
  const corte = sumarDias(h, -60);       // lo reciente, del servicio de previsión; lo antiguo, del histórico
  const tramos = [];
  if (desde < corte) tramos.push(['https://archive-api.open-meteo.com/v1/archive', desde, hasta < corte ? hasta : sumarDias(corte, -1)]);
  if (hasta >= corte) tramos.push(['https://api.open-meteo.com/v1/forecast', desde > corte ? desde : corte, hasta]);
  await Promise.all(tramos.map(async ([url, a, b]) => {
    try {
      const j = await pedirTiempo(url, ub, `start_date=${a}&end_date=${b}`);
      // El tramo va del primer al último hueco: los días de la estación que quedan en medio no se tocan.
      if (j) for (const [t, v] of j) if (estado.tiempo.get(t)?.fuente !== 'estacion') estado.tiempo.set(t, v);
    } catch { /* sin conexión: el calendario sigue sin el tiempo */ }
  }));
}

/**
 * Una petición a Open-Meteo: por día, máxima, mínima, media, lluvia, luz y el ITH (índice de temperatura y humedad) de cada hora,
 * resumido en el máximo del día, las horas con estrés por calor y la primera y la última de ellas. Devuelve [[fecha, tiempo]].
 */
async function pedirTiempo(url, ub, rango) {
  const r = await fetch(`${url}?latitude=${ub.lat}&longitude=${ub.lon}&daily=temperature_2m_max,temperature_2m_min,temperature_2m_mean,precipitation_sum,daylight_duration&hourly=temperature_2m,relative_humidity_2m&timezone=Europe%2FMadrid&${rango}`);
  if (!r.ok) return null;
  const j = await r.json();
  const horas = new Map();   // fecha → {ith, estres, desde, hasta}
  (j.hourly?.time ?? []).forEach((t, i) => {
    const temp = j.hourly.temperature_2m[i], hr = j.hourly.relative_humidity_2m[i];
    if (temp == null || hr == null) return;
    const v = ith(temp, hr), dia = t.slice(0, 10), hora = Number(t.slice(11, 13));
    const h = horas.get(dia) ?? { ith: -Infinity, estres: 0, desde: null, hasta: null };
    if (v > h.ith) h.ith = v;
    if (v >= ITH_ALERTA) { h.estres++; h.desde ??= hora; h.hasta = hora; }
    horas.set(dia, h);
  });
  const out = [];
  j.daily.time.forEach((t, i) => {
    const max = j.daily.temperature_2m_max[i];
    if (max == null) return;
    const h = horas.get(t);
    out.push([t, { max, min: j.daily.temperature_2m_min[i], media: j.daily.temperature_2m_mean?.[i] ?? null, lluvia: j.daily.precipitation_sum?.[i] ?? null, luz: j.daily.daylight_duration[i],
      ith: h && Number.isFinite(h.ith) ? h.ith : null, estres: h?.estres ?? 0, estresDesde: h?.desde ?? null, estresHasta: h?.hasta ?? null, fuente: 'open-meteo' }]);
  });
  return out;
}

/**
 * ITH (índice de temperatura y humedad, THI en inglés) de una hora, con la fórmula de Thom que usa el NRC (1971):
 * ITH = (1,8·T + 32) − (0,55 − 0,0055·HR)·(1,8·T − 26), T en °C y HR en %. Niveles del Livestock Weather Safety
 * Index (LCI, 1970), pensados para el ganado y usados también en avicultura como referencia orientativa.
 */
const ith = (t, hr) => 1.8 * t + 32 - (0.55 - 0.0055 * hr) * (1.8 * t - 26);
export const ITH_ALERTA = 75;
const ITH_NIVELES = [   // [desde, nombre, emoji, consejo]
  [84, 'emergencia', '🆘', 'Riesgo serio de golpe de calor: agua fresca abundante, sombra, ventilación y no molestarlas en las horas centrales.'],
  [79, 'peligro', '🥵', 'Estrés por calor: agua fresca y a la sombra, ventilación y comprobar que no jadean con las alas abiertas.'],
  [ITH_ALERTA, 'alerta', '🌡️', 'Calor con humedad: que no les falte agua fresca y tengan sombra.'],
  [-Infinity, 'normal', '🙂', ''],
];
export const nivelIth = (v) => ITH_NIVELES.find(([d]) => v >= d);
export const textoIth = (t) => {
  if (t.ith == null) return '';
  const [, nombre, emoji] = nivelIth(t.ith);
  return `${emoji} ITH máx. ${Math.round(t.ith)} (${nombre}${t.estres ? `, ${t.estres} h de estrés` : ''})`;
};

/** Previsión de hoy y mañana (Open-Meteo, servicio de previsión). No va a la caché del calendario: puede cambiar. */
export async function cargarPrevision(ub) {
  if (!ub) return [];
  try { return (await pedirTiempo('https://api.open-meteo.com/v1/forecast', ub, 'forecast_days=2')) ?? []; }
  catch { return []; }
}

const horasMinutos = (s) => { const m = Math.round(s / 60); return [Math.floor(m / 60), String(m % 60).padStart(2, '0')]; };
export const fmtLuz = (s) => { const [h, m] = horasMinutos(s); return `${h} h ${m} min`; };
const fmtLuzCorta = (s) => { const [h, m] = horasMinutos(s); return `${h}h ${m}min`; };   // celdas del calendario
export const fmtTemp = (t) => `${Math.round(t)}°`;
/** De dónde salen la temperatura y la humedad: el sensor de dentro del gallinero, la estación exterior, las dos u Open-Meteo. */
export function fuenteTiempo(t) {
  if (t.fuente !== 'estacion') return '🌐 Open-Meteo';
  const s = t.horasSensor, e = t.horas - s;
  const origen = s == null ? '📡 Estación del gallinero'      // enviado antes de la v192: no se sabe cuál
    : !s ? '📡 Estación exterior'
    : !e ? '🐔 Sensor del gallinero'
    : `🐔📡 Sensor del gallinero ${s} h, estación exterior ${e} h`;
  return origen + (t.parcial ? ' (hoy, hasta ahora)' : '');
}
/** «máx. 14° · media 9° · mín. 5°» (sin la media si no se sabe). */
export const textoTemp = (t) => `🌡️ máx. ${fmtTemp(t.max)}${t.media != null ? ` · media ${fmtTemp(t.media)}` : ''} · mín. ${fmtTemp(t.min)}`;
export const fmtLluvia = (mm) => `${mm.toLocaleString('es-ES', { maximumFractionDigits: 1 })} mm`;
/** «🌧️ 12,4 mm»; vacío si no llovió (menos de 0,1 mm) o no se sabe. */
export const textoLluvia = (t) => (t.lluvia >= 0.1 ? `🌧️ ${fmtLluvia(t.lluvia)}` : '');
export const textoTiempo = (t) => `${textoTemp(t)}${textoLluvia(t) ? ` · ${textoLluvia(t)}` : ''} · ☀️ ${fmtLuz(t.luz)} de luz${t.ith != null ? ` · ${textoIth(t)}` : ''}`;
