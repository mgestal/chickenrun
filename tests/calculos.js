// Tests de los cálculos de la interfaz (app/js/nucleo/estadistica.js). Lo lanza php tests/ejecutar.php, que copia ese módulo y
// util.js a una carpeta temporal donde Node los lee como módulos ES. Los resultados esperados están calculados a mano.
'use strict';
const path = require('path');
const { pathToFileURL } = require('url');

(async () => {
  const { rectaRegresion, formulaRecta, correlacionIntervalo } = await import(pathToFileURL(path.join(process.argv[2], 'estadistica.js')));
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
  console.log(`cálculos: 3 tests, ${mal} fallos\n`);
  process.exit(mal ? 1 : 0);
})();
