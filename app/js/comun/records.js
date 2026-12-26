// Récords de puesta: ventana que se abre desde «Mejor día», en Puestas.
import { api } from '../nucleo/api.js';
import { abrirVentana } from '../nucleo/componentes.js';
import { deIso, docenas, esc, fmtDias, fmtFecha, fmtNum, hoy, huevosTxt, nombreMes } from '../nucleo/util.js';

/** Récords de siempre (records_puesta() de gallinas_lib.php), no solo del periodo elegido en el filtro. */
export async function abrirRecords() {
  const { records: r } = await api('informes.php?tipo=records');
  const dec = (v, n) => v.toLocaleString('es-ES', { maximumFractionDigits: n });
  const item = (emoji, titulo, valor, cuando, notas) => `
    <div class="res-item"><span class="res-emoji">${emoji}</span><div class="record">
      <div class="res-tit">${titulo}</div>
      <div><b class="c-puesta">${valor}</b> · ${esc(cuando)}</div>
      ${notas.filter(Boolean).map((t) => `<div class="pequeno suave">${esc(t)}</div>`).join('')}</div></div>`;
  // Un periodo: media diaria (se puede comparar aunque los meses no tengan los mismos días) y cómo va el de ahora.
  const periodo = (emoji, titulo, p, cuando, ahora, otras) => {
    const h = hoy(), enCurso = p.desde <= h && h <= p.hasta;
    return item(emoji, titulo, huevosTxt(p.huevos), cuando, [
      titulo !== 'Mejor día' && `${docenas(p.huevos)} · ${dec(p.huevos / p.dias, 1)} al día en ${fmtDias(p.dias)} con huevos`,
      p.repetido > 0 && `Igualado ${p.repetido === 1 ? 'otra vez' : `otras ${fmtNum(p.repetido)} veces`}`,
      enCurso ? `${otras} en curso: el récord puede subir` : `${ahora}: ${huevosTxt(p.actual)}`,
    ]);
  };
  const mes = (f) => nombreMes(f).replace(/^./, (c) => c.toUpperCase());
  abrirVentana({
    titulo: '🏅 Récords de puesta',
    sub: 'De siempre, no solo del periodo elegido.',
    html: !r ? '<p class="vacio">Todavía no hay recogidas.</p>' : `
      ${periodo('☀️', 'Mejor día', r.dia, fmtFecha(r.dia.desde), 'Hoy', 'Día')}
      ${periodo('📅', 'Mejor semana', r.semana, `${deIso(r.semana.desde).toLocaleDateString('es-ES', { day: 'numeric', month: 'short' })} – ${fmtFecha(r.semana.hasta)}`, 'Esta semana', 'Semana')}
      ${periodo('🗓️', 'Mejor mes', r.mes, mes(r.mes.desde), 'Este mes', 'Mes')}
      ${periodo('🏆', 'Mejor año', r.anio, r.anio.desde.slice(0, 4), 'Este año', 'Año')}
      ${r.media7 ? item('🐔', 'Mejores 7 días por gallina', `${dec(r.media7.media7, 2)} huevos por gallina y día`, `los 7 días hasta el ${fmtFecha(r.media7.fecha)}`,
        [`Con ${fmtNum(r.media7.gallinas)} ${r.media7.gallinas === 1 ? 'gallina' : 'gallinas'}. Se puede comparar aunque cambie el número de gallinas.`]) : ''}
      ${item('🔥', 'Más días seguidos con huevos', fmtDias(r.racha.dias), `${fmtFecha(r.racha.desde)} – ${fmtFecha(r.racha.hasta)}`, [])}`,
  });
}
