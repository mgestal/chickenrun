// Censo de gallinas: altas, bajas y tarjeta.
import { api, ErrorApi } from '../nucleo/api.js';
import { abrirDialogo, autorTxt, htmlListaPaginada } from '../nucleo/componentes.js';
import { estado } from '../nucleo/estado.js';
import { refrescar } from '../nucleo/router.js';
import {
  $$, aviso, deIso, diasEntre, docenas, esc, euros, eurosPlano, fmtDias, fmtFecha, fmtNum, hoy, parseEuros,
} from '../nucleo/util.js';

/** Alta o baja de gallinas (solo administradores). m: movimiento existente para corregirlo o borrarlo. */
export async function dialogoGallinas(m = null, tipo = 'alta') {
  if (m) tipo = m.cantidad > 0 ? 'alta' : 'baja';
  const info = await api('gallinas.php');
  const alta = tipo === 'alta';
  // «Censo inicial» solo para el primer movimiento (o el que ya lo es).
  const motivos = Object.entries(info.motivos[tipo]).filter(([k]) => k !== 'inicial' || m?.motivo === 'inicial' || !info.movimientos.length);
  const sel = m ? m.motivo : alta ? (info.movimientos.length ? 'compra' : 'inicial') : 'muerte';
  abrirDialogo({
    titulo: m ? `Corregir ${alta ? 'alta' : 'baja'} de gallinas` : alta ? '🐔 Alta de gallinas' : '🐔 Baja de gallinas',
    tono: alta ? 'puesta' : 'gasto',
    html: `
      <label>Fecha <input type="date" name="fecha" value="${m ? m.fecha : hoy()}" max="${hoy()}" required></label>
      <label>${alta ? 'Gallinas que entran' : 'Gallinas que salen'}
        <input type="number" name="cantidad" min="1" max="10000" step="1" inputmode="numeric" required value="${m ? Math.abs(m.cantidad) : 1}"></label>
      <label>Motivo <select name="motivo">${motivos.map(([k, t]) => `<option value="${k}" ${k === sel ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select></label>
      <label data-importe>Importe de la compra (€)
        <input name="importe" inputmode="decimal" value="${m?.importe_cent != null ? eurosPlano(m.importe_cent) : ''}" placeholder="Opcional" pattern="\\s*\\d+([.,]\\d{1,2})?\\s*€?\\s*"></label>
      <p class="pequeno suave" data-importe>Si lo indicas, se apunta como gasto en la categoría «Gallinas».</p>
      <label>Descripción <input name="descripcion" maxlength="300" value="${esc(m?.descripcion ?? '')}" autocomplete="off"
        placeholder="${alta ? 'Opcional: raza, de dónde vienen…' : 'Opcional: cuál, qué pasó…'}"></label>
      <p class="pequeno suave">Ahora hay <b>${fmtNum(info.hoy)}</b> ${info.hoy === 1 ? 'gallina' : 'gallinas'}. Se anota también en el diario.</p>
      ${m?.autor ? `<p class="pequeno suave">Apuntado por ${esc(m.autor_emoji)} ${esc(m.autor)}.</p>` : ''}`,
    alAbrir(form) {
      const sync = () => $$('[data-importe]', form).forEach((x) => { x.hidden = !(alta && form.motivo.value === 'compra'); });
      form.motivo.addEventListener('change', sync);
      sync();
    },
    async guardar(form) {
      const cantidad = parseInt(form.cantidad.value, 10);
      if (!(cantidad > 0)) throw new ErrorApi('Indica al menos 1 gallina');
      let importe = null;
      if (alta && form.motivo.value === 'compra' && form.importe.value.trim()) {
        importe = parseEuros(form.importe.value);
        if (importe === null) throw new ErrorApi('Importe no válido (ej.: 12,50)');
      }
      const body = { fecha: form.fecha.value, tipo, cantidad, motivo: form.motivo.value, descripcion: form.descripcion.value, importe_cent: importe };
      const r = m ? await api('gallinas.php', { method: 'PUT', body: { ...body, id: m.id } })
        : await api('gallinas.php', { method: 'POST', body });
      aviso(`🐔 Ahora hay ${fmtNum(r.hoy)} ${r.hoy === 1 ? 'gallina' : 'gallinas'}`);
      refrescar();
    },
    borrar: m ? async () => {
      const r = await api(`gallinas.php?id=${m.id}`, { method: 'DELETE' });
      aviso(`Borrado · ahora hay ${fmtNum(r.hoy)} ${r.hoy === 1 ? 'gallina' : 'gallinas'}`);
      refrescar();
    } : null,
  });
}

function filaGallinas(m) {
  const n = Math.abs(m.cantidad);
  const attrs = estado.admin ? `class="fila pulsable" data-accion="editar-gallinas" data-id="${m.id}" tabindex="0" role="button"` : 'class="fila"';
  return `
    <li ${attrs}>
      <div class="princ">
        <strong>${m.cantidad > 0 ? 'Alta' : 'Baja'} · ${esc(m.motivo_txt)}</strong>
        <span class="sub">${fmtFecha(m.fecha)}${m.descripcion ? ` · ${esc(m.descripcion)}` : ''}${autorTxt(m)}</span>
      </div>
      <div class="der"><span class="importe ${m.cantidad > 0 ? 'c-puesta' : 'c-gasto'}">${m.cantidad > 0 ? '+' : '−'}${fmtNum(n)} 🐔</span>
        ${estado.admin && m.importe_cent != null ? `<span class="sub">${euros(m.importe_cent)}</span>` : ''}</div>
    </li>`;
}

/** Tarjeta «Gallinas» de Puestas: cuántas hay, tasa de puesta del periodo y altas y bajas. */
export function htmlGallinas(g) {
  estado.cache.gallinas = new Map(g.movimientos.map((m) => [m.id, m]));
  const t = g.tasa;
  const pct = t && t.gallina_dias ? t.puestos / t.gallina_dias : null;
  const dec = (x, n = 1) => x.toLocaleString('es-ES', { maximumFractionDigits: n });
  // Tiempo medio en juntar una docena con las puestas del periodo (días ÷ docenas puestas); en horas si es menos de un día.
  const docena = t && t.puestos ? t.dias * 12 / t.puestos : null;
  const docenaTxt = docena === null ? '—' : docena < 1 ? `${Math.round(docena * 24)} h` : `${dec(docena)} ${docena === 1 ? 'día' : 'días'}`;
  return `
    <section class="tarjeta bloque gallinas">
      <div class="cabecera-bloque"><h2>🐔 Gallinas</h2>${estado.admin ? `<span class="botonera">
        <button class="btn btn-peq btn-puesta" data-accion="gallinas-alta">+ Alta</button>
        <button class="btn btn-peq btn-gasto" data-accion="gallinas-baja">− Baja</button></span>` : ''}</div>
      ${g.movimientos.length ? `
      <div class="cifras">
        <div class="tarjeta cifra destacada"><div class="etq">Hoy</div><div class="val">${fmtNum(g.hoy)}</div><div class="det">${g.hoy === 1 ? 'gallina' : 'gallinas'}</div></div>
        <div class="tarjeta cifra"><div class="etq">Tasa de puesta</div><div class="val">${pct === null ? '—' : `${dec(pct * 100, 0)} %`}</div>
          <div class="det">${pct === null ? 'sin gallinas en el periodo' : `${dec(pct, 2)} huevos por gallina y día`}</div></div>
        <div class="tarjeta cifra"><div class="etq">Por gallina</div><div class="val">${t && t.media_gallinas ? dec(t.puestos / t.media_gallinas) : '—'}</div>
          <div class="det">${t && t.media_gallinas ? `huevos en ${fmtDias(t.dias)} (media de ${dec(t.media_gallinas)} gallinas)` : ''}</div></div>
        <div class="tarjeta cifra" title="Días del periodo ÷ docenas puestas (sin los recibidos)"><div class="etq">🥚 Docena cada</div><div class="val">${docenaTxt}</div>
          <div class="det">${docena === null ? 'sin puestas en el periodo' : `${docenas(t.puestos)} en ${fmtDias(t.dias)}`}</div></div>
      </div>
      <details class="gallinas-hist">
        <summary>Altas y bajas (${g.movimientos.length})</summary>
        ${htmlListaPaginada('gallinas', 'todo', g.movimientos, filaGallinas)}
      </details>`
      : `<p class="vacio">Aún no hay gallinas apuntadas.${estado.admin ? ' Pulsa «+ Alta» y apunta las que tenéis.' : ''}</p>`}
    </section>`;
}

/** Tiempo desde un día: «1 año y 3 meses», «8 meses» o, con menos de dos meses, en días. */
function edadTexto(desde) {
  const a = deIso(desde), b = deIso(hoy());
  const meses = (b.getFullYear() - a.getFullYear()) * 12 + b.getMonth() - a.getMonth() - (b.getDate() < a.getDate() ? 1 : 0);
  if (meses < 2) return fmtDias(diasEntre(desde, hoy()));
  const an = Math.floor(meses / 12), m = meses % 12;
  return [an && `${an} ${an === 1 ? 'año' : 'años'}`, m && `${m} ${m === 1 ? 'mes' : 'meses'}`].filter(Boolean).join(' y ');
}

/** Tarjeta «Edad de las gallinas» de Informes: un lote por alta, contado desde su compra (gallinas.php?lotes=1). */
export function htmlEdadGallinas(lotes) {
  const dudas = lotes.length > 1 && lotes.some((l) => l.quedan < l.llegaron);
  return `<section class="tarjeta bloque edad-gallinas">
      <h2>🎂 Edad de las gallinas</h2>
      ${lotes.length ? `<table class="tabla-compacta">
        <thead><tr><th>Lote</th><th>Gallinas</th><th>Edad</th></tr></thead>
        <tbody>${lotes.map((l) => `<tr>
          <td>${l.compra ? 'Compra' : esc(l.motivo_txt)} del ${fmtFecha(l.desde)}${l.descripcion ? `<br><small class="suave">${esc(l.descripcion)}</small>` : ''}</td>
          <td>${fmtNum(l.quedan)}${l.quedan < l.llegaron ? ` <small class="suave">de ${fmtNum(l.llegaron)}</small>` : ''}</td>
          <td><b>${edadTexto(l.desde)}</b><br><small class="suave">${fmtNum(Math.floor(diasEntre(l.desde, hoy()) / 7))} semanas</small></td></tr>`).join('')}</tbody>
      </table>
      <p class="pequeno suave">Edad a día de hoy, contada desde la compra apuntada en Gastos${lotes.every((l) => l.compra) ? '' : ' o, si no la hay, desde el alta'}. No incluye los meses que tuvieran al llegar.${dudas ? ' Como no se sabe de qué lote era cada baja, se restan del más antiguo.' : ''}</p>`
    : '<p class="vacio">No hay gallinas apuntadas. Se apuntan en <a href="#puestas">Puestas</a>, con «+ Alta».</p>'}
    </section>`;
}
