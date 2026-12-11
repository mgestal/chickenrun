<?php
// Censo de gallinas: cada movimiento suma (altas, cantidad > 0) o resta (bajas, cantidad < 0).
// Las gallinas de un día son la suma de los movimientos hasta ese día (incluido).
declare(strict_types=1);

const MOTIVOS_ALTA = ['inicial' => 'Censo inicial', 'compra' => 'Compra', 'nacimiento' => 'Nacimiento',
                      'regalo' => 'Nos la regalan', 'otra' => 'Otra'];
const MOTIVOS_BAJA = ['muerte' => 'Muerte', 'depredador' => 'Depredador', 'enfermedad' => 'Enfermedad',
                      'venta' => 'Venta', 'regalo' => 'Regalo', 'perdida' => 'Perdida', 'otra' => 'Otra'];

const SQL_GALLINAS = 'SELECT g.*, u.nombre AS autor, u.emoji AS autor_emoji, gs.importe_cent
                      FROM gallinas g LEFT JOIN usuarios u ON u.id = g.usuario_id LEFT JOIN gastos gs ON gs.id = g.gasto_id';

/** Texto del motivo de un movimiento. */
function motivo_gallinas(array $m): string
{
    $lista = $m['cantidad'] > 0 ? MOTIVOS_ALTA : MOTIVOS_BAJA;
    return $lista[$m['motivo']] ?? $m['motivo'];
}

/** Movimientos del censo, del más reciente al más antiguo, con autor y motivo_txt. */
function movimientos_gallinas(?string $desde = null, ?string $hasta = null): array
{
    $where = [];
    $args = [];
    if ($desde) { $where[] = 'g.fecha >= ?'; $args[] = $desde; }
    if ($hasta) { $where[] = 'g.fecha <= ?'; $args[] = $hasta; }
    $st = db()->prepare(SQL_GALLINAS . ($where ? ' WHERE ' . implode(' AND ', $where) : '') . ' ORDER BY g.fecha DESC, g.id DESC');
    $st->execute($args);
    $out = [];
    foreach ($st->fetchAll() as $m) {
        $m['cantidad'] = (int) $m['cantidad'];
        $m['motivo_txt'] = motivo_gallinas($m);
        $out[] = $m;
    }
    return $out;
}

/** Gallinas al final del día $fecha (por defecto, hoy). */
function gallinas_en(?string $fecha = null): int
{
    $st = db()->prepare('SELECT COALESCE(SUM(cantidad), 0) FROM gallinas WHERE fecha <= ?');
    $st->execute([$fecha ?? date('Y-m-d')]);
    return (int) $st->fetchColumn();
}

/**
 * Tasa de puesta de un periodo (hasta hoy como mucho), contando solo los días con censo (desde el primer
 * movimiento): ['dias', 'gallina_dias', 'puestos', 'media_gallinas'] o null si no hay días con gallinas.
 */
function tasa_puesta(string $desde, string $hasta): ?array
{
    $hoy = date('Y-m-d');
    if ($hasta > $hoy) $hasta = $hoy;
    $primero = db()->query('SELECT MIN(fecha) FROM gallinas')->fetchColumn();
    if (!$primero) return null;
    if ($desde < $primero) $desde = $primero;
    if ($desde > $hasta) return null;
    $porDia = db()->prepare('SELECT fecha, SUM(cantidad) FROM gallinas WHERE fecha > ? AND fecha <= ? GROUP BY fecha');
    $porDia->execute([$desde, $hasta]);
    $cambios = array_map('intval', $porDia->fetchAll(PDO::FETCH_KEY_PAIR));
    $n = gallinas_en($desde);
    $gallinaDias = 0;
    $dias = 0;
    for ($d = $desde; $d <= $hasta; $d = date('Y-m-d', strtotime($d . ' +1 day'))) {
        $n += $cambios[$d] ?? 0;
        $gallinaDias += max(0, $n);
        $dias++;
    }
    $st = db()->prepare('SELECT COALESCE(SUM(huevos), 0) FROM puestas WHERE fecha BETWEEN ? AND ?');
    $st->execute([$desde, $hasta]);
    return ['desde' => $desde, 'hasta' => $hasta, 'dias' => $dias, 'gallina_dias' => $gallinaDias,
            'puestos' => (int) $st->fetchColumn(), 'media_gallinas' => $dias ? $gallinaDias / $dias : 0];
}

/** El censo no puede quedar en negativo ningún día: devuelve el error o null si cuadra. */
function error_censo(): ?string
{
    $n = 0;
    foreach (db()->query('SELECT fecha, SUM(cantidad) AS c FROM gallinas GROUP BY fecha ORDER BY fecha')->fetchAll() as $r) {
        $n += (int) $r['c'];
        if ($n < 0) {
            return 'Con este cambio, el ' . date('d/m/Y', strtotime($r['fecha'])) . ' quedarían ' . $n
                . ' gallinas. Revisa las fechas y cantidades de las altas y bajas.';
        }
    }
    return null;
}
