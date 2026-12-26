<?php
// Previsiones de puesta: la de un día (con ella apuesta Gallinator, juego_lib.php), la de la semana (Inicio) y la fecha
// en que habrá huevos para cada encargo. Las dos primeras corrigen por gallinas y luz; la de encargos usa el ritmo medio.
declare(strict_types=1);

require_once __DIR__ . '/gallinas_lib.php';

const RITMO_DIAS = 14;   // días con los que se calcula el ritmo para prever los encargos

/** Horas de luz (de la salida a la puesta del sol) un día en una latitud. */
function horas_luz(string $fecha, float $lat): float
{
    $n = (int) date('z', strtotime($fecha)) + 1;
    $decl = deg2rad(23.44) * sin(2 * M_PI * (284 + $n) / 365);
    $phi = deg2rad($lat);
    $cosH = (sin(deg2rad(-0.833)) - sin($phi) * sin($decl)) / (cos($phi) * cos($decl));
    return 2 * rad2deg(acos(max(-1.0, min(1.0, $cosH)))) / 15;
}

/**
 * Lo que apuesta el bot por los huevos de $dia, con los días anteriores: la puesta por gallina y día de la
 * última semana (60 %) y de las dos últimas (40 %), por las gallinas que hay; sin censo, la media de huevos
 * por día. Si se sabe la ubicación, se corrige por cuánto ha cambiado la luz (si hay más luz, ponen más).
 * ['huevos' => n, 'razon' => [...]] o null si aún no hay puestas.
 */
function bot_prediccion(string $dia): ?array
{
    $primera = db()->query('SELECT MIN(fecha) FROM puestas')->fetchColumn();
    if (!$primera || $primera >= $dia) return null;
    $ayer = date('Y-m-d', strtotime("$dia -1 day"));
    $ventana = function (int $n) use ($dia, $ayer, $primera): array {
        $desde = max(date('Y-m-d', strtotime("$dia -$n days")), $primera);
        $st = db()->prepare('SELECT COALESCE(SUM(huevos), 0) FROM puestas WHERE fecha BETWEEN ? AND ?');
        $st->execute([$desde, $ayer]);
        $dias = (int) round((strtotime($ayer . ' 12:00') - strtotime($desde . ' 12:00')) / 86400) + 1;
        $t = tasa_puesta($desde, $ayer);
        return ['desde' => $desde, 'media' => (int) $st->fetchColumn() / max(1, $dias),
                'por_gallina' => $t && $t['gallina_dias'] ? $t['puestos'] / $t['gallina_dias'] : null];
    };
    $v7 = $ventana(7);
    $v14 = $ventana(14);
    $gallinas = gallinas_en($ayer);
    $razon = ['media7' => round($v7['media'], 2), 'media14' => round($v14['media'], 2), 'gallinas' => null,
              'por_gallina' => null, 'luz_min' => null];
    if ($v7['por_gallina'] !== null && $v14['por_gallina'] !== null && $gallinas > 0) {
        $porGallina = 0.6 * $v7['por_gallina'] + 0.4 * $v14['por_gallina'];
        $estimacion = $porGallina * $gallinas;
        $razon['gallinas'] = $gallinas;
        $razon['por_gallina'] = round($porGallina, 3);
    } else {
        $estimacion = 0.6 * $v7['media'] + 0.4 * $v14['media'];
    }
    $ub = ubicacion();
    if ($ub) {
        // Luz del día frente a la de mitad de la ventana (hace una semana).
        $luzDia = horas_luz($dia, $ub['lat']);
        $luzRef = horas_luz(date('Y-m-d', strtotime("$dia -7 days")), $ub['lat']);
        if ($luzRef > 0) $estimacion *= $luzDia / $luzRef;
        $razon['luz_min'] = (int) round(($luzDia - $luzRef) * 60);
    }
    $razon['estimacion'] = round($estimacion, 2);
    return ['huevos' => max(0, (int) round($estimacion)), 'razon' => $razon];
}

/**
 * Previsión de puestas de la semana en curso (lunes a domingo), con el mismo cálculo que Gallinator:
 * los días pasados, lo apuntado; hoy, lo apuntado o la estimación si es mayor; los que faltan, la estimación
 * de hoy corregida por la luz de cada día. null si no hay datos para estimar.
 * → {desde, hasta, llevamos, previstos (lo que falta), total, dias: [[fecha, huevos, 'real'|'hoy'|'prevision']]}
 */
function prevision_semana(): ?array
{
    $hoy = date('Y-m-d');
    $p = bot_prediccion($hoy);
    if ($p === null) return null;
    $est = (float) $p['razon']['estimacion'];
    $lunes = date('Y-m-d', strtotime('monday this week'));
    $domingo = date('Y-m-d', strtotime("$lunes +6 days"));
    $st = db()->prepare('SELECT fecha, SUM(huevos) FROM puestas WHERE fecha BETWEEN ? AND ? GROUP BY fecha');
    $st->execute([$lunes, $domingo]);
    $real = array_map('intval', $st->fetchAll(PDO::FETCH_KEY_PAIR));
    $ub = ubicacion();
    $luzHoy = $ub ? horas_luz($hoy, $ub['lat']) : 0;
    $dias = []; $llevamos = 0; $total = 0.0;
    for ($d = $lunes; $d <= $domingo; $d = date('Y-m-d', strtotime("$d +1 day"))) {
        $r = $real[$d] ?? 0;
        if ($d < $hoy) { $dias[] = [$d, $r, 'real']; $llevamos += $r; $total += $r; continue; }
        $e = $est * ($luzHoy > 0 ? horas_luz($d, $ub['lat']) / $luzHoy : 1);
        if ($d === $hoy) {
            $llevamos += $r;
            $h = max($r, $e);
            $dias[] = [$d, (int) round($h), 'hoy'];
            $total += $h;
        } else {
            $dias[] = [$d, (int) round($e), 'prevision'];
            $total += $e;
        }
    }
    $total = (int) round($total);
    return ['desde' => $lunes, 'hasta' => $domingo, 'llevamos' => $llevamos, 'previstos' => max(0, $total - $llevamos),
            'total' => max($total, $llevamos), 'dias' => $dias];
}

/**
 * Encargos pendientes (por orden de encargo, con `huevos`) con lo que hay en stock y con el ritmo de los últimos
 * RITMO_DIAS días (sin hoy): puestas propias (sin recibidos) y, aparte, el autoconsumo. Las ventas sueltas y los
 * regalos no se restan: esperan a los encargos; los descartes tampoco (si faltan huevos, no se llegan a pasar).
 * → {pendientes: cada uno + listo, faltan, prevision (solo con las puestas) y prevision_neta (descontando el autoconsumo):
 *    fechas, null si ya está listo o no se puede prever; ritmo: {dias, puestas, salen, neto} por día}
 */
function prevision_encargos(array $pend, int $stock): array
{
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
    $queda = max(0, $stock);
    $acum = 0;
    foreach ($pend as &$p) {
        $p['huevos'] = (int) $p['huevos'];
        $p['listo'] = $p['huevos'] <= $queda;
        $p['faltan'] = $p['listo'] ? 0 : $p['huevos'] - $queda;
        if ($p['listo']) $queda -= $p['huevos'];
        $acum += $p['huevos'];
        $p['prevision'] = $p['listo'] ? null : $fecha($acum - $stock, $porDia);
        $p['prevision_neta'] = $p['listo'] ? null : $fecha($acum - $stock, $neto);
    }
    unset($p);
    return ['pendientes' => $pend, 'ritmo' => ['dias' => RITMO_DIAS, 'puestas' => round($porDia, 2),
                                               'salen' => round($salen / RITMO_DIAS, 2), 'neto' => round($neto, 2)]];
}
