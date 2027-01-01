<?php
// Stock por lotes y por origen: qué huevos quedan (de qué día y si son propios o recibidos).
// Se simulan todas las salidas en orden (fecha y, en el mismo día, orden de alta). Cada día entran
// primero sus puestas (propios) y sus recibidos, y después salen sus salidas. Cada salida dice:
//   - antiguedad: 'antiguos' (se lleva los huevos más viejos) o 'recientes' (los más nuevos);
//   - origen: 'propios', 'recibidos' o '' (cualquiera: las salidas anteriores a este cambio, que se
//     llevan los más viejos de los dos orígenes juntos, como se hacía antes);
//     o 'mixto' (propios_fijos huevos propios y el resto recibidos, cada parte con su antigüedad; al guardarla,
//     las dos partes tienen que estar en stock: no se completa);
//   - completar: si no hay bastantes del origen elegido, se completa con el otro. Al guardar una salida
//     sin completar y sin huevos suficientes de su origen, ventas.php y autoconsumo.php dan un 409
//     (ver comprobar_origen). Si una salida antigua se queda corta por un cambio posterior, se completa
//     igualmente con el otro origen para que el total siga cuadrando con stock_total().
declare(strict_types=1);

const ORIGENES    = ['propios', 'recibidos'];
const ORIGEN_MIXTO = 'mixto';   // parte propios (propios_fijos) y parte recibidos
const ANTIGUEDADES = ['antiguos', 'recientes'];

/**
 * Lee {antiguedad, origen, completar, propios} de una salida de $huevos huevos; los valores ausentes toman los
 * de $defecto. Devuelve [antiguedad, origen, completar, propios_fijos]: propios_fijos solo en las mixtas
 * (de 1 a huevos − 1; las mixtas nunca completan), null en las demás.
 */
function leer_origen(array $d, array $defecto, int $huevos): array
{
    $ant = $d['antiguedad'] ?? $defecto[0];
    $ori = $d['origen'] ?? $defecto[1];
    if (!in_array($ant, ANTIGUEDADES, true)) error_json("Campo 'antiguedad': usa antiguos o recientes");
    if ($ori !== '' && $ori !== ORIGEN_MIXTO && !in_array($ori, ORIGENES, true)) error_json("Campo 'origen': usa propios, recibidos o mixto");
    if ($ori !== ORIGEN_MIXTO) return [$ant, $ori, validar_bool($d['completar'] ?? 0), null];
    if ($huevos < 2) error_json('Una salida con propios y recibidos tiene que llevar al menos 2 huevos');
    $p = validar_entero($d['propios'] ?? null, 'propios', 1, $huevos - 1);
    return [$ant, $ori, 0, $p];
}

/**
 * Quita $n huevos de un montón [[fecha, n], …] ordenado por fecha; devuelve los que no ha podido quitar.
 * En $lotes suma lo que ha tomado de cada día: [fecha => huevos].
 */
function stock_tomar(array &$monton, int $n, bool $antiguos, ?array &$lotes = null): int
{
    while ($n > 0 && $monton) {
        $i = $antiguos ? array_key_first($monton) : array_key_last($monton);
        $q = min($n, $monton[$i][1]);
        $f = $monton[$i][0];
        $lotes[$f] = ($lotes[$f] ?? 0) + $q;
        $monton[$i][1] -= $q;
        $n -= $q;
        if ($monton[$i][1] === 0) unset($monton[$i]);
    }
    return $n;
}

/** Como stock_tomar, pero de los dos orígenes a la vez, por fecha (salidas de origen «cualquiera»). */
function stock_tomar_mezcla(array &$pool, int $n, bool $antiguos, array &$tomados = [], array &$lotes = []): int
{
    while ($n > 0 && ($pool['propios'] || $pool['recibidos'])) {
        $cand = [];
        foreach (ORIGENES as $o) {
            if ($pool[$o]) $cand[$o] = $pool[$o][$antiguos ? array_key_first($pool[$o]) : array_key_last($pool[$o])][0];
        }
        // El más viejo (o el más nuevo); en el mismo día, primero los propios.
        if (count($cand) === 2) {
            $c = strcmp($cand['propios'], $cand['recibidos']);
            if ($c !== 0 && ($c > 0) === $antiguos) unset($cand['propios']);
        }
        $o = array_key_first($cand);
        $lote = $pool[$o][$antiguos ? array_key_first($pool[$o]) : array_key_last($pool[$o])][1];
        $q = min($n, $lote);   // un lote es de un solo día: se puede tomar entero antes de volver a comparar
        $lotes[$o] ??= null;
        $tomados[$o] = ($tomados[$o] ?? 0) + $q - stock_tomar($pool[$o], $q, $antiguos, $lotes[$o]);
        $n -= $q;
    }
    return $n;
}

/**
 * Simula el stock hasta $hasta (incluido).
 * $candidata: salida que se quiere guardar ({id?, fecha, huevos, antiguedad, origen}); su id (si edita) se
 * excluye de las guardadas. Devuelve ['pool' => ['propios' => [[fecha, n]…], 'recibidos' => […]],
 * 'corto' => huevos de la candidata que no había en su origen,
 * 'salidas' => [id => ['propios' => n, 'recibidos' => n]]: de dónde salieron de verdad los huevos de cada
 * salida guardada. Si no había bastantes ni sumando los dos orígenes (stock negativo), lo que falta se
 * apunta a su origen (a 'propios' si es «cualquiera»), para que la suma sea siempre la de la salida;
 * 'fechas' => [id => [origen => [desde, hasta]]]: de qué días eran los huevos que se llevó cada salida
 * (día de puesta o de recepción); solo los orígenes de los que tomó alguno;
 * 'edades' => [id => [edad en días al salir => huevos]], de todos sus huevos (los que faltaban no cuentan);
 * 'edades_origen' => [id => [origen => [edad => huevos]]], lo mismo separado por origen;
 * 'por_dia' => [fecha => [origen => huevos]], lo que quedaba al acabar cada día con movimientos].
 */
function stock_simular(?string $hasta = null, ?array $candidata = null): array
{
    $hasta ??= date('Y-m-d');
    if ($candidata && $candidata['fecha'] > $hasta) $hasta = $candidata['fecha'];
    $dias = [];
    foreach (['puestas' => 'p', 'entradas' => 'r'] as $tabla => $k) {
        $st = db()->prepare("SELECT fecha, SUM(huevos) FROM $tabla WHERE fecha <= ? GROUP BY fecha");
        $st->execute([$hasta]);
        foreach ($st->fetchAll(PDO::FETCH_NUM) as [$f, $n]) $dias[$f][$k] = (int) $n;
    }
    $excluir = $candidata['id'] ?? null;
    $st = db()->prepare('SELECT id, fecha, huevos, antiguedad, origen, propios_fijos FROM ventas WHERE fecha <= ? ORDER BY fecha, id');
    $st->execute([$hasta]);
    foreach ($st->fetchAll(PDO::FETCH_ASSOC) as $v) {
        if ((int) $v['id'] === $excluir) continue;
        $dias[$v['fecha']]['v'][] = ['id' => (int) $v['id']] + $v;
    }
    if ($candidata) {
        $dias[$candidata['fecha']]['v'][] = ['id' => $excluir ?? PHP_INT_MAX, 'candidata' => true] + $candidata;
    }
    ksort($dias);

    $pool = ['propios' => [], 'recibidos' => []];
    $corto = 0;
    $cortoOrigen = ['propios' => 0, 'recibidos' => 0];   // de la candidata mixta: lo que falta de cada parte
    $salidas = [];
    $fechasSal = [];
    $edadesSal = [];
    $edadesOri = [];
    $porDia = [];
    foreach ($dias as $f => $d) {
        if (!empty($d['p'])) $pool['propios'][] = [$f, $d['p']];
        if (!empty($d['r'])) $pool['recibidos'][] = [$f, $d['r']];
        $ventas = $d['v'] ?? [];
        usort($ventas, fn($a, $b) => $a['id'] <=> $b['id']);
        foreach ($ventas as $v) {
            $n = (int) $v['huevos'];
            $antiguos = $v['antiguedad'] !== 'recientes';
            $t = ['propios' => 0, 'recibidos' => 0];
            $fe = ['propios' => null, 'recibidos' => null];
            if ($v['origen'] === '' || $v['origen'] === null) {
                $o = 'propios';
                $resto = stock_tomar_mezcla($pool, $n, $antiguos, $t, $fe);
            } elseif ($v['origen'] === ORIGEN_MIXTO) {
                // Cada parte de su origen. Si una guardada se queda corta por un cambio posterior, lo que falta
                // se toma del otro origen (como las demás), para que el total siga cuadrando con stock_total().
                $quiere = ['propios' => min($n, max(0, (int) $v['propios_fijos']))];
                $quiere['recibidos'] = $n - $quiere['propios'];
                $falta = [];
                foreach (ORIGENES as $x) $falta[$x] = stock_tomar($pool[$x], $quiere[$x], $antiguos, $fe[$x]);
                if (!empty($v['candidata'])) { $cortoOrigen = $falta; $corto = $falta['propios'] + $falta['recibidos']; }
                $o = 'propios';
                $resto = 0;
                foreach (ORIGENES as $x) {
                    $otro = $x === 'propios' ? 'recibidos' : 'propios';
                    $sin = stock_tomar($pool[$otro], $falta[$x], $antiguos, $fe[$otro]);
                    $t[$x] += $quiere[$x] - $falta[$x] + $sin;   // sin stock en ninguno: cuenta como de su parte
                    $t[$otro] += $falta[$x] - $sin;
                }
            } else {
                $o = $v['origen'];
                $otro = $o === 'propios' ? 'recibidos' : 'propios';
                $falta = stock_tomar($pool[$o], $n, $antiguos, $fe[$o]);
                if (!empty($v['candidata'])) $corto = $falta;
                $resto = stock_tomar($pool[$otro], $falta, $antiguos, $fe[$otro]);
                $t[$otro] = $falta - $resto;
                $t[$o] = $n - $falta;
            }
            $t[$o] += $resto;   // sin stock en ninguno: cuenta como de su origen
            if (empty($v['candidata'])) {
                $salidas[$v['id']] = $t;
                $fechasSal[$v['id']] = [];
                $edadesSal[$v['id']] = [];
                $edadesOri[$v['id']] = [];
                foreach (array_filter($fe) as $o => $lotes) {
                    ksort($lotes);
                    $fechasSal[$v['id']][$o] = [array_key_first($lotes), array_key_last($lotes)];
                    foreach ($lotes as $fl => $q) {
                        $e = (int) round((strtotime("$f 12:00") - strtotime("$fl 12:00")) / 86400);
                        $edadesSal[$v['id']][$e] = ($edadesSal[$v['id']][$e] ?? 0) + $q;
                        $edadesOri[$v['id']][$o][$e] = ($edadesOri[$v['id']][$o][$e] ?? 0) + $q;
                    }
                }
            }
        }
        foreach (ORIGENES as $o) $porDia[$f][$o] = array_sum(array_column($pool[$o], 1));
    }
    foreach (ORIGENES as $o) $pool[$o] = array_values($pool[$o]);
    return ['por_dia' => $porDia, 'pool' => $pool, 'corto' => $corto, 'corto_origen' => $cortoOrigen, 'salidas' => $salidas, 'fechas' => $fechasSal, 'edades' => $edadesSal, 'edades_origen' => $edadesOri];
}

/**
 * Huevos en casa al acabar cada día: [[fecha, propios, recibidos]] seguidos hasta $hasta, desde $desde o, si es más tarde,
 * desde el primer movimiento. Los días sin movimientos repiten el anterior. $sim: stock_simular($hasta).
 */
function stock_por_dia(array $sim, string $desde, string $hasta): array
{
    $dias = $sim['por_dia'];
    if (!$dias) return [];
    $ini = max($desde, array_key_first($dias));
    $n = ['propios' => 0, 'recibidos' => 0];
    foreach ($dias as $f => $x) if ($f < $ini) $n = $x;
    $out = [];
    for ($f = $ini; $f <= $hasta; $f = date('Y-m-d', strtotime("$f 12:00 +1 day"))) {
        $n = $dias[$f] ?? $n;
        $out[] = [$f, $n['propios'], $n['recibidos']];
    }
    return $out;
}

/** Lotes que quedan en stock: [{fecha, huevos, origen}] del más antiguo al más nuevo (por origen). */
function stock_lotes(?string $hasta = null): array
{
    $lotes = [];
    foreach (stock_simular($hasta)['pool'] as $o => $monton) {
        foreach ($monton as [$f, $n]) $lotes[] = ['fecha' => $f, 'huevos' => $n, 'origen' => $o];
    }
    usort($lotes, fn($a, $b) => strcmp($a['fecha'], $b['fecha']) ?: strcmp($b['origen'], $a['origen']));
    return $lotes;
}

/** Huevos en stock al final del día $hasta (por defecto, hoy): recogidas + recibidos − salidas. */
function stock_total(?string $hasta = null): int
{
    $h = $hasta ?? date('Y-m-d');
    $st = db()->prepare('SELECT COALESCE((SELECT SUM(huevos) FROM puestas WHERE fecha <= ?), 0)
                              + COALESCE((SELECT SUM(huevos) FROM entradas WHERE fecha <= ?), 0)
                              - COALESCE((SELECT SUM(huevos) FROM ventas WHERE fecha <= ?), 0)');
    $st->execute([$h, $h, $h]);
    return (int) $st->fetchColumn();
}

/** Fecha del huevo más antiguo que queda en stock (de cualquier origen). null si no queda stock. */
function stock_desde(): ?string
{
    return stock_lotes()[0]['fecha'] ?? null;
}

/** Huevos en stock hoy por origen: ['propios' => n, 'recibidos' => n]. */
function stock_por_origen(): array
{
    $r = [];
    foreach (stock_simular()['pool'] as $o => $monton) $r[$o] = array_sum(array_column($monton, 1));
    return $r;
}

/**
 * Antes de guardar una salida con origen y sin «completar»: si su origen no tiene bastantes huevos
 * (teniendo en cuenta las demás salidas), lanza ErrorRegla (409) con cuántos hay.
 */
function comprobar_origen(array $salida, bool $completar): void
{
    if ($completar || ($salida['origen'] ?? '') === '') return;
    $sim = stock_simular(null, $salida);
    $corto = $sim['corto'];
    if ($salida['origen'] === ORIGEN_MIXTO) {
        if ($corto <= 0) return;
        $partes = [];
        foreach (['propios' => (int) $salida['propios_fijos'], 'recibidos' => (int) $salida['huevos'] - (int) $salida['propios_fijos']] as $o => $quiere) {
            $falta = $sim['corto_origen'][$o];
            if ($falta > 0) $partes[] = ($quiere - $falta ? 'solo hay ' . ($quiere - $falta) : 'no hay ninguno') . " $o (pides $quiere)";
        }
        throw new ErrorRegla('No hay bastantes huevos para ese reparto: ' . implode(' y ', $partes) . '. Cambia el reparto o la cantidad.', 409);
    }
    if ($corto <= 0) return;
    $hay = (int) $salida['huevos'] - $corto;
    $o = $salida['origen'];
    $otro = $o === 'propios' ? 'recibidos' : 'propios';
    $nombre = $hay === 1 ? 'huevo ' . ($o === 'propios' ? 'propio' : 'recibido') : "huevos $o";
    throw new ErrorRegla(($hay ? "Solo hay $hay $nombre" : "No hay huevos $o")
        . " para esa salida. Baja la cantidad, cambia el origen o marca «Completar con huevos {$otro}».", 409);
}

// Frescura (edad en días desde la puesta, o desde que se recibieron): 0-2 extrafrescos (recién puestos), 3-9 extrafrescos,
// 10-21 frescos, 22-28 consumir pronto, más de 28 fuera de fecha preferente («pasados» en el código). Los grados completos están en js/comun/frescura.js (FRESCURA).
const FRESCURA_PRONTO = 22;
const FRESCURA_AVISO = 18;   // Inicio avisa desde esta edad (stock_avisos)
const FRESCURA_PASADO = 29;
const FRESCURA_LIMITES = [2, 9, 21, 28];   // último día de cada grado (el quinto, pasados, es el resto)

/** Edad media (días, un decimal) de un reparto [edad => huevos]; null si está vacío. */
function edad_media(array $edades): ?float
{
    $n = array_sum($edades);
    if (!$n) return null;
    $t = 0;
    foreach ($edades as $e => $q) $t += $e * $q;
    return round($t / $n, 1);
}

/** Índice del grado de frescura (0 recién puestos … 4 pasados) de un huevo de $edad días. */
function grado_frescura(int $edad): int
{
    foreach (FRESCURA_LIMITES as $i => $max) if ($edad <= $max) return $i;
    return count(FRESCURA_LIMITES);
}

/** Encargos pendientes (aún sin entregar): cuántos y cuántos huevos reservan. Solo totales, sin compradores. */
function reservados(): array
{
    $f = db()->query('SELECT COUNT(*), COALESCE(SUM(huevos), 0) FROM pedidos WHERE entregado IS NULL')->fetch(PDO::FETCH_NUM);
    return ['encargos' => (int) $f[0], 'huevos' => (int) $f[1]];
}

/** Huevos viejos que quedan en stock: por origen (22 días o más) y cuántos «consumir pronto» y «pasados». */
function stock_viejos(?array $lotes = null): array
{
    $r = ['propios' => 0, 'recibidos' => 0, 'pronto' => 0, 'pasados' => 0];
    $hoy = strtotime(date('Y-m-d') . ' 12:00');
    foreach ($lotes ?? stock_lotes() as $l) {
        $edad = (int) round(($hoy - strtotime($l['fecha'] . ' 12:00')) / 86400);
        if ($edad < FRESCURA_PRONTO) continue;
        $r[$l['origen']] += $l['huevos'];
        $r[$edad >= FRESCURA_PASADO ? 'pasados' : 'pronto'] += $l['huevos'];
    }
    return $r;
}

/**
 * Huevos en casa que envejecen, para el aviso de Inicio, de peor a mejor: [{grado, huevos, limite, origen}].
 * grado: «pasados», «pronto» (limite: último día del más antiguo) o «proximos» (limite: día en que el más antiguo pasa a
 * «consumir pronto»). origen: el del más antiguo del grupo. Vacío si no hay ninguno de FRESCURA_AVISO días o más.
 */
function stock_avisos(): array
{
    $r = [];
    $hoy = strtotime(date('Y-m-d') . ' 12:00');
    foreach (stock_lotes() as $l) {   // del más antiguo al más nuevo
        $edad = (int) round(($hoy - strtotime($l['fecha'] . ' 12:00')) / 86400);
        if ($edad < FRESCURA_AVISO) break;
        $g = $edad >= FRESCURA_PASADO ? 'pasados' : ($edad >= FRESCURA_PRONTO ? 'pronto' : 'proximos');
        $dias = $g === 'proximos' ? FRESCURA_PRONTO : FRESCURA_PASADO - 1;
        $r[$g] ??= ['grado' => $g, 'huevos' => 0, 'limite' => date('Y-m-d', strtotime("{$l['fecha']} 12:00 +$dias days")), 'origen' => $l['origen']];
        $r[$g]['huevos'] += $l['huevos'];
    }
    return array_values($r);
}

/**
 * Lo vendido en el periodo (sin regalos, autoconsumo ni descartes), para el precio medio de venta:
 * {todos|propios: {huevos, cent, docena_cent}}. En «propios», cada venta cuenta según el origen real de sus huevos.
 * docena_cent es null si no hay ventas. $sim: stock_simular() hasta el final del periodo.
 */
function precio_medio_venta(string $desde, string $hasta, array $sim): array
{
    $st = db()->prepare('SELECT v.id, v.huevos, v.total_cent FROM ventas v JOIN compradores c ON c.id = v.comprador_id
                         WHERE v.gratis = 0 AND c.autoconsumo = 0 AND c.descarte = 0 AND v.huevos > 0 AND v.fecha BETWEEN ? AND ?');
    $st->execute([$desde, $hasta]);
    $r = ['todos' => ['huevos' => 0, 'cent' => 0], 'propios' => ['huevos' => 0, 'cent' => 0.0]];
    foreach ($st->fetchAll() as $v) {
        $n = (int) $v['huevos'];
        $prop = $sim['salidas'][(int) $v['id']]['propios'] ?? $n;
        $r['todos']['huevos'] += $n;
        $r['todos']['cent'] += (int) $v['total_cent'];
        $r['propios']['huevos'] += $prop;
        $r['propios']['cent'] += (int) $v['total_cent'] * $prop / $n;
    }
    return array_map(fn($x) => $x + ['docena_cent' => $x['huevos'] ? (int) round($x['cent'] * 12 / $x['huevos']) : null], $r);
}

/**
 * Ingresos acumulados si se vendieran todos los huevos que entran desde $desde, al precio medio de lo vendido en todo el
 * periodo ($precio: precio_medio_venta()): {todos: [fecha => céntimos], propios: [...]}, solo con los días en que entran
 * huevos. «todos» cuenta puestos y recibidos; «propios», solo los puestos. null si no hay ventas.
 */
function ingresos_ideales(string $desde, string $hasta, array $precio): array
{
    $tablas = ['propios' => 'SELECT fecha, huevos FROM puestas',
               'todos'   => 'SELECT fecha, huevos FROM puestas UNION ALL SELECT fecha, huevos FROM entradas'];
    $r = [];
    foreach ($tablas as $cuales => $sql) {
        $r[$cuales] = null;
        if (!$precio[$cuales]['huevos']) continue;
        $st = db()->prepare("SELECT fecha, SUM(huevos) FROM ($sql) WHERE fecha BETWEEN ? AND ? GROUP BY fecha ORDER BY fecha");
        $st->execute([$desde, $hasta]);
        $huevos = 0;
        $r[$cuales] = [];
        foreach ($st->fetchAll(PDO::FETCH_KEY_PAIR) as $f => $n) {
            $huevos += (int) $n;
            $r[$cuales][$f] = (int) round($huevos * $precio[$cuales]['cent'] / $precio[$cuales]['huevos']);
        }
    }
    return $r;
}
