<?php
// Huevos que se comen en casa (autoconsumo), para cualquier usuario: es una venta gratis al comprador
// marcado como autoconsumo. El resto de ventas siguen siendo solo de administradores (ventas.php).
// GET → {stock, hoy}  (hoy: huevos de autoconsumo apuntados hoy)
// GET ?fecha=AAAA-MM-DD → además `dia`: los autoconsumos de ese día con autor y `propio` (se puede corregir)
// POST {fecha, huevos, nota?, antiguedad?, origen?, propios? (con origen mixto), completar?} → {ok, huevos, stock}   (nota: observaciones, hasta 300 caracteres;
//   antiguedad/origen/completar: qué huevos se lleva, ver stock_lib.php; por defecto los más recientes de los propios)
// GET → también `por_origen` {propios, recibidos}: el stock de hoy de cada origen.
// PUT {id, fecha, huevos, nota?} y DELETE ?id: cada persona solo los suyos (los administradores, cualquiera).
//   No se tocan los que entregan un encargo: eso se hace desde Salidas.
// Si no hay ningún comprador de autoconsumo, se crea («Autoconsumo», o «Casa» si ese nombre ya está usado).
declare(strict_types=1);
require __DIR__ . '/comun.php';
require __DIR__ . '/stock_lib.php';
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

/** Autoconsumo que $yo puede corregir o borrar; si no, termina con error. */
function autoconsumo_editable(int $id, array $yo): array
{
    $st = db()->prepare('SELECT v.id, v.usuario_id FROM ventas v JOIN compradores c ON c.id = v.comprador_id
                         WHERE v.id = ? AND c.autoconsumo = 1');
    $st->execute([$id]);
    $v = $st->fetch(PDO::FETCH_ASSOC);
    if (!$v) error_json('No existe ese autoconsumo', 404);
    if (!$yo['admin'] && (int) $v['usuario_id'] !== (int) $yo['id']) error_json('Solo puedes cambiar lo que has apuntado tú', 403);
    $st = db()->prepare('SELECT 1 FROM pedidos WHERE venta_id = ?');
    $st->execute([$id]);
    if ($st->fetchColumn()) error_json('Entrega de un encargo: corrígela desde Salidas', 409);
    return $v;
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
        $r = ['stock' => stock_hoy(), 'hoy' => $hoy, 'por_origen' => stock_por_origen(), 'viejos' => stock_viejos()];
        if (isset($_GET['fecha'])) {
            $f = validar_fecha($_GET['fecha']);
            $st = db()->prepare('SELECT v.id, v.fecha, v.huevos, v.nota, v.antiguedad, v.origen, v.completar, v.propios_fijos, v.usuario_id, u.nombre AS autor, u.emoji AS autor_emoji,
                                        EXISTS(SELECT 1 FROM pedidos p WHERE p.venta_id = v.id) AS encargo
                                 FROM ventas v JOIN compradores c ON c.id = v.comprador_id
                                 LEFT JOIN usuarios u ON u.id = v.usuario_id
                                 WHERE c.autoconsumo = 1 AND v.fecha = ? ORDER BY v.id');
            $st->execute([$f]);
            $r['dia'] = array_map(fn($x) => [
                'id' => (int) $x['id'], 'fecha' => $x['fecha'], 'huevos' => (int) $x['huevos'], 'nota' => $x['nota'],
                'antiguedad' => $x['antiguedad'], 'origen' => $x['origen'], 'completar' => (int) $x['completar'],
                'propios_fijos' => $x['propios_fijos'] === null ? null : (int) $x['propios_fijos'],
                'autor' => $x['autor'], 'autor_emoji' => $x['autor_emoji'],
                'propio' => !$x['encargo'] && ($yo['admin'] || (int) $x['usuario_id'] === (int) $yo['id']),
            ], $st->fetchAll(PDO::FETCH_ASSOC));
        }
        responder($r);

    case 'POST':
        $d = cuerpo_json();
        $fecha = validar_fecha($d['fecha'] ?? null);
        if ($fecha > date('Y-m-d')) error_json('No se pueden apuntar huevos en días futuros');
        $huevos = validar_entero($d['huevos'] ?? null, 'huevos', 1, 1000);
        $nota = validar_texto($d['nota'] ?? '', 'nota', 300, false);
        [$ant, $ori, $comp, $pf] = leer_origen($d, ['recientes', 'propios'], $huevos);
        comprobar_origen(['fecha' => $fecha, 'huevos' => $huevos, 'antiguedad' => $ant, 'origen' => $ori, 'propios_fijos' => $pf], (bool) $comp);
        db()->beginTransaction();
        $c = comprador_autoconsumo(true);
        db()->prepare('INSERT INTO ventas(fecha, comprador_id, huevos, precio_docena_cent, gratis, pagado, total_cent, nota,
                                          antiguedad, origen, completar, propios_fijos, usuario_id)
                       VALUES (?, ?, ?, 0, 1, 1, 0, ?, ?, ?, ?, ?, ?)')->execute([$fecha, $c, $huevos, $nota, $ant, $ori, $comp, $pf, $yo['id']]);
        db()->commit();
        responder(['ok' => true, 'huevos' => $huevos, 'stock' => stock_hoy()], 201);

    case 'PUT':
        $d = cuerpo_json();
        $id = validar_entero($d['id'] ?? null, 'id', 1);
        $fecha = validar_fecha($d['fecha'] ?? null);
        if ($fecha > date('Y-m-d')) error_json('No se pueden apuntar huevos en días futuros');
        $huevos = validar_entero($d['huevos'] ?? null, 'huevos', 1, 1000);
        $nota = validar_texto($d['nota'] ?? '', 'nota', 300, false);
        [$ant, $ori, $comp, $pf] = leer_origen($d, ['recientes', 'propios'], $huevos);
        autoconsumo_editable($id, $yo);
        comprobar_origen(['id' => $id, 'fecha' => $fecha, 'huevos' => $huevos, 'antiguedad' => $ant, 'origen' => $ori, 'propios_fijos' => $pf], (bool) $comp);
        db()->prepare('UPDATE ventas SET fecha = ?, huevos = ?, nota = ?, antiguedad = ?, origen = ?, completar = ?, propios_fijos = ? WHERE id = ?')
            ->execute([$fecha, $huevos, $nota, $ant, $ori, $comp, $pf, $id]);
        responder(['ok' => true, 'stock' => stock_hoy()]);

    case 'DELETE':
        $id = id_param();
        autoconsumo_editable($id, $yo);
        db()->prepare('DELETE FROM ventas WHERE id = ?')->execute([$id]);
        responder(['ok' => true, 'stock' => stock_hoy()]);

    default:
        metodo_no_permitido();
}
