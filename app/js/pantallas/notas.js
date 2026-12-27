// Pantalla Notas (dentro de Calendario): notas sin fecha, como la mezcla del pienso.
import { api } from '../nucleo/api.js';
import { abrirDialogo, autorTxt } from '../nucleo/componentes.js';
import { estado } from '../nucleo/estado.js';
import { refrescar } from '../nucleo/router.js';
import { $$, aviso, esc, fmtFecha } from '../nucleo/util.js';

const abiertas = new Set();   // las que se están leyendo siguen abiertas al repintar

export async function vistaNotas(el) {
  const { notas } = await api('notas.php');
  estado.cache.notas = new Map(notas.map((n) => [n.id, n]));
  el.innerHTML = `
    <div class="cabecera-bloque">
      <p class="pequeno suave diario-intro">Recetas, mezclas y trucos para tener a mano. Pulsa una nota para leerla.</p>
      ${estado.admin ? '<button class="btn btn-primario" data-accion="nuevo-apunte">+ Nota</button>' : ''}
    </div>
    ${notas.map((n) => `
      <details class="tarjeta apunte" data-id="${n.id}" ${abiertas.has(n.id) ? 'open' : ''}>
        <summary>${esc(n.titulo)}</summary>
        <div class="apunte-texto">${esc(n.texto)}</div>
        <div class="cabecera-bloque apunte-pie"><span class="pequeno suave">${fmtFecha(n.cambiado.slice(0, 10))}${autorTxt(n)}</span>
          ${estado.admin ? `<button class="btn btn-peq" data-accion="editar-apunte" data-id="${n.id}">✏️ Corregir</button>` : ''}</div>
      </details>`).join('') || `<p class="tarjeta vacio">Todavía no hay notas.${estado.admin ? ' Pulsa «+ Nota» para escribir la primera: la mezcla del pienso, cómo germinar semillas…' : ''}</p>`}`;
  $$('.apunte', el).forEach((d) => d.addEventListener('toggle', () => abiertas[d.open ? 'add' : 'delete'](Number(d.dataset.id))));
}

/** Escribir o corregir una nota (solo administradores). */
export function dialogoApunte(n = null) {
  abrirDialogo({
    titulo: n ? 'Corregir nota' : '📌 Nueva nota',
    html: `
      <label>Título <input name="titulo" maxlength="80" required value="${esc(n?.titulo ?? '')}" autocomplete="off" placeholder="p. ej. Mezcla de pienso"></label>
      <label>Texto <textarea name="texto" rows="10" maxlength="5000" required placeholder="Ingredientes, cantidades, pasos…">${esc(n?.texto ?? '')}</textarea></label>`,
    alAbrir(form) { if (!n) form.titulo.focus(); },
    async guardar(form) {
      const body = { titulo: form.titulo.value, texto: form.texto.value };
      const r = n ? await api('notas.php', { method: 'PUT', body: { ...body, id: n.id } }) : await api('notas.php', { method: 'POST', body });
      abiertas.add(r.id);
      aviso('📌 Nota guardada');
      refrescar();
    },
    borrar: n ? async () => {
      await api(`notas.php?id=${n.id}`, { method: 'DELETE' });
      aviso('Nota borrada');
      refrescar();
    } : null,
  });
}
