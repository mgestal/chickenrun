// Tareas periódicas del gallinero (limpieza, agua, comida y, para administradores, revisión de stock): tarjeta de Inicio y ventana de la limpieza.
import { api } from '../nucleo/api.js';
import { abrirDialogo, campoFecha } from '../nucleo/componentes.js';
import { estado } from '../nucleo/estado.js';
import { refrescar } from '../nucleo/router.js';
import { aviso, esc, fmtDias, fmtFechaCorta, hoy } from '../nucleo/util.js';
import { contarStock } from './revision.js';

const cuando = (n) => (n === 0 ? 'hoy' : n === 1 ? 'mañana' : `en ${fmtDias(n)}`);

/** Inicio: las tareas que tocan, con su botón, y las demás plegadas («Al día»). t: tareas_estado() de tareas_lib.php. */
export function htmlTareas(tareas) {
  if (!tareas?.length) return '';
  const toca = tareas.filter((t) => t.faltan === null || t.faltan <= 0);
  const alDia = tareas.filter((t) => !toca.includes(t));
  const fila = (t) => {
    const u = t.ultima;
    const mia = u?.fecha === hoy() && (estado.admin || u.usuario_id === estado.id);
    const plazo = t.faltan === null ? 'Sin apuntar todavía' : t.faltan === 0 ? 'Toca hoy' : t.faltan < 0 ? `Con ${fmtDias(-t.faltan)} de retraso` : `Toca ${cuando(t.faltan)}`;
    return `
      <li class="fila">
        <div class="princ"><strong>${t.emoji} ${esc(t.nombre)}</strong>
          <span class="sub">${plazo}${u ? ` · última: ${u.fecha === hoy() ? 'hoy' : fmtFechaCorta(u.fecha)}${u.autor ? ` ${esc(u.autor_emoji)} ${esc(u.autor)}` : ''}` : ''}</span></div>
        ${t.tarea === 'stock' ? '<button class="btn btn-peq btn-primario" data-accion="tarea-hecha" data-tarea="stock">🔎 Contar</button>'
          : mia ? `<button class="btn btn-peq" data-accion="tarea-deshacer" data-id="${u.id}">Deshacer</button>`
          : `<button class="btn btn-peq btn-primario" data-accion="tarea-hecha" data-tarea="${t.tarea}" aria-label="Hecho: ${esc(t.nombre)}">✓ Hecho</button>`}
      </li>`;
  };
  return `
    <section class="tarjeta bloque tareas${toca.length ? ' tocan' : ''}">
      ${toca.length ? `<h2>🔔 Toca en el gallinero</h2><ul class="lista">${toca.map(fila).join('')}</ul>` : ''}
      ${alDia.length ? `<details><summary>✅ Al día: ${alDia.map((t) => `${t.emoji} ${cuando(t.faltan)}`).join(' · ')}</summary><ul class="lista">${alDia.map(fila).join('')}</ul></details>` : ''}
    </section>`;
}

/** Botón «Hecho»: el agua y la comida, al momento; la limpieza va al diario y pregunta el día y una nota; el stock hay que contarlo. */
export async function marcarTarea(tarea) {
  if (tarea === 'limpieza') return dialogoLimpieza();
  if (tarea === 'stock') return contarStock();
  await api('tareas.php', { method: 'POST', body: { tarea } });
  aviso('✓ Hecho');
  return refrescar();
}

export async function deshacerTarea(id) {
  await api(`tareas.php?id=${id}`, { method: 'DELETE' });
  aviso('Deshecho');
  return refrescar();
}

/** Limpieza del gallinero. l: una ya apuntada, para corregirla o borrarla (desde el diario). */
export function dialogoLimpieza(l = null) {
  abrirDialogo({
    titulo: l ? 'Corregir limpieza' : '🧹 Limpieza del gallinero',
    html: `
      ${campoFecha(l?.fecha ?? hoy(), false)}
      <label>Observaciones <input name="nota" maxlength="300" value="${esc(l?.nota ?? '')}" autocomplete="off" placeholder="Opcional: paja nueva, desinfectado…"></label>
      <p class="pequeno suave">Queda apuntada en el diario${l?.autor ? ` · la apuntó ${esc(l.autor_emoji)} ${esc(l.autor)}` : ''}.</p>`,
    async guardar(form) {
      const body = { fecha: form.fecha.value, nota: form.nota.value };
      if (l) await api('tareas.php', { method: 'PUT', body: { ...body, id: l.id } });
      else await api('tareas.php', { method: 'POST', body: { ...body, tarea: 'limpieza' } });
      aviso(l ? 'Limpieza corregida' : '🧹 Limpieza apuntada');
      refrescar();
    },
    borrar: l ? async () => {
      await api(`tareas.php?id=${l.id}`, { method: 'DELETE' });
      aviso('Limpieza borrada');
      refrescar();
    } : null,
  });
}
