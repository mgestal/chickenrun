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

/** Gallos, los que siguen primero y por fecha de llegada: [{id, nombre, llegada, descripcion, baja, motivo_baja, motivo_txt}] (baja null = sigue). */
function gallos(): array
{
    return array_map(fn($g) => ['id' => (int) $g['id'], 'motivo_txt' => $g['baja'] ? MOTIVOS_BAJA[$g['motivo_baja']] ?? 'Otra' : null] + $g,
        db()->query('SELECT id, nombre, llegada, descripcion, baja, motivo_baja FROM gallos ORDER BY baja IS NOT NULL, llegada, id')->fetchAll());
}

/** Gallos de la lista $gallos al final del día $fecha (el día de la baja ya no cuenta, como en las gallinas). */
function gallos_en(array $gallos, string $fecha): int
{
    return count(array_filter($gallos, fn($g) => $g['llegada'] <= $fecha && ($g['baja'] === null || $g['baja'] > $fecha)));
}

/**
 * Lotes con gallinas hoy, del más antiguo al más reciente: [{desde, compra (bool), llegaron, quedan, motivo_txt, descripcion}]. Cada alta es un lote.
 * desde: el día de su compra en Gastos (categoría Gallinas) o, si no hay, el del alta. El gasto puede no estar enlazado con el alta (el censo
 * inicial, o una compra apuntada solo en Gastos): entonces vale el más cercano sin usar, hasta 31 días después del alta; si el alta es una
 * compra, también como mucho 31 días antes. No se sabe qué gallina causa baja: se resta del lote más antiguo.
 */
function lotes_gallinas(): array
{
    $st = db()->prepare('SELECT gs.id, gs.fecha FROM gastos gs JOIN categorias c ON c.id = gs.categoria_id WHERE c.nombre = ? COLLATE NOCASE
                         AND gs.id NOT IN (SELECT gasto_id FROM gallinas WHERE gasto_id IS NOT NULL) ORDER BY gs.fecha, gs.id');
    $st->execute([CATEGORIA_GALLINAS]);
    $sueltos = $st->fetchAll(PDO::FETCH_KEY_PAIR);
    $lotes = [];
    foreach (array_reverse(movimientos_gallinas(null, date('Y-m-d'))) as $m) {
        if ($m['cantidad'] < 0) {
            $quitar = -$m['cantidad'];
            foreach ($lotes as &$l) { $n = min($quitar, $l['quedan']); $l['quedan'] -= $n; $quitar -= $n; }
            unset($l);
            continue;
        }
        $compra = $m['importe_cent'] !== null;
        $desde = $m['fecha'];
        if (!$compra && in_array($m['motivo'], ['inicial', 'compra'], true)) {
            $mejor = null;
            foreach ($sueltos as $id => $f) {
                $d = (int) round((strtotime("$f 12:00") - strtotime("{$m['fecha']} 12:00")) / 86400);
                if ($d > 31 || ($d < -31 && $m['motivo'] === 'compra')) continue;
                if ($mejor === null || abs($d) < $mejor[1]) $mejor = [$id, abs($d)];
            }
            if ($mejor) { $desde = $sueltos[$mejor[0]]; $compra = true; unset($sueltos[$mejor[0]]); }
        }
        $lotes[] = ['desde' => $desde, 'compra' => $compra, 'llegaron' => $m['cantidad'], 'quedan' => $m['cantidad'],
                    'motivo_txt' => $m['motivo_txt'], 'descripcion' => $m['descripcion']];
    }
    $lotes = array_values(array_filter($lotes, fn($l) => $l['quedan'] > 0));
    usort($lotes, fn($a, $b) => $a['desde'] <=> $b['desde']);
    return $lotes;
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

/** Por día de [desde, hasta]: [fecha => [huevos puestos, gallinas al final del día]]. */
function puesta_y_censo(string $desde, string $hasta): array
{
    $st = db()->prepare('SELECT fecha, SUM(huevos) FROM puestas WHERE fecha BETWEEN ? AND ? GROUP BY fecha');
    $st->execute([$desde, $hasta]);
    $huevos = array_map('intval', $st->fetchAll(PDO::FETCH_KEY_PAIR));
    $st = db()->prepare('SELECT fecha, SUM(cantidad) FROM gallinas WHERE fecha > ? AND fecha <= ? GROUP BY fecha');
    $st->execute([$desde, $hasta]);
    $cambios = array_map('intval', $st->fetchAll(PDO::FETCH_KEY_PAIR));
    $n = gallinas_en($desde);
    $dias = [];
    for ($d = $desde; $d <= $hasta; $d = date('Y-m-d', strtotime($d . ' +1 day'))) {
        $n += $cambios[$d] ?? 0;
        $dias[$d] = [$huevos[$d] ?? 0, max(0, $n)];
    }
    return $dias;
}

/**
 * Huevos por gallina de cada día del periodo, entre la primera y la última recogida apuntadas (después aún no se ha recogido)
 * y solo los días con gallinas: [{fecha, huevos, gallinas, tasa, media7}]. media7: huevos ÷ gallina-días de los 7 días que acaban
 * ese día (también los anteriores al periodo); null si a alguno le falta el dato.
 */
function tasa_por_dia(string $desde, string $hasta): array
{
    [$primera, $ultima] = db()->query('SELECT MIN(fecha), MAX(fecha) FROM puestas')->fetch(PDO::FETCH_NUM);
    if (!$primera) return [];
    $desde = max($desde, $primera);
    $hasta = min($hasta, $ultima, date('Y-m-d'));
    if ($desde > $hasta) return [];
    $dias = array_filter(puesta_y_censo(max($primera, date('Y-m-d', strtotime("$desde -6 days"))), $hasta), fn($d) => $d[1] > 0);
    $out = [];
    foreach ($dias as $f => [$huevos, $gallinas]) {
        if ($f < $desde) continue;
        $sem = [];
        for ($i = 0; $i < 7; $i++) {
            $d = $dias[date('Y-m-d', strtotime("$f -$i days"))] ?? null;
            if ($d) $sem[] = $d;
        }
        $out[] = ['fecha' => $f, 'huevos' => $huevos, 'gallinas' => $gallinas, 'tasa' => $huevos / $gallinas,
                  'media7' => count($sem) === 7 ? array_sum(array_column($sem, 0)) / array_sum(array_column($sem, 1)) : null];
    }
    return $out;
}

/**
 * Reparto de los huevos por día según el día de la semana, en los 365 días que acaban ayer (hoy no ha terminado) o en la última
 * recogida, desde la primera; los días sin recogida en medio cuentan 0. No depende del filtro. null si no hay días.
 * → {desde, hasta, dias: [lunes … domingo: {n, media, mediana, q1, q3, bajo, alto (bigotes: último dato a 1,5 × (q3 − q1) de la caja
 *    como mucho), atipicos [huevos]}, o null si no hay ningún día]}.
 */
function puesta_por_dia_semana(): ?array
{
    $ayer = date('Y-m-d', strtotime('-1 day'));
    [$primera, $ultima] = db()->query('SELECT MIN(fecha), MAX(fecha) FROM puestas')->fetch(PDO::FETCH_NUM);
    if (!$primera || $primera > $ayer) return null;
    $hasta = min($ultima, $ayer);
    $desde = max($primera, date('Y-m-d', strtotime("$hasta -364 days")));
    $por = array_fill(0, 7, []);
    foreach (puesta_y_censo($desde, $hasta) as $f => [$huevos]) $por[date('N', strtotime($f)) - 1][] = $huevos;
    return ['desde' => $desde, 'hasta' => $hasta, 'dias' => array_map(function ($v) {
        if (!$v) return null;
        sort($v);
        $n = count($v);
        $cuantil = function (float $p) use ($v, $n) {      // interpolación lineal entre los dos datos más cercanos
            $i = ($n - 1) * $p;
            $k = (int) floor($i);
            return $v[$k] + ($i - $k) * (($v[$k + 1] ?? $v[$k]) - $v[$k]);
        };
        [$q1, $q3] = [$cuantil(.25), $cuantil(.75)];
        $margen = 1.5 * ($q3 - $q1);
        $dentro = array_filter($v, fn($x) => $x >= $q1 - $margen && $x <= $q3 + $margen);
        return ['n' => $n, 'media' => array_sum($v) / $n, 'mediana' => $cuantil(.5), 'q1' => $q1, 'q3' => $q3, 'bajo' => min($dentro),
                'alto' => max($dentro), 'atipicos' => array_values(array_diff_key($v, $dentro))];
    }, $por)];
}

/**
 * Récords de puesta de siempre, hasta hoy, con todas las recogidas (también las que no tienen autor); null si no hay ninguna.
 * dia, semana (de lunes a domingo), mes y anio: {desde, hasta, huevos, dias (con huevos), repetido (veces más), actual (huevos del
 * periodo de hoy)}; en empate, siempre el último (también en media7 y racha). media7: el día con la mejor media de 7 días de huevos por gallina (tasa_por_dia) o null.
 * racha: {dias, desde, hasta}, días seguidos con huevos.
 * Con $desde y $hasta, solo los de esos días: una semana a caballo cuenta lo que cae dentro.
 */
function records_puesta(string $desde = '0000-01-01', ?string $hasta = null): ?array
{
    $hoy = date('Y-m-d');
    $tope = min($hasta ?? $hoy, $hoy);
    $st = db()->prepare('SELECT fecha, SUM(huevos) FROM puestas WHERE fecha BETWEEN ? AND ? GROUP BY fecha ORDER BY fecha');
    $st->execute([$desde, $tope]);
    $dias = array_map('intval', $st->fetchAll(PDO::FETCH_KEY_PAIR));
    if (!$dias) return null;
    $inicio = [
        'dia' => fn($f) => $f,
        'semana' => fn($f) => date('Y-m-d', strtotime("$f -" . (date('N', strtotime($f)) - 1) . ' days')),
        'mes' => fn($f) => substr($f, 0, 7) . '-01',
        'anio' => fn($f) => substr($f, 0, 4) . '-01-01',
    ];
    $fin = ['dia' => '+0 days', 'semana' => '+6 days', 'mes' => '+1 month -1 day', 'anio' => '+1 year -1 day'];
    $out = [];
    foreach ($inicio as $tipo => $clave) {
        $suma = $n = [];
        foreach ($dias as $f => $h) {
            $k = $clave($f);
            $suma[$k] = ($suma[$k] ?? 0) + $h;
            $n[$k] = ($n[$k] ?? 0) + 1;
        }
        $max = max($suma);
        $iguales = array_keys($suma, $max, true);
        $k = end($iguales);
        $out[$tipo] = ['desde' => $k, 'hasta' => date('Y-m-d', strtotime("$k {$fin[$tipo]}")), 'huevos' => $max, 'dias' => $n[$k],
                       'repetido' => count($iguales) - 1, 'actual' => $suma[$clave($hoy)] ?? 0];
    }
    $out['media7'] = null;
    foreach (tasa_por_dia(array_key_first($dias), $tope) as $d) {
        if ($d['media7'] !== null && $d['media7'] > 0 && $d['media7'] >= ($out['media7']['media7'] ?? 0)) $out['media7'] = $d;
    }
    $racha = $mejor = null;
    foreach ($dias as $f => $h) {
        $seguido = $racha && date('Y-m-d', strtotime("{$racha['hasta']} +1 day")) === $f;
        $racha = ['dias' => $seguido ? $racha['dias'] + 1 : 1, 'desde' => $seguido ? $racha['desde'] : $f, 'hasta' => $f];
        if (!$mejor || $racha['dias'] >= $mejor['dias']) $mejor = $racha;
    }
    return $out + ['racha' => $mejor];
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
