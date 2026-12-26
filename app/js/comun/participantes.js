// Todos los participantes de una clasificación (juego_lib.php, clasificacion()): ventana del podio y resumen del mes.
import { abrirVentana } from '../nucleo/componentes.js';
import { estado } from '../nucleo/estado.js';
import { docenas, esc, fmtDias, huevosTxt } from '../nucleo/util.js';

const MEDALLA = ['🥇', '🥈', '🥉'];

/** Lista con puesto, huevos, días con recogida y parte del total; también quien no ha recogido nada. */
export function htmlParticipantes(clas) {
  const total = clas.reduce((a, f) => a + f.huevos, 0);
  return `<ul class="lista participantes">${clas.map((f) => `
    <li class="fila">
      <div class="princ"><strong>${f.puesto ? `${MEDALLA[f.puesto - 1] ?? `${f.puesto}.º`} ` : ''}${esc(f.emoji)} ${esc(f.nombre)}${f.id === estado.id ? ' <span class="suave pequeno">(tú)</span>' : ''}</strong>
        <span class="sub">${f.huevos ? `${fmtDias(f.dias)} con recogida · ${Math.round(f.huevos / total * 100)}&nbsp;%` : 'Sin recogidas'}</span></div>
      <div class="der"><span class="importe c-puesta">${huevosTxt(f.huevos)}</span>${f.huevos >= 12 ? `<span class="sub">${docenas(f.huevos)}</span>` : ''}</div>
    </li>`).join('')}</ul>`;
}

/** Ventana «Ver a todos» del podio. p: {titulo, rango, clas} (estado.cache.podio, lo guarda la pantalla del ranking). */
export function abrirParticipantes(p) {
  abrirVentana({ titulo: p.titulo, sub: esc(p.rango), html: `${htmlParticipantes(p.clas)}
    <p class="pequeno suave">Solo cuentan los huevos con autor. El % es la parte de cada uno.</p>` });
}
