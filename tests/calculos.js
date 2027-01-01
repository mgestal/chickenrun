// Tests de los cálculos de la interfaz (app/js/nucleo/estadistica.js y qr.js). Lo lanza php tests/ejecutar.php, que copia esos módulos y
// util.js a una carpeta temporal donde Node los lee como módulos ES. Los resultados esperados están calculados a mano.
'use strict';
const path = require('path');
const { pathToFileURL } = require('url');

(async () => {
  const { rectaRegresion, formulaRecta, correlacionIntervalo, repartoPuesta, diasDeReparto, porMeses, densidad, agruparPorTiempo, velasSemanales } = await import(pathToFileURL(path.join(process.argv[2], 'estadistica.js')));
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
  const dias = (o) => Object.entries(o).flatMap(([h, n]) => Array(n).fill([Number(h), 10]));
  test('F08-S11 Un reparto compatible con la normal', () => {
    const r = repartoPuesta(dias({ 3: 4, 4: 8, 5: 16, 6: 8, 7: 4 }), 10);
    cerca(5, r.media, 'media');
    cerca(Math.sqrt(48 / 39), r.desv, 'desviación típica');   // 1,11
    cerca(Math.exp(-40 / 12 * 0.25 / 4), r.ajuste.p, 'p');    // curtosis 2,5: JB = 40/6 · 0,5²/4; p = 0,81
    cerca(0.8, r.ajuste.dentro, 'a ±1 desviación');
    if (!r.ajuste.normal || Math.abs(r.ajuste.parecido - 0.899909) > 1e-5) throw new Error(`parecido ${r.ajuste.parecido}`);   // calculado aparte con erf
    if (r.barras.map((b) => b.n.toFixed(6) * 1).join() !== '0,0,0,4,8,16,8,4') throw new Error(r.barras.map((b) => b.n).join());
    const mezcla = repartoPuesta([[5, 5], [5, 10]], 10).barras;   // 1 huevo de 5 gallinas ocupa dos barras: 9 a 11
    cerca(0.75, mezcla[10].n, 'barra del 10');
    cerca(0.25, mezcla[9].n, 'barra del 9');
    cerca(1, mezcla[5].n, 'barra del 5');
    if (repartoPuesta(dias({ 3: 14, 4: 15 }), 10).ajuste !== null || repartoPuesta(dias({ 5: 40 }), 10).ajuste !== null) throw new Error('tenía que salir null');
    const muchas = repartoPuesta([[40, 50], [20, 50], [0, 50]], 50).barras;   // 3 huevos por barra
    if (muchas.length !== 14 || muchas.reduce((a, b) => a + b.n, 0).toFixed(6) !== '3.000000') throw new Error(`${muchas.length} barras`);
  });
  test('F08-S12 Un reparto que no es normal', () => {
    const a = repartoPuesta(dias({ 8: 35, 0: 5 }), 10).ajuste;
    if (a.normal || !(a.asimetria < 0)) throw new Error(JSON.stringify(a));
  });
  const mismo = (esperado, real) => { if (JSON.stringify(esperado) !== JSON.stringify(real)) throw new Error(`esperado ${JSON.stringify(esperado)}, sale ${JSON.stringify(real)}`); };
  test('F08-S16 Los meses que salen', () => {
    const d = { '2025-11-20': [5, 10], '2025-11-21': [0, 10], '2025-11-22': [9, 10], '2025-11-23': [4, 8], '2026-01-01': [0, 8], '2026-01-02': [3, 8], '2026-01-03': [4, 8], '2026-01-04': [1, 8] };
    const l = diasDeReparto(d, '2025-11-20', '2026-01-03');   // hoy es el 4
    mismo([['2025-11-20', 5], ['2025-11-23', 5], ['2026-01-03', 5]], l.map((x) => [x.fecha, x.v]));
    mismo([['2025-11', 2], ['2026-01', 1]], porMeses(l).map((m) => [m.mes, m.dias.length]));
    const meses = Array.from({ length: 14 }, (_, i) => `${2025 + Math.floor(i / 12)}-${String(i % 12 + 1).padStart(2, '0')}`);
    mismo(meses.slice(2), porMeses(meses.map((m) => ({ fecha: `${m}-10` })).reverse()).map((m) => m.mes));
  });
  test('F08-S17 La curva de un mes', () => {
    const g = (l, gallinas = 10) => l.map((h) => ({ v: 10 * h / gallinas, gallinas }));
    for (const l of [g([5, 5, 5, 5, 5, 5, 5, 5]), g([0, 1, 1, 2, 7, 8, 9, 10, 3]), g([1, 2, 3, 3, 3, 4, 4, 4], 4)]) {
      const f = densidad(l);
      let s = 0;
      for (let x = 0.005; x < 30; x += 0.01) s += f(x) * 0.01;
      if (Math.abs(s - 1) > 1e-4) throw new Error(`superficie ${s}`);
    }
    cerca(1 / (0.5 * Math.sqrt(2 * Math.PI)), densidad(g([5, 5, 5, 5]))(5), 'altura con medio huevo de ancho');
  });
  const serie = (l, g = () => 10) => Object.fromEntries(l.map((h, i) => [new Date(Date.UTC(2025, 2, 3 + i)).toISOString().slice(0, 10), [h, g(i)]]));   // desde el lunes 3 de marzo
  const sem = (h) => Array(7).fill(h), r6 = (v) => Math.round(v * 1e6) / 1e6;
  test('F08-S24 El color de cada vela', () => {
    const v = velasSemanales(serie([...sem(5), ...sem(6), 6, 7, 6, 7, 6, 7, 6.5, 2, 6, 4, 4, 4, 4, 4, ...sem(5)]), '2025-03-03', '2025-04-06');
    mismo([['2025-03-10', 0.5, 0.6, 'sube'], ['2025-03-17', 0.6, 0.65, 'igual'], ['2025-03-24', 0.65, 0.4, 'baja'], ['2025-03-31', 0.4, 0.5, 'sube']], v.map((x) => [x.lunes, r6(x.de), r6(x.a), x.sentido]));
    mismo([0.2, 0.6], [v[2].min, v[2].max]);
  });
  test('F08-S25 Lo que no cambia el color', () => {
    const v = velasSemanales(serie([...sem(6), ...sem(12)], (i) => (i < 7 ? 10 : 20)), '2025-03-03', '2025-03-16');
    mismo([['igual', 0.6, 0.6]], v.map((x) => [x.sentido, r6(x.de), r6(x.a)]));
    const h = [...sem(6), ...sem(6), ...sem(6)];
    h[13] = 0; h[14] = 12;
    const w = velasSemanales(serie(h), '2025-03-03', '2025-03-23');
    mismo([[0.6, 0.6], [0.6, 0.6]], w.map((x) => [r6(x.min), r6(x.max)]));
    mismo(1, velasSemanales(serie(h), '2025-03-03', '2025-03-22').length);
  });
  test('F11-S16 Cada día va a su grupo', () => {
    const fs = ['2025-03-01', '2025-03-02', '2025-03-03', '2025-03-04', '2025-03-05'], ds = fs.map((fecha) => ({ fecha }));
    const ver = (...a) => agruparPorTiempo(ds, ...a).map((l) => l.map((d) => Number(d.fecha.slice(8))));
    const lluvia = new Map([0.9, 1, 10, 10.1, null].map((mm, i) => [fs[i], { lluvia: mm }]));
    mismo([[1], [2, 3], [4]], ver(lluvia, 'lluvia'));
    mismo([[2], [3, 4], [5]], ver(lluvia, 'lluvia', 1));
    const temp = new Map([[0, 12], [0.1, 23.9], [15, 24], [null, null]].map(([min, max], i) => [fs[i], { min, max }]));
    mismo([[1], [2], [3]], ver(temp, 'temperatura'));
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
  console.log(`cálculos: 12 tests, ${mal} fallos\n`);
  process.exit(mal ? 1 : 0);
})();
