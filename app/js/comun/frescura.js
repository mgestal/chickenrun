// Frescura de los huevos: grados y chips de edad.
import { deIso, diasDec, hoy } from '../nucleo/util.js';

/** Grados de frescura según los días desde la puesta (los recibidos, desde el día en que llegaron). */
export const FRESCURA = [
  { hasta: 2, clase: 'fr-recien', txt: 'Extrafrescos (recién puestos)' },
  { hasta: 9, clase: 'fr-extra', txt: 'Extrafrescos' },
  { hasta: 21, clase: 'fr-fresco', txt: 'Frescos estándar' },
  { hasta: 28, clase: 'fr-pronto', txt: 'Consumir pronto' },
  { hasta: Infinity, clase: 'fr-pasado', txt: 'Fuera de fecha preferente' },
];
export const edadHuevo = (f, ref = hoy()) => Math.max(0, Math.round((deIso(ref) - deIso(f)) / 864e5));
export const gradoFrescura = (f, ref) => { const e = edadHuevo(f, ref); return FRESCURA.find((g) => e <= g.hasta); };
export const edadTxt = (e) => (e === 0 ? 'de hoy' : e === 1 ? '1 día' : `${e} días`);

/**
 * Frescura de una salida el día que salió, según el huevo más antiguo que se llevó (v.lotes: {origen: [desde, hasta]},
 * reconstruido por el servidor con la simulación del stock). null en descartes o si no hay datos.
 */
export const frescuraSalida = (v) => {
  const lotes = Object.values(v.lotes ?? {});
  if (v.descarte || !lotes.length) return null;
  const desde = lotes.map((l) => l[0]).sort()[0];
  const edad = edadHuevo(desde, v.fecha);
  return { desde, edad, media: v.edad_media ?? null, ...FRESCURA.find((g) => edad <= g.hasta) };
};
export const chipFrescura = (fr, conEdad = true) => (fr ? `<span class="chip-fr ${fr.clase}" title="El huevo más antiguo tenía ${edadTxt(fr.edad)} al salir${fr.media !== null ? `; de media, ${diasDec(fr.media)}` : ''}">${fr.txt}${conEdad
  ? ` · ${edadTxt(fr.edad)}${fr.media !== null && fr.media !== fr.edad ? ` <span class="fr-media">(media ${diasDec(fr.media)})</span>` : ''}` : ''}</span>` : '');

/** Línea de la ventana de una salida: de qué días eran sus huevos (por origen) y cómo de frescos estaban al salir. */
export const lineaLotesSalida = (v) => {
  const fr = frescuraSalida(v);
  if (!fr) return '';
  const dm = (f) => deIso(f).toLocaleDateString('es-ES', { day: 'numeric', month: 'short' });
  const rango = ([a, b]) => (a === b ? `el ${dm(a)}` : `del ${dm(a)} al ${dm(b)}`);
  const partes = [['propios', 'puestos'], ['recibidos', 'recibidos']].filter(([o]) => v.lotes[o])
    .map(([o, t]) => `${t} ${rango(v.lotes[o])}`);
  return `<p class="pequeno linea-lotes">🥚 Huevos ${partes.join(' y ')} · el más antiguo tenía <b>${edadTxt(fr.edad)}</b> al salir${fr.media !== null && fr.media !== fr.edad ? ` y la media era de <b>${diasDec(fr.media)}</b>` : ''} ${chipFrescura(fr, false)}</p>`;
};

/** Chips de frescura (color por grado) para las tablas de Informes. */
const claseGrado = (e) => FRESCURA.find((x) => e <= x.hasta).clase;
const decEdad = (n) => n.toLocaleString('es-ES', { maximumFractionDigits: 1 });
export const chipEdad = (e, txt = `${decEdad(e)} d`) => (e == null ? '—' : `<span class="chip-fr ${claseGrado(e)}">${txt}</span>`);

/** Rango [más reciente, más antiguo]: el chip toma el color del extremo más viejo y cada extremo lleva el punto de su grado. */
export const chipRango = (rMin, rMax) => (rMin == null ? '—'
  : rMin === rMax ? chipEdad(rMin)
  : `<span class="chip-fr chip-rango ${claseGrado(rMax)}"><span class="${claseGrado(rMin)}">${decEdad(rMin)}</span>–<span class="${claseGrado(rMax)}">${decEdad(rMax)} d</span></span>`);
