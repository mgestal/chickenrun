<?php
// GET                         → ranking, campeones, rachas, medallas, trofeos y «adivina»
// GET ?accion=periodo&desde&hasta → clasificación de un periodo, para ver semanas, meses y años anteriores
// GET ?accion=resumen&mes=AAAA-MM → resumen de un mes (por defecto, el anterior)
// POST ?accion=adivina {huevos} → apuesta de cuántos huevos habrá el día abierto (adivina_objetivo)
// POST ?accion=semana {huevos}  → apuesta del total de la semana abierta (semana_objetivo)
//   Una por persona; repetir el POST la cambia hasta las 23:59 del día anterior (guardar_apuesta). Con {para}, el día o
//   el lunes que se ve en pantalla, se rechaza si ya no es el que está abierto.
declare(strict_types=1);
require __DIR__ . '/comun.php';
require __DIR__ . '/juego_lib.php';
require_once __DIR__ . '/anio_lib.php';
$yo = requerir_sesion();
$accion = $_GET['accion'] ?? '';

if (metodo() === 'GET' && $accion === 'resumen') {
    $mes = $_GET['mes'] ?? date('Y-m', strtotime(date('Y-m-01') . ' -1 month'));
    if (!preg_match('/^\d{4}-(0[1-9]|1[0-2])$/', $mes) || $mes > date('Y-m')) error_json('Mes no válido');
    responder(resumen_mes($mes, $yo) + ['comparacion' => mes_comparacion($mes, (bool) $yo['admin'])]);
}
if (metodo() === 'GET' && $accion === 'periodo') {
    $desde = validar_fecha($_GET['desde'] ?? null, 'desde');
    $hasta = validar_fecha($_GET['hasta'] ?? null, 'hasta');
    if ($hasta < $desde) error_json('Periodo no válido');
    responder(periodo(juego_usuarios(), juego_diario(), $desde, $hasta));
}
if (metodo() === 'GET') {
    responder(juego_estado($yo['id']));
}
if (metodo() === 'POST' && $accion === 'adivina') {
    $d = cuerpo_json();
    $huevos = validar_entero($d['huevos'] ?? null, 'huevos', 0, 1000);
    $dia = adivina_objetivo();
    if ($dia === null) error_json('Las apuestas están cerradas hasta las ' . reglas_juego()['apertura'], 409);
    if (($d['para'] ?? $dia) !== $dia) error_json('Esa apuesta ya está cerrada. Actualiza la pantalla', 409);
    if (!guardar_apuesta($yo['id'], $dia, $huevos)) error_json('Ya has apostado por hoy: solo se podía cambiar hasta las 23:59 de ayer', 409);
    responder(adivina_estado($yo['id'], juego_usuarios()));
}
if (metodo() === 'POST' && $accion === 'semana') {
    $d = cuerpo_json();
    $huevos = validar_entero($d['huevos'] ?? null, 'huevos', 0, 10000);
    $lunes = semana_objetivo();
    if ($lunes === null) error_json('La apuesta semanal se abre el sábado y se cierra el domingo a las ' . SEMANA_CIERRE, 409);
    if (($d['para'] ?? $lunes) !== $lunes) error_json('Esa apuesta ya está cerrada. Actualiza la pantalla', 409);
    if (!guardar_apuesta($yo['id'], $lunes, $huevos, true)) error_json('Esa semana ya ha empezado: la apuesta no se puede cambiar', 409);
    responder(semana_estado($yo['id'], juego_usuarios()));
}
metodo_no_permitido();
