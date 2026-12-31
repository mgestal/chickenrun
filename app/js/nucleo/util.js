// Utilidades sin estado: DOM, fechas, números, importes y avisos.

export const $ = (s, el = document) => el.querySelector(s);
export const $$ = (s, el = document) => [...el.querySelectorAll(s)];

export const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const pad = (n) => String(n).padStart(2, '0');
export const iso = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const deIso = (s) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
export const hoy = () => iso(new Date());
export const sumarDias = (s, n) => { const d = deIso(s); d.setDate(d.getDate() + n); return iso(d); };
export const sumarMeses = (s, n) => { const d = deIso(s); return iso(new Date(d.getFullYear(), d.getMonth() + n, 1)); };
export const inicioMes = (s) => s.slice(0, 8) + '01';
export const finMes = (s) => { const d = deIso(s); return iso(new Date(d.getFullYear(), d.getMonth() + 1, 0)); };
export const lunesDe = (s) => { const d = deIso(s); d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); return iso(d); };

export const fmtFecha = (s) => deIso(s).toLocaleDateString('es-ES', { day: 'numeric', month: 'short', year: 'numeric' });
export const diaMes = (s) => deIso(s).toLocaleDateString('es-ES', { day: 'numeric', month: 'short' });
export const fmtFechaCorta = (s) => deIso(s).toLocaleDateString('es-ES', { weekday: 'short', day: 'numeric', month: 'short' });
export const fmtNum = (n) => Number(n).toLocaleString('es-ES');

export const euros = (c) => (Number(c) / 100).toLocaleString('es-ES', { style: 'currency', currency: 'EUR' });
export const eurosPlano = (c) => (Number(c) / 100).toLocaleString('es-ES', { minimumFractionDigits: 2, maximumFractionDigits: 2, useGrouping: false });

/** "12,50" | "12.5" | "12" | "1.234,50" → céntimos (int) o null. */
export function parseEuros(texto) {
  let s = String(texto).trim().replace(/[\s€]/g, '');
  if (s.includes(',') && s.includes('.')) s = s.replace(/\./g, '');
  s = s.replace(',', '.');
  if (!/^\d+(\.\d{1,2})?$/.test(s)) return null;
  return Math.round(parseFloat(s) * 100);
}

/** Huevos → texto en docenas: 12 → "1 doc.", 6 → "½ doc.", 18 → "1½ doc.", 15 → "1 doc. + 3". */
export function docenas(h) {
  h = Number(h);
  const d = Math.floor(h / 12), r = h % 12;
  if (r === 0) return `${d} doc.`;
  if (r === 6) return `${d > 0 ? d : ''}½ doc.`;
  if (d === 0) return `${r} ${r === 1 ? 'huevo' : 'huevos'}`;
  return `${d} doc. + ${r}`;
}

export const huevosTxt = (h) => `${fmtNum(h)} ${Number(h) === 1 ? 'huevo' : 'huevos'}`;

/** Un total en docenas, en HTML, con las unidades en pequeño: 99 → «8 doc. + 3 🥚», 78 → «6½ doc.». Si no llega a la docena, «9 huevos». */
export function htmlDocenas(h) {
  h = Number(h);
  if (h < 12) return `${fmtNum(h)}<small> ${h === 1 ? 'huevo' : 'huevos'}</small>`;
  const d = fmtNum(Math.floor(h / 12)), r = h % 12;
  if (r === 0 || r === 6) return `${d}${r ? '½' : ''}<small> doc.</small>`;
  return `${d}<small> doc. + </small>${r}<small> <span role="img" aria-label="${r === 1 ? 'huevo' : 'huevos'}">🥚</span></small>`;
}
/** Clases de una tarjeta con htmlDocenas(): más pequeña desde las 100 docenas, para que quepa en una línea. */
export const claseDocenas = (h) => `val val-doc${Number(h) >= 1200 ? ' largo' : ''}`;
/** Lo que va debajo de htmlDocenas(): «99 huevos»; vacío si no llega a la docena, porque ya lo dice arriba. */
export const huevosDebajo = (h) => (Number(h) >= 12 ? huevosTxt(h) : '');

export function aviso(msg, mal = false) {
  const el = document.createElement('div');
  el.className = 'aviso' + (mal ? ' mal' : '');
  el.textContent = msg;
  $('#avisos').append(el);
  setTimeout(() => el.remove(), mal ? 5000 : 2600);
}

/** Ganadores de un día resuelto de «adivina»: los de más puntos o, si nadie puntuó, los que más se acercaron. */
export const dec = (x, n = 1) => Number(x).toLocaleString('es-ES', { maximumFractionDigits: n });

/** Años con un decimal como mucho: «1 año», «2,5 años». */
export function fmtAnios(a) {
  const t = Number(a).toLocaleString('es-ES', { maximumFractionDigits: 1 });
  return `${t} ${t === '1' ? 'año' : 'años'}`;
}

export const nombreMes = (f) => deIso(f.length === 7 ? f + '-01' : f).toLocaleDateString('es-ES', { month: 'long', year: 'numeric' });

export const diasDec = (n) => `${n.toLocaleString('es-ES', { maximumFractionDigits: 1 })} ${n === 1 ? 'día' : 'días'}`;

export const fmtDias = (n) => `${fmtNum(n)} ${Number(n) === 1 ? 'día' : 'días'}`;

export const fechaTabla = (f) => (f ? deIso(f).toLocaleDateString('es-ES', { day: 'numeric', month: 'short' }) : '—');
export const cadaDias = (d) => (d === null || d === undefined ? '—' : `${d.toLocaleString('es-ES', { maximumFractionDigits: 1 })} d`);

export const kgTxt = (v, d = 2) => `${v.toLocaleString('es-ES', { maximumFractionDigits: d, minimumFractionDigits: d })} kg`;

export const diasEntre = (a, b) => Math.round((deIso(b) - deIso(a)) / 864e5);

/** Tiempo desde un día: «1 año y 3 meses», «8 meses» o, con menos de dos meses, en días. */
export function edadTexto(desde) {
  const a = deIso(desde), b = deIso(hoy());
  const meses = (b.getFullYear() - a.getFullYear()) * 12 + b.getMonth() - a.getMonth() - (b.getDate() < a.getDate() ? 1 : 0);
  if (meses < 2) return fmtDias(diasEntre(desde, hoy()));
  const an = Math.floor(meses / 12), m = meses % 12;
  return [an && `${an} ${an === 1 ? 'año' : 'años'}`, m && `${m} ${m === 1 ? 'mes' : 'meses'}`].filter(Boolean).join(' y ');
}

/** Google Maps en un punto; '' si falta una coordenada o no es válida. Admite la coma decimal («40,4168»). */
export function urlMapa(lat, lon) {
  const num = (x) => { const t = String(x ?? '').trim().replace(',', '.'); return t === '' ? NaN : Number(t); };
  const a = num(lat), b = num(lon);
  return Math.abs(a) <= 90 && Math.abs(b) <= 180 ? `https://www.google.com/maps/search/?api=1&query=${a},${b}` : '';
}
