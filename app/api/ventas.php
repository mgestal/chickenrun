<?php
// GET ?desde&hasta&comprador_id (sin rango: últimas 20)
// POST {fecha, comprador_id, huevos, precio_docena_cent?, gratis, nota?, pedido_id?}   PUT {id, ...}   DELETE ?id
// nota: observaciones libres (hasta 300 caracteres).
// antiguedad (antiguos|recientes), origen (propios|recibidos|mixto; '' = cualquiera, solo las anteriores), propios
// (solo con mixto: cuántos son propios; el resto, recibidos) y completar:
//   qué huevos del stock se lleva (stock_lib.php). Sin completar y sin huevos bastantes de ese origen → 409.
// Con pedido_id, la venta entrega ese encargo (pedidos.php); al borrar la venta, el encargo vuelve a pendiente.
// encargo_fecha y encargo_nota, en la respuesta: del encargo que entregó la venta (null si no viene de ninguno).
// descarte: true → descarte (huevos tirados) con motivo (MOTIVOS_DESCARTE): va al comprador interno de descartes,
//   siempre a 0 € y por defecto los más antiguos; comprador_id se ignora.
// Todas las ventas se consideran cobradas: la columna `pagado` se mantiene por compatibilidad y vale siempre 1.
declare(strict_types=1);
require __DIR__ . '/comun.php';
require __DIR__ . '/huevera_lib.php';   // incluye stock_lib.php
require __DIR__ . '/compradores_lib.php';
$yo = requerir_admin();

const SQL_VENTA = 'SELECT v.*, c.nombre AS comprador, c.autoconsumo, c.descarte, u.nombre AS autor, u.emoji AS autor_emoji,
                          (SELECT p.fecha FROM pedidos p WHERE p.venta_id = v.id) AS encargo_fecha, (SELECT p.nota FROM pedidos p WHERE p.venta_id = v.id) AS encargo_nota
                   FROM ventas v JOIN compradores c ON c.id = v.comprador_id LEFT JOIN usuarios u ON u.id = v.usuario_id';

function leer_venta(array $d): array
{
    $descarte = validar_bool($d['descarte'] ?? 0);
    $comp = $descarte ? comprador_descarte() : validar_entero($d['comprador_id'] ?? null, 'comprador_id', 1);
    $st = db()->prepare('SELECT precio_docena_cent, autoconsumo, descarte FROM compradores WHERE id = ?');
    $st->execute([$comp]);
    $c = $st->fetch();
    if ($c === false) error_json('El comprador no existe');
    $precio_def = $c['precio_docena_cent'];

    $huevos = validar_entero($d['huevos'] ?? null, 'huevos', 1, 10000);
    $precio = array_key_exists('precio_docena_cent', $d) && $d['precio_docena_cent'] !== null
        ? validar_entero($d['precio_docena_cent'], 'precio_docena_cent', 0, 100000)
        : (int) $precio_def;
    // El autoconsumo (huevos que comemos nosotros) nunca genera ingresos.
    $descarte = (int) $c['descarte'];
    $gratis = ($c['autoconsumo'] || $descarte) ? 1 : validar_bool($d['gratis'] ?? 0);
    $motivo = '';
    if ($descarte) {
        $motivo = $d['motivo'] ?? 'otro';
        if (!is_string($motivo) || !isset(MOTIVOS_DESCARTE[$motivo])) error_json('Motivo de descarte no válido');
        $precio = 0;
    }
    $pagado = 1;

    return [
        validar_fecha($d['fecha'] ?? null), $comp, $huevos, $precio, $gratis, $pagado,
        total_venta($huevos, $precio, (bool) $gratis),
        validar_texto($d['nota'] ?? '', 'nota', 300, false),
        ...leer_origen($d, [$c['autoconsumo'] ? 'recientes' : 'antiguos', 'propios'], $huevos),   // 8-11: antigüedad, origen, completar, propios_fijos
        $motivo,
    ];
}

function venta(int $id): array
{
    $st = db()->prepare(SQL_VENTA . ' WHERE v.id = ?');
    $st->execute([$id]);
    return $st->fetch() ?: error_json('Venta no encontrada', 404);
}

switch (metodo()) {
    case 'GET':
        $where = [];
        $args = [];
        if ($v = fecha_opcional('desde')) { $where[] = 'v.fecha >= ?'; $args[] = $v; }
        if ($v = fecha_opcional('hasta')) { $where[] = 'v.fecha <= ?'; $args[] = $v; }
        $rango = (bool) $where;
        if (($_GET['comprador_id'] ?? '') !== '') {
            $where[] = 'v.comprador_id = ?';
            $args[] = validar_entero($_GET['comprador_id'], 'comprador_id', 1);
        }
        $sql = SQL_VENTA . ($where ? ' WHERE ' . implode(' AND ', $where) : '')
             . ' ORDER BY v.fecha DESC, v.id DESC' . ($rango ? '' : ' LIMIT 20');
        $st = db()->prepare($sql);
        $st->execute($args);
        // De qué origen salieron de verdad los huevos (puede completar con el otro), como en el balance.
        // Y de qué días eran: lotes {origen: [desde, hasta]} (puesta o recepción) para la frescura al salir.
        $sim = stock_simular();
        responder(array_map(function ($v) use ($sim) {
            $n = (int) $v['huevos'];
            $t = $sim['salidas'][(int) $v['id']] ?? ['propios' => $n, 'recibidos' => 0];
            return $v + ['huevos_propios' => (int) $t['propios'], 'huevos_recibidos' => (int) $t['recibidos'],
                         'lotes' => (object) ($sim['fechas'][(int) $v['id']] ?? []),
                         'edad_media' => edad_media($sim['edades'][(int) $v['id']] ?? [])];
        }, $st->fetchAll()));

    case 'POST':
        $d = cuerpo_json();
        $v = leer_venta($d);
        $pedido = isset($d['pedido_id']) ? validar_entero($d['pedido_id'], 'pedido_id', 1) : null;
        $v[] = $yo['id'];
        comprobar_origen(['fecha' => $v[0], 'huevos' => $v[2], 'antiguedad' => $v[8], 'origen' => $v[9], 'propios_fijos' => $v[11]], (bool) $v[10]);
        db()->beginTransaction();
        if ($pedido !== null) {
            $st = db()->prepare('SELECT entregado FROM pedidos WHERE id = ?');
            $st->execute([$pedido]);
            $p = $st->fetch();
            if ($p === false) error_json('Encargo no encontrado', 404);
            if ($p['entregado'] !== null) error_json('Ese encargo ya está entregado', 409);
        }
        db()->prepare('INSERT INTO ventas(fecha, comprador_id, huevos, precio_docena_cent, gratis, pagado, total_cent, nota,
                                          antiguedad, origen, completar, propios_fijos, motivo, usuario_id)
                       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')->execute($v);
        $id = (int) db()->lastInsertId();
        if ($pedido !== null) {
            db()->prepare('UPDATE pedidos SET entregado = ?, venta_id = ? WHERE id = ?')->execute([$v[0], $id, $pedido]);
        }
        db()->commit();
        responder(venta($id), 201);

    case 'PUT':
        $d = cuerpo_json();
        $id = validar_entero($d['id'] ?? null, 'id', 1);
        $antes = venta($id);
        $v = leer_venta($d);
        comprobar_origen(['id' => $id, 'fecha' => $v[0], 'huevos' => $v[2], 'antiguedad' => $v[8], 'origen' => $v[9], 'propios_fijos' => $v[11]], (bool) $v[10]);
        $v[] = $id;
        db()->prepare('UPDATE ventas SET fecha = ?, comprador_id = ?, huevos = ?, precio_docena_cent = ?,
                       gratis = ?, pagado = ?, total_cent = ?, nota = ?, antiguedad = ?, origen = ?, completar = ?, propios_fijos = ?, motivo = ?
                       WHERE id = ?')->execute($v);
        $ahora = venta($id);
        // Solo si cambian sus huevos: el enlace que ya tiene alguien no se mueve por corregir la nota o el precio.
        foreach (['fecha', 'comprador_id', 'huevos', 'antiguedad', 'origen', 'completar', 'propios_fijos'] as $k) {
            if ($antes[$k] != $ahora[$k]) { enlace_rehacer($id); break; }
        }
        responder($ahora);

    case 'DELETE':
        $id = id_param();
        db()->beginTransaction();
        db()->prepare('UPDATE pedidos SET entregado = NULL, venta_id = NULL WHERE venta_id = ?')->execute([$id]);
        $st = db()->prepare('DELETE FROM ventas WHERE id = ?');
        $st->execute([$id]);
        if ($st->rowCount() === 0) error_json('Venta no encontrada', 404);
        db()->commit();
        responder(['ok' => true]);

    default:
        metodo_no_permitido();
}
