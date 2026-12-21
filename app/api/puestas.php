<?php
// Puestas como recogidas: cada persona apunta los huevos que recoge; la puesta del día es la suma.
// GET ?desde&hasta            → [{fecha, huevos}] suma por día (por defecto, el mes actual)
// GET ?fecha=AAAA-MM-DD&detalle=1 → [{id, fecha, huevos, usuario_id, autor, autor_emoji, creado}] recogidas del día
// GET ?desde&hasta&recogidas=1 → las mismas filas, de todo el rango, de la más reciente a la más antigua
// POST {fecha, huevos, nota?}  → nueva recogida a nombre de quien tiene la sesión (+ reacción del juego)
// PUT {id, fecha, huevos, nota?} → corrige una recogida (conserva su autor)
// nota: observaciones libres (hasta 300 caracteres).
// DELETE ?id
declare(strict_types=1);
require __DIR__ . '/comun.php';
require __DIR__ . '/juego_lib.php';
$yo = requerir_sesion();

const SQL_RECOGIDA = 'SELECT p.id, p.fecha, p.huevos, p.usuario_id, p.creado, p.oro, p.nota, u.nombre AS autor, u.emoji AS autor_emoji
                      FROM puestas p LEFT JOIN usuarios u ON u.id = p.usuario_id';

function recogida(int $id): array
{
    $st = db()->prepare(SQL_RECOGIDA . ' WHERE p.id = ?');
    $st->execute([$id]);
    return $st->fetch() ?: error_json('Recogida no encontrada', 404);
}

function leer(array $d): array
{
    $fecha = validar_fecha($d['fecha'] ?? null);
    if ($fecha > date('Y-m-d')) error_json('No se pueden apuntar huevos en días futuros');
    return [$fecha, validar_entero($d['huevos'] ?? null, 'huevos', 1, 10000), validar_texto($d['nota'] ?? '', 'nota', 300, false)];
}

switch (metodo()) {
    case 'GET':
        if (!empty($_GET['detalle'])) {
            $st = db()->prepare(SQL_RECOGIDA . ' WHERE p.fecha = ? ORDER BY p.id');
            $st->execute([validar_fecha($_GET['fecha'] ?? null)]);
            responder($st->fetchAll());
        }
        $desde = fecha_opcional('desde') ?? date('Y-m-01');
        $hasta = fecha_opcional('hasta') ?? date('Y-m-t');
        if (!empty($_GET['recogidas'])) {
            $st = db()->prepare(SQL_RECOGIDA . ' WHERE p.fecha BETWEEN ? AND ? ORDER BY p.fecha DESC, p.id DESC');
            $st->execute([$desde, $hasta]);
            responder($st->fetchAll());
        }
        // ?usuario_id=N: solo lo recogido por esa persona (mapa de calor personal)
        $uid = isset($_GET['usuario_id']) && $_GET['usuario_id'] !== '' ? validar_entero($_GET['usuario_id'], 'usuario_id', 1) : null;
        $st = db()->prepare('SELECT fecha, SUM(huevos) AS huevos FROM puestas WHERE fecha BETWEEN ? AND ?'
                            . ($uid ? ' AND usuario_id = ?' : '') . ' GROUP BY fecha ORDER BY fecha');
        $st->execute($uid ? [$desde, $hasta, $uid] : [$desde, $hasta]);
        responder(array_map(fn($r) => ['fecha' => $r['fecha'], 'huevos' => (int) $r['huevos']], $st->fetchAll()));

    case 'POST':
        [$fecha, $huevos, $nota] = leer(cuerpo_json());
        $antes = medallas_de($yo['id']);
        // La primera recogida de hoy cierra las apuestas de hoy: la gallina-bot apuesta antes, si aún no lo ha hecho.
        if ($fecha === date('Y-m-d') && adivina_objetivo() === $fecha) bot_apostar($fecha);
        db()->prepare('INSERT INTO puestas(fecha, huevos, usuario_id, creado, nota) VALUES (?, ?, ?, ?, ?)')
            ->execute([$fecha, $huevos, $yo['id'], date('Y-m-d H:i:s'), $nota]);
        $id = (int) db()->lastInsertId();
        $oro = tirar_huevo_de_oro($yo['id'], $fecha, $id);
        $r = recogida($id);
        responder(['recogida' => $r, 'juego' => ['oro' => $oro] + juego_reaccion($yo['id'], $fecha, $antes, $id)], 201);

    case 'PUT':
        $d = cuerpo_json();
        $id = validar_entero($d['id'] ?? null, 'id', 1);
        recogida($id);
        [$fecha, $huevos, $nota] = leer($d);
        db()->prepare('UPDATE puestas SET fecha = ?, huevos = ?, nota = ? WHERE id = ?')->execute([$fecha, $huevos, $nota, $id]);
        responder(['recogida' => recogida($id)]);

    case 'DELETE':
        $st = db()->prepare('DELETE FROM puestas WHERE id = ?');
        $st->execute([id_param()]);
        if ($st->rowCount() === 0) error_json('Recogida no encontrada', 404);
        responder(['ok' => true]);

    default:
        metodo_no_permitido();
}
