<?php
// Encargos de huevos (solo administradores).
// GET → {stock, pendientes: [{id, fecha, comprador_id, comprador, huevos, nota, autor, autor_emoji, listo, faltan}],
//        entregados: [los últimos (ajuste encargos_entregados), con venta_id y entregado]}
//   listo: el stock actual alcanza para el encargo. Se reparte por orden de encargo; si uno no cabe,
//   los siguientes más pequeños pueden estar listos igualmente. faltan: huevos que faltan (0 si está listo).
//   prevision: fecha estimada en que habrá huevos para él y los anteriores, con el ritmo de puestas propias;
//   prevision_neta: lo mismo descontando el autoconsumo (ritmo: {dias, puestas, salen, neto} por día; salen = autoconsumo).
//   n_entregados: cuántos encargos entregados hay en total.
// GET ?accion=todos → [todos los encargos]: primero los pendientes (por orden de encargo), luego los entregados (más recientes primero).
// POST {fecha?, comprador_id, huevos, nota?}   PUT {id, fecha, comprador_id, huevos, nota?}   DELETE ?id
// Se entregan desde ventas.php (POST con pedido_id).
declare(strict_types=1);
require __DIR__ . '/comun.php';
require __DIR__ . '/stock_lib.php';
require __DIR__ . '/prevision_lib.php';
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
        if (($_GET['accion'] ?? '') === 'todos') {
            $todos = db()->query(SQL_PEDIDO . ' ORDER BY p.entregado IS NOT NULL, p.entregado DESC, p.fecha, p.id')->fetchAll();
            foreach ($todos as &$p) $p['huevos'] = (int) $p['huevos'];
            unset($p);
            responder($todos);
        }
        $stock = stock_total();
        $pend = db()->query(SQL_PEDIDO . ' WHERE p.entregado IS NULL ORDER BY p.fecha, p.id')->fetchAll();
        $prev = prevision_encargos($pend, $stock);
        $entr = db()->query(SQL_PEDIDO . ' WHERE p.entregado IS NOT NULL ORDER BY p.entregado DESC, p.id DESC LIMIT ' . max(0, (int) ajustes()['encargos_entregados']))->fetchAll();
        $nEntr = (int) db()->query('SELECT COUNT(*) FROM pedidos WHERE entregado IS NOT NULL')->fetchColumn();
        responder(['stock' => $stock, 'pendientes' => $prev['pendientes'], 'entregados' => $entr, 'n_entregados' => $nEntr, 'ritmo' => $prev['ritmo']]);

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
