// Diario del gallinero: nota y lo que abre cada entrada.
import { api } from '../nucleo/api.js';
import { abrirDialogo, campoFecha, tituloDia } from '../nucleo/componentes.js';
import { refrescar } from '../nucleo/router.js';
import { aviso, esc, hoy } from '../nucleo/util.js';
import { extrasDia } from './dia.js';
import { dialogoGallinas } from './gallinas.js';
import { dialogoGallo } from './gallos.js';
import { dialogoGasto } from './gastos.js';
import { abrirResumen } from './resumen.js';
import { abrirRevisiones } from './revision.js';
import { dialogoVenta } from './salidas.js';
import { dialogoLimpieza } from './tareas.js';

/** Abre lo que hay detrás de una entrada: la nota, el movimiento de gallinas o el gasto del saco. */
export function abrirEntradaDiario(e) {
  if (!e) return null;
  if (e.tipo === 'nota') return dialogoNota(e);
  if (e.tipo === 'gallinas') return dialogoGallinas(e.mov);
  if (e.tipo === 'gallo') return dialogoGallo(e.gallo);
  if (e.tipo === 'descarte') return dialogoVenta(e.venta);
  if (e.tipo === 'limpieza') return dialogoLimpieza(e.limpieza);
  if (e.tipo === 'revision') return abrirRevisiones();
  if (e.tipo === 'mes') return abrirResumen(e.mes);
  return dialogoGasto(e.gasto);
}

/** Nota del diario. n: existente (corregir o borrar). dia: abierta desde el calendario. */
export async function dialogoNota(n = null, fecha = null, dia = false) {
  const extra = dia ? await extrasDia(fecha, 'diario') : null;
  abrirDialogo({
    titulo: dia ? tituloDia(fecha) : n ? 'Corregir nota del diario' : '📓 Anotar en el diario',
    html: `
      ${extra?.html ?? ''}
      ${campoFecha(n ? n.fecha : fecha ?? hoy(), dia)}
      <label>Nota <input name="texto" maxlength="300" required value="${esc(n?.texto ?? '')}" autocomplete="off"
        placeholder="p. ej. Una gallina clueca, empieza la muda…"></label>
      ${n?.autor ? `<p class="pequeno suave">Apuntada por ${esc(n.autor_emoji)} ${esc(n.autor)}.</p>` : ''}`,
    alAbrir(form, dlg) {
      extra?.alAbrir(form, dlg);
      if (!n && !dia) form.texto.focus();
    },
    async guardar(form) {
      const body = { fecha: form.fecha.value, texto: form.texto.value };
      if (n) await api('diario.php', { method: 'PUT', body: { ...body, id: n.id } });
      else await api('diario.php', { method: 'POST', body });
      aviso(n ? 'Nota corregida' : '📓 Anotado en el diario');
      refrescar();
    },
    borrar: n ? async () => {
      await api(`diario.php?id=${n.id}`, { method: 'DELETE' });
      aviso('Nota borrada');
      refrescar();
    } : null,
  });
}
