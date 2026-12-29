<?php
// Recibe el tiempo de la estación meteorológica del gallinero SIN sesión, con un token de servicio de ámbito «tiempo».
// Lo envía cada 2 horas, de 8:07 a 0:07, la Raspberry con enviar-tiempo-weewx.py (resumen de WeeWX por día, hora local de Madrid).
// POST con la cabecera «X-Ponedero-Token: <token>» (o «Authorization: Bearer <token>») y el cuerpo JSON
//   {dias: [{fecha, max, min, media?, lluvia? (mm), hr_media?, ith?, estres, estres_desde?, estres_hasta?, horas, horas_sensor? (de ellas, las del sensor de dentro)}]}   (como mucho TIEMPO_MAX_DIAS)
//   → {guardados}. Cada día sustituye al que hubiera (el de hoy se va completando).
// Los tokens se crean y revocan en Ajustes → Copias. Un token incorrecto cuenta como un login fallido de esa IP.
declare(strict_types=1);
require __DIR__ . '/comun.php';

const TIEMPO_MAX_DIAS = 200;

if (metodo() !== 'POST') metodo_no_permitido();
requerir_token('tiempo');

$dias = cuerpo_json()['dias'] ?? null;
if (!is_array($dias) || !array_is_list($dias) || count($dias) > TIEMPO_MAX_DIAS) {
    error_json('«dias» debe ser una lista de ' . TIEMPO_MAX_DIAS . ' días como mucho');
}
$manana = date('Y-m-d', strtotime('+1 day'));
$num = static function (array $d, string $k, float $min, float $max, bool $opcional = false): ?float {
    $v = $d[$k] ?? null;
    if ($v === null && $opcional) return null;
    if (!is_int($v) && !is_float($v)) error_json("$k no es un número");
    $v = (float) $v;
    if ($v < $min || $v > $max) error_json("$k fuera de rango");
    return round($v, 2);
};
$hora = static function (array $d, string $k): ?int {
    $v = $d[$k] ?? null;
    if ($v === null) return null;
    if (!is_int($v) || $v < 0 || $v > 23) error_json("$k debe ser una hora de 0 a 23");
    return $v;
};
$filas = [];
foreach ($dias as $d) {
    if (!is_array($d)) error_json('Día no válido');
    $fecha = validar_fecha($d['fecha'] ?? null);
    if ($fecha > $manana) error_json('Fecha futura');
    $max = $num($d, 'max', -40, 60);
    $min = $num($d, 'min', -40, 60);
    if ($min > $max) error_json("$fecha: la mínima es mayor que la máxima");
    $media = $num($d, 'media', -40, 60, true);
    if ($media !== null && ($media < $min || $media > $max)) error_json("$fecha: la media no está entre la mínima y la máxima");
    $estres = $d['estres'] ?? 0;
    $horas = $d['horas'] ?? 0;
    if (!is_int($estres) || $estres < 0 || $estres > 24 || !is_int($horas) || $horas < 1 || $horas > 24) {
        error_json("$fecha: estres y horas deben ser enteros de 0 a 24");
    }
    $sensor = $d['horas_sensor'] ?? null;
    if ($sensor !== null && (!is_int($sensor) || $sensor < 0 || $sensor > $horas)) error_json("$fecha: horas_sensor debe ser un entero de 0 a horas");
    $filas[] = [$fecha, $max, $min, $media, $num($d, 'lluvia', 0, 1000, true), $num($d, 'hr_media', 0, 100, true), $num($d, 'ith', 0, 120, true), $estres,
                $hora($d, 'estres_desde'), $hora($d, 'estres_hasta'), $horas, $sensor, date('Y-m-d H:i:s')];
}

$pdo = db();
$pdo->beginTransaction();
$st = $pdo->prepare('INSERT OR REPLACE INTO tiempo(fecha, max, min, media, lluvia, hr_media, ith, estres, estres_desde, estres_hasta, horas, horas_sensor, actualizado)
                     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)');
foreach ($filas as $f) $st->execute($f);
$pdo->commit();
poner_ajuste('tiempo_estacion_ultima', date('Y-m-d H:i:s'));
responder(['guardados' => count($filas)]);
