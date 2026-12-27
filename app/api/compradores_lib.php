<?php
// Compradores internos: el del autoconsumo y el de los descartes. Se crean la primera vez que hacen falta.
declare(strict_types=1);
require_once __DIR__ . '/huevera_lib.php';

/** Id del comprador de autoconsumo; si no hay ninguno, lo crea ($crear) o devuelve null. */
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

/** Id del comprador interno de los descartes (lo crea si no existe). */
function comprador_descarte(): int
{
    $id = db()->query('SELECT id FROM compradores WHERE descarte = 1 ORDER BY id LIMIT 1')->fetchColumn();
    if ($id) return (int) $id;
    $nombre = COMPRADOR_DESCARTE;
    $st = db()->prepare('SELECT 1 FROM compradores WHERE nombre = ? COLLATE NOCASE');
    $st->execute([$nombre]);
    if ($st->fetchColumn()) $nombre = 'Huevos descartados';
    db()->prepare('INSERT INTO compradores(nombre, precio_docena_cent, descarte) VALUES (?, 0, 1)')->execute([$nombre]);
    return (int) db()->lastInsertId();
}

// ---------- Ficha de un comprador (F17). Solo para administradores: lleva importes. ----------

const HABITUAL_ENTREGAS = 6;   // entregas recientes con las que se calcula la cantidad habitual

/** La cantidad que más se repite en las últimas entregas (la más reciente si empatan); null sin entregas. $huevos: de cada entrega, la más reciente primero. */
function cantidad_habitual(array $huevos): ?int
{
    $veces = array_count_values(array_slice($huevos, 0, HABITUAL_ENTREGAS));   // en orden de aparición
    return $veces ? array_search(max($veces), $veces, true) : null;
}

/**
 * {comprador: {id, nombre, precio_docena_cent, autoconsumo, nota}, resumen: {entregas, huevos, huevos_gratis, ingresos_cent, primera, ultima,
 *  frecuencia_dias (media entre días con entrega; null con menos de dos), habitual, ultima_gratis}, pendientes: [{id, fecha, comprador_id, comprador, huevos, nota}],
 *  enlaces: [{venta_id, fecha, huevos, caduca}]}. ErrorRegla si no existe o es el comprador interno de los descartes.
 * Las entregas, una a una, están en ventas.php?comprador_id.
 */
function ficha_comprador(int $id): array
{
    $st = db()->prepare('SELECT id, nombre, precio_docena_cent, autoconsumo, nota FROM compradores WHERE id = ? AND descarte = 0');
    $st->execute([$id]);
    $c = $st->fetch() ?: throw new ErrorRegla('Comprador no encontrado', 404);

    $st = db()->prepare('SELECT fecha, huevos, gratis, total_cent FROM ventas WHERE comprador_id = ? ORDER BY fecha DESC, id DESC');
    $st->execute([$id]);
    $v = $st->fetchAll();
    $dias = array_values(array_unique(array_column($v, 'fecha')));
    $n = count($dias);
    $huevos = array_map('intval', array_column($v, 'huevos'));

    $p = db()->prepare('SELECT p.id, p.fecha, p.comprador_id, c.nombre AS comprador, p.huevos, p.nota FROM pedidos p JOIN compradores c ON c.id = p.comprador_id
                        WHERE p.comprador_id = ? AND p.entregado IS NULL ORDER BY p.fecha, p.id');
    $p->execute([$id]);

    enlaces_caducar();
    $e = db()->prepare('SELECT v.id AS venta_id, v.fecha, v.huevos FROM enlaces e JOIN ventas v ON v.id = e.venta_id WHERE v.comprador_id = ? ORDER BY v.fecha DESC, v.id DESC');
    $e->execute([$id]);

    return [
        'comprador' => $c,
        'resumen' => [
            'entregas' => count($v), 'huevos' => array_sum($huevos),
            'huevos_gratis' => array_sum(array_map(fn($x) => $x['gratis'] ? (int) $x['huevos'] : 0, $v)),
            'ingresos_cent' => array_sum(array_map('intval', array_column($v, 'total_cent'))),
            'primera' => $dias[$n - 1] ?? null, 'ultima' => $dias[0] ?? null,
            'frecuencia_dias' => $n < 2 ? null : round((strtotime("$dias[0] 12:00") - strtotime($dias[$n - 1] . ' 12:00')) / 86400 / ($n - 1), 1),
            'habitual' => cantidad_habitual($huevos), 'ultima_gratis' => $v ? (int) $v[0]['gratis'] : null,
        ],
        'pendientes' => $p->fetchAll(),
        'enlaces' => array_map(fn($x) => $x + ['caduca' => enlace_caduca((int) $x['venta_id'])], $e->fetchAll()),
    ];
}
