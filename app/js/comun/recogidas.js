// Recogidas de huevos: diálogo y filas por día.
import { api, ErrorApi } from '../nucleo/api.js';
import { abrirDialogo, campoFecha, tituloDia } from '../nucleo/componentes.js';
import { estado } from '../nucleo/estado.js';
import { refrescar } from '../nucleo/router.js';
import { $$, aviso, esc, hoy, huevosTxt } from '../nucleo/util.js';
import { celebrarRecogida } from './celebraciones.js';
import { extrasDia } from './dia.js';

/** Agrupa las recogidas (de la más reciente a la más antigua) por día: [{fecha, huevos, recogidas}]. */
export function recogidasPorDia(recogidas) {
  const dias = [];
  for (const r of recogidas) {
    let d = dias.at(-1);
    if (d?.fecha !== r.fecha) dias.push(d = { fecha: r.fecha, huevos: 0, recogidas: [] });
    d.huevos += r.huevos;
    d.recogidas.push(r);
  }
  for (const d of dias) d.recogidas.reverse();   // dentro del día, en el orden en que se apuntaron
  return dias;
}

/** Un día de la lista de recogidas: fecha (n recogidas), la puesta del día y, debajo, cada recogida con quién, huevos, hora y nota. */
export function filaRecogida(d) {
  const hora = (r) => (r.creado && r.creado.slice(0, 10) === r.fecha ? r.creado.slice(11, 16) : '');
  const varias = d.recogidas.length > 1;   // con una sola, sus huevos ya son el total del día
  return `
    <li class="fila pulsable fila-dia-recogidas" data-accion="dia" data-fecha="${d.fecha}" tabindex="0" role="button">
      <div class="princ">
        <strong>${tituloDia(d.fecha)}${varias ? ` <span class="sub n-recogidas">(${d.recogidas.length} recogidas)</span>` : ''}</strong>
        <ul class="recogidas-dia">${d.recogidas.map((r) => `<li>
          <span class="sub">${r.autor ? `${esc(r.autor_emoji)} ${esc(r.autor)}` : 'Sin autor'}${varias ? ` · <b class="c-puesta">${huevosTxt(r.huevos)}</b>` : ''}${hora(r) ? ` · ${hora(r)}` : ''}${r.oro ? ' · 🌟' : ''}${r.nota ? ` · 📝 ${esc(r.nota)}` : ''}</span></li>`).join('')}</ul>
      </div>
      <div class="der"><span class="importe c-puesta">${huevosTxt(d.huevos)}</span></div>
    </li>`;
}

/**
 * Cada persona apunta los huevos que ha recogido; la puesta del día es la suma.
 * r: recogida existente para corregirla o borrarla (conserva su autor).
 */
export async function dialogoPuesta(fecha = hoy(), dia = false, r = null) {
  const extra = dia ? await extrasDia(fecha, 'puesta') : null;
  const nota = r
    ? (r.autor ? `Recogida de ${esc(r.autor_emoji)} ${esc(r.autor)}.` : 'Registro anterior a los usuarios: no cuenta en el ranking.')
    : `Se apuntan a tu nombre (${esc(estado.emoji)} ${esc(estado.usuario)}) y se suman a la puesta del día.`;
  abrirDialogo({
    titulo: r ? 'Corregir recogida' : dia ? tituloDia(fecha) : 'Huevos recogidos',
    tono: 'puesta',
    html: `
      ${extra?.html ?? ''}
      ${campoFecha(r ? r.fecha : fecha, dia)}
      <label>${r ? 'Huevos de esta recogida' : '¿Cuántos huevos has recogido?'}
        <div class="contador">
          <button type="button" class="btn" data-paso="-1" aria-label="Uno menos">−</button>
          <input type="number" name="huevos" min="1" max="10000" step="1" inputmode="numeric" value="${r ? r.huevos : 1}" required>
          <button type="button" class="btn" data-paso="1" aria-label="Uno más">+</button>
        </div>
      </label>
      <label>Observaciones
        <textarea name="nota" rows="2" maxlength="300" placeholder="Opcional: algún huevo roto, una gallina clueca…">${esc(r?.nota ?? '')}</textarea></label>
      <p class="pequeno suave">${nota}</p>`,
    alAbrir(form, dlg) {
      extra?.alAbrir(form, dlg);
      $$('[data-paso]', form).forEach((b) => b.addEventListener('click', () => {
        form.huevos.value = Math.max(1, (parseInt(form.huevos.value, 10) || 0) + Number(b.dataset.paso));
      }));
    },
    async guardar(form) {
      const huevos = parseInt(form.huevos.value, 10);
      if (!(huevos > 0)) throw new ErrorApi('Indica al menos 1 huevo');
      if (r) {
        await api('puestas.php', { method: 'PUT', body: { id: r.id, fecha: form.fecha.value, huevos, nota: form.nota.value } });
        aviso('Recogida corregida');
        refrescar();
        return;
      }
      const res = await api('puestas.php', { method: 'POST', body: { fecha: form.fecha.value, huevos, nota: form.nota.value } });
      refrescar();
      setTimeout(() => celebrarRecogida(huevos, res.juego), 50);
    },
    borrar: r ? async () => {
      await api(`puestas.php?id=${r.id}`, { method: 'DELETE' });
      aviso('Recogida borrada');
      refrescar();
    } : null,
  });
}
