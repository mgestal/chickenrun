<?php
// Resumen de un año (Informes → Resúmenes) y comparación de un mes con el anterior. Lo ve toda la familia: el año no lleva dinero (la
// interfaz pide el balance y los compradores aparte, solo para administradores) y el mes, solo si quien lo pide es administrador.
declare(strict_types=1);
require_once __DIR__ . '/gallinas_lib.php';
require_once __DIR__ . '/juego_lib.php';
require_once __DIR__ . '/stock_lib.php';

/** Año que se abre al entrar: el actual; en enero, el que acaba de terminar, si tuvo recogidas ($ultima: última recogida anterior a este año). */
function anio_por_defecto(string $hoy, ?string $ultima): int
{
    $anio = (int) substr($hoy, 0, 4);
    return substr($hoy, 5, 2) === '01' && $ultima !== null && (int) substr($ultima, 0, 4) === $anio - 1 ? $anio - 1 : $anio;
}

/** El mismo día del año anterior (el 29 de febrero, el 28). */
function hace_un_anio(string $f): string
{
    $md = substr($f, 5);
    return sprintf('%04d-%s', (int) substr($f, 0, 4) - 1, $md === '02-29' ? '02-28' : $md);
}

/**
 * Puesta y salidas de [desde, hasta]. Las medias cuentan los días entre la primera y la última recogida apuntadas (antes no se
 * apuntaba y después aún no se ha recogido): {huevos, dias, media (al día), gallinas (media), tasa (huevos por gallina y día),
 * por_gallina (huevos de cada gallina), salidas: {vendidos, regalados, autoconsumo, descartados}}; null lo que no se pueda calcular.
 */
function anio_cifras(string $desde, string $hasta): array
{
    [$primera, $ultima] = db()->query('SELECT MIN(fecha), MAX(fecha) FROM puestas')->fetch(PDO::FETCH_NUM);
    $a = max($desde, (string) $primera);
    $b = min($hasta, (string) $ultima, date('Y-m-d'));
    $dias = $primera && $a <= $b ? (int) round((strtotime("$b 12:00") - strtotime("$a 12:00")) / 86400) + 1 : 0;
    $st = db()->prepare('SELECT COALESCE(SUM(huevos), 0) FROM puestas WHERE fecha BETWEEN ? AND ?');
    $st->execute([$desde, $hasta]);
    $huevos = (int) $st->fetchColumn();
    $t = $dias ? tasa_puesta($a, $b) : null;
    if ($t && !$t['gallina_dias']) $t = null;
    $st = db()->prepare('SELECT COALESCE(SUM(CASE WHEN c.autoconsumo = 0 AND c.descarte = 0 AND v.gratis = 0 THEN v.huevos END), 0) AS vendidos,
                                COALESCE(SUM(CASE WHEN c.autoconsumo = 0 AND c.descarte = 0 AND v.gratis = 1 THEN v.huevos END), 0) AS regalados,
                                COALESCE(SUM(CASE WHEN c.autoconsumo = 1 THEN v.huevos END), 0) AS autoconsumo,
                                COALESCE(SUM(CASE WHEN c.descarte = 1 THEN v.huevos END), 0) AS descartados
                         FROM ventas v JOIN compradores c ON c.id = v.comprador_id WHERE v.fecha BETWEEN ? AND ?');
    $st->execute([$desde, $hasta]);
    return ['huevos' => $huevos, 'dias' => $dias, 'media' => $dias ? $huevos / $dias : null,
            'gallinas' => $t['media_gallinas'] ?? null, 'tasa' => $t ? $t['puestos'] / $t['gallina_dias'] : null,
            'por_gallina' => $t ? $t['puestos'] / $t['media_gallinas'] : null, 'salidas' => array_map('intval', $st->fetch())];
}

/** De las salidas de [desde, hasta], los huevos propios, según el origen real de cada una (stock_simular): {vendidos, regalados, autoconsumo, descartados}. */
function anio_salidas_propios(string $desde, string $hasta): array
{
    $sim = stock_simular($hasta);
    $st = db()->prepare('SELECT v.id, v.huevos, v.gratis, c.autoconsumo, c.descarte FROM ventas v JOIN compradores c ON c.id = v.comprador_id
                         WHERE v.fecha BETWEEN ? AND ?');
    $st->execute([$desde, $hasta]);
    $out = ['vendidos' => 0, 'regalados' => 0, 'autoconsumo' => 0, 'descartados' => 0];
    foreach ($st->fetchAll() as $v) {
        $tipo = $v['descarte'] ? 'descartados' : ($v['autoconsumo'] ? 'autoconsumo' : ($v['gratis'] ? 'regalados' : 'vendidos'));
        $out[$tipo] += $sim['salidas'][(int) $v['id']]['propios'] ?? (int) $v['huevos'];
    }
    return $out;
}

/** Huevos de cada mes del año: [enero … diciembre]. */
function anio_meses(int $anio): array
{
    $st = db()->prepare('SELECT CAST(substr(fecha, 6, 2) AS INTEGER), SUM(huevos) FROM puestas WHERE fecha BETWEEN ? AND ? GROUP BY 1');
    $st->execute(["$anio-01-01", "$anio-12-31"]);
    $m = array_map('intval', $st->fetchAll(PDO::FETCH_KEY_PAIR));
    return array_map(fn($i) => $m[$i] ?? 0, range(1, 12));
}

/**
 * El día, la semana (de lunes a domingo) y el mes con menos huevos de [desde, hasta]: {dia, semana, mes: {desde, hasta, huevos, repetido} o null}.
 * Solo compiten los enteros y terminados, entre la primera y la última recogida: un periodo a medias saldría siempre el peor. Un día sin
 * recogidas cuenta 0. En empate, el último, como en records_puesta(). null con menos de dos que comparar.
 */
function anio_peores(string $desde, string $hasta): array
{
    [$primera, $ultima] = db()->query('SELECT MIN(fecha), MAX(fecha) FROM puestas')->fetch(PDO::FETCH_NUM);
    $a = max($desde, (string) $primera);
    $b = min($hasta, (string) $ultima, date('Y-m-d', strtotime('-1 day')));   // hoy no ha terminado
    $por = ['dia' => [], 'semana' => [], 'mes' => []];
    foreach ($primera && $a <= $b ? puesta_y_censo($a, $b) : [] as $f => [$huevos]) {
        $lunes = lunes_de($f);
        foreach (['dia' => [$f, $f], 'semana' => [$lunes, date('Y-m-d', strtotime("$lunes +6 days"))],
                  'mes' => [substr($f, 0, 7) . '-01', date('Y-m-t', strtotime($f))]] as $tipo => [$ini, $fin]) {
            if ($ini < $a || $fin > $b) continue;
            $por[$tipo][$ini] ??= ['desde' => $ini, 'hasta' => $fin, 'huevos' => 0];
            $por[$tipo][$ini]['huevos'] += $huevos;
        }
    }
    return array_map(function (array $l): ?array {
        if (count($l) < 2) return null;
        $min = min(array_column($l, 'huevos'));
        $iguales = array_filter($l, fn($x) => $x['huevos'] === $min);
        return end($iguales) + ['repetido' => count($iguales) - 1];
    }, $por);
}

/**
 * Apuestas ganadas en [desde, hasta] por cada persona de la familia, de más a menos: [{id, nombre, emoji, dias, semanas, puntos}].
 * Gana quien queda más cerca, también si empatan; el bot compite, pero no sale. Una semana es del año de su lunes.
 */
function anio_apuestas(string $desde, string $hasta): array
{
    $n = [];
    $suma = function (int $uid, string $que, int $x) use (&$n) { $n[$uid] ??= ['dias' => 0, 'semanas' => 0, 'puntos' => 0]; $n[$uid][$que] += $x; };
    $porDia = [];
    foreach (adivina_resueltas($desde, $hasta) as $r) $porDia[$r['fecha']][$r['usuario_id']] = [abs($r['huevos'] - $r['total']), $r['puntos']];
    foreach ($porDia as $dia) {
        $min = min(array_column($dia, 0));
        foreach ($dia as $uid => [$dif, $puntos]) { $suma($uid, 'puntos', $puntos); if ($dif === $min) $suma($uid, 'dias', 1); }
    }
    foreach (semanas_resueltas() as $lunes => $s) {
        if ($lunes < $desde || $lunes > $hasta) continue;
        foreach ($s['apuestas'] as $uid => $a) $suma($uid, 'puntos', $a['puntos']);
        foreach ($s['ganadores'] as $uid) $suma($uid, 'semanas', 1);
    }
    $out = [];
    foreach (juego_usuarios() as $uid => $u) if (isset($n[$uid])) $out[] = $u + $n[$uid];
    usort($out, fn($a, $b) => [$b['dias'] + $b['semanas'], $b['puntos'], $a['nombre']] <=> [$a['dias'] + $a['semanas'], $a['puntos'], $b['nombre']]);
    return $out;
}

/**
 * Resumen de un año (null: anio_por_defecto()). anterior: {anio, desde, hasta (el mismo tramo si el año está en curso), completo
 * (hay recogidas apuntadas desde el 1 de enero: si no, solo se comparan las medias), datos_desde, meses (el año entero)} + anio_cifras();
 * null sin recogidas en ese tramo.
 */
function resumen_anio(?int $anio): array
{
    $hoy = date('Y-m-d');
    $actual = (int) substr($hoy, 0, 4);
    $una = function (string $sql, array $args = []): mixed { $st = db()->prepare($sql); $st->execute($args); return $st->fetchColumn(); };
    $primera = $una('SELECT MIN(f) FROM (SELECT MIN(fecha) AS f FROM puestas UNION ALL SELECT MIN(fecha) FROM ventas
                     UNION ALL SELECT MIN(fecha) FROM gastos UNION ALL SELECT MIN(fecha) FROM entradas)');
    $primerAnio = min($actual, $primera ? (int) substr((string) $primera, 0, 4) : $actual);
    $anio ??= anio_por_defecto($hoy, $una('SELECT MAX(fecha) FROM puestas WHERE fecha < ?', ["$actual-01-01"]) ?: null);
    $desde = "$anio-01-01";
    $hasta = min("$anio-12-31", $hoy);
    $primeraPuesta = $una('SELECT MIN(fecha) FROM puestas') ?: null;

    $ant = $anio - 1;
    $antHasta = $anio === $actual ? hace_un_anio($hoy) : "$ant-12-31";
    $cifrasAnt = anio_cifras("$ant-01-01", $antHasta);
    $anterior = $cifrasAnt['huevos'] ? ['anio' => $ant, 'desde' => "$ant-01-01", 'hasta' => $antHasta, 'completo' => $primeraPuesta <= "$ant-01-01",
                                        'datos_desde' => max($primeraPuesta, "$ant-01-01"), 'meses' => anio_meses($ant)] + $cifrasAnt : null;

    $altas = $bajas = 0;
    foreach (movimientos_gallinas($desde, $hasta) as $m) {
        if ($m['cantidad'] < 0) $bajas -= $m['cantidad'];
        elseif ($m['motivo'] !== 'inicial') $altas += $m['cantidad'];   // el censo inicial no son gallinas nuevas
    }
    $gallos = gallos();
    $enAnio = fn(?string $f): bool => $f !== null && $f >= $desde && $f <= $hasta;
    return [
        'anio' => $anio, 'primer_anio' => min($primerAnio, $anio), 'ultimo_anio' => $actual, 'en_curso' => $anio === $actual,
        'desde' => $desde, 'hasta' => $hasta,
        'datos_desde' => $primeraPuesta && $primeraPuesta > $desde && $primeraPuesta <= $hasta ? $primeraPuesta : null,   // empezó a apuntarse a mitad de año
        'meses' => anio_meses($anio), 'records' => records_puesta($desde, $hasta), 'peores' => anio_peores($desde, $hasta), 'anterior' => $anterior,
        'censo' => ['al_final' => gallinas_en($hasta), 'altas' => $altas, 'bajas' => $bajas, 'gallos' => gallos_en($gallos, $hasta),
                       'gallos_altas' => count(array_filter($gallos, fn($g) => $enAnio($g['llegada']))),
                       'gallos_bajas' => count(array_filter($gallos, fn($g) => $enAnio($g['baja'])))],
        'clasificacion' => clasificacion(juego_usuarios(), juego_diario(), $desde, $hasta),
        'apuestas' => anio_apuestas($desde, $hasta), 'salidas_propios' => anio_salidas_propios($desde, $hasta), 'ubicacion' => ubicacion(),
    ] + anio_cifras($desde, $hasta);
}

/**
 * Un mes frente al anterior, para el resumen del mes; null si en el anterior no hay huevos. El mes en curso se compara hasta hoy (hasta
 * ayer si hoy aún no hay huevos) con los mismos días del anterior, o con el anterior entero si es más corto. completo: había recogidas
 * desde el día 1 del anterior (si no, solo valen las medias). dinero (sin inmovilizado), solo si $admin y completo.
 * {entero, completo, datos_desde, ahora, antes: {desde, hasta, …anio_cifras, dinero?: {ingresos_cent, gastos_cent, balance_cent, inmovilizado}}}
 */
function mes_comparacion(string $mes, bool $admin): ?array
{
    $hoy = date('Y-m-d');
    $desde = "$mes-01";
    $fin = $hasta = date('Y-m-t', strtotime($desde));
    if ($fin >= $hoy) {
        $st = db()->prepare('SELECT 1 FROM puestas WHERE fecha = ? LIMIT 1');
        $st->execute([$hoy]);
        $hasta = $st->fetchColumn() ? $hoy : date('Y-m-d', strtotime("$hoy -1 day"));
        if ($hasta < $desde) return null;   // día 1 sin recogidas: nada que comparar
    }
    $entero = $hasta === $fin;
    $antDesde = date('Y-m-01', strtotime("$desde -1 month"));
    $antFin = date('Y-m-t', strtotime($antDesde));
    $antHasta = $entero ? $antFin : min($antFin, substr($antDesde, 0, 8) . substr($hasta, 8));
    $antes = ['desde' => $antDesde, 'hasta' => $antHasta] + anio_cifras($antDesde, $antHasta);
    if (!$antes['huevos']) return null;
    $ahora = ['desde' => $desde, 'hasta' => $hasta] + anio_cifras($desde, $hasta);
    $primera = (string) db()->query('SELECT MIN(fecha) FROM puestas')->fetchColumn();
    $completo = $primera <= $antDesde;
    if ($admin && $completo) {
        $antes['dinero'] = mes_dinero($antDesde, $antHasta);
        $ahora['dinero'] = mes_dinero($desde, $hasta);
    }
    return ['entero' => $entero, 'completo' => $completo, 'datos_desde' => max($primera, $antDesde), 'antes' => $antes, 'ahora' => $ahora];
}

/** Ingresos y gastos de caja de [desde, hasta], sin las compras de inmovilizado; inmovilizado: si hubo alguna. Solo para administradores. */
function mes_dinero(string $desde, string $hasta): array
{
    $st = db()->prepare('SELECT COALESCE(SUM(total_cent), 0) FROM ventas WHERE fecha BETWEEN ? AND ?');
    $st->execute([$desde, $hasta]);
    $ingresos = (int) $st->fetchColumn();
    $st = db()->prepare('SELECT COALESCE(SUM(CASE WHEN c.amortiza = 1 THEN 0 ELSE g.importe_cent END), 0), COALESCE(SUM(c.amortiza = 1), 0)
                         FROM gastos g JOIN categorias c ON c.id = g.categoria_id WHERE g.fecha BETWEEN ? AND ?');
    $st->execute([$desde, $hasta]);
    [$gastos, $inmov] = array_map('intval', $st->fetch(PDO::FETCH_NUM));
    return ['ingresos_cent' => $ingresos, 'gastos_cent' => $gastos, 'balance_cent' => $ingresos - $gastos, 'inmovilizado' => $inmov > 0];
}
