<?php
// Tiempo de cada día medido por la estación meteorológica del gallinero (tabla tiempo, que llena tiempo_remoto.php).
// Para todos los usuarios con sesión (lo usan el calendario, el día y Puestas).
// GET ?desde&hasta → {ultima (último envío de la estación, '' si nunca), dias: {fecha: {max, min, media y lluvia en mm (null si no se enviaron), hr, ith, estres,
//                     desde, hasta, horas, horas_sensor (las del sensor de dentro; null si no se sabe), luz (segundos de luz astronómica, con la latitud; null sin ubicación)}}}
// Los días que falten los completa el navegador con Open-Meteo.
declare(strict_types=1);
require __DIR__ . '/comun.php';
require __DIR__ . '/prevision_lib.php';   // horas_luz()
requerir_sesion();
if (metodo() !== 'GET') metodo_no_permitido();

$desde = validar_fecha($_GET['desde'] ?? null);
$hasta = validar_fecha($_GET['hasta'] ?? null);
if ($desde > $hasta) error_json('El periodo no es válido');
if ((strtotime($hasta) - strtotime($desde)) / 86400 > 800) error_json('Periodo demasiado largo');
$ub = ubicacion();
$dias = [];
foreach (tiempo_estacion($desde, $hasta) as $f => $t) {
    $dias[$f] = [
        'max' => (float) $t['max'], 'min' => (float) $t['min'],
        'media' => $t['media'] === null ? null : (float) $t['media'],
        'lluvia' => $t['lluvia'] === null ? null : (float) $t['lluvia'],
        'hr' => $t['hr_media'] === null ? null : (float) $t['hr_media'],
        'ith' => $t['ith'] === null ? null : (float) $t['ith'],
        'estres' => (int) $t['estres'],
        'desde' => $t['estres_desde'] === null ? null : (int) $t['estres_desde'],
        'hasta' => $t['estres_hasta'] === null ? null : (int) $t['estres_hasta'],
        'horas' => (int) $t['horas'],
        'horas_sensor' => $t['horas_sensor'] === null ? null : (int) $t['horas_sensor'],
        'luz' => $ub ? round(horas_luz($f, $ub['lat']) * 3600) : null,
    ];
}
responder(['ultima' => ajustes()['tiempo_estacion_ultima'] ?? '', 'dias' => (object) $dias]);
