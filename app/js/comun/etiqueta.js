// Etiqueta para pegar en la huevera (F14): el QR del enlace, el saludo, el número de huevos y la fecha de entrega. Se imprime o se descarga como PNG.
import { abrirVentana, imprimirCaja } from '../nucleo/componentes.js';
import { matrizQr } from '../nucleo/qr.js';
import { $, aviso, fmtFecha, huevosTxt } from '../nucleo/util.js';

const ANCHO = 840, ALTO = 480;   // 7 × 4 cm a 305 puntos por pulgada

/** QR como SVG, con su margen de 4 módulos. Negro sobre blanco siempre, para que se lea bien. */
export function svgQr(texto) {
  const m = matrizQr(texto), n = m.length + 8;
  const d = m.flatMap((f, y) => f.map((c, x) => (c ? `M${x + 4},${y + 4}h1v1h-1z` : ''))).join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${n} ${n}" shape-rendering="crispEdges"><path fill="#fff" d="M0,0h${n}v${n}h-${n}z"/><path fill="#000" d="${d}"/></svg>`;
}

/** Escribe un texto en una línea, con la letra más pequeña si no cabe en `max` píxeles. */
function escribir(x, texto, px, y, max, peso = 400) {
  do x.font = `${peso} ${px}px system-ui, sans-serif`; while (x.measureText(texto).width > max && --px > 14);
  x.fillText(texto, 456, y, max);
}

async function dibujar({ url, saludo, entrega, caduca, huevos }) {
  const img = new Image();
  img.src = `data:image/svg+xml,${encodeURIComponent(svgQr(url))}`;
  await img.decode();
  const c = Object.assign(document.createElement('canvas'), { width: ANCHO, height: ALTO });
  const x = c.getContext('2d');
  x.fillStyle = '#fff';
  x.fillRect(0, 0, ANCHO, ALTO);
  x.imageSmoothingEnabled = false;
  x.drawImage(img, 16, 30, 420, 420);
  x.fillStyle = '#000';
  const max = ANCHO - 456 - 24;
  escribir(x, `¡Gracias, ${saludo}!`, 38, 92, max, 700);
  escribir(x, huevosTxt(huevos), 74, 186, max, 800);
  escribir(x, `Entregados el ${fmtFecha(entrega)}`, 32, 246, max);
  escribir(x, 'Escanea el código y mira', 27, 332, max);
  escribir(x, 'cuáles gastar primero.', 27, 368, max);
  if (caduca) escribir(x, `Funciona hasta el ${fmtFecha(caduca)}`, 23, 420, max);
  return c.toDataURL('image/png');
}

/** Ventana con la etiqueta. Copias: por defecto, una por huevera de 12. */
export async function abrirEtiqueta(d) {
  const png = await dibujar(d);
  const dlg = abrirVentana({
    titulo: '🏷️ Etiqueta de la huevera',
    html: `
      <img class="etiqueta" src="${png}" alt="Etiqueta con el código QR, ${huevosTxt(d.huevos)}, entregados el ${fmtFecha(d.entrega)}">
      <label>Copias <input type="number" name="copias" min="1" max="40" step="1" inputmode="numeric" value="${Math.min(40, Math.ceil(d.huevos / 12))}"></label>
      <div class="enlace-botones">
        <button type="button" class="btn btn-venta" data-t="imprimir">🖨️ Imprimir</button>
        <button type="button" class="btn" data-t="png">⬇️ Descargar imagen</button>
      </div>
      <p class="pequeno suave">Mide 7 × 4 cm. Imprímela al 100 %, sin ajustar a la página; la línea de puntos es para recortar.</p>`,
  });
  $('[data-t="png"]', dlg).addEventListener('click', () => {
    Object.assign(document.createElement('a'), { href: png, download: `etiqueta-${d.entrega}.png` }).click();
  });
  $('[data-t="imprimir"]', dlg).addEventListener('click', () => {
    const n = $('[name="copias"]', dlg);
    if (!n.reportValidity() || !n.value) return aviso('Indica cuántas copias', true);
    const caja = document.createElement('div');
    caja.className = 'etiquetas';
    caja.innerHTML = `<img src="${png}" alt="">`.repeat(Number(n.value));
    imprimirCaja(caja);
  });
}
