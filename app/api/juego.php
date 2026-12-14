<?php
// GET                         → ranking, campeones, rachas, medallas, trofeos, hucha y «adivina»
// GET ?accion=periodo&desde&hasta → clasificación (con hucha) de un periodo, para ver semanas, meses y años anteriores
// GET ?accion=resumen&mes=AAAA-MM → resumen de un mes (por defecto, el anterior)
// POST ?accion=adivina {huevos} → apuesta de cuántos huevos habrá el día abierto (adivina_objetivo); una sola, sin cambios
// POST ?accion=semana {huevos}  → apuesta del total de la semana abierta (semana_objetivo); una sola, sin cambios
declare(strict_types=1);
require __DIR__ . '/comun.php';
require __DIR__ . '/juego_lib.php';
$yo = requerir_sesion();
$accion = $_GET['accion'] ?? '';

if (metodo() === 'GET' && $accion === 'resumen') {
    $mes = $_GET['mes'] ?? date('Y-m', strtotime(date('Y-m-01') . ' -1 month'));
    if (!preg_match('/^\d{4}-(0[1-9]|1[0-2])$/', $mes) || $mes > date('Y-m')) error_json('Mes no válido');
    responder(resumen_mes($mes, $yo));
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
    $huevos = validar_entero(cuerpo_json()['huevos'] ?? null, 'huevos', 0, 1000);
    $dia = adivina_objetivo();
    if ($dia === null) error_json('Las apuestas están cerradas hasta las ' . reglas_juego()['apertura'], 409);
    $st = db()->prepare('INSERT OR IGNORE INTO predicciones(usuario_id, fecha, huevos, creado) VALUES (?, ?, ?, ?)');
    $st->execute([$yo['id'], $dia, $huevos, date('Y-m-d H:i:s')]);
    if ($st->rowCount() === 0) error_json('Ya has apostado por ese día y no se puede cambiar', 409);
    responder(adivina_estado($yo['id'], juego_usuarios()));
}
if (metodo() === 'POST' && $accion === 'semana') {
    $huevos = validar_entero(cuerpo_json()['huevos'] ?? null, 'huevos', 0, 10000);
    $lunes = semana_objetivo();
    if ($lunes === null) error_json('La apuesta semanal se abre el sábado y se cierra el lunes a las ' . reglas_juego()['cierre'], 409);
    $st = db()->prepare('INSERT OR IGNORE INTO predicciones_semana(usuario_id, lunes, huevos, creado) VALUES (?, ?, ?, ?)');
    $st->execute([$yo['id'], $lunes, $huevos, date('Y-m-d H:i:s')]);
    if ($st->rowCount() === 0) error_json('Ya has apostado por esa semana y no se puede cambiar', 409);
    responder(semana_estado($yo['id'], juego_usuarios()));
}
metodo_no_permitido();
