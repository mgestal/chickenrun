<?php
// Revisión de stock: se cuentan los huevos de casa y, si no cuadran con la app, se apuntan movimientos normales con la nota
// NOTA_REVISION: así el stock, el coste y la frescura salen de las mismas reglas de siempre.
//   faltan → autoconsumo o descarte (lo que se diga que pasó);  sobran propios → recogida sin autor;  sobran recibidos → recibidos.
declare(strict_types=1);
require_once __DIR__ . '/stock_lib.php';
require_once __DIR__ . '/compradores_lib.php';

const REVISION_FALTAN = ['autoconsumo', 'descarte'];

/** Revisiones de [desde, hasta], la más reciente primero: como ultima_revision(). */
function revisiones(string $desde, string $hasta): array
{
    $st = db()->prepare('SELECT r.*, u.nombre AS autor, u.emoji AS autor_emoji FROM revisiones r LEFT JOIN usuarios u ON u.id = r.usuario_id
                         WHERE r.fecha BETWEEN ? AND ? ORDER BY r.id DESC');
    $st->execute([$desde, $hasta]);
    return $st->fetchAll();
}

/** La última revisión: {fecha, propios_app, recibidos_app, propios, recibidos, autor, autor_emoji}, o null. */
function ultima_revision(): ?array
{
    return db()->query('SELECT r.*, u.nombre AS autor, u.emoji AS autor_emoji FROM revisiones r LEFT JOIN usuarios u ON u.id = r.usuario_id
                        ORDER BY r.id DESC LIMIT 1')->fetch() ?: null;
}

/**
 * Guarda una revisión de hoy y los movimientos que hacen falta para que el stock sea lo contado. Dentro de una transacción.
 * $contado y $visto (lo que decía la app al empezar a contar): {propios, recibidos}. $faltan: REVISION_FALTAN o null.
 * Lanza ErrorRegla si el stock ha cambiado, si sale negativo o si faltan huevos y no se dice qué pasó.
 */
function revisar_stock(array $contado, array $visto, ?string $faltan, int $usuario): void
{
    $hoy = date('Y-m-d');
    $app = stock_por_origen();
    if (array_sum($app) !== stock_total()) {
        throw new ErrorRegla('Han salido más huevos de los que han entrado: revisa las recogidas y las salidas antes de contar', 409);
    }
    foreach (ORIGENES as $o) {
        if ($app[$o] !== $visto[$o]) throw new ErrorRegla('El stock ha cambiado mientras contabas. Cierra esta ventana y vuelve a empezar.', 409);
    }
    foreach (ORIGENES as $o) {
        $dif = $contado[$o] - $app[$o];
        if ($dif < 0) {
            if (!in_array($faltan, REVISION_FALTAN, true)) throw new ErrorRegla('Faltan huevos: elige qué ha pasado con ellos');
            $casa = $faltan === 'autoconsumo';
            db()->prepare('INSERT INTO ventas(fecha, comprador_id, huevos, precio_docena_cent, gratis, pagado, total_cent, nota,
                                              antiguedad, origen, completar, motivo, usuario_id)
                           VALUES (?, ?, ?, 0, 1, 1, 0, ?, ?, ?, 0, ?, ?)')
                ->execute([$hoy, $casa ? comprador_autoconsumo(true) : comprador_descarte(), -$dif, NOTA_REVISION,
                           $casa ? 'recientes' : 'antiguos', $o, $casa ? '' : 'otro', $usuario]);
        } elseif ($dif > 0 && $o === 'propios') {
            db()->prepare('INSERT INTO puestas(fecha, huevos, usuario_id, creado, nota) VALUES (?, ?, NULL, ?, ?)')
                ->execute([$hoy, $dif, date('Y-m-d H:i:s'), NOTA_REVISION]);
        } elseif ($dif > 0) {
            db()->prepare('INSERT INTO entradas(fecha, huevos, origen, usuario_id) VALUES (?, ?, ?, ?)')->execute([$hoy, $dif, NOTA_REVISION, $usuario]);
        }
    }
    db()->prepare('INSERT INTO revisiones(fecha, propios_app, recibidos_app, propios, recibidos, usuario_id, creado) VALUES (?, ?, ?, ?, ?, ?, ?)')
        ->execute([$hoy, $app['propios'], $app['recibidos'], $contado['propios'], $contado['recibidos'], $usuario, date('Y-m-d H:i:s')]);
}
