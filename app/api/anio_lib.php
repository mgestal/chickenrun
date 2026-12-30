<?php
// Resumen de un año (Informes → Resúmenes). Lo ve toda la familia: aquí no va dinero. La interfaz pide el balance y los
// compradores aparte, que son solo para administradores.
declare(strict_types=1);
require_once __DIR__ . '/gallinas_lib.php';
require_once __DIR__ . '/juego_lib.php';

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

/** Huevos de cada mes del año: [enero … diciembre]. */
function anio_meses(int $anio): array
{
    $st = db()->prepare('SELECT CAST(substr(fecha, 6, 2) AS INTEGER), SUM(huevos) FROM puestas WHERE fecha BETWEEN ? AND ? GROUP BY 1');
    $st->execute(["$anio-01-01", "$anio-12-31"]);
    $m = array_map('intval', $st->fetchAll(PDO::FETCH_KEY_PAIR));
    return array_map(fn($i) => $m[$i] ?? 0, range(1, 12));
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
 * null sin recogidas en ese tramo. notas: las del diario, solo para administradores (null si no lo es).
 */
function resumen_anio(?int $anio, bool $admin): array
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
    $notas = null;
    if ($admin) {
        $st = db()->prepare('SELECT fecha, texto FROM diario WHERE fecha BETWEEN ? AND ? ORDER BY fecha, id');
        $st->execute([$desde, "$anio-12-31"]);
        $notas = $st->fetchAll();
    }
    return [
        'anio' => $anio, 'primer_anio' => min($primerAnio, $anio), 'ultimo_anio' => $actual, 'en_curso' => $anio === $actual,
        'desde' => $desde, 'hasta' => $hasta,
        'datos_desde' => $primeraPuesta && $primeraPuesta > $desde && $primeraPuesta <= $hasta ? $primeraPuesta : null,   // empezó a apuntarse a mitad de año
        'meses' => anio_meses($anio), 'records' => records_puesta($desde, $hasta), 'anterior' => $anterior,
        'censo' => ['al_final' => gallinas_en($hasta), 'altas' => $altas, 'bajas' => $bajas, 'gallos' => gallos_en($gallos, $hasta),
                       'gallos_altas' => count(array_filter($gallos, fn($g) => $enAnio($g['llegada']))),
                       'gallos_bajas' => count(array_filter($gallos, fn($g) => $enAnio($g['baja'])))],
        'clasificacion' => clasificacion(juego_usuarios(), juego_diario(), $desde, $hasta),
        'apuestas' => anio_apuestas($desde, $hasta), 'notas' => $notas, 'ubicacion' => ubicacion(),
    ] + anio_cifras($desde, $hasta);
}
