// Puestas → 🌤️ Puestas, temperatura y luz: gráfica, correlaciones y estrés por calor.
import { api } from '../nucleo/api.js';
import { correlacionIntervalo, diasDeReparto } from '../nucleo/estadistica.js';
import { estado } from '../nucleo/estado.js';
import {
  claveGrupo, dibujarGraficos, escalaNice, etiquetasGrupo, granularidad, registrarGrafica, rutaBarra,
} from '../nucleo/graficas.js';
import { $, $$, diaMes, diasEntre, esc, hoy, huevosTxt, sumarDias } from '../nucleo/util.js';
import { abrirDispersion } from './dispersion.js';
import { cargarTiempo, fmtLluvia, fmtLuz, fmtTemp, ITH_ALERTA, nivelIth, textoIth } from './tiempo.js';
import { activarViolines, htmlViolines } from './violin.js';

/**
 * Tarjeta de Puestas (para todos los usuarios): evolución de las puestas junto a la temperatura (máxima y mínima) y las horas de luz.
 * Se pinta vacía y se rellena sola (rellenarClima), porque el tiempo llega de Open-Meteo desde el navegador
 * (cargarTiempo, la misma caché que el calendario) y no debe retrasar el resto de Puestas.
 */
export const htmlClima = () => `
    <section class="tarjeta bloque" data-clima>
      <h2>🌤️ Puestas, temperatura y luz</h2>
      <p class="pequeno suave">Cargando el tiempo…</p>
    </section>`;

/** Un registro por día entre desde y hasta: huevos, gallinas, huevos por gallina (null sin gallinas) y el tiempo, si lo hay. */
function diasClima(dias, desde, hasta) {
  const out = [];
  for (let d = desde; d <= hasta; d = sumarDias(d, 1)) {
    const [huevos, gallinas] = dias[d] ?? [0, 0];
    const t = estado.tiempo.get(d);
    out.push({ fecha: d, huevos, gallinas, tasa: gallinas > 0 ? huevos / gallinas : null,
      max: t?.max ?? null, min: t?.min ?? null, media: t?.media ?? null, lluvia: t?.lluvia ?? null, luz: t ? t.luz / 3600 : null, ith: t?.ith ?? null });
  }
  return out;
}

/** Temperatura media del día o, si no se conoce, la mitad entre la máxima y la mínima; null sin datos. */
const tempMedia = (d) => d.media ?? (d.max === null || d.min === null ? null : (d.max + d.min) / 2);
const grados = (v) => `${v.toLocaleString('es-ES', { maximumFractionDigits: 1 })} °C`;
const horaEje = (v) => { const m = Math.round(v * 60); return `${Math.floor(m / 60)} h${m % 60 ? ` ${String(m % 60).padStart(2, '0')}` : ''}`; };   // 9,25 → 9 h 15
const TEMPERATURA = { unidad: ' en °C', fmt: grados, fmtEje: (v) => `${v}°`, pasos: [1, 2, 5, 10], salto: 5, saltoTxt: '5 grados más' };
/**
 * Factores que se comparan con la puesta. La temperatura media es la del día entero; si falta (envíos de la
 * estación anteriores a la v169), la mitad entre la máxima y la mínima.
 * El resto de los campos son para la gráfica de puntos (dispersion.js).
 */
const CLIMA_FACTORES = [
  { nombre: '☀️ Horas de luz', eje: 'Horas de luz', texto: 'las horas de luz', valor: (d) => d.luz, fmt: (v) => fmtLuz(v * 3600), fmtEje: horaEje, pasos: [1 / 12, 1 / 6, 1 / 4, 1 / 2, 1, 2], salto: 1, saltoTxt: 'hora más de luz' },
  { nombre: '🌡️ Temp. máxima', eje: 'Temperatura máxima (°C)', texto: 'la temperatura máxima', valor: (d) => d.max, ...TEMPERATURA },
  { nombre: '🌡️ Temp. media', eje: 'Temperatura media (°C)', texto: 'la temperatura media', valor: tempMedia, ...TEMPERATURA },
  { nombre: '🌡️ Temp. mínima', eje: 'Temperatura mínima (°C)', texto: 'la temperatura mínima', valor: (d) => d.min, ...TEMPERATURA },
  { nombre: '🥵 ITH máximo', eje: 'ITH máximo', texto: 'el ITH máximo', valor: (d) => d.ith, fmt: (v) => String(Math.round(v)), fmtEje: String, pasos: [1, 2, 5, 10], salto: 5, saltoTxt: '5 puntos más de ITH' },
  { nombre: '🌧️ Lluvia', eje: 'Lluvia del día (mm)', texto: 'la lluvia', unidad: ' en mm', valor: (d) => d.lluvia, fmt: fmtLluvia, fmtEje: (v) => v.toLocaleString('es-ES', { maximumFractionDigits: 1 }), pasos: [0.2, 0.5, 1, 2, 5, 10, 20], salto: 10, saltoTxt: '10 mm más de lluvia' },
];
const CLIMA_MIN_DIAS = 14;

/** Relación día a día de los huevos por gallina con cada factor: {n, factores: [{factor, puntos, c (correlación o null)}]} (null con menos de CLIMA_MIN_DIAS días). */
function correlacionesClima(dias) {
  const ok = dias.filter((d) => d.tasa !== null && d.max !== null);
  if (ok.length < CLIMA_MIN_DIAS) return null;
  return { n: ok.length, factores: CLIMA_FACTORES.map((factor) => {
    const puntos = ok.filter((d) => factor.valor(d) !== null).map((d) => ({ ...d, x: factor.valor(d) }));
    return { factor, puntos, c: puntos.length < CLIMA_MIN_DIAS ? null
      : correlacionIntervalo(puntos.map((d) => d.fecha), puntos.map((d) => d.x), puntos.map((d) => d.tasa)) };
  }) };
}

/**
 * Días con estrés por calor (ITH máximo ≥ ITH_ALERTA) y huevos por gallina esos días, el día siguiente (el calor suele
 * notarse con retraso) y el resto de días. null si no hay datos del ITH.
 */
function estresCalor(dias) {
  const ok = dias.filter((d) => d.tasa !== null && d.ith !== null);
  if (!ok.length) return null;
  const caliente = new Set(ok.filter((d) => d.ith >= ITH_ALERTA).map((d) => d.fecha));
  const media = (l) => (l.length ? l.reduce((a, d) => a + d.tasa, 0) / l.length : null);
  const esos = ok.filter((d) => caliente.has(d.fecha));
  const despues = ok.filter((d) => !caliente.has(d.fecha) && caliente.has(sumarDias(d.fecha, -1)));
  const resto = ok.filter((d) => !caliente.has(d.fecha) && !caliente.has(sumarDias(d.fecha, -1)));
  return { n: ok.length, dias: esos.length, peor: esos.length ? nivelIth(Math.max(...esos.map((d) => d.ith))) : null,
    esos: media(esos), despues: media(despues), nDespues: despues.length, resto: media(resto) };
}

/** Bloque de la tarjeta del clima: días de estrés por calor del periodo y de los 12 meses, con la puesta esos días frente al resto. */
const ESTRES_MIN_DIAS = 3;

function htmlEstresCalor(eP, eA, tituloA) {
  if (!eP && !eA) return '';
  const num = (v) => (v === null ? '—' : v.toLocaleString('es-ES', { maximumFractionDigits: 2, minimumFractionDigits: 2 }));
  const linea = (titulo, e) => {
    if (!e) return '';
    if (!e.dias) return `<li><b>${esc(titulo)}</b>: ningún día con estrés por calor.</li>`;
    const cab = `<b>${esc(titulo)}</b>: ${e.dias} ${e.dias === 1 ? 'día' : 'días'} con estrés por calor (el peor, en ${esc(e.peor[1])})`;
    if (e.dias < ESTRES_MIN_DIAS) return `<li>${cab}. Hacen falta ${ESTRES_MIN_DIAS} o más para comparar la puesta.</li>`;
    return `<li>${cab}. Huevos por gallina: <b>${num(e.esos)}</b> esos días${e.nDespues ? `, <b>${num(e.despues)}</b> al día siguiente` : ''} y <b>${num(e.resto)}</b> el resto.</li>`;
  };
  return `<h3 class="clima-estres-t">🥵 Estrés por calor</h3>
    <ul class="pequeno clima-estres">${linea('Este periodo', eP)}${linea(tituloA, eA)}</ul>
    <p class="pequeno suave">ITH: índice de temperatura y humedad, con la temperatura y la humedad de cada hora. Con ${ITH_ALERTA} o más hay alerta; con 79, peligro, y con 84, emergencia. Son niveles de referencia para el ganado y en las gallinas son orientativos: cada raza y cada gallinero aguantan distinto.</p>`;
}

/** ¿Queda el intervalo del 95 % a un lado del 0? */
const esClaro = (c) => c.desde > 0 || c.hasta < 0;

/** Barras de la relación con cada factor (al pulsarlas, su gráfica de puntos): de −1 a 1 desde el centro, con el intervalo del 95 % encima. En gris si el intervalo pasa por 0. */
function htmlBarrasClima(rel) {
  const num = (v) => v.toLocaleString('es-ES', { maximumFractionDigits: 2, minimumFractionDigits: 2 }).replace('-', '−');
  const signo = (v) => (v > 0 ? '+' : '') + num(v);
  const pos = (v) => (50 + v * 50).toFixed(1);
  const filas = rel.factores.map(({ factor: { nombre }, c }, i) => {
    if (!c) return '';
    const claro = esClaro(c);
    const a = Math.abs(c.r);
    const fuerza = !claro ? 'no concluyente' : a < 0.2 ? 'muy débil' : a < 0.4 ? 'débil' : a < 0.6 ? 'moderada' : 'fuerte';
    const tit = `${nombre}: ${signo(c.r)}, ${fuerza}; intervalo del 95 %, de ${signo(c.desde)} a ${signo(c.hasta)}; ${c.n} días`;
    return `<li><button type="button" class="cr-fila" data-factor="${i}" title="${esc(tit)}. Pulsa para ver los días" aria-label="${esc(tit)}. Ver la gráfica de puntos">
        <span class="cr-nombre">${esc(nombre)} <span class="ver-graf" aria-hidden="true">›</span><small>de ${signo(c.desde)} a ${signo(c.hasta)}</small></span>
        <span class="cr-pista" aria-hidden="true"><i class="cr-barra ${!claro ? 'dudosa' : c.r > 0 ? 'sube' : 'baja'}" style="left:${pos(Math.min(0, c.r))}%;width:${(a * 50).toFixed(1)}%"></i><i class="cr-ic" style="left:${pos(c.desde)}%;width:${((c.hasta - c.desde) * 50).toFixed(1)}%"></i></span>
        <span class="cr-valor"><b>${signo(c.r)}</b><small>${fuerza}</small></span></button></li>`;
  }).join('');
  return `<ul class="cr-lista">${filas}</ul>
    <div class="cr-ley pequeno suave"><span><i class="baja"></i>Menos huevos cuanto más sube</span><span><i class="sube"></i>Más huevos cuanto más sube</span><span><i class="dudosa"></i>No concluyente</span><span><i class="ic"></i>Intervalo del 95 %</span></div>`;
}

/** Puestas y censo por día (informes.php?tipo=clima), con el tiempo del periodo y del último año ya en estado.tiempo si hay ubicación. */
export async function cargarClima(f) {
  const cl = await api(`informes.php?tipo=clima&desde=${f.desde}&hasta=${f.hasta}`);
  estado.ubicacion = cl.ubicacion;
  const { periodo: pe, anual: an } = cl;
  if (cl.ubicacion && an) {
    await cargarTiempo(cl.ubicacion, pe && pe.desde < an.desde ? pe.desde : an.desde, pe && pe.hasta > an.hasta ? pe.hasta : an.hasta);
  }
  return cl;
}

/** sec: el hueco de htmlClima(). clima: promesa de cargarClima(f). */
export async function rellenarClima(sec, clima) {
  const poner = (html) => { sec.innerHTML = `<h2>🌤️ Puestas, temperatura y luz</h2>${html}`; };
  try {
    const cl = await clima;
    if (!cl.ubicacion) {
      poner(estado.admin
        ? '<p class="pequeno suave">Para ver la temperatura y las horas de luz, indica la ubicación del gallinero en <a href="#ajustes">Ajustes</a> → 🐔 Gallinero.</p>'
        : '<p class="pequeno suave">Para ver la temperatura y las horas de luz, un administrador tiene que indicar la ubicación del gallinero.</p>');
      return;
    }
    if (!cl.periodo) { poner('<p class="vacio">No hay puestas en este periodo.</p>'); return; }
    const { periodo: pe, anual: an } = cl;

    const { desde, hasta } = pe;
    const dias = diasClima(cl.dias, desde, hasta);
    if (!dias.some((d) => d.max !== null)) { poner('<p class="pequeno suave">No se ha podido cargar el tiempo (¿sin conexión?). Vuelve a intentarlo más tarde.</p>'); return; }

    // Por día hasta 2 meses; si no, medias por semana o por mes. Huevos por gallina = huevos ÷ gallina-días.
    const gran = granularidad(desde, hasta);
    const variosMeses = desde.slice(0, 7) !== hasta.slice(0, 7), variosAnios = desde.slice(0, 4) !== hasta.slice(0, 4);
    const grupos = new Map();
    for (const d of dias) {
      const k = claveGrupo(d.fecha, gran);
      if (!grupos.has(k)) grupos.set(k, { k, huevos: 0, gdias: 0, n: 0, nt: 0, max: 0, min: 0, med: 0, luz: 0, ni: 0, ith: 0, estres: 0 });
      const g = grupos.get(k);
      g.n++; g.huevos += d.huevos; g.gdias += d.gallinas;
      if (d.max !== null) { g.nt++; g.max += d.max; g.min += d.min; g.med += tempMedia(d); g.luz += d.luz; }
      if (d.ith !== null) { g.ni++; g.ith += d.ith; if (d.ith >= ITH_ALERTA) g.estres++; }
    }
    const media = gran !== 'dia';
    const puntos = [...grupos.values()].map((g) => ({
      ...etiquetasGrupo(g.k, gran, variosMeses, variosAnios),
      tasa: g.gdias ? g.huevos / g.gdias : null, huevos: g.huevos, gallinas: g.gdias / g.n,
      max: g.nt ? g.max / g.nt : null, min: g.nt ? g.min / g.nt : null, med: g.nt ? g.med / g.nt : null, luz: g.nt ? g.luz / g.nt : null,
      ith: g.ni ? g.ith / g.ni : null, estres: g.estres,
    }));

    // Relación día a día: el periodo del filtro y los últimos 12 meses (o desde la primera puesta)
    const rP = correlacionesClima(dias);
    const rA = correlacionesClima(diasClima(cl.dias, an.desde, an.hasta));
    const doce = diasEntre(an.desde, an.hasta) >= 364;
    const tituloA = doce ? 'Últimos 12 meses' : `Desde el ${diaMes(an.desde)}`;   // 12 meses o desde la primera puesta
    let relacion;
    const porTramo = {};   // tramo → {titulo, rel}, para abrir la gráfica de puntos de un factor
    if (rP || rA) {
      const mismo = desde === an.desde && hasta === an.hasta;
      const tramos = [['anual', tituloA, rA, an.desde, an.hasta], ...(mismo ? [] : [['periodo', 'Este periodo', rP, desde, hasta]])];
      for (const [k, titulo, rel] of tramos) porTramo[k] = { titulo, rel };
      const ver = tramos.find(([k, , r]) => k === estado.climaTramo && r)?.[0] ?? tramos.find(([, , r]) => r)[0];
      const menosDeUnAnio = ([, , , a, b]) => diasEntre(a, b) < 364;
      relacion = `<h3 class="clima-estres-t">🔎 Qué acompaña a la puesta</h3>
        <p class="pequeno">Relación día a día de los huevos por gallina con cada factor, de −1 a +1 (0 = ninguna). Pulsa un factor para ver sus días en una gráfica de puntos.</p>
        ${tramos.length > 1 ? `<div class="chips">${tramos.map(([k, t, r]) => `<button type="button" class="chip ${k === ver ? 'activo' : ''}" data-accion="clima-tramo" data-tramo="${k}" aria-pressed="${k === ver}" ${r ? '' : `disabled title="Hacen falta ${CLIMA_MIN_DIAS} días o más"`}>${esc(t)}${r ? ` · ${r.n} días` : ''}</button>`).join('')}</div>` : ''}
        ${tramos.filter(([, , r]) => r).map((t) => `<div data-clima-tramo="${t[0]}" ${t[0] === ver ? '' : 'hidden'}>
          ${tramos.length > 1 ? '' : `<p class="pequeno suave">${esc(t[1])} · ${t[2].n} días</p>`}
          ${htmlBarrasClima(t[2])}
          ${menosDeUnAnio(t) ? '<p class="pequeno cr-aviso">⚠️ Con menos de un año de datos, estas cifras pueden engañar: la luz, la temperatura y la edad de las gallinas cambian a la vez con las semanas y no se pueden separar.</p>' : ''}</div>`).join('')}
        <p class="pequeno suave">La línea fina es el intervalo del 95 %: el margen en el que puede estar el valor real. Si pasa por 0, no se puede decir que haya relación. La temperatura media es la de todo el día${[...estado.tiempo].some(([f, t]) => f >= an.desde && f <= an.hasta && t.media == null) ? '; en los días en que no se conoce, la mitad entre la máxima y la mínima' : ''}. Que dos cosas vayan juntas no quiere decir que una cause la otra.${mismo || rP ? '' : ` Para ver las de este periodo hacen falta ${CLIMA_MIN_DIAS} días o más.`}</p>`;
    } else relacion = `<p class="pequeno suave">Con ${CLIMA_MIN_DIAS} días o más se calcula también cuánto se relacionan las puestas con cada factor.</p>`;

    const cfg = { puntos, media, dibujar: dibujarClima };
    const id = registrarGrafica(cfg);
    const ayer = sumarDias(hoy(), -1), fin = an.hasta < ayer ? an.hasta : ayer;
    const violines = htmlViolines(diasDeReparto(cl.dias, an.desde, fin), cl.dias[fin]?.[1] ?? 0);
    poner(`
      <p class="g-sub">${media ? `Medias de cada ${gran === 'semana' ? 'semana' : 'mes'}` : 'Por día'}: huevos por gallina (barras), horas de luz y temperaturas máxima, media y mínima (de la estación del gallinero; los días sin ella, de Open-Meteo), cada una con su escala.</p>
      <div class="grafico grafico-clima" data-grafico="${id}" role="img" aria-label="Huevos por gallina, horas de luz y temperaturas máxima, media y mínima"></div>
      <div class="g-leyenda"><span><i class="m1"></i>Huevos por gallina${media ? ' y día' : ''}</span><span><i class="m-luz"></i>Horas de luz</span><span><i class="m-max"></i>Máxima</span><span><i class="m-media"></i>Media</span><span><i class="m-min"></i>Mínima</span></div>
      ${relacion}
      ${violines}
      ${htmlEstresCalor(estresCalor(dias), estresCalor(diasClima(cl.dias, an.desde, an.hasta)), tituloA)}`);
    dibujarGraficos(sec);
    activarViolines(sec, dibujarGraficos);
    $$('[data-factor]', sec).forEach((b) => b.addEventListener('click', () => {
      const { titulo, rel } = porTramo[b.closest('[data-clima-tramo]').dataset.climaTramo];
      const x = rel.factores[b.dataset.factor];
      abrirDispersion({ ...x, claro: esClaro(x.c), tramo: titulo });
    }));
  } catch (e) {
    if (e.status !== 401) poner(`<p class="error">${esc(e.message)}</p>`);
  }
}

/** Un panel con tres escalas: huevos por gallina (barras, izquierda), horas de luz (desde 6 h) y °C (derecha). */
function dibujarClima(cont, cfg) {
  const P = cfg.puntos, n = P.length;
  const W = Math.max(260, cont.clientWidth || 320);
  const m = { l: 36, r: 64 };
  const a1 = 22, h1 = 230, H = a1 + h1 + 24;
  const pw = W - m.l - m.r, slot = pw / Math.max(1, n);
  const xc = (i) => m.l + slot * i + slot / 2;
  const num = (v, d = 2) => v.toLocaleString('es-ES', { maximumFractionDigits: d });
  const val = (k) => P.map((p) => p[k]).filter((v) => v !== null);
  const abajo = a1 + h1;

  // Escalas: huevos por gallina (izquierda), luz de 6 h a 16 h o más (derecha), °C (derecha, fuera)
  const { paso: pH, tope: tH } = escalaNice(Math.max(0.1, ...val('tasa')), 5, 0.05);
  const yH = (v) => abajo - (v / tH) * h1;
  const lMin = 6, lMax = Math.max(16, Math.ceil(Math.max(...val('luz'))));
  const yL = (v) => abajo - ((v - lMin) / (lMax - lMin)) * h1;
  const pasoT = (Math.max(...val('max')) - Math.min(...val('min'))) > 25 ? 10 : 5;
  const tMin = Math.floor(Math.min(...val('min')) / pasoT) * pasoT, tMax = Math.max(tMin + pasoT, Math.ceil(Math.max(...val('max')) / pasoT) * pasoT);
  const yT = (v) => abajo - ((v - tMin) / (tMax - tMin)) * h1;
  const xL = W - m.r + 5, xT = W - 4;

  let s = `<svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" aria-hidden="true">`;
  s += `<text class="g-eje clima-h-eje" x="2" y="11">🥚/gallina</text>`;
  s += `<text class="g-eje clima-luz-eje" x="${xL}" y="11">luz</text><text class="g-eje clima-t-eje" x="${xT}" y="11" text-anchor="end">°C</text>`;
  for (let v = 0; v <= tH + 1e-9; v += pH) {
    s += `<line class="${v === 0 ? 'g-base' : 'g-grid'}" x1="${m.l}" x2="${W - m.r}" y1="${yH(v)}" y2="${yH(v)}"/>`;
    s += `<text class="g-eje clima-h-eje" x="${m.l - 5}" y="${yH(v) + 4}" text-anchor="end">${esc(num(v))}</text>`;
  }
  for (let v = lMin; v <= lMax; v += 2) s += `<text class="g-eje clima-luz-eje" x="${xL}" y="${yL(v) + 4}">${v}h</text>`;
  for (let v = tMin; v <= tMax; v += pasoT) s += `<text class="g-eje clima-t-eje" x="${xT}" y="${yT(v) + 4}" text-anchor="end">${v}°</text>`;
  if (tMin < 0 && tMax > 0) s += `<line class="clima-cero" x1="${m.l}" x2="${W - m.r}" y1="${yT(0)}" y2="${yT(0)}"/>`;
  const cada = Math.max(1, Math.ceil(n / Math.max(1, Math.floor(pw / 46))));
  P.forEach((p, i) => { if (i % cada === 0) s += `<text class="g-eje" x="${xc(i)}" y="${H - 6}" text-anchor="middle">${esc(p.corto)}</text>`; });
  s += `<rect class="g-hover" y="${a1}" height="${h1}" width="${slot}" x="0" visibility="hidden"/>`;

  // Banda entre mínima y máxima, detrás de todo
  const tramo = P.map((p, i) => (p.max === null ? null : i)).filter((i) => i !== null);
  if (tramo.length > 1) s += `<path class="clima-banda" d="M${tramo.map((i) => `${xc(i).toFixed(1)},${yT(P[i].max).toFixed(1)}`).join('L')}L${[...tramo].reverse().map((i) => `${xc(i).toFixed(1)},${yT(P[i].min).toFixed(1)}`).join('L')}Z"/>`;
  // Huevos por gallina: barras (o área si no caben)
  const barW = Math.min(18, slot - 2);
  if (barW >= 2) P.forEach((p, i) => { if (p.tasa > 0) s += `<path class="g-bar clima-barra" d="${rutaBarra(xc(i) - barW / 2, yH(p.tasa), barW, yH(0))}"/>`; });
  else {
    const pts = P.map((p, i) => `${xc(i).toFixed(1)},${yH(p.tasa ?? 0).toFixed(1)}`);
    s += `<path class="g-area" d="M${xc(0)},${yH(0)}L${pts.join('L')}L${xc(n - 1)},${yH(0)}Z"/><path class="g-linea" d="M${pts.join('L')}"/>`;
  }
  // Líneas (saltando los días sin datos)
  const linea = (k, y, clase) => {
    let d = '', pluma = 'M';
    P.forEach((p, i) => { if (p[k] === null) { pluma = 'M'; return; } d += `${pluma}${xc(i).toFixed(1)},${y(p[k]).toFixed(1)}`; pluma = 'L'; });
    return d ? `<path class="${clase}" d="${d}"/>` : '';
  };
  s += linea('max', yT, 'clima-max') + linea('med', yT, 'clima-media') + linea('min', yT, 'clima-min') + linea('luz', yL, 'clima-luz');
  s += '</svg><div class="g-tip" hidden></div>';
  cont.innerHTML = s;

  const svg = $('svg', cont), tip = $('.g-tip', cont), hov = $('.g-hover', svg);
  const ocultar = () => { tip.hidden = true; hov.setAttribute('visibility', 'hidden'); };
  const mover = (ev) => {
    const r = svg.getBoundingClientRect();
    const i = Math.floor((ev.clientX - r.left - m.l) / slot);
    if (i < 0 || i >= n) return ocultar();
    const p = P[i];
    hov.setAttribute('x', m.l + slot * i);
    hov.setAttribute('visibility', 'visible');
    const huevos = p.tasa === null ? '🥚 Sin gallinas en el censo'
      : `🥚 ${esc(num(p.tasa))} huevos por gallina${cfg.media ? ' y día' : ''}<br><span class="suave">${cfg.media ? `${esc(huevosTxt(p.huevos))} · ${esc(num(p.gallinas, 1))} gallinas de media` : `${esc(huevosTxt(p.huevos))} · ${p.gallinas} gallinas`}</span>`;
    tip.innerHTML = `<b>${esc(p.largo)}</b><br>${huevos}`
      + (p.max === null ? '<br>Sin datos del tiempo' : `<br>🌡️ máx. ${esc(fmtTemp(p.max))} · media ${esc(fmtTemp(p.med))} · mín. ${esc(fmtTemp(p.min))}<br>☀️ ${esc(fmtLuz(p.luz * 3600))} de luz`)
      + (p.ith === null ? '' : cfg.media ? `<br>🥵 ITH máx. medio ${Math.round(p.ith)}${p.estres ? ` · ${p.estres} ${p.estres === 1 ? 'día' : 'días'} de estrés` : ''}` : `<br>${esc(textoIth({ ith: p.ith, estres: 0 }))}`);
    tip.hidden = false;
    tip.style.left = `${Math.min(W - tip.offsetWidth, Math.max(0, xc(i) - tip.offsetWidth / 2))}px`;
    tip.style.top = `${a1}px`;
  };
  svg.addEventListener('pointermove', mover);
  svg.addEventListener('pointerdown', mover);
  svg.addEventListener('pointerleave', ocultar);
}
