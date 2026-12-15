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
$yo = requerir_admin();

const RITMO_DIAS = 14;   // días con los que se calcula el ritmo para prever los encargos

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
        // Ritmo de los últimos RITMO_DIAS días (sin hoy): puestas propias (sin recibidos) y, aparte, el autoconsumo, por
        // día. Con él se prevé cuándo habrá huevos para cada encargo pendiente, por orden de encargo: solo con las puestas
        // y descontando también el autoconsumo. Las ventas sueltas y los regalos no se restan: esperan a los encargos;
        // los descartes tampoco (si faltan huevos, no se llegan a pasar).
        $ini = date('Y-m-d', strtotime('-' . RITMO_DIAS . ' days'));
        $ayer = date('Y-m-d', strtotime('-1 day'));
        $suma = function (string $sql) use ($ini, $ayer): int {
            $st = db()->prepare($sql);
            $st->execute([$ini, $ayer]);
            return (int) $st->fetchColumn();
        };
        $puestas = $suma('SELECT COALESCE(SUM(huevos), 0) FROM puestas WHERE fecha BETWEEN ? AND ?');
        $salen = $suma('SELECT COALESCE(SUM(v.huevos), 0) FROM ventas v JOIN compradores c ON c.id = v.comprador_id
                        WHERE v.fecha BETWEEN ? AND ? AND c.autoconsumo = 1
                        AND v.id NOT IN (SELECT venta_id FROM pedidos WHERE venta_id IS NOT NULL)');
        $porDia = $puestas / RITMO_DIAS;
        $neto = ($puestas - $salen) / RITMO_DIAS;
        $fecha = fn (int $falta, float $r): ?string => $r > 0 ? date('Y-m-d', strtotime('+' . max(1, (int) ceil($falta / $r)) . ' days')) : null;
        $acum = 0;
        foreach ($pend as &$p) {
            $acum += $p['huevos'];
            // Fechas estimadas en las que habrá huevos (null si ya está listo o no se puede prever)
            $p['prevision'] = $p['listo'] ? null : $fecha($acum - $stock, $porDia);
            $p['prevision_neta'] = $p['listo'] ? null : $fecha($acum - $stock, $neto);
        }
        unset($p);
        $ritmo = ['dias' => RITMO_DIAS, 'puestas' => round($porDia, 2), 'salen' => round($salen / RITMO_DIAS, 2),
                  'neto' => round($neto, 2)];
        $entr = db()->query(SQL_PEDIDO . ' WHERE p.entregado IS NOT NULL ORDER BY p.entregado DESC, p.id DESC LIMIT ' . max(0, (int) ajustes()['encargos_entregados']))->fetchAll();
        $nEntr = (int) db()->query('SELECT COUNT(*) FROM pedidos WHERE entregado IS NOT NULL')->fetchColumn();
        responder(['stock' => $stock, 'pendientes' => $pend, 'entregados' => $entr, 'n_entregados' => $nEntr, 'ritmo' => $ritmo]);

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
