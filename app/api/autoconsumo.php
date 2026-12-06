<?php
// Huevos que se comen en casa (autoconsumo), para cualquier usuario: es una venta gratis al comprador
// marcado como autoconsumo. El resto de ventas siguen siendo solo de administradores (ventas.php).
// GET → {stock, hoy}  (hoy: huevos de autoconsumo apuntados hoy)
// POST {fecha, huevos} → {ok, huevos, stock}
// Si no hay ningún comprador de autoconsumo, se crea («Autoconsumo», o «Casa» si ese nombre ya está usado).
declare(strict_types=1);
require __DIR__ . '/comun.php';
$yo = requerir_sesion();

function comprador_autoconsumo(bool $crear): ?int
{
    $id = db()->query('SELECT id FROM compradores WHERE autoconsumo = 1 ORDER BY id LIMIT 1')->fetchColumn();
    if ($id !== false) return (int) $id;
    if (!$crear) return null;
    $usado = db()->query("SELECT 1 FROM compradores WHERE nombre = 'Autoconsumo' COLLATE NOCASE")->fetchColumn();
    db()->prepare('INSERT INTO compradores(nombre, precio_docena_cent, autoconsumo) VALUES (?, 0, 1)')
        ->execute([$usado ? 'Casa' : 'Autoconsumo']);
    return (int) db()->lastInsertId();
}

function stock_hoy(): int
{
    $h = date('Y-m-d');
    $st = db()->prepare('SELECT COALESCE((SELECT SUM(huevos) FROM puestas WHERE fecha <= ?), 0)
                              + COALESCE((SELECT SUM(huevos) FROM entradas WHERE fecha <= ?), 0)
                              - COALESCE((SELECT SUM(huevos) FROM ventas WHERE fecha <= ?), 0)');
    $st->execute([$h, $h, $h]);
    return (int) $st->fetchColumn();
}

switch (metodo()) {
    case 'GET':
        $c = comprador_autoconsumo(false);
        $hoy = 0;
        if ($c !== null) {
            $st = db()->prepare('SELECT COALESCE(SUM(huevos), 0) FROM ventas WHERE comprador_id = ? AND fecha = ?');
            $st->execute([$c, date('Y-m-d')]);
            $hoy = (int) $st->fetchColumn();
        }
        responder(['stock' => stock_hoy(), 'hoy' => $hoy]);

    case 'POST':
        $d = cuerpo_json();
        $fecha = validar_fecha($d['fecha'] ?? null);
        if ($fecha > date('Y-m-d')) error_json('No se pueden apuntar huevos en días futuros');
        $huevos = validar_entero($d['huevos'] ?? null, 'huevos', 1, 1000);
        db()->beginTransaction();
        $c = comprador_autoconsumo(true);
        db()->prepare('INSERT INTO ventas(fecha, comprador_id, huevos, precio_docena_cent, gratis, pagado, total_cent, usuario_id)
                       VALUES (?, ?, ?, 0, 1, 1, 0, ?)')->execute([$fecha, $c, $huevos, $yo['id']]);
        db()->commit();
        responder(['ok' => true, 'huevos' => $huevos, 'stock' => stock_hoy()], 201);

    default:
        metodo_no_permitido();
}
