// Enlace público de la huevera de una venta o un regalo: crear, copiar, compartir, código QR, anular y ver la huevera tal como se entregó (F14).
import { api } from '../nucleo/api.js';
import { abrirVentana } from '../nucleo/componentes.js';
import { matrizQr } from '../nucleo/qr.js';
import { $, aviso, esc, fmtFecha, huevosTxt } from '../nucleo/util.js';
import { chipHuevo, htmlCartones } from './cartones.js';
import { edadHuevo, edadTxt } from './frescura.js';

/** QR como SVG, con su margen de 4 módulos. Negro sobre blanco siempre, para que se lea bien. */
function svgQr(texto) {
  const m = matrizQr(texto), n = m.length + 8;
  const d = m.flatMap((f, y) => f.map((c, x) => (c ? `M${x + 4},${y + 4}h1v1h-1z` : ''))).join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${n} ${n}" shape-rendering="crispEdges"><path fill="#fff" d="M0,0h${n}v${n}h-${n}z"/><path fill="#000" d="${d}"/></svg>`;
}

/** Descarga el QR como PNG de unos 1000 px, para imprimirlo y pegarlo en la huevera. */
async function descargarQr(svg) {
  const img = new Image();
  img.src = `data:image/svg+xml,${encodeURIComponent(svg)}`;
  await img.decode();
  const modulos = Number(svg.match(/viewBox="0 0 (\d+)/)[1]), lado = modulos * Math.ceil(1000 / modulos);   // píxeles enteros por módulo
  const lienzo = Object.assign(document.createElement('canvas'), { width: lado, height: lado });
  lienzo.getContext('2d').drawImage(img, 0, 0, lado, lado);
  Object.assign(document.createElement('a'), { href: lienzo.toDataURL('image/png'), download: 'huevera-qr.png' }).click();
}

/** Ventana con la huevera el día de la venta: los días y la frescura de entonces, no los de hoy. */
async function abrirEntregada(ventaId) {
  const { entrega, lotes } = await api(`enlaces.php?venta_id=${ventaId}&huevera=1`);
  const viejo = lotes[0][0];
  abrirVentana({
    titulo: '🥚 Huevera entregada',
    sub: `${huevosTxt(lotes.reduce((s, [, n]) => s + n, 0))} · ${esc(fmtFecha(entrega))}`,
    html: `<p>Así estaba el día de la entrega. El más antiguo tenía <b>${edadTxt(edadHuevo(viejo, entrega))}</b> ${chipHuevo(viejo, entrega)}</p>
      ${htmlCartones(lotes, entrega, 'al entregarlo')}`,
  });
}

export async function abrirEnlaceHuevera(ventaId) {
  let { codigo, saludo, caduca } = await api(`enlaces.php?venta_id=${ventaId}`);
  const dlg = abrirVentana({ titulo: '🔗 Enlace de la huevera', html: '<div data-enlace></div>' });
  const caja = $('[data-enlace]', dlg);
  const url = () => new URL(`huevera.html?c=${codigo}`, location.href.split(/[?#]/)[0]).href;
  const datos = `Empieza con «¡Gracias, ${esc(saludo)}!». No dice si son propios o recibidos, ni los apellidos del comprador, ni el precio.`;
  const pintar = () => {
    caja.innerHTML = codigo ? `
      <p class="pequeno">Quien tenga este enlace ve los huevos de esta entrega, sin usuario ni contraseña: su sitio en la huevera, los días que tienen y su frescura. ${datos}</p>
      <p class="pequeno">${caduca ? `⏳ Funciona hasta el <b>${fmtFecha(caduca)}</b>; después se anula solo.` : '⏳ No caduca.'}</p>
      <input class="enlace-url" readonly value="${esc(url())}" aria-label="Enlace">
      <div class="enlace-qr" role="img" aria-label="Código QR del enlace">${svgQr(url())}</div>
      <div class="enlace-botones">
        <button type="button" class="btn btn-venta" data-e="copiar">📋 Copiar</button>
        ${navigator.share ? '<button type="button" class="btn" data-e="compartir">📤 Compartir</button>' : ''}
        <button type="button" class="btn" data-e="qr">⬇️ Descargar QR</button>
        <a class="btn" href="${esc(url())}" target="_blank" rel="noopener">👁️ Ver enlace</a>
        <button type="button" class="btn" data-e="entregada">🥚 Ver huevera entregada</button>
        <button type="button" class="btn btn-peligro" data-e="anular">Anular</button>
      </div>
      <p class="pequeno suave">Llena la huevera en ese orden: el huevo más antiguo, arriba a la izquierda; el segundo, debajo; y así, columna a columna. Los huevos quedan fijos: solo cambian si corriges esta salida.</p>` : `
      <p>Crea un enlace para que quien recibe los huevos vea cuáles son los más antiguos y dónde están en la huevera.</p>
      <p class="pequeno suave">${datos} Puedes anularlo cuando quieras.</p>
      <div class="enlace-botones">
        <button type="button" class="btn btn-venta" data-e="crear">🔗 Crear enlace</button>
        <button type="button" class="btn" data-e="entregada">🥚 Ver huevera entregada</button>
      </div>`;
  };
  pintar();
  caja.addEventListener('click', async (ev) => {
    const b = ev.target.closest('[data-e]');
    if (!b) return;
    b.disabled = true;
    try {
      if (b.dataset.e === 'crear') { ({ codigo, caduca } = await api('enlaces.php', { method: 'POST', body: { venta_id: ventaId } })); pintar(); }
      if (b.dataset.e === 'copiar') {
        try { await navigator.clipboard.writeText(url()); aviso('Enlace copiado'); } catch { $('.enlace-url', caja).select(); aviso('Copia el enlace seleccionado a mano', true); }
      }
      if (b.dataset.e === 'entregada') await abrirEntregada(ventaId);
      if (b.dataset.e === 'qr') await descargarQr($('.enlace-qr', caja).innerHTML);
      if (b.dataset.e === 'compartir') await navigator.share({ title: 'Tus huevos', text: '🥚 Mira cuáles son tus huevos más antiguos y dónde están en la huevera:', url: url() }).catch(() => {});
      if (b.dataset.e === 'anular' && confirm('¿Anular el enlace? Quien lo tenga dejará de ver los huevos.')) {
        await api(`enlaces.php?id=${ventaId}`, { method: 'DELETE' });
        codigo = null;
        pintar();
        aviso('Enlace anulado');
      }
    } catch (e) { if (e.status !== 401) aviso(e.message, true); } finally { b.disabled = false; }
  });
}
