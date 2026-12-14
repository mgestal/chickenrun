<?php
// Encargos de huevos (solo administradores).
// GET → {stock, pendientes: [{id, fecha, comprador_id, comprador, huevos, nota, autor, autor_emoji, listo, faltan}],
//        entregados: [los últimos (ajuste encargos_entregados), con venta_id y entregado]}
//   listo: el stock actual alcanza para el encargo. Se reparte por orden de encargo; si uno no cabe,
//   los siguientes más pequeños pueden estar listos igualmente. faltan: huevos que faltan (0 si está listo).
//   prevision: fecha estimada en que habrá huevos, con el ritmo neto (ritmo: {dias, entran, salen, neto} por día).
// POST {fecha?, comprador_id, huevos, nota?}   PUT {id, fecha, comprador_id, huevos, nota?}   DELETE ?id
// Se entregan desde ventas.php (POST con pedido_id).
declare(strict_types=1);
require __DIR__ . '/comun.php';
$yo = requerir_admin();

const RITMO_DIAS = 28;   // días con los que se calcula el ritmo para prever los encargos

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
        // Ritmo neto de las últimas RITMO_DIAS semanas completas (sin hoy): lo que entra (puestas y recibidos) menos lo
        // que sale sin ser un encargo (ventas sueltas, regalos, autoconsumo, descartes), por día. Con él se prevé
        // cuándo habrá huevos para cada encargo pendiente, por orden de encargo.
        $ini = date('Y-m-d', strtotime('-' . RITMO_DIAS . ' days'));
        $ayer = date('Y-m-d', strtotime('-1 day'));
        $suma = function (string $sql) use ($ini, $ayer): int {
            $st = db()->prepare($sql);
            $st->execute([$ini, $ayer]);
            return (int) $st->fetchColumn();
        };
        $entran = $suma('SELECT COALESCE(SUM(huevos), 0) FROM puestas WHERE fecha BETWEEN ? AND ?')
                + $suma('SELECT COALESCE(SUM(huevos), 0) FROM entradas WHERE fecha BETWEEN ? AND ?');
        $salen = $suma('SELECT COALESCE(SUM(huevos), 0) FROM ventas WHERE fecha BETWEEN ? AND ?
                        AND id NOT IN (SELECT venta_id FROM pedidos WHERE venta_id IS NOT NULL)');
        $neto = ($entran - $salen) / RITMO_DIAS;
        $acum = 0;
        foreach ($pend as &$p) {
            $acum += $p['huevos'];
            $p['prevision'] = null;   // fecha estimada en la que habrá huevos (null si ya está listo o no se puede prever)
            if (!$p['listo'] && $neto > 0) {
                $p['prevision'] = date('Y-m-d', strtotime('+' . max(1, (int) ceil(($acum - $stock) / $neto)) . ' days'));
            }
        }
        unset($p);
        $ritmo = ['dias' => RITMO_DIAS, 'entran' => round($entran / RITMO_DIAS, 1), 'salen' => round($salen / RITMO_DIAS, 1),
                  'neto' => round($neto, 2)];
        $entr = db()->query(SQL_PEDIDO . ' WHERE p.entregado IS NOT NULL ORDER BY p.entregado DESC, p.id DESC LIMIT ' . max(0, (int) ajustes()['encargos_entregados']))->fetchAll();
        responder(['stock' => $stock, 'pendientes' => $pend, 'entregados' => $entr, 'ritmo' => $ritmo]);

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
