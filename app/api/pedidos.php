<?php
// Encargos de huevos (solo administradores).
// GET → {stock, pendientes: [{id, fecha, comprador_id, comprador, huevos, nota, autor, autor_emoji, listo, faltan}],
//        entregados: [los últimos (ajuste encargos_entregados), con venta_id y entregado]}
//   listo: el stock actual alcanza para el encargo. Se reparte por orden de encargo; si uno no cabe,
//   los siguientes más pequeños pueden estar listos igualmente. faltan: huevos que faltan (0 si está listo).
// POST {fecha?, comprador_id, huevos, nota?}   PUT {id, fecha, comprador_id, huevos, nota?}   DELETE ?id
// Se entregan desde ventas.php (POST con pedido_id).
declare(strict_types=1);
require __DIR__ . '/comun.php';
$yo = requerir_admin();

const SQL_PEDIDO = 'SELECT p.id, p.fecha, p.comprador_id, c.nombre AS comprador, p.huevos, p.nota, p.entregado, p.venta_id,
                           u.nombre AS autor, u.emoji AS autor_emoji
                    FROM pedidos p JOIN compradores c ON c.id = p.comprador_id LEFT JOIN usuarios u ON u.id = p.usuario_id';

function leer_pedido(array $d): array
{
    $comp = validar_entero($d['comprador_id'] ?? null, 'comprador_id', 1);
    $st = db()->prepare('SELECT 1 FROM compradores WHERE id = ?');
    $st->execute([$comp]);
    if (!$st->fetchColumn()) error_json('El comprador no existe');
    $fecha = isset($d['fecha']) && $d['fecha'] !== '' ? validar_fecha($d['fecha']) : date('Y-m-d');
    if ($fecha > date('Y-m-d')) error_json('La fecha del encargo no puede ser futura');
    return [$fecha, $comp, validar_entero($d['huevos'] ?? null, 'huevos', 1, 10000), validar_texto($d['nota'] ?? '', 'nota', 200, false)];
}

function pendiente(int $id): void
{
    $st = db()->prepare('SELECT entregado FROM pedidos WHERE id = ?');
    $st->execute([$id]);
    $p = $st->fetch() ?: error_json('Encargo no encontrado', 404);
    if ($p['entregado'] !== null) error_json('Ese encargo ya está entregado (borra su venta para volver a dejarlo pendiente)', 409);
}

switch (metodo()) {
    case 'GET':
        $h = date('Y-m-d');
        $st = db()->prepare('SELECT COALESCE((SELECT SUM(huevos) FROM puestas WHERE fecha <= ?), 0)
                                  + COALESCE((SELECT SUM(huevos) FROM entradas WHERE fecha <= ?), 0)
                                  - COALESCE((SELECT SUM(huevos) FROM ventas WHERE fecha <= ?), 0)');
        $st->execute([$h, $h, $h]);
        $stock = (int) $st->fetchColumn();
        $pend = db()->query(SQL_PEDIDO . ' WHERE p.entregado IS NULL ORDER BY p.fecha, p.id')->fetchAll();
        $queda = max(0, $stock);
        foreach ($pend as &$p) {
            $p['huevos'] = (int) $p['huevos'];
            $p['listo'] = $p['huevos'] <= $queda;
            $p['faltan'] = $p['listo'] ? 0 : $p['huevos'] - $queda;
            if ($p['listo']) $queda -= $p['huevos'];
        }
        unset($p);
        $entr = db()->query(SQL_PEDIDO . ' WHERE p.entregado IS NOT NULL ORDER BY p.entregado DESC, p.id DESC LIMIT ' . max(0, (int) ajustes()['encargos_entregados']))->fetchAll();
        responder(['stock' => $stock, 'pendientes' => $pend, 'entregados' => $entr]);

    case 'POST':
        $p = leer_pedido(cuerpo_json());
        $p[] = $yo['id'];
        db()->prepare('INSERT INTO pedidos(fecha, comprador_id, huevos, nota, usuario_id) VALUES (?, ?, ?, ?, ?)')->execute($p);
        responder(['id' => (int) db()->lastInsertId()], 201);

    case 'PUT':
        $d = cuerpo_json();
        $id = validar_entero($d['id'] ?? null, 'id', 1);
        pendiente($id);
        $p = leer_pedido($d);
        $p[] = $id;
        db()->prepare('UPDATE pedidos SET fecha = ?, comprador_id = ?, huevos = ?, nota = ? WHERE id = ?')->execute($p);
        responder(['ok' => true]);

    case 'DELETE':
        $id = id_param();
        pendiente($id);
        db()->prepare('DELETE FROM pedidos WHERE id = ?')->execute([$id]);
        responder(['ok' => true]);

    default:
        metodo_no_permitido();
}
