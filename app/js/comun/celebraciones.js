// Ventanas de celebración con confeti: recogidas y campeones.
import { api } from '../nucleo/api.js';
import { estado } from '../nucleo/estado.js';
import { $, deIso, esc, fmtFecha, huevosTxt } from '../nucleo/util.js';

const CONFETI = ['🥚', '🐣', '🎉', '✨', '🐔', '🌟', '🎊'];

/** Ventana de celebración con confeti. Devuelve una promesa que se resuelve al cerrarla. */
export function celebracion({ emoji, titulo, lineas = [], boton = '¡Bien!', confeti = CONFETI, clase = '' }) {
  return new Promise((resolve) => {
    const dlg = document.createElement('dialog');
    dlg.className = `celebracion ${clase}`;
    const lluvia = matchMedia('(prefers-reduced-motion: reduce)').matches ? '' : Array.from({ length: 28 }, (_, i) =>
      `<span style="left:${(i * 37) % 100}%;animation-delay:${((i * 0.17) % 1.6).toFixed(2)}s;animation-duration:${(2.2 + (i % 5) * 0.35).toFixed(2)}s">${confeti[i % confeti.length]}</span>`).join('');
    dlg.innerHTML = `
      <div class="confeti" aria-hidden="true">${lluvia}</div>
      <div class="celebra-cuerpo">
        <div class="celebra-emoji" aria-hidden="true">${emoji}</div>
        <h2>${titulo}</h2>
        ${lineas.filter(Boolean).map((l) => `<p>${l}</p>`).join('')}
        <button type="button" class="btn btn-puesta btn-grande">${esc(boton)}</button>
      </div>`;
    document.body.append(dlg);
    dlg.addEventListener('close', () => { dlg.remove(); resolve(); });
    $('button', dlg).addEventListener('click', () => dlg.close());
    dlg.showModal();
  });
}

const fmtPuesto = (j) => {
  if (j.puesto === 1) return j.empatados ? `🤝 Compartes el primer puesto de la semana con <b>${huevosTxt(j.huevos_semana)}</b>.` : `👑 ¡Vas líder de la semana con <b>${huevosTxt(j.huevos_semana)}</b>!`;
  const tras = j.delante ? `, a ${huevosTxt(j.delante.diferencia)} de ${esc(j.delante.emoji)} ${esc(j.delante.nombre)}` : '';
  return `Vas en el puesto <b>${j.puesto}</b> de la semana con ${huevosTxt(j.huevos_semana)}${tras}.`;
};

export function celebrarRecogida(huevos, j) {
  const medallas = j?.medallas_nuevas ?? [];
  const oro = !!j?.oro;
  const cent = j?.centenarios ?? [];
  return celebracion({
    emoji: oro ? '<span class="oro-ico">🥚</span>' : medallas[0]?.emoji ?? estado.emoji ?? '🥚',
    titulo: oro ? '¡HUEVO DE ORO!' : `¡+${huevosTxt(huevos)}!`,
    clase: oro ? 'oro' : '',
    lineas: [
      oro ? `✨ Entre tus ${huevosTxt(huevos)} había uno <b>de oro</b>. ¡Ya brilla en tu vitrina del ranking!` : '',
      j?.esta_semana && j.puesto ? fmtPuesto(j) : '',
      j?.racha >= 2 ? `🔥 Llevas <b>${j.racha}</b> días seguidos recogiendo.` : '',
      ...medallas.map((m) => `<span class="medalla-nueva">${m.emoji} ¡Nueva medalla: <b>${esc(m.nombre)}</b>!</span>`),
      ...cent.map((n) => `<span class="medalla-nueva">🎖️ ¡Has recogido el huevo número <b>${n}</b> del gallinero!</span>`),
    ],
    boton: oro ? '¡Qué suerte!' : medallas.length || cent.length ? '¡Genial!' : '¡Bien!',
    confeti: oro ? ['✨', '🌟', '💛', '⭐', '🎉'] : medallas.length || cent.length ? [...medallas.map((m) => m.emoji), ...(cent.length ? ['🎖️', '💯'] : []), '🎉', '✨'] : CONFETI,
  });
}

/** Ventana del campeón: el periodo anterior (semana y mes), una vez por dispositivo. */
export async function comprobarCampeones() {
  let j;
  try { j = await api('juego.php'); } catch { return null; }
  const avisos = [
    ['mes', j.mes_pasado, '🏆', (d) => deIso(d).toLocaleDateString('es-ES', { month: 'long', year: 'numeric' })],
    ['semana', j.semana_pasada, '🏅', (d, h) => `semana del ${fmtFecha(d)} al ${fmtFecha(h)}`],
  ];
  for (const [tipo, c, trofeo, periodo] of avisos) {
    if (!c) continue;
    const clave = `ponedero-campeon-${tipo}-${c.desde}`;
    if (localStorage.getItem(clave)) continue;
    localStorage.setItem(clave, '1');
    const varios = c.ganadores.length > 1;
    await celebracion({
      emoji: trofeo,
      titulo: `¡${varios ? 'Campeones' : 'Campeón'} ${tipo === 'mes' ? 'del mes' : 'de la semana'}!`,
      lineas: [
        `<span class="ganadores">${c.ganadores.map((g) => `<span>${esc(g.emoji)} <b>${esc(g.nombre)}</b></span>`).join('')}</span>`,
        `${varios ? 'Empatados con' : 'Con'} <b>${huevosTxt(c.huevos)}</b> recogidos · ${esc(periodo(c.desde, c.hasta))}`,
      ],
      boton: '¡Enhorabuena!',
      confeti: [trofeo, '🎉', '✨', '🥚', '🌟'],
    });
  }
  return j;
}
