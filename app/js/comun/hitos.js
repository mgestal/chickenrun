// Hitos del gallinero en las gráficas de Puestas: sacos de pienso, limpiezas y altas y bajas.
import { diasEntre, fmtFechaCorta } from '../nucleo/util.js';

// Hitos del diario que se marcan en las gráficas con una línea vertical (hitos_puesta() de diario_lib.php).
const HITOS = {
  pienso: { emoji: '🌾', nombre: 'saco de pienso abierto' },
  limpieza: { emoji: '🧹', nombre: 'limpieza' },
  gallinas: { emoji: '🐔', nombre: 'altas y bajas de gallinas' },
};

/** Coloca los hitos sobre los puntos de una gráfica por días (dias = 1) o por semanas (dias = 7), en su día exacto. */
export function hitosEnPuntos(hitos, puntos, dias) {
  return hitos.flatMap((h) => {
    const n = diasEntre(puntos[0].clave, h.fecha), i = Math.floor(n / dias);
    if (i < 0 || i >= puntos.length) return [];
    return [{ i, pos: (n + 0.5) / dias, clase: h.tipo, emoji: HITOS[h.tipo].emoji, texto: dias > 1 ? `${fmtFechaCorta(h.fecha)}: ${h.texto}` : h.texto }];
  });
}

/** Línea que explica las líneas verticales (vacía si no hay hitos). */
export function leyendaHitos(hitos) {
  const tipos = Object.entries(HITOS).filter(([k]) => hitos.some((x) => x.tipo === k));
  return tipos.length ? `<p class="g-sub hitos-ley">Líneas verticales: ${tipos.map(([k, t]) => `<span><i class="${k}"></i>${t.emoji} ${t.nombre}</span>`).join(' ')}</p>` : '';
}
