<?php
// Reglas de negocio de los *_lib.php. Cada test empieza con la base vacía: corre en una transacción que se deshace.
// Los resultados esperados están calculados a mano, no con las funciones que se prueban.
declare(strict_types=1);
require __DIR__ . '/base.php';
foreach (['comun', 'stock_lib', 'sacos_lib', 'prevision_lib', 'juego_lib', 'diario_lib', 'super_lib', 'anio_lib'] as $f) require_once "$DIR/api/$f.php";
restore_exception_handler();
if (!str_starts_with(realpath(dirname(PONEDERO_DB)), $DIR)) exit("La base de datos no es la temporal\n");

function venta(string $fecha, int $huevos, array $mas = []): int
{
    static $n = 0;
    $c = $mas['comprador_id'] ?? alta(db(), 'compradores', ['nombre' => 'C' . ++$n, 'precio_docena_cent' => 300]);
    return alta(db(), 'ventas', $mas + ['fecha' => $fecha, 'comprador_id' => $c, 'huevos' => $huevos, 'precio_docena_cent' => 300,
                                        'total_cent' => 0, 'origen' => 'propios']);
}

// ---------------------------------------------------------------- Resumen del año

test('F23-S7 En enero se abre el año que acaba de terminar', function () {
    igual([2025, 2025, 2026], array_map(fn($h) => anio_por_defecto($h, '2025-12-30'), ['2026-01-10', '2026-01-31', '2026-02-01']));
    igual([2026, 2026], [anio_por_defecto('2026-01-10', null), anio_por_defecto('2026-01-10', '2024-12-30')]);   // sin recogidas de 2025
    igual(['2027-02-28', '2025-12-31'], array_map('hace_un_anio', ['2028-02-29', '2026-12-31']));
});

// ---------------------------------------------------------------- Semáforo de salud financiera

test('F02-S18 El mes en curso, frente a los mismos días del anterior', function () {
    puestas(db(), '2026-11-01', 6);
    venta('2026-11-05', 1, ['total_cent' => 1000]); gasto(db(), '2026-11-05', 'Medicamentos', 300);
    gasto(db(), '2026-11-20', 'Medicamentos', 5000);
    venta('2026-12-05', 1, ['total_cent' => 900]); gasto(db(), '2026-12-05', 'Medicamentos', 500);
    comedero(db(), '2026-12-01');
    $s = salud_financiera('2026-12-10');
    igual(['2026-12-01', '2026-12-10', 900, 500, 400, 'ambar'], array_values(array_slice($s['mes'], 0, 6)));
    igual(['2026-11-01', '2026-11-10', 700], [$s['mes']['antes']['desde'], $s['mes']['antes']['hasta'], $s['mes']['antes']['resultado_cent']]);
    igual(['2026-11-11', -4600, 'rojo', null], [$s['dias30']['desde'], $s['dias30']['resultado_cent'], $s['dias30']['color'], $s['dias30']['antes']]);
});
test('F02-S19 Un saco cuenta por lo consumido', function () {
    db()->exec("UPDATE categorias SET saco_dias = 30 WHERE nombre = 'Pienso'");
    gasto(db(), '2026-12-01', 'Pienso', 3000, ['apertura' => '2026-12-01']);
    gasto(db(), '2026-12-31', 'Pienso', 3000, ['apertura' => '2026-12-31']);   // cierra el anterior a los 30 días: si no, seguiría abierto hoy
    venta('2026-12-02', 1, ['total_cent' => 2000]);
    igual([1000, 'verde'], [salud_financiera('2026-12-10')['mes']['resultado_cent'], salud_financiera('2026-12-10')['mes']['color']]);
});
test('F02-S23 El beneficio de cada mes', function () {
    puestas(db(), '2026-11-09', 6);
    gasto(db(), '2026-10-20', 'Medicamentos', 999);
    venta('2026-11-12', 1, ['total_cent' => 1000]); gasto(db(), '2026-11-12', 'Medicamentos', 5300);
    venta('2026-12-05', 1, ['total_cent' => 900]); gasto(db(), '2026-12-05', 'Medicamentos', 500);
    comedero(db(), '2026-12-01');
    $r = resultados_periodos('2026-12-10');
    igual([['2026-11-01', '2026-11-30', 1000, 5300, -4300, false], ['2026-12-01', '2026-12-10', 900, 500, 400, true]], array_map('array_values', $r['meses']));
    igual(salud_financiera('2026-12-10')['mes']['resultado_cent'], $r['meses'][1]['resultado_cent']);
});
test('F02-S24 El beneficio de cada semana', function () {
    igual(['meses' => [], 'semanas' => []], resultados_periodos('2026-12-10'));
    puestas(db(), '2026-11-09', 6);
    venta('2026-11-15', 1, ['total_cent' => 1000]); gasto(db(), '2026-11-16', 'Medicamentos', 300); venta('2026-12-10', 1, ['total_cent' => 700]);
    $r = resultados_periodos('2026-12-10');
    igual(['2026-11-09', '2026-11-16', '2026-11-23', '2026-11-30', '2026-12-07'], array_column($r['semanas'], 'desde'));
    igual([1000, -300, 0, 0, 700], array_column($r['semanas'], 'resultado_cent'));
    igual(['2026-11-15', '2026-12-10', true], [$r['semanas'][0]['hasta'], $r['semanas'][4]['hasta'], $r['semanas'][4]['en_curso']]);
    igual(array_sum(array_column($r['meses'], 'resultado_cent')), array_sum(array_column($r['semanas'], 'resultado_cent')));
    $m = resultados_periodos('2028-03-31')['meses'];   // un 31: restar meses no debe saltarse ninguno
    igual([12, '2027-04-01', '2028-02-01', '2028-02-29'], [count($m), $m[0]['desde'], $m[10]['desde'], $m[10]['hasta']]);
});
test('Semáforo: límites de ± 4 € y meses de distinta duración', function () {
    igual(['rojo', 'ambar', 'ambar', 'ambar', 'verde'], array_map('salud_color', [-401, -400, 0, 400, 401]));
    puestas(db(), '2026-01-01', 6);
    $antes = fn($h) => array_slice(array_values(salud_financiera($h)['mes']['antes']), 0, 2);
    igual([['2027-01-01', '2027-01-31'], ['2027-02-01', '2027-02-28'], ['2026-12-01', '2026-12-01']], array_map($antes, ['2027-02-28', '2027-03-30', '2027-01-01']));
    $d = salud_financiera('2027-03-30')['dias30'];
    igual(['2027-03-01', '2027-01-30', '2027-02-28'], [$d['desde'], $d['antes']['desde'], $d['antes']['hasta']]);
});

// ---------------------------------------------------------------- Stock

test('Frescura: último y primer día de cada grado, iguales en el servidor y en la interfaz', function () {
    igual([0, 0, 1, 1, 2, 2, 3, 3, 4], array_map('grado_frescura', [0, 2, 3, 9, 10, 21, 22, 28, 29]));
    preg_match_all('/hasta: (\d+)/', file_get_contents(__DIR__ . '/../app/js/comun/frescura.js'), $m);
    igual(FRESCURA_LIMITES, array_map('intval', $m[1]));
});

test('Stock: recogidas + recibidos − salidas, al final de cada día', function () {
    puestas(db(), '2025-03-01', 10);
    alta(db(), 'entradas', ['fecha' => '2025-03-02', 'huevos' => 5]);
    venta('2025-03-03', 4);
    igual([0, 10, 15, 11, 11], array_map('stock_total', ['2025-02-28', '2025-03-01', '2025-03-02', '2025-03-03', null]));
});
test('Stock: los movimientos de días futuros no cuentan hoy', function () {
    puestas(db(), D(0), 6);
    alta(db(), 'entradas', ['fecha' => D(1), 'huevos' => 12]);
    igual(6, stock_total());
    igual(18, stock_total(D(1)));
});
test('Stock: una salida sin origen se lleva los más viejos de los dos juntos', function () {
    puestas(db(), '2025-03-01', 3);
    alta(db(), 'entradas', ['fecha' => '2025-03-02', 'huevos' => 3]);
    puestas(db(), '2025-03-03', 3);
    $v = venta('2025-03-04', 5, ['origen' => '']);
    igual(['propios' => 3, 'recibidos' => 2], stock_simular()['salidas'][$v]);
    igual([['fecha' => '2025-03-02', 'huevos' => 1, 'origen' => 'recibidos'], ['fecha' => '2025-03-03', 'huevos' => 3, 'origen' => 'propios']], stock_lotes());
});
test('Stock: una mixta que se queda corta se completa y el total cuadra', function () {
    puestas(db(), '2025-03-01', 2);
    alta(db(), 'entradas', ['fecha' => '2025-03-01', 'huevos' => 10]);
    $v = venta('2025-03-02', 8, ['origen' => 'mixto', 'propios_fijos' => 5]);
    igual(['propios' => 2, 'recibidos' => 6], stock_simular()['salidas'][$v]);
    igual(4, array_sum(stock_por_origen()));
    igual(4, stock_total());
});
test('Stock: al corregir una salida no se cuenta a sí misma', function () {
    puestas(db(), '2025-03-01', 6);
    $v = venta('2025-03-02', 6);
    $s = ['fecha' => '2025-03-02', 'huevos' => 6, 'antiguedad' => 'antiguos', 'origen' => 'propios', 'propios_fijos' => null];
    comprobar_origen(['id' => $v] + $s, false);
    try {
        comprobar_origen($s, false);
    } catch (ErrorRegla $e) {
        igual(409, $e->getCode());
        return;
    }
    throw new Fallo('una salida nueva sin huevos tenía que dar ErrorRegla');
});
test('Frescura: pronto desde 22 días y pasados desde 29', function () {
    foreach ([21 => 1, 22 => 2, 28 => 4, 29 => 8] as $dias => $n) puestas(db(), D(-$dias), $n);
    igual(['propios' => 14, 'recibidos' => 0, 'pronto' => 6, 'pasados' => 8], stock_viejos());
    igual([1, 1, 1, 2, 2, 3, 3, 4], array_map('grado_frescura', [3, 4, 9, 10, 21, 22, 28, 29]));
});
test('Venta: importe redondeado al céntimo y regalo a cero', function () {
    igual([350, 292, 29, 0], [total_venta(12, 350, false), total_venta(10, 350, false), total_venta(1, 350, false), total_venta(12, 350, true)]);
});

// ---------------------------------------------------------------- Sacos

test('Sacos: uno terminado cuesta justo su precio, repartido por días', function () {
    gasto(db(), '2024-12-20', 'Pienso', 2000, ['apertura' => '2025-01-01']);
    gasto(db(), '2024-12-20', 'Pienso', 9999, ['apertura' => '2025-01-21']);   // cierra el anterior el día 20
    $l = sacos_lineas()[0];
    igual(['2025-01-20', 20, false], [$l[0]['cierre'], $l[0]['dias'], $l[0]['en_uso']]);
    igual([0, 1000, 1000, 2000], [coste_repartido_test('2024-12-01', '2024-12-31'), coste_repartido_test('2025-01-01', '2025-01-10'),
                                 coste_repartido_test('2025-01-11', '2025-01-20'), coste_repartido_test('2025-01-01', '2025-01-20')]);
});
test('Sacos: el abierto sigue el ritmo de los terminados (días por euro)', function () {
    gasto(db(), D(-30), 'Pienso', 2000, ['apertura' => D(-30)]);   // duró 20 días
    gasto(db(), D(-10), 'Pienso', 3000, ['apertura' => D(-10)]);   // 30 días previstos
    $s = sacos_lineas()[0][1];
    igual(['historial', 30, D(19)], [$s['fuente'], $s['dias_previstos'], $s['fin_previsto']]);
    igual(1100, coste_repartido_test(D(-10), D(0)));   // 11 días a 1 €
    igual(1100, coste_repartido_test(D(-10), D(40)), 'los días futuros no cuentan');
});
test('Sacos: si dura más de lo previsto, se reparte entre los días que lleva', function () {
    db()->exec('UPDATE categorias SET saco_dias = 30');
    gasto(db(), D(-59), 'Pienso', 6000, ['apertura' => D(-59)]);   // 60 días con hoy
    igual([1000, 6000], [coste_repartido_test(D(-9), D(0)), coste_repartido_test(D(-59), D(0))]);
});
test('Sacos: sin abrir no cuesta nada, y otra categoría no cierra el saco', function () {
    gasto(db(), '2025-01-01', 'Pienso', 5000);
    igual(0, coste_repartido_test('2025-01-01', D(0)));
    gasto(db(), '2025-01-01', 'Pienso', 1000, ['apertura' => '2025-01-01']);
    gasto(db(), '2025-01-05', 'Saneamiento', 1000, ['apertura' => '2025-01-05']);
    igual([true, true], array_map(fn($l) => $l[0]['en_uso'], sacos_lineas()));
});
test('Sacos: no se abren dos de la misma categoría el mismo día ni en el futuro', function () {
    gasto(db(), D(-5), 'Pienso', 1000, ['apertura' => D(-5)]);
    $codigo = function (string $f, string $cat): int {
        try { apertura_valida($f, 0, categoria(db(), $cat)); return 0; } catch (ErrorRegla $e) { return $e->getCode(); }
    };
    igual([409, 0, 0, 400], [$codigo(D(-5), 'Pienso'), $codigo(D(-5), 'Saneamiento'), $codigo(D(-4), 'Pienso'), $codigo(D(1), 'Pienso')]);
});

test('Tareas: dos meses después, sin pasarse de fin de mes', function () {
    igual(['2027-02-28', '2026-03-15', '2026-03-02'], [tarea_proxima('2026-12-31', 2, 'meses'), tarea_proxima('2026-01-15', 2, 'meses'), tarea_proxima('2026-02-28', 2, 'dias')]);
});
test('Sacos: sin terminados, la previsión usa la duración de la categoría', function () {
    igual(null, prevision_pienso());
    db()->exec('UPDATE categorias SET saco_dias = 30');
    gasto(db(), D(0), 'Pienso', 1000);
    igual([30, 1, null], [prevision_pienso()['dias'], prevision_pienso()['sin_abrir'], prevision_pienso()['fin_previsto']]);
    gasto(db(), D(-40), 'Pienso', 1000, ['apertura' => D(-40)]);   // ya dura más de los 30 previstos
    igual([30, true], [prevision_pienso()['dias'], prevision_pienso()['pasado']]);
});

/** Lo consumido de los sacos en un periodo, tal como lo ve el balance. */
function coste_repartido_test(string $desde, string $hasta): int
{
    return costes_periodo($desde, $hasta)['reparto_consumido'];
}

// ---------------------------------------------------------------- Supermercado

test('Supermercado: cada precio vale desde su fecha; corregir quita los posteriores', function () {
    $p = fn(string $f): int => super_precio(super_precios()['precios'], $f);
    poner_super_precio(300, D(-20), 80);   // antes de esa fecha siguen los precios de partida, si son anteriores
    poner_super_precio(400, D(-5), 80);
    igual([300, 300, 400, 400], [$p(D(-20)), $p(D(-6)), $p(D(-5)), $p(D(0))]);
    $n = count(super_precios()['precios']);
    poner_super_precio(400, D(0), 85);     // mismo precio: solo cambia el porcentaje y la revisión
    igual([$n, 85, HOY], [count(super_precios()['precios']), super_precios()['m_pct'], super_precios()['revisado']]);
    poner_super_precio(350, D(-10), 85);   // corrección
    igual([300, 350, 350], [$p(D(-11)), $p(D(-10)), $p(D(0))]);
    $codigo = 0;
    try { poner_super_precio(350, D(1), 85); } catch (ErrorRegla $e) { $codigo = $e->getCode(); }
    igual(400, $codigo);
});

// ---------------------------------------------------------------- Amortización y coste

test('Amortización: lineal por días, y después de la vida útil, nada', function () {
    gasto(db(), '2023-01-01', 'Inmovilizado', 36500, ['vida_meses' => 12]);
    $a = amortizables();
    igual(['2023-12-31', 365], [$a[0]['fin'], $a[0]['dias']]);
    igual([0, 100, 3100, 36500, 0], array_map(fn($p) => amortizacion($a, ...$p), [['2022-01-01', '2022-12-31'], ['2023-01-01', '2023-01-01'],
        ['2023-01-01', '2023-01-31'], ['2023-01-01', '2023-12-31'], ['2024-01-01', '2024-12-31']]));
});
test('Amortización: con una baja, lo pendiente cuenta ese día', function () {
    gasto(db(), '2023-01-01', 'Inmovilizado', 36500, ['vida_meses' => 12, 'baja' => '2023-03-01']);
    $a = amortizables();
    igual([5900, 30600, 0], [amortizacion($a, '2023-01-01', '2023-02-28'), amortizacion($a, '2023-03-01', '2023-03-01'), amortizacion($a, '2023-03-02', '2023-12-31')]);
});
test('Amortización: sin vida propia, la de la categoría', function () {
    db()->exec("UPDATE categorias SET vida_anios = 2.5 WHERE nombre = 'Inmovilizado'");
    gasto(db(), '2023-01-01', 'Inmovilizado', 1000);
    igual([30, '2025-06-30'], [amortizables()[0]['vida_meses'], amortizables()[0]['fin']]);
});
test('Coste: directos + sacos consumidos + amortización; la caja, por fecha de compra', function () {
    gasto(db(), '2023-01-10', 'Medicamentos', 1500);
    gasto(db(), '2023-01-01', 'Pienso', 2000, ['apertura' => '2023-01-22']);   // 10 días en enero
    gasto(db(), '2023-01-01', 'Pienso', 7000, ['apertura' => '2023-02-11']);   // el anterior duró 20 días
    gasto(db(), '2023-01-01', 'Inmovilizado', 36500, ['vida_meses' => 12]);
    igual(['gastos' => 47000, 'reparto_compras' => 9000, 'reparto_consumido' => 1000, 'inmovilizado_compras' => 36500,
           'amortizacion' => 3100, 'coste' => 5600], costes_periodo('2023-01-01', '2023-01-31'));
});
test('Coste: el acumulado de cada día es el del balance hasta ese día', function () {
    foreach ([['2023-01-07', 1999, 3], ['2023-02-20', 3333, 7], ['2023-04-11', 2501, 5]] as [$f, $c, $d]) {
        gasto(db(), $f, 'Pienso', $c, ['apertura' => $f]);
        gasto(db(), $f, 'Inmovilizado', $c, ['vida_meses' => $d]);
        gasto(db(), $f, 'Medicamentos', $c);
    }
    $a = coste_acumulado('2023-01-01', '2023-12-31');
    igual(365, count($a));
    foreach ($a as $dia => $c) igual(array_intersect_key(costes_periodo('2023-01-01', $dia), ['coste' => 1, 'amortizacion' => 1]), ['amortizacion' => $c['amortizacion'], 'coste' => $c['coste']], $dia);
});
test('Coste: el cierre de mes del diario usa el mismo coste', function () {
    puestas(db(), '2023-01-15', 12);
    gasto(db(), '2023-01-01', 'Inmovilizado', 36500, ['vida_meses' => 12]);
    $c = diario_cierres('2023-01-01', '2023-01-31')[0];
    igual([12, 36500, 3100], [$c['huevos'], $c['gastos_cent'], $c['coste_cent']]);
});
test('Conversión: kg por docena y gramos por gallina y día; un saco sin peso no cuenta', function () {
    db()->exec('UPDATE categorias SET saco_dias = 25');
    alta(db(), 'gallinas', ['fecha' => D(-40), 'cantidad' => 10, 'motivo' => 'compra']);
    $id = gasto(db(), D(-9), 'Pienso', 1000, ['apertura' => D(-9), 'kg' => 25]);   // 1 kg al día
    puestas(db(), D(-5), 120);
    $c = conversion_pienso(D(-9), D(0));
    igual([10.0, 10, 1.0, 100.0, 0], [$c['kg'], $c['dias'], $c['kg_docena'], $c['g_gallina_dia'], $c['sin_kg']]);
    db()->exec("UPDATE gastos SET kg = NULL WHERE id = $id");
    $c = conversion_pienso(D(-9), D(0));
    igual([0, null, 1], [$c['dias'], $c['kg_docena'], $c['sin_kg']]);
});

// ---------------------------------------------------------------- Censo y previsiones

test('Censo: tasa de puesta por gallina y día, y nunca en negativo', function () {
    alta(db(), 'gallinas', ['fecha' => '2025-03-01', 'cantidad' => 6, 'motivo' => 'compra']);
    alta(db(), 'gallinas', ['fecha' => '2025-03-06', 'cantidad' => -2, 'motivo' => 'muerte']);
    puestas(db(), '2025-03-02', 25);
    $t = tasa_puesta('2025-02-01', '2025-03-10');   // 5 días con 6 y 5 con 4
    igual([10, 50, 25], [$t['dias'], $t['gallina_dias'], $t['puestos']]);
    igual(null, error_censo());
    alta(db(), 'gallinas', ['fecha' => '2025-03-07', 'cantidad' => -5, 'motivo' => 'muerte']);
    igual(true, str_contains((string) error_censo(), '-1 gallinas'));
});
test('Previsión del día: 60 % la última semana y 40 % las dos últimas, por gallina', function () {
    foreach (range(1, 14) as $n) puestas(db(), D(-$n), $n <= 7 ? 6 : 3);   // medias: 6 y 4,5
    igual(5.4, bot_prediccion(HOY)['razon']['estimacion'], 'sin censo');
    alta(db(), 'gallinas', ['fecha' => D(-30), 'cantidad' => 10, 'motivo' => 'compra']);
    igual(5.4, bot_prediccion(HOY)['razon']['estimacion'], 'con censo');
    alta(db(), 'gallinas', ['fecha' => D(-1), 'cantidad' => 10, 'motivo' => 'compra']);
    igual(20, bot_prediccion(HOY)['razon']['gallinas']);
    igual(null, bot_prediccion(D(-14)), 'sin días anteriores');
});
test('Horas de luz: las del almanaque en Madrid', function () {
    cerca(15.07, horas_luz('2025-06-21', 40.4), 0.1, 'solsticio de verano');
    cerca(9.28, horas_luz('2025-12-21', 40.4), 0.1, 'solsticio de invierno');
});
test('Previsión de la semana: lo apuntado y, para los días que faltan, la estimación', function () {
    foreach (range(1, 21) as $n) puestas(db(), D(-$n), 5);
    $antes = (int) date('N') - 1;   // días ya pasados de esta semana
    $p = prevision_semana();
    igual([5 * $antes, 35 - 5 * $antes, 35], [$p['llevamos'], $p['previstos'], $p['total']]);
    puestas(db(), HOY, 9);   // hoy, más de lo estimado
    $p = prevision_semana();
    igual(5 * $antes + 9, $p['llevamos']);
    igual([HOY, 9, 'hoy'], $p['dias'][$antes]);
});
test('Previsión de encargos: por orden, con el ritmo de 14 días', function () {
    $casa = alta(db(), 'compradores', ['nombre' => 'Casa', 'precio_docena_cent' => 0, 'autoconsumo' => 1]);
    foreach (range(1, 14) as $n) { puestas(db(), D(-$n), 4); venta(D(-$n), 1, ['comprador_id' => $casa]); }
    puestas(db(), HOY, 50);          // hoy no cuenta en el ritmo
    venta(D(-2), 20);                // una venta suelta tampoco
    $v = venta(D(-3), 7, ['comprador_id' => $casa]);   // ni el autoconsumo que entrega un encargo
    alta(db(), 'pedidos', ['fecha' => D(-4), 'comprador_id' => $casa, 'huevos' => 7, 'entregado' => D(-3), 'venta_id' => $v]);
    $r = prevision_encargos([['huevos' => 6], ['huevos' => 8], ['huevos' => 4]], 10);
    igual(['dias' => 14, 'puestas' => 4.0, 'salen' => 1.0, 'neto' => 3.0], $r['ritmo']);
    igual([['huevos' => 6, 'listo' => true, 'faltan' => 0, 'prevision' => null, 'prevision_neta' => null],
           ['huevos' => 8, 'listo' => false, 'faltan' => 4, 'prevision' => D(1), 'prevision_neta' => D(2)],
           ['huevos' => 4, 'listo' => true, 'faltan' => 0, 'prevision' => null, 'prevision_neta' => null]], $r['pendientes']);
});

test('Juego: las recogidas sin autor no dan medallas', function () {
    puestas(db(), '2025-03-01', 30);
    puestas(db(), '2025-03-02', 30);
    igual([], juego_diario());
    igual([], titulos(juego_diario()));
});

test('F05-S7 La apuesta de la semana se cambia hasta el domingo a las 23:59', function () {
    $abierta = fn(string $t) => semana_objetivo(strtotime($t));
    igual([null, '2025-03-10', '2025-03-10', null],
          array_map($abierta, ['2025-03-07 23:59:59', '2025-03-08 00:00:00', '2025-03-09 23:59:59', '2025-03-10 00:00:00']));
    igual(true, guardar_apuesta(2, '2025-03-10', 4, true, '2025-03-08'));
    igual(true, guardar_apuesta(2, '2025-03-10', 24, true, '2025-03-09'));
    igual(false, guardar_apuesta(2, '2025-03-10', 30, true, '2025-03-10'));
    igual([[2, 24]], db()->query("SELECT usuario_id, huevos FROM predicciones_semana WHERE lunes = '2025-03-10'")->fetchAll(PDO::FETCH_NUM));
});

ejecutar('Reglas', fn() => db()->beginTransaction(), fn() => db()->inTransaction() && db()->rollBack());
