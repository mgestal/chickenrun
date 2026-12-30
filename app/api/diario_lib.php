<?php
// Diario del gallinero: las notas que se apuntan a mano (tabla diario) más las entradas automáticas, que se
// calculan al leer a partir de sus datos (así siempre cuadran si se corrigen):
//   - altas y bajas de gallinas (tabla gallinas), y llegada y baja de los gallos (tabla gallos);
//   - apertura de sacos de las categorías que se reparten (gastos.apertura): pienso, saneamiento…
//   - descartes de huevos (ventas al comprador interno de descartes);
//   - limpiezas del gallinero (tareas_hechas; las demás tareas son solo recordatorios);
//   - revisiones de stock (revisiones);
//   - cierre de cada mes terminado, el último día: huevos recogidos (en total y por persona), docenas vendidas e
//     ingresos (propios + recibidos) y gastos (según consumo y totales de caja).
declare(strict_types=1);
require_once __DIR__ . '/gallinas_lib.php';
require_once __DIR__ . '/sacos_lib.php';
require_once __DIR__ . '/stock_lib.php';
require_once __DIR__ . '/tareas_lib.php';

/**
 * Cierres de los meses terminados (antes de hoy) cuyo último día cae en [desde, hasta] y que tienen algún movimiento:
 * [{tipo: 'mes', fecha (último día), mes (AAAA-MM), huevos, personas: [{nombre, emoji, huevos}] (null = sin autor),
 *   vendidos: {propios, recibidos}, ingresos_cent: {propios, recibidos}, gastos_cent (caja), coste_cent (según consumo)}].
 */
function diario_cierres(string $desde, string $hasta): array
{
    $hoy = date('Y-m-d');
    $meses = [];
    for ($m = substr($desde, 0, 7) . '-01'; $m <= $hasta; $m = date('Y-m-01', strtotime("$m +1 month"))) {
        $fin = date('Y-m-t', strtotime($m));
        if ($fin >= $desde && $fin <= $hasta && $fin < $hoy) $meses[] = [$m, $fin];
    }
    if (!$meses) return [];
    $q = function (string $sql, array $args): array {
        $st = db()->prepare($sql);
        $st->execute($args);
        return $st->fetchAll();
    };
    $sim = null;
    $out = [];
    foreach ($meses as [$ini, $fin]) {
        $personas = $q('SELECT u.nombre, u.emoji, SUM(p.huevos) AS huevos FROM puestas p LEFT JOIN usuarios u ON u.id = p.usuario_id
                        WHERE p.fecha BETWEEN ? AND ? GROUP BY p.usuario_id ORDER BY huevos DESC, u.nombre IS NULL, u.nombre', [$ini, $fin]);
        $ventas = $q('SELECT v.id, v.huevos, v.total_cent FROM ventas v JOIN compradores c ON c.id = v.comprador_id
                      WHERE c.autoconsumo = 0 AND c.descarte = 0 AND v.gratis = 0 AND v.fecha BETWEEN ? AND ?', [$ini, $fin]);
        $gastos = (int) ($q('SELECT COALESCE(SUM(importe_cent), 0) AS t FROM gastos WHERE fecha BETWEEN ? AND ?', [$ini, $fin])[0]['t']);
        if (!$personas && !$ventas && !$gastos) continue;
        $sim ??= stock_simular(end($meses)[1]);   // de qué origen salió cada venta (una simulación para todos los meses)
        $vend = ['propios' => 0, 'recibidos' => 0];
        $ingF = ['propios' => 0.0, 'recibidos' => 0.0];
        foreach ($ventas as $v) {
            $n = (int) $v['huevos'];
            $t = $sim['salidas'][(int) $v['id']] ?? ['propios' => $n, 'recibidos' => 0];
            foreach ($t as $o => $h) {
                $vend[$o] += $h;
                if ($n) $ingF[$o] += (int) $v['total_cent'] * $h / $n;
            }
        }
        $ingP = (int) round($ingF['propios']);
        $ingT = (int) array_sum(array_column($ventas, 'total_cent'));
        $out[] = ['tipo' => 'mes', 'orden' => 3, 'clave' => 0, 'fecha' => $fin, 'mes' => substr($ini, 0, 7),
                  'huevos' => (int) array_sum(array_column($personas, 'huevos')),
                  'personas' => array_map(fn($x) => ['nombre' => $x['nombre'], 'emoji' => $x['emoji'], 'huevos' => (int) $x['huevos']], $personas),
                  'vendidos' => $vend, 'ingresos_cent' => ['propios' => $ingP, 'recibidos' => $ingT - $ingP],
                  'gastos_cent' => $gastos, 'coste_cent' => costes_periodo($ini, $fin)['coste']];
    }
    return $out;
}

/** Entradas del diario en [desde, hasta], en orden cronológico. Cada una lleva `tipo`: nota | gallinas | gallo (con baja: bool) | saco | descarte | limpieza | revision | mes. */
function diario_entradas(string $desde, string $hasta): array
{
    $out = [];
    $st = db()->prepare('SELECT d.id, d.fecha, d.texto, d.creado, u.nombre AS autor, u.emoji AS autor_emoji
                         FROM diario d LEFT JOIN usuarios u ON u.id = d.usuario_id WHERE d.fecha BETWEEN ? AND ?');
    $st->execute([$desde, $hasta]);
    foreach ($st->fetchAll() as $n) {
        $out[] = ['tipo' => 'nota', 'orden' => 2, 'clave' => (int) $n['id']] + $n;
    }
    foreach (movimientos_gallinas($desde, $hasta) as $m) {
        $out[] = ['tipo' => 'gallinas', 'orden' => 0, 'clave' => (int) $m['id'], 'fecha' => $m['fecha'], 'mov' => $m];
    }
    foreach (gallos() as $g) {
        foreach (['llegada', 'baja'] as $que) {
            if ($g[$que] !== null && $g[$que] >= $desde && $g[$que] <= $hasta) {
                $out[] = ['tipo' => 'gallo', 'orden' => 0, 'clave' => $g['id'], 'fecha' => $g[$que], 'baja' => $que === 'baja', 'gallo' => $g];
            }
        }
    }
    $st = db()->prepare('SELECT g.*, c.nombre AS categoria, c.sacos FROM gastos g JOIN categorias c ON c.id = g.categoria_id
                         WHERE c.sacos = 1 AND g.apertura BETWEEN ? AND ?');
    $st->execute([$desde, $hasta]);
    foreach ($st->fetchAll() as $g) {
        $out[] = ['tipo' => 'saco', 'orden' => 1, 'clave' => (int) $g['id'], 'fecha' => $g['apertura'],
                  'saneamiento' => (bool) preg_match('/sanea/i', $g['categoria']), 'gasto' => $g];
    }
    $st = db()->prepare('SELECT v.*, c.nombre AS comprador, c.autoconsumo, c.descarte, u.nombre AS autor, u.emoji AS autor_emoji
                         FROM ventas v JOIN compradores c ON c.id = v.comprador_id LEFT JOIN usuarios u ON u.id = v.usuario_id
                         WHERE c.descarte = 1 AND v.fecha BETWEEN ? AND ?');
    $st->execute([$desde, $hasta]);
    foreach ($st->fetchAll() as $v) {
        $out[] = ['tipo' => 'descarte', 'orden' => 1, 'clave' => (int) $v['id'], 'fecha' => $v['fecha'],
                  'motivo_txt' => MOTIVOS_DESCARTE[$v['motivo']] ?? $v['motivo'], 'venta' => $v];
    }
    foreach (limpiezas($desde, $hasta) as $l) {
        $out[] = ['tipo' => 'limpieza', 'orden' => 1, 'clave' => (int) $l['id'], 'fecha' => $l['fecha'], 'limpieza' => $l];
    }
    foreach (revisiones($desde, $hasta) as $r) {
        $out[] = ['tipo' => 'revision', 'orden' => 1, 'clave' => (int) $r['id'], 'fecha' => $r['fecha'], 'revision' => $r];
    }
    array_push($out, ...diario_cierres($desde, $hasta));
    usort($out, fn($a, $b) => strcmp($a['fecha'], $b['fecha']) ?: ($a['orden'] <=> $b['orden']) ?: ($a['clave'] <=> $b['clave']));
    return $out;
}

/** Entradas del diario en [desde, hasta], por día: {fecha: [entrada, …]}. Para el calendario. */
function diario_dias(string $desde, string $hasta): array
{
    $dias = [];
    foreach (diario_entradas($desde, $hasta) as $e) {
        $dias[$e['fecha']][] = $e;
    }
    return $dias;
}

/**
 * Hitos de [desde, hasta] para las gráficas de puesta, por fecha: [{fecha, tipo: pienso | limpieza | gallinas, texto}].
 * Los ven todos los usuarios, no solo los administradores: sin importes ni descripciones.
 */
function hitos_puesta(string $desde, string $hasta): array
{
    $out = [];
    $st = db()->prepare('SELECT DISTINCT g.apertura FROM gastos g JOIN categorias c ON c.id = g.categoria_id
                         WHERE c.sacos = 1 AND c.nombre = ? COLLATE NOCASE AND g.apertura BETWEEN ? AND ?');
    $st->execute([CATEGORIA_PIENSO, $desde, $hasta]);
    foreach ($st->fetchAll(PDO::FETCH_COLUMN) as $f) $out[] = ['fecha' => $f, 'tipo' => 'pienso', 'texto' => 'Saco de pienso abierto'];
    foreach (limpiezas($desde, $hasta) as $l) $out[] = ['fecha' => $l['fecha'], 'tipo' => 'limpieza', 'texto' => 'Limpieza del gallinero'];
    foreach (movimientos_gallinas($desde, $hasta) as $m) {
        $n = abs($m['cantidad']);
        $out[] = ['fecha' => $m['fecha'], 'tipo' => 'gallinas',
                  'texto' => ($m['cantidad'] > 0 ? '+' : '−') . $n . ($n === 1 ? ' gallina' : ' gallinas') . ' (' . $m['motivo_txt'] . ')'];
    }
    foreach (gallos() as $g) {
        foreach (['llegada' => '+1 gallo', 'baja' => '−1 gallo'] as $que => $txt) {
            if ($g[$que] !== null && $g[$que] >= $desde && $g[$que] <= $hasta) $out[] = ['fecha' => $g[$que], 'tipo' => 'gallinas', 'texto' => $txt];
        }
    }
    usort($out, fn($a, $b) => strcmp($a['fecha'], $b['fecha']));
    return $out;
}
