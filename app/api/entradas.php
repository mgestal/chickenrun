<?php
// Huevos que nos dan (no son puestas propias). Suman al stock.
// GET ?accion=origenes → ["Vilaboa", ...] (quién nos ha dado huevos alguna vez, para el desplegable)
// GET ?desde&hasta (sin rango: las 50 últimas)   POST {fecha, huevos, origen?}   PUT {id, ...}   DELETE ?id
declare(strict_types=1);
require __DIR__ . '/comun.php';
$yo = requerir_sesion();
// Verlas, todos; darlas de alta, corregirlas o borrarlas, solo los administradores.
if (metodo() !== 'GET' && !$yo['admin']) {
    error_json('Solo los administradores pueden apuntar huevos recibidos', 403);
}

const SQL_ENTRADA = 'SELECT e.*, u.nombre AS autor, u.emoji AS autor_emoji FROM entradas e LEFT JOIN usuarios u ON u.id = e.usuario_id';

function leer_entrada(array $d): array
{
    return [
        validar_fecha($d['fecha'] ?? null),
        validar_entero($d['huevos'] ?? null, 'huevos', 1, 10000),
        validar_texto($d['origen'] ?? '', 'origen', 120, false),
    ];
}

function entrada(int $id): array
{
    $st = db()->prepare(SQL_ENTRADA . ' WHERE e.id = ?');
    $st->execute([$id]);
    return $st->fetch() ?: error_json('Entrada no encontrada', 404);
}

switch (metodo()) {
    case 'GET':
        if (($_GET['accion'] ?? '') === 'origenes') {
            responder(db()->query("SELECT DISTINCT origen FROM entradas WHERE origen NOT IN ('', '" . NOTA_REVISION . "') ORDER BY origen COLLATE NOCASE")
                ->fetchAll(PDO::FETCH_COLUMN));
        }
        $where = [];
        $args = [];
        if ($v = fecha_opcional('desde')) { $where[] = 'e.fecha >= ?'; $args[] = $v; }
        if ($v = fecha_opcional('hasta')) { $where[] = 'e.fecha <= ?'; $args[] = $v; }
        $sql = SQL_ENTRADA . ($where ? ' WHERE ' . implode(' AND ', $where) : '')
             . ' ORDER BY e.fecha DESC, e.id DESC' . ($where ? '' : ' LIMIT 50');
        $st = db()->prepare($sql);
        $st->execute($args);
        responder($st->fetchAll());

    case 'POST':
        db()->prepare('INSERT INTO entradas(fecha, huevos, origen, usuario_id) VALUES (?, ?, ?, ?)')
            ->execute([...leer_entrada(cuerpo_json()), $yo['id']]);
        responder(entrada((int) db()->lastInsertId()), 201);

    case 'PUT':
        $d = cuerpo_json();
        $id = validar_entero($d['id'] ?? null, 'id', 1);
        entrada($id);
        $v = leer_entrada($d);
        $v[] = $id;
        db()->prepare('UPDATE entradas SET fecha = ?, huevos = ?, origen = ? WHERE id = ?')->execute($v);
        responder(entrada($id));

    case 'DELETE':
        $st = db()->prepare('DELETE FROM entradas WHERE id = ?');
        $st->execute([id_param()]);
        if ($st->rowCount() === 0) error_json('Entrada no encontrada', 404);
        responder(['ok' => true]);

    default:
        metodo_no_permitido();
}
