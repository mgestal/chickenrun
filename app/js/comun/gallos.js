// Gallos: van aparte del censo de gallinas (no cuentan en la puesta, sí en el pienso).
import { api } from '../nucleo/api.js';
import { abrirDialogo } from '../nucleo/componentes.js';
import { estado } from '../nucleo/estado.js';
import { refrescar } from '../nucleo/router.js';
import { $, aviso, edadTexto, esc, fmtFecha, hoy } from '../nucleo/util.js';

export const nombreGallo = (g) => g.nombre || 'Gallo sin nombre';

/** Apuntar o corregir un gallo (solo administradores). */
export async function dialogoGallo(g = null) {
  const { motivos } = await api('gallos.php');
  abrirDialogo({
    titulo: g ? `🐓 ${nombreGallo(g)}` : '🐓 Nuevo gallo',
    tono: 'puesta',
    html: `
      <label>Nombre <input name="nombre" maxlength="40" value="${esc(g?.nombre ?? '')}" autocomplete="off" placeholder="Opcional"></label>
      <label>Llegó el <input type="date" name="llegada" value="${g?.llegada ?? hoy()}" max="${hoy()}" required></label>
      <label>Descripción <input name="descripcion" maxlength="300" value="${esc(g?.descripcion ?? '')}" autocomplete="off" placeholder="Opcional: raza, de dónde viene…"></label>
      ${g ? `<label>¿Sigue en el gallinero? <select name="motivo_baja"><option value="">Sí</option>${Object.entries(motivos).map(([k, t]) =>
    `<option value="${esc(k)}" ${g.baja && k === g.motivo_baja ? 'selected' : ''}>No · ${esc(t)}</option>`).join('')}</select></label>
      <label data-baja>Desde el <input type="date" name="baja" value="${g.baja ?? hoy()}" max="${hoy()}" required></label>` : ''}
      <p class="pequeno suave">No cuenta como gallina: la tasa de puesta y las previsiones no cambian. Sí cuenta en el pienso por ave. Se anota también en el diario.</p>
      ${g ? '' : '<p class="pequeno suave">Si costó dinero, apúntalo en Gastos, en una categoría que no sea «Gallinas».</p>'}`,
    alAbrir(form) {
      if (!g) return;
      const sync = () => {
        const fuera = form.motivo_baja.value !== '';
        $('[data-baja]', form).hidden = !fuera;
        form.baja.disabled = !fuera;
      };
      form.motivo_baja.addEventListener('change', sync);
      sync();
    },
    async guardar(form) {
      const motivo = form.motivo_baja?.value ?? '';
      const body = { nombre: form.nombre.value, llegada: form.llegada.value, descripcion: form.descripcion.value,
        baja: motivo ? form.baja.value : '', motivo_baja: motivo };
      const r = g ? await api('gallos.php', { method: 'PUT', body: { ...body, id: g.id } }) : await api('gallos.php', { method: 'POST', body });
      aviso(`🐓 ${nombreGallo(r)} guardado`);
      refrescar();
    },
    borrar: g ? async () => {
      await api(`gallos.php?id=${g.id}`, { method: 'DELETE' });
      aviso('Gallo borrado');
      refrescar();
    } : null,
  });
}

/** Lista de gallos de la tarjeta «Gallinas» de Puestas; los que ya no están, al final. */
export function htmlGallos(gallos) {
  estado.cache.gallos = new Map(gallos.map((g) => [g.id, g]));
  const boton = estado.admin ? '<button class="btn btn-peq" data-accion="nuevo-gallo">+ Gallo</button>' : '';
  if (!gallos.length) return boton && `<p class="gallos">${boton}</p>`;
  const fila = (g) => `
    <li ${estado.admin ? `class="fila pulsable" data-accion="editar-gallo" data-id="${g.id}" tabindex="0" role="button"` : 'class="fila"'}>
      <div class="princ"><strong>${esc(nombreGallo(g))}</strong>
        <span class="sub">${g.baja ? `Del ${fmtFecha(g.llegada)} al ${fmtFecha(g.baja)} · ${esc(g.motivo_txt)}` : `Llegó el ${fmtFecha(g.llegada)}`}${g.descripcion ? ` · ${esc(g.descripcion)}` : ''}</span></div>
      <div class="der">${g.baja ? '<span class="sub">Ya no está</span>' : `<b>${g.llegada === hoy() ? 'Desde hoy' : edadTexto(g.llegada)}</b>`}</div>
    </li>`;
  return `<div class="gallos"><div class="cabecera-bloque"><h3>🐓 ${gallos.length === 1 ? 'Gallo' : 'Gallos'}</h3>${boton}</div>
      <ul class="lista">${gallos.map(fila).join('')}</ul></div>`;
}
