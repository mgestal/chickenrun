// Pantalla Diario: una página de libreta por mes.
import { api } from '../nucleo/api.js';
import { estado } from '../nucleo/estado.js';
import { deIso, esc, finMes, hoy, inicioMes, nombreMes } from '../nucleo/util.js';
import { lineasCierre, textoDiario } from '../comun/movimientos.js';

/** Vista Diario: una página de libreta por mes, con la fecha en el margen y una línea por anotación. */
export async function vistaDiario(el) {
  const mes = estado.diarioMes;
  const r = await api(`diario.php?desde=${mes}&hasta=${finMes(mes)}`);
  estado.cache.diario = r.entradas;
  const titulo = nombreMes(mes);
  let anterior = null;
  const lineas = r.entradas.flatMap((e, i) => {
    const textos = e.tipo === 'mes' ? lineasCierre(e) : [textoDiario(e)];
    return textos.map((t, k) => {
      const fecha = e.fecha !== anterior ? deIso(e.fecha).toLocaleDateString('es-ES', { weekday: 'short', day: 'numeric' }) : '';
      anterior = e.fecha;
      return `
      <li class="lin pulsable ${e.tipo}${k ? ' sigue' : ''}" data-accion="diario-entrada" data-id="${i}" tabindex="${k ? -1 : 0}" role="button">
        <span class="l-fecha">${esc(fecha)}</span>
        <span class="l-texto">${esc(t)}${e.tipo === 'nota' && e.autor ? ` <small class="l-autor">${esc(e.autor_emoji)}</small>` : ''}</span>
      </li>`;
    });
  });
  if (!lineas.length) lineas.push('<li class="lin"><span class="l-fecha"></span><span class="l-texto suave">Nada apuntado este mes.</span></li>');
  const vacias = Math.max(3, 16 - lineas.length);
  el.innerHTML = `
    <div class="cabecera-bloque">
      <p class="pequeno suave diario-intro">Lo que pasa en el gallinero. Las altas y bajas de gallinas, los sacos que se abren, los huevos descartados, las limpiezas (desde Inicio), las revisiones de stock y el cierre de cada mes se apuntan solos.</p>
      <button class="btn btn-primario" data-accion="nueva-nota">+ Anotar</button>
    </div>
    <article class="libreta">
      <header class="libreta-cab">
        <button class="btn btn-icono" data-accion="diario-mover" data-dir="-1" ${!r.primera || r.primera >= mes ? 'disabled' : ''} aria-label="Mes anterior">‹</button>
        <h2>${esc(titulo.charAt(0).toUpperCase() + titulo.slice(1))}</h2>
        <button class="btn btn-icono" data-accion="diario-mover" data-dir="1" ${mes >= inicioMes(hoy()) ? 'disabled' : ''} aria-label="Mes siguiente">›</button>
      </header>
      <ol class="libreta-hoja">${lineas.join('')}${'<li class="lin vacia" aria-hidden="true"></li>'.repeat(vacias)}</ol>
    </article>
    <p class="pequeno suave">Pulsa una línea para corregirla. Las automáticas se corrigen en su origen (la baja, el saco o el descarte); el cierre del mes abre su resumen, y una revisión de stock, la lista de todas. También se anota desde el calendario.</p>`;
}
