// Huevos que nos dan: diálogo y fila.
import { api, ErrorApi } from '../nucleo/api.js';
import { abrirDialogo, autorTxt, campoCantidad, campoFecha, leerCantidad, tituloDia } from '../nucleo/componentes.js';
import { estado } from '../nucleo/estado.js';
import { refrescar } from '../nucleo/router.js';
import { $, aviso, docenas, esc, fmtFechaCorta, hoy, huevosTxt } from '../nucleo/util.js';
import { extrasDia } from './dia.js';

export async function dialogoEntrada(e = null, fecha = null, dia = false) {
  const [extra, origenes] = await Promise.all([dia ? extrasDia(fecha, 'entrada') : null, api('entradas.php?accion=origenes')]);
  // Origen seleccionado: el de la entrada que se edita o, en una nueva, el último usado (o el primero).
  const sel = e ? e.origen : (origenes.includes(estado.ultimoOrigen) ? estado.ultimoOrigen : origenes[0] ?? '');
  const opciones = [
    ...origenes.map((o) => `<option value="${esc(o)}" ${o === sel ? 'selected' : ''}>${esc(o)}</option>`),
    `<option value="" ${sel === '' ? 'selected' : ''}>Sin indicar</option>`,
    '<option value="__nuevo">➕ Añadir nuevo…</option>',
  ].join('');
  abrirDialogo({
    titulo: dia ? tituloDia(fecha) : e ? 'Editar huevos recibidos' : 'Huevos recibidos',
    tono: 'entrada',
    alAbrir(form, dlg) {
      extra?.alAbrir(form, dlg);
      const bloque = $('[data-nuevo-origen]', form);
      form.origen.addEventListener('change', () => {
        const nuevo = form.origen.value === '__nuevo';
        bloque.hidden = !nuevo;
        form.origen_nuevo.required = nuevo;
        if (nuevo) form.origen_nuevo.focus();
      });
    },
    html: `
      ${extra?.html ?? ''}
      ${campoFecha(e ? e.fecha : fecha ?? hoy(), dia)}
      <label>Cantidad ${campoCantidad(e ? e.huevos : 12)}</label>
      <label>¿Quién los da? <select name="origen">${opciones}</select></label>
      <label data-nuevo-origen hidden>Nombre de quien los da <input name="origen_nuevo" maxlength="120" autocomplete="off"></label>
      <p class="pequeno suave">Suman al stock, pero no cuentan como puesta ni en el coste por docena.</p>`,
    async guardar(form) {
      const huevos = leerCantidad(form);
      if (huevos <= 0) throw new ErrorApi('Indica una cantidad mayor que cero');
      let origen = form.origen.value === '__nuevo' ? form.origen_nuevo.value.trim() : form.origen.value;
      if (form.origen.value === '__nuevo' && !origen) throw new ErrorApi('Escribe quién da los huevos');
      // Si el «nuevo» ya existe con otras mayúsculas, se reutiliza el existente.
      origen = origenes.find((o) => o.toLowerCase() === origen.toLowerCase()) ?? origen;
      const body = { fecha: form.fecha.value, huevos, origen };
      estado.ultimoOrigen = origen;
      if (e) await api('entradas.php', { method: 'PUT', body: { ...body, id: e.id } });
      else await api('entradas.php', { method: 'POST', body });
      aviso(e ? 'Entrada actualizada' : `Anotados ${huevosTxt(huevos)} recibidos`);
      refrescar();
    },
    borrar: e ? async () => {
      await api(`entradas.php?id=${e.id}`, { method: 'DELETE' });
      aviso('Entrada borrada');
      refrescar();
    } : null,
  });
}

export function filaEntrada(e) {
  estado.cache.entradas.set(e.id, e);
  return `
    <li class="fila${estado.admin ? ' pulsable" data-accion="editar-entrada" data-id="' + e.id + '" tabindex="0" role="button' : ''}">
      <div class="princ">
        <strong>${esc(e.origen || 'Huevos recibidos')}</strong>
        <span class="sub">${fmtFechaCorta(e.fecha)}${autorTxt(e)}</span>
      </div>
      <div class="der"><span class="importe entrada">${huevosTxt(e.huevos)}</span><span class="sub">${docenas(e.huevos)}</span></div>
    </li>`;
}
