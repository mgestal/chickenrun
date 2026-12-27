<?php
// GET → [{id, nombre, precio_docena_cent, autoconsumo, nota, ventas, ultima_gratis, ultimo_precio_cent}] (los dos últimos, de su venta más reciente; null sin ventas)   POST {nombre, precio_docena_cent, autoconsumo?, nota?}
// GET ?ficha=ID → ficha_comprador() (compradores_lib.php)
// PUT {id, nombre?, precio_docena_cent?, autoconsumo?, nota?}   DELETE ?id (solo si no tiene ventas)
// autoconsumo = 1: «comprador» que representa los huevos que comemos nosotros (sus ventas valen 0 €).
declare(strict_types=1);
require __DIR__ . '/comun.php';
require __DIR__ . '/compradores_lib.php';
requerir_admin();

function nombre_libre(string $nombre, int $excepto = 0): void
{
    $st = db()->prepare('SELECT 1 FROM compradores WHERE nombre = ? COLLATE NOCASE AND id <> ?');
    $st->execute([$nombre, $excepto]);
    if ($st->fetchColumn()) error_json("Ya existe un comprador llamado «{$nombre}»", 409);
}

switch (metodo()) {
    case 'GET':
        if (isset($_GET['ficha'])) responder(ficha_comprador(validar_entero($_GET['ficha'], 'ficha', 1)));
        responder(db()->query('SELECT c.id, c.nombre, c.precio_docena_cent, c.autoconsumo, c.nota, COUNT(v.id) AS ventas,
                                      (SELECT u.gratis FROM ventas u WHERE u.comprador_id = c.id ORDER BY u.fecha DESC, u.id DESC LIMIT 1) AS ultima_gratis,
                                      (SELECT u.precio_docena_cent FROM ventas u WHERE u.comprador_id = c.id ORDER BY u.fecha DESC, u.id DESC LIMIT 1) AS ultimo_precio_cent
                               FROM compradores c LEFT JOIN ventas v ON v.comprador_id = c.id
                               WHERE c.descarte = 0                 -- el comprador interno de los descartes no se lista
                               GROUP BY c.id ORDER BY c.nombre COLLATE NOCASE')->fetchAll());

    case 'POST':
        $d = cuerpo_json();
        $nombre = validar_texto($d['nombre'] ?? null, 'nombre', 60);
        $precio = validar_entero($d['precio_docena_cent'] ?? null, 'precio_docena_cent', 0, 100000);
        $auto = validar_bool($d['autoconsumo'] ?? 0);
        $nota = validar_texto($d['nota'] ?? '', 'nota', 300, false);
        nombre_libre($nombre);
        db()->prepare('INSERT INTO compradores(nombre, precio_docena_cent, autoconsumo, nota) VALUES (?, ?, ?, ?)')->execute([$nombre, $precio, $auto, $nota]);
        responder(['id' => (int) db()->lastInsertId(), 'nombre' => $nombre, 'precio_docena_cent' => $precio, 'autoconsumo' => $auto, 'nota' => $nota], 201);

    case 'PUT':
        $d = cuerpo_json();
        $id = validar_entero($d['id'] ?? null, 'id', 1);
        $st = db()->prepare('SELECT nombre, precio_docena_cent, autoconsumo, nota FROM compradores WHERE id = ?');
        $st->execute([$id]);
        $act = $st->fetch() ?: error_json('Comprador no encontrado', 404);
        $nombre = array_key_exists('nombre', $d) ? validar_texto($d['nombre'], 'nombre', 60) : $act['nombre'];
        $precio = array_key_exists('precio_docena_cent', $d)
            ? validar_entero($d['precio_docena_cent'], 'precio_docena_cent', 0, 100000)
            : (int) $act['precio_docena_cent'];
        $auto = array_key_exists('autoconsumo', $d) ? validar_bool($d['autoconsumo']) : (int) $act['autoconsumo'];
        $nota = array_key_exists('nota', $d) ? validar_texto($d['nota'], 'nota', 300, false) : $act['nota'];
        nombre_libre($nombre, $id);
        db()->beginTransaction();
        db()->prepare('UPDATE compradores SET nombre = ?, precio_docena_cent = ?, autoconsumo = ?, nota = ? WHERE id = ?')->execute([$nombre, $precio, $auto, $nota, $id]);
        if ($auto) {
            // El autoconsumo no genera ingresos: sus ventas pasan a valer 0 €.
            db()->prepare('UPDATE ventas SET gratis = 1, total_cent = 0 WHERE comprador_id = ?')->execute([$id]);
        }
        db()->commit();
        responder(['id' => $id, 'nombre' => $nombre, 'precio_docena_cent' => $precio, 'autoconsumo' => $auto, 'nota' => $nota]);

    case 'DELETE':
        $id = id_param();
        $st = db()->prepare('SELECT COUNT(*) FROM ventas WHERE comprador_id = ?');
        $st->execute([$id]);
        if ((int) $st->fetchColumn() > 0) error_json('El comprador tiene ventas y no se puede borrar', 409);
        $st = db()->prepare('SELECT COUNT(*) FROM pedidos WHERE comprador_id = ?');
        $st->execute([$id]);
        if ((int) $st->fetchColumn() > 0) error_json('El comprador tiene encargos y no se puede borrar', 409);
        $st = db()->prepare('DELETE FROM compradores WHERE id = ?');
        $st->execute([$id]);
        if ($st->rowCount() === 0) error_json('Comprador no encontrado', 404);
        responder(['ok' => true]);

    default:
        metodo_no_permitido();
}
