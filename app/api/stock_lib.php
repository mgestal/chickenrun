<?php
// Stock por lotes y por origen: qué huevos quedan (de qué día y si son propios o recibidos).
// Se simulan todas las salidas en orden (fecha y, en el mismo día, orden de alta). Cada día entran
// primero sus puestas (propios) y sus recibidos, y después salen sus salidas. Cada salida dice:
//   - antiguedad: 'antiguos' (se lleva los huevos más viejos) o 'recientes' (los más nuevos);
//   - origen: 'propios', 'recibidos' o '' (cualquiera: las salidas anteriores a este cambio, que se
//     llevan los más viejos de los dos orígenes juntos, como se hacía antes);
//   - completar: si no hay bastantes del origen elegido, se completa con el otro. Al guardar una salida
//     sin completar y sin huevos suficientes de su origen, ventas.php y autoconsumo.php dan un 409
//     (ver comprobar_origen). Si una salida antigua se queda corta por un cambio posterior, se completa
//     igualmente con el otro origen para que el total siga cuadrando con stock().
declare(strict_types=1);

const ORIGENES    = ['propios', 'recibidos'];
const ANTIGUEDADES = ['antiguos', 'recientes'];

/** Lee {antiguedad, origen, completar} de una salida; los valores ausentes toman los de $defecto. */
function leer_origen(array $d, array $defecto = ['antiguos', 'propios']): array
{
    $ant = $d['antiguedad'] ?? $defecto[0];
    $ori = $d['origen'] ?? $defecto[1];
    if (!in_array($ant, ANTIGUEDADES, true)) error_json("Campo 'antiguedad': usa antiguos o recientes");
    if ($ori !== '' && !in_array($ori, ORIGENES, true)) error_json("Campo 'origen': usa propios o recibidos");
    return [$ant, $ori, validar_bool($d['completar'] ?? 0)];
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
 * 'edades' => [id => [edad en días al salir => huevos]], de todos sus huevos (los que faltaban no cuentan)].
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
    $st = db()->prepare('SELECT id, fecha, huevos, antiguedad, origen FROM ventas WHERE fecha <= ? ORDER BY fecha, id');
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
    $salidas = [];
    $fechasSal = [];
    $edadesSal = [];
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
                foreach (array_filter($fe) as $o => $lotes) {
                    ksort($lotes);
                    $fechasSal[$v['id']][$o] = [array_key_first($lotes), array_key_last($lotes)];
                    foreach ($lotes as $fl => $q) {
                        $e = (int) round((strtotime("$f 12:00") - strtotime("$fl 12:00")) / 86400);
                        $edadesSal[$v['id']][$e] = ($edadesSal[$v['id']][$e] ?? 0) + $q;
                    }
                }
            }
        }
    }
    foreach (ORIGENES as $o) $pool[$o] = array_values($pool[$o]);
    return ['pool' => $pool, 'corto' => $corto, 'salidas' => $salidas, 'fechas' => $fechasSal, 'edades' => $edadesSal];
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
 * (teniendo en cuenta las demás salidas), responde 409 con cuántos hay.
 */
function comprobar_origen(array $salida, bool $completar): void
{
    if ($completar || ($salida['origen'] ?? '') === '') return;
    $corto = stock_simular(null, $salida)['corto'];
    if ($corto <= 0) return;
    $hay = (int) $salida['huevos'] - $corto;
    $o = $salida['origen'];
    $otro = $o === 'propios' ? 'recibidos' : 'propios';
    $nombre = $hay === 1 ? 'huevo ' . ($o === 'propios' ? 'propio' : 'recibido') : "huevos $o";
    error_json(($hay ? "Solo hay $hay $nombre" : "No hay huevos $o")
        . " para esa salida. Baja la cantidad, cambia el origen o marca «Completar con huevos {$otro}».", 409);
}

// Frescura (edad en días desde la puesta, o desde que se recibieron): 0-3 recién puestos, 4-9 extrafrescos,
// 10-21 frescos, 22-28 consumir pronto, más de 28 pasados. Los grados completos están en app.js (FRESCURA).
const FRESCURA_PRONTO = 22;
const FRESCURA_PASADO = 29;
const FRESCURA_LIMITES = [3, 9, 21, 28];   // último día de cada grado (el quinto, pasados, es el resto)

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
