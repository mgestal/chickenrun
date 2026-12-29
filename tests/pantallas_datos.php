<?php
// Datos ficticios para pantallas.mjs, con fechas relativas a hoy. Uso: php tests/pantallas_datos.php CARPETA (la temporal de ejecutar.php).
declare(strict_types=1);
require __DIR__ . '/base.php';
require "$DIR/api/comun.php";
restore_exception_handler();
if (!str_starts_with(realpath(dirname(PONEDERO_DB)), $DIR)) exit("La base de datos no es la temporal\n");
$P = db();
$P->beginTransaction();
$hash = password_hash('prueba', PASSWORD_DEFAULT);   // el de la app: con otro, la primera entrada lo rehace
foreach (['Ana' => 1, 'Leo' => 0] as $nombre => $admin) {
    alta($P, 'usuarios', ['nombre' => $nombre, 'hash' => $hash, 'admin' => $admin]);
}
foreach (['lat' => '40.4168', 'lon' => '-3.7038'] as $k => $v) $P->prepare('INSERT OR REPLACE INTO ajustes(clave, valor) VALUES (?, ?)')->execute([$k, $v]);

alta($P, 'notas', ['titulo' => 'Mezcla de pienso', 'texto' => "Maíz: 50 %\nTrigo: 30 %\nGuisantes: 20 %", 'usuario_id' => 1, 'cambiado' => D(-3) . ' 10:00:00']);
alta($P, 'gallinas', ['fecha' => D(-60), 'cantidad' => 5, 'motivo' => 'inicial', 'descripcion' => 'Las primeras', 'usuario_id' => 1]);
alta($P, 'gallinas', ['fecha' => D(-59), 'cantidad' => 3, 'motivo' => 'compra', 'usuario_id' => 1]);
for ($n = -60; $n <= 0; $n++) {
    puestas($P, D($n), 4 + ($n * $n) % 4, $n % 3 ? 1 : 2);   // de 4 a 7
    if ($n) alta($P, 'tiempo', ['fecha' => D($n), 'max' => 12 + abs($n) % 9, 'min' => 3 + abs($n) % 5, 'media' => 8 + abs($n) % 7, 'lluvia' => $n === -1 ? 12.4 : 0,
        'hr_media' => 70, 'ith' => 55, 'estres' => 0, 'horas' => 24, 'horas_sensor' => [-1 => 24, -2 => 20, -3 => 0][$n] ?? null, 'actualizado' => D($n) . ' 23:59:00']);
}
alta($P, 'entradas', ['fecha' => D(-6), 'huevos' => 6]);
gasto($P, D(-50), 'Pienso', 2000, ['apertura' => D(-50), 'kg' => 20, 'lugar' => 'Cooperativa']);
gasto($P, D(-20), 'Pienso', 2100, ['apertura' => D(-18), 'kg' => 20]);
gasto($P, D(-30), 'Saneamiento', 600, ['apertura' => D(-30)]);
gasto($P, date('Y-m-d', strtotime('-400 days')), 'Gallinas', 5000);   // la compra del censo inicial
gasto($P, D(-10), 'Medicamentos', 900);
gasto($P, D(-55), 'Inmovilizado', 365000, ['vida_meses' => 12, 'descripcion' => 'Gallinero']);   // 10 € al día: las ventas no lo cubren
alta($P, 'diario', ['fecha' => D(-1), 'texto' => 'Gallina clueca', 'usuario_id' => 1, 'creado' => D(-1) . ' 10:00:00']);

$c = fn(string $n) => alta($P, 'compradores', ['nombre' => $n, 'precio_docena_cent' => 300]);
$carmen = $c('Carmen Pérez');
$vecina = $c('Vecina del 3 con un nombre bastante largo');
$casa = alta($P, 'compradores', ['nombre' => 'Autoconsumo', 'precio_docena_cent' => 0, 'autoconsumo' => 1]);
$v = fn(int $n, int $comp, int $h, array $mas = []) => alta($P, 'ventas', $mas + ['fecha' => D($n), 'comprador_id' => $comp, 'huevos' => $h,
    'precio_docena_cent' => 300, 'total_cent' => $h * 25, 'usuario_id' => 1, 'origen' => 'propios', 'completar' => 1]);
$v(-25, $vecina, 150);   // deja en casa huevos de varias edades
$ids = ['hace3' => $v(-3, $carmen, 12), 'ayer' => $v(-1, $carmen, 12), 'hoy' => $v(0, $carmen, 18),
    'regalo' => $v(-2, $vecina, 6, ['gratis' => 1, 'total_cent' => 0]), 'casa' => $v(-1, $casa, 2, ['gratis' => 1, 'total_cent' => 0, 'antiguedad' => 'recientes'])];
$ped = fn(array $x) => alta($P, 'pedidos', $x + ['comprador_id' => $carmen, 'usuario_id' => 1]);
$ped(['fecha' => D(-4), 'huevos' => 12, 'nota' => 'Para el lunes', 'entregado' => D(-1), 'venta_id' => $ids['ayer']]);
$ped(['fecha' => D(-1), 'huevos' => 12, 'nota' => 'Sin prisa', 'comprador_id' => $vecina]);
$P->commit();
echo json_encode($ids + ['carmen' => $carmen, 'vecina' => $vecina]);
