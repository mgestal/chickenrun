<?php
// Tareas periódicas del gallinero, para cualquier usuario (tareas_lib.php).
// GET → tareas_estado()
// POST {tarea (no 'stock': esa se hace con revision.php), fecha?, nota?} → hecha (hoy por defecto). Si ya estaba apuntada ese día: el agua y la comida no hacen nada; la limpieza, 409.
// PUT {id, fecha, nota} y DELETE ?id: cada persona solo lo suyo (los administradores, todo).
declare(strict_types=1);
require __DIR__ . '/comun.php';
require __DIR__ . '/tareas_lib.php';
$yo = requerir_sesion();

function leer_hecha(array $d): array
{
    $fecha = isset($d['fecha']) ? validar_fecha($d['fecha']) : date('Y-m-d');
    if ($fecha > date('Y-m-d')) error_json('No se puede apuntar una tarea en el futuro');
    return [$fecha, validar_texto($d['nota'] ?? '', 'nota', 300, false)];
}

function hecha_editable(int $id, array $yo): array
{
    $st = db()->prepare('SELECT * FROM tareas_hechas WHERE id = ?');
    $st->execute([$id]);
    $t = $st->fetch() ?: error_json('No existe esa tarea', 404);
    if (!$yo['admin'] && (int) $t['usuario_id'] !== (int) $yo['id']) error_json('Solo puedes cambiar lo que has apuntado tú', 403);
    return $t;
}

/** ¿Está apuntada esa tarea ese día (sin contar $id)? */
function repetida(string $tarea, string $fecha, int $id = 0): bool
{
    $st = db()->prepare('SELECT 1 FROM tareas_hechas WHERE tarea = ? AND fecha = ? AND id <> ?');
    $st->execute([$tarea, $fecha, $id]);
    return (bool) $st->fetchColumn();
}

switch (metodo()) {
    case 'GET':
        responder(tareas_estado($yo['admin']));

    case 'POST':
        $d = cuerpo_json();
        $tarea = $d['tarea'] ?? null;
        if (!is_string($tarea) || !isset(TAREAS[$tarea]) || $tarea === 'stock') error_json('Tarea no válida');
        [$fecha, $nota] = leer_hecha($d);
        if ($tarea === 'limpieza' && repetida($tarea, $fecha)) error_json('Ese día ya hay una limpieza apuntada', 409);
        db()->prepare('INSERT OR IGNORE INTO tareas_hechas(tarea, fecha, nota, usuario_id, creado) VALUES (?, ?, ?, ?, ?)')
            ->execute([$tarea, $fecha, $nota, $yo['id'], date('Y-m-d H:i:s')]);
        responder(tareas_estado($yo['admin']), 201);

    case 'PUT':
        $d = cuerpo_json();
        $t = hecha_editable(validar_entero($d['id'] ?? null, 'id', 1), $yo);
        [$fecha, $nota] = leer_hecha($d);
        if (repetida($t['tarea'], $fecha, (int) $t['id'])) error_json('Ese día ya está apuntada', 409);
        db()->prepare('UPDATE tareas_hechas SET fecha = ?, nota = ? WHERE id = ?')->execute([$fecha, $nota, $t['id']]);
        responder(tareas_estado($yo['admin']));

    case 'DELETE':
        $t = hecha_editable(id_param(), $yo);
        db()->prepare('DELETE FROM tareas_hechas WHERE id = ?')->execute([$t['id']]);
        responder(tareas_estado($yo['admin']));

    default:
        metodo_no_permitido();
}
