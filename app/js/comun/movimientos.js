// Cómo se nombra cada movimiento: motivos de descarte, origen de una salida y entradas del diario.
import { docenas, euros, fmtNum, huevosTxt, nombreMes } from '../nucleo/util.js';
import { resultadoRevision } from './revision.js';

/** Texto del origen de una salida para las listas: « · 🔵 recibidos», « · 🥚 8 + 🔵 4» o nada (propios). */
export function origenSalidaTxt(v) {
  if (v.origen === 'mixto' && v.propios_fijos != null) return ` · 🥚 ${fmtNum(v.propios_fijos)} + 🔵 ${fmtNum(v.huevos - v.propios_fijos)}`;
  return v.origen === 'recibidos' ? ' · 🔵 recibidos' : '';
}

/** Texto de una entrada del diario: nota a mano o automática (gallinas, sacos abiertos). */
/** Las líneas del cierre de mes en el diario (la primera es también su texto corto, p. ej. en el calendario). */
export function lineasCierre(e) {
  const mes = nombreMes(e.mes + '-01').split(' ')[0];
  const doc = (h) => `${docenas(h)}`;
  const v = e.vendidos, i = e.ingresos_cent;
  const personas = e.personas.map((p) => `${p.nombre ? `${p.emoji} ${p.nombre}` : 'sin autor'} ${fmtNum(p.huevos)}`).join(' · ');
  return [
    `📊 Cierre de ${mes}: ${huevosTxt(e.huevos)} recogidos${e.huevos >= 12 ? ` (${doc(e.huevos)})` : ''}`,
    ...(personas ? [`👥 ${personas}`] : []),
    `💶 Vendidas ${doc(v.propios + v.recibidos)} (${doc(v.propios)} propias + ${doc(v.recibidos)} recibidas) · ingresado ${euros(i.propios + i.recibidos)} (${euros(i.propios)} propios + ${euros(i.recibidos)} recibidos)`,
    `🧾 Gastos: ${euros(e.coste_cent)} según consumo · ${euros(e.gastos_cent)} en total`,
  ];
}

export function textoDiario(e) {
  if (e.tipo === 'nota') return e.texto;
  if (e.tipo === 'mes') return lineasCierre(e)[0];
  if (e.tipo === 'limpieza') return `🧹 Limpieza del gallinero${e.limpieza.nota ? `: ${e.limpieza.nota}` : ''}`;
  if (e.tipo === 'revision') return `🔎 Revisión de stock: ${huevosTxt(e.revision.propios + e.revision.recibidos)}, ${resultadoRevision(e.revision)}`;
  if (e.tipo === 'gallinas') {
    const m = e.mov;
    const n = Math.abs(m.cantidad);
    const g = `${fmtNum(n)} ${n === 1 ? 'gallina' : 'gallinas'}`;
    const desc = m.descripcion ? `: ${m.descripcion}` : '';
    if (m.motivo === 'inicial' && m.cantidad > 0) return `🐔 Censo inicial: ${g}${m.descripcion ? ` · ${m.descripcion}` : ''}`;
    return `🐔 ${m.cantidad > 0 ? 'Alta' : 'Baja'} de ${g} (${m.motivo_txt.toLowerCase()})${desc}`;
  }
  if (e.tipo === 'gallo') {
    const g = e.gallo;
    const quien = g.nombre ? `el gallo ${g.nombre}` : 'un gallo';
    return e.baja ? `🐓 Ya no está ${quien} (${g.motivo_txt.toLowerCase()})` : `🐓 Llega ${quien}${g.descripcion ? `: ${g.descripcion}` : ''}`;
  }
  if (e.tipo === 'descarte') {
    const v = e.venta;
    return `🗑️ Descartados ${huevosTxt(v.huevos)}${v.origen === 'recibidos' ? ' recibidos' : v.origen === 'mixto' && v.propios_fijos != null ? ` (${fmtNum(v.propios_fijos)} propios y ${fmtNum(v.huevos - v.propios_fijos)} recibidos)` : ''} (${e.motivo_txt.toLowerCase()})${v.nota ? `: ${v.nota}` : ''}`;
  }
  const g = e.gasto;
  const desc = g.descripcion ? `: ${g.descripcion}` : '';
  return e.saneamiento ? `🧽 Saneamiento del gallinero${desc}` : `🌾 Abierto un saco de ${g.categoria.toLowerCase()}${desc}`;
}

export const MOTIVOS_DESCARTE = { pasado: 'Fuera de fecha preferente', roto: 'Roto', sucio: 'Sucio', animales: 'Para los animales', otro: 'Otro' };   // como en comun.php
export const motivoDescarte = (k) => MOTIVOS_DESCARTE[k] ?? k ?? '';
