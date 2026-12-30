// Tests de los cálculos de la interfaz (app/js/nucleo/estadistica.js y qr.js). Lo lanza php tests/ejecutar.php, que copia esos módulos y
// util.js a una carpeta temporal donde Node los lee como módulos ES. Los resultados esperados están calculados a mano.
'use strict';
const path = require('path');
const { pathToFileURL } = require('url');

(async () => {
  const { rectaRegresion, formulaRecta, correlacionIntervalo } = await import(pathToFileURL(path.join(process.argv[2], 'estadistica.js')));
  const { matrizQr } = await import(pathToFileURL(path.join(process.argv[2], 'qr.js')));
  const { htmlDocenas, huevosDebajo } = await import(pathToFileURL(path.join(process.argv[2], 'util.js')));
  let mal = 0;
  const test = (nombre, f) => {
    try { f(); console.log(`ok    ${nombre}`); } catch (e) { mal++; console.log(`FALLA ${nombre}\n      ${e.message}`); }
  };
  const cerca = (esperado, real, que) => { if (!(Math.abs(esperado - real) < 1e-9)) throw new Error(`${que}: esperado ${esperado}, sale ${real}`); };
  const fechas = ['2025-03-01', '2025-03-02', '2025-03-03', '2025-03-04'];

  test('F11-S1 La recta de regresión', () => {
    const xs = [10, 12, 14, 16], ys = [0.5, 0.5, 0.7, 0.7];
    const r = rectaRegresion(xs, ys);
    cerca(0.04, r.pendiente, 'pendiente');
    cerca(0.6, r.corte + r.pendiente * 13, 'valor a las 13 horas');
    cerca(2 / Math.sqrt(5), correlacionIntervalo(fechas, xs, ys).r, 'R');   // 0,8 / √(20 · 0,04) = 0,894
  });
  test('F11-S2 Un factor que no cambia no tiene recta', () => {
    const xs = [12, 12, 12, 12], ys = [0.4, 0.5, 0.6, 0.7];
    if (rectaRegresion(xs, ys) !== null || correlacionIntervalo(fechas, xs, ys) !== null) throw new Error('tenía que salir null');
  });
  test('F11-S7 La fórmula de la recta', () => {
    const igual = (esperado, real) => { if (esperado !== real) throw new Error(`esperado «${esperado}», sale «${real}»`); };
    igual('Y = 0,08 + 0,04 · x', formulaRecta(rectaRegresion([10, 12, 14, 16], [0.5, 0.5, 0.7, 0.7])));
    igual('Y = 0,714 − 0,0096 · x', formulaRecta(rectaRegresion([0, 10, 20, 30], [0.7, 0.6, 0.6, 0.38])));
    igual('Y = −0,5 + 0,1 · x', formulaRecta({ corte: -0.5, pendiente: 0.1 }));
  });
  test('F21-S1 Cómo se escribe un total', () => {
    const lee = (h) => [htmlDocenas(h).replace(/<[^>]+>/g, ''), huevosDebajo(h)].join('|');
    for (const [h, sale] of [[99, '8 doc. + 3 🥚|99 huevos'], [78, '6½ doc.|78 huevos'], [24, '2 doc.|24 huevos'], [9, '9 huevos|'], [6, '6 huevos|'], [1, '1 huevo|'], [0, '0 huevos|'], [12, '1 doc.|12 huevos'], [13, '1 doc. + 1 🥚|13 huevos']])
      if (lee(h) !== sale) throw new Error(`${h}: esperado «${sale}», sale «${lee(h)}»`);
  });
  // Las huellas son de los códigos de qrencode 4 (corrección M), que se leyeron con zbar. Versiones 2, 6 (4 bloques) y 10.
  test('F14-S12 Un código QR correcto', () => {
    for (const [n, huella] of [[15, '64e1f262f2e4bff0'], [106, '59ba809cd1f4d2b1'], [213, '69e380f062c2fe4e']]) {
      const m = matrizQr('https://ejemplo.org/huevera.html?c=aZ_-9'.repeat(6).slice(0, n));
      const h = require('crypto').createHash('sha256').update(m.flat().join('')).digest('hex').slice(0, 16);
      if (h !== huella) throw new Error(`${n} letras: el código no es el de referencia`);
    }
  });
  console.log(`cálculos: 5 tests, ${mal} fallos\n`);
  process.exit(mal ? 1 : 0);
})();
