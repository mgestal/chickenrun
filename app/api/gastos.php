<?php
// GET ?desde&hasta&categoria_id   POST {fecha, categoria_id, descripcion, importe_cent, apertura?}
// apertura: solo en categorías que se reparten (Pienso, Saneamiento): día en que se abrió; null/'' = en reserva.
// PUT {id, ...}   DELETE ?id
declare(strict_types=1);
require __DIR__ . '/comun.php';
require __DIR__ . '/sacos_lib.php';
$yo = requerir_admin();

function leer_gasto(array $d, int $id = 0): array
{
    $cat = validar_entero($d['categoria_id'] ?? null, 'categoria_id', 1);
    $st = db()->prepare('SELECT sacos FROM categorias WHERE id = ?');
    $st->execute([$cat]);
    $sacos = $st->fetchColumn();
    if ($sacos === false) error_json('La categoría no existe');
    $apertura = null;
    if ((int) $sacos && ($d['apertura'] ?? '') !== '' && $d['apertura'] !== null) {
        $apertura = validar_fecha($d['apertura'], 'apertura');
        apertura_valida($apertura, $id, $cat);
    }
    return [
        validar_fecha($d['fecha'] ?? null),
        $cat,
        validar_texto($d['descripcion'] ?? '', 'descripcion', 300, false),
        validar_entero($d['importe_cent'] ?? null, 'importe_cent', 0, 100000000),
        $apertura,
    ];
}

const SQL_GASTO = 'SELECT g.*, c.nombre AS categoria, c.sacos, u.nombre AS autor, u.emoji AS autor_emoji
                   FROM gastos g JOIN categorias c ON c.id = g.categoria_id LEFT JOIN usuarios u ON u.id = g.usuario_id';

function gasto(int $id): array
{
    $st = db()->prepare(SQL_GASTO . ' WHERE g.id = ?');
    $st->execute([$id]);
    return $st->fetch() ?: error_json('Gasto no encontrado', 404);
}

switch (metodo()) {
    case 'GET':
        $where = [];
        $args = [];
        if ($v = fecha_opcional('desde')) { $where[] = 'g.fecha >= ?'; $args[] = $v; }
        if ($v = fecha_opcional('hasta')) { $where[] = 'g.fecha <= ?'; $args[] = $v; }
        if (($_GET['categoria_id'] ?? '') !== '') {
            $where[] = 'g.categoria_id = ?';
            $args[] = validar_entero($_GET['categoria_id'], 'categoria_id', 1);
        }
        $sql = SQL_GASTO
             . ($where ? ' WHERE ' . implode(' AND ', $where) : '')
             . ' ORDER BY g.fecha DESC, g.id DESC' . ($where ? '' : ' LIMIT 50');
        $st = db()->prepare($sql);
        $st->execute($args);
        responder($st->fetchAll());

    case 'POST':
        $v = leer_gasto(cuerpo_json());
        $v[] = $yo['id'];
        db()->prepare('INSERT INTO gastos(fecha, categoria_id, descripcion, importe_cent, apertura, usuario_id) VALUES (?, ?, ?, ?, ?, ?)')->execute($v);
        responder(gasto((int) db()->lastInsertId()), 201);

    case 'PUT':
        $d = cuerpo_json();
        $id = validar_entero($d['id'] ?? null, 'id', 1);
        gasto($id);
        $v = leer_gasto($d, $id);
        $v[] = $id;
        db()->prepare('UPDATE gastos SET fecha = ?, categoria_id = ?, descripcion = ?, importe_cent = ?, apertura = ? WHERE id = ?')->execute($v);
        responder(gasto($id));

    case 'DELETE':
        $st = db()->prepare('DELETE FROM gastos WHERE id = ?');
        $st->execute([id_param()]);
        if ($st->rowCount() === 0) error_json('Gasto no encontrado', 404);
        responder(['ok' => true]);

    default:
        metodo_no_permitido();
}
