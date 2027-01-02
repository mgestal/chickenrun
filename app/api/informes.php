<?php
// ?tipo=resumen | stock | calendario | gastos | compradores | balance   (con &desde&hasta salvo resumen)
//      | salud (semáforo del mes en curso y de los últimos 30 días, solo administradores)
//      | records (récords de puesta de siempre)
//      | clima (&desde&hasta: huevos y gallinas por día del periodo y de los últimos 12 meses)
//      | anio (&anio: resumen del año, para todos; el dinero no va aquí)
//      | acumulado (&anio, o &anio=ultimos: los últimos 365 días) | exportar (&desde&hasta: CSV con todos los movimientos)
declare(strict_types=1);
require __DIR__ . '/comun.php';
require __DIR__ . '/sacos_lib.php';
require __DIR__ . '/stock_lib.php';
require __DIR__ . '/diario_lib.php';
require __DIR__ . '/super_lib.php';
require_once __DIR__ . '/revision_lib.php';
require_once __DIR__ . '/anio_lib.php';
require_once __DIR__ . '/prevision_lib.php';   // prevision_semana(); incluye gallinas_lib.php
$yo = requerir_sesion();
// resumen, stock, calendario, clima, records y anio (huevos) son para todos; el resto (dinero) solo para administradores.
if (!in_array($_GET['tipo'] ?? '', ['resumen', 'stock', 'calendario', 'clima', 'records', 'anio'], true) && !$yo['admin']) {
    error_json('Solo para administradores', 403);
}

if (metodo() !== 'GET') {
    metodo_no_permitido();
}

function escalar(string $sql, array $args = []): int
{
    $st = db()->prepare($sql);
    $st->execute($args);
    return (int) $st->fetchColumn();
}

function rango(): array
{
    $desde = fecha_opcional('desde') ?? date('Y-m-01');
    $hasta = fecha_opcional('hasta') ?? date('Y-m-t');
    if ($desde > $hasta) error_json("'desde' es posterior a 'hasta'");
    return [$desde, $hasta];
}

// stock_total(), stock_lotes() y stock_desde(): stock_lib.php (cada salida se lleva los huevos más antiguos o más recientes de su origen).

$sumaPuestas  = 'SELECT COALESCE(SUM(huevos), 0) FROM puestas WHERE fecha BETWEEN ? AND ?';
$sumaEntradas = 'SELECT COALESCE(SUM(huevos), 0) FROM entradas WHERE fecha BETWEEN ? AND ?';
const SQL_SALIDAS = 'SELECT COALESCE(SUM(v.huevos), 0) FROM ventas v JOIN compradores c ON c.id = v.comprador_id WHERE v.fecha BETWEEN ? AND ?';

switch ($_GET['tipo'] ?? '') {
    case 'resumen':
        $hoy = date('Y-m-d');
        $lunes = date('Y-m-d', strtotime('monday this week'));
        $domingo = date('Y-m-d', strtotime('sunday this week'));
        // Ventas del mes (solo administradores): ingresos repartidos por origen como en el balance.
        $ventasMes = null;
        if ($yo['admin']) {
            $sim = stock_simular();
            $st = db()->prepare('SELECT v.id, v.huevos, v.total_cent FROM ventas v JOIN compradores c ON c.id = v.comprador_id
                                 WHERE v.fecha BETWEEN ? AND ? AND v.gratis = 0 AND c.autoconsumo = 0 AND c.descarte = 0');
            $st->execute([date('Y-m-01'), $hoy]);
            $total = 0; $huevos = 0; $propiosF = 0.0;
            foreach ($st->fetchAll() as $v) {
                $n = (int) $v['huevos'];
                $t = $sim['salidas'][(int) $v['id']] ?? ['propios' => $n, 'recibidos' => 0];
                $total += (int) $v['total_cent'];
                $huevos += $n;
                if ($n > 0) $propiosF += (int) $v['total_cent'] * $t['propios'] / $n;
            }
            $propios = (int) round($propiosF);
            $ventasMes = ['total_cent' => $total, 'propios_cent' => $propios, 'recibidos_cent' => $total - $propios, 'huevos' => $huevos];
        }
        responder([
            'hoy'           => escalar($sumaPuestas, [$hoy, $hoy]),
            'semana'        => escalar($sumaPuestas, [$lunes, $domingo]),
            'mes'           => escalar($sumaPuestas, [date('Y-m-01'), date('Y-m-t')]),
            'stock'         => stock_total(),
            'stock_desde'   => stock_desde(),
            'avisos_stock'  => stock_avisos(),     // huevos que envejecen
            'fecha'         => $hoy,
            'ventas_mes'    => $ventasMes,     // null si no es administrador
            'reservados'    => reservados(),   // huevos de los encargos pendientes (solo totales)
            'prevision_semana' => prevision_semana(),
            'tareas'        => tareas_estado((bool) $yo['admin']),
            'pienso'        => $yo['admin'] ? prevision_pienso() : null,
            'ubicacion'     => ubicacion(),    // para el aviso de calor de Inicio (previsión de Open-Meteo)
        ]);

    case 'stock':   // para la vista gráfica del stock (hueveras)
        if (isset($_GET['fecha'])) {
            // Stock al final de un día (ventana del día en el calendario): total y por origen.
            $fecha = validar_fecha($_GET['fecha']);
            if ($fecha > date('Y-m-d')) error_json('No se puede consultar el stock de un día futuro');
            $por = ['propios' => 0, 'recibidos' => 0];
            foreach (stock_lotes($fecha) as $l) $por[$l['origen']] += $l['huevos'];
            responder(['fecha' => $fecha, 'stock' => stock_total($fecha), 'por_origen' => $por]);
        }
        $lotes = stock_lotes();   // [{fecha, huevos, origen}]
        $por = ['propios' => 0, 'recibidos' => 0];
        foreach ($lotes as $l) $por[$l['origen']] += $l['huevos'];
        responder(['stock' => stock_total(), 'lotes' => $lotes, 'por_origen' => $por, 'viejos' => stock_viejos($lotes), 'reservados' => reservados(), 'fecha' => date('Y-m-d'),
                   'revision' => $yo['admin'] ? ultima_revision() : null]);

    case 'calendario':
        [$desde, $hasta] = rango();
        $st = db()->prepare('SELECT fecha, SUM(huevos) FROM puestas WHERE fecha BETWEEN ? AND ? GROUP BY fecha ORDER BY fecha');
        $st->execute([$desde, $hasta]);
        $dias = array_map('intval', $st->fetchAll(PDO::FETCH_KEY_PAIR));
        // Huevos que salen cada día (ventas, incluidas las gratis).
        $st = db()->prepare('SELECT fecha, SUM(huevos) FROM ventas WHERE fecha BETWEEN ? AND ? GROUP BY fecha ORDER BY fecha');
        $st->execute([$desde, $hasta]);
        $ventas = array_map('intval', $st->fetchAll(PDO::FETCH_KEY_PAIR));
        $st = db()->prepare('SELECT fecha, SUM(huevos) FROM entradas WHERE fecha BETWEEN ? AND ? GROUP BY fecha ORDER BY fecha');
        $st->execute([$desde, $hasta]);
        $entradas = array_map('intval', $st->fetchAll(PDO::FETCH_KEY_PAIR));
        responder([
            'desde' => $desde, 'hasta' => $hasta,
            'dias' => (object) $dias, 'total' => array_sum($dias),
            'ventas' => (object) $ventas, 'total_ventas' => array_sum($ventas),
            'entradas' => (object) $entradas, 'total_entradas' => array_sum($entradas),
            'ubicacion' => ubicacion(),
            // Primera y última puesta registradas: el calendario solo deja moverse entre ellas.
            'primera_puesta' => db()->query('SELECT MIN(fecha) FROM puestas')->fetchColumn() ?: null,
            'ultima_puesta' => db()->query('SELECT MAX(fecha) FROM puestas')->fetchColumn() ?: null,
            'diario' => $yo['admin'] ? (object) diario_dias($desde, $hasta) : new stdClass(),   // {fecha: entradas} (📓 y sus textos)
        ]);

    case 'rotacion':
        // Rotación del stock: días que pasa un huevo en casa (desde la puesta o la recepción) hasta que sale, por origen.
        //   periodo {propios, recibidos, todos: {huevos, edad_media}, tipos: {vendidos|regalados|autoconsumo|descartados: {huevos, edad_media}}};
        //   meses [[AAAA-MM, edad propios|null, edad recibidos|null, huevos propios, huevos recibidos]]: los 12 meses hasta 'hasta';
        //   stock_fin {propios, recibidos: {huevos, edad_media}}: lo que queda al final del periodo y su edad.
        //   dias [[fecha, propios, recibidos]]: huevos en casa al acabar cada día del periodo, o de los 30 días hasta 'hasta' si es más corto;
        //   primer_dia: el del primer movimiento de siempre.
        //   Cuentan todas las salidas (también el autoconsumo y los descartes). Edades de stock_simular.
        [$desde, $hasta] = rango();
        $hastaEf = min($hasta, date('Y-m-d'));
        $iniMeses = date('Y-m-01', strtotime(substr($hastaEf, 0, 7) . '-01 -11 months'));
        $sim = stock_simular($hastaEf);
        $st = db()->prepare('SELECT v.id, v.fecha, v.gratis, c.autoconsumo, c.descarte FROM ventas v JOIN compradores c ON c.id = v.comprador_id
                             WHERE v.fecha BETWEEN ? AND ?');
        $st->execute([min($desde, $iniMeses), $hastaEf]);
        $acum = fn() => ['n' => 0, 'suma' => 0];
        $per = ['propios' => $acum(), 'recibidos' => $acum()];
        $tipos = ['vendidos' => $acum(), 'regalados' => $acum(), 'autoconsumo' => $acum(), 'descartados' => $acum()];
        $meses = [];
        for ($m = $iniMeses; $m <= $hastaEf; $m = date('Y-m-01', strtotime("$m +1 month"))) {
            $meses[substr($m, 0, 7)] = ['propios' => $acum(), 'recibidos' => $acum()];
        }
        foreach ($st->fetchAll() as $v) {
            $tipo = $v['descarte'] ? 'descartados' : ($v['autoconsumo'] ? 'autoconsumo' : ($v['gratis'] ? 'regalados' : 'vendidos'));
            $enPer = $v['fecha'] >= $desde;
            $mes = substr($v['fecha'], 0, 7);
            foreach ($sim['edades_origen'][(int) $v['id']] ?? [] as $o => $edades) {
                foreach ($edades as $e => $q) {
                    if ($enPer) {
                        $per[$o]['n'] += $q; $per[$o]['suma'] += $e * $q;
                        $tipos[$tipo]['n'] += $q; $tipos[$tipo]['suma'] += $e * $q;
                    }
                    if (isset($meses[$mes])) { $meses[$mes][$o]['n'] += $q; $meses[$mes][$o]['suma'] += $e * $q; }
                }
            }
        }
        $media = fn(array $a): array => ['huevos' => $a['n'], 'edad_media' => $a['n'] ? round($a['suma'] / $a['n'], 1) : null];
        $todos = ['n' => $per['propios']['n'] + $per['recibidos']['n'], 'suma' => $per['propios']['suma'] + $per['recibidos']['suma']];
        // Lo que queda en stock al final del periodo y su edad media ese día.
        $fin = ['propios' => $acum(), 'recibidos' => $acum()];
        $ref = strtotime("$hastaEf 12:00");
        foreach ($sim['pool'] as $o => $monton) {
            foreach ($monton as [$f, $q]) {
                $fin[$o]['n'] += $q;
                $fin[$o]['suma'] += (int) round(($ref - strtotime("$f 12:00")) / 86400) * $q;
            }
        }
        responder([
            'desde' => $desde, 'hasta' => $hastaEf,
            'periodo' => ['propios' => $media($per['propios']), 'recibidos' => $media($per['recibidos']), 'todos' => $media($todos),
                          'tipos' => array_map($media, $tipos)],
            'meses' => array_map(fn($k, $x) => [$k, $media($x['propios'])['edad_media'], $media($x['recibidos'])['edad_media'],
                                                $x['propios']['n'], $x['recibidos']['n']], array_keys($meses), $meses),
            'stock_fin' => ['propios' => $media($fin['propios']), 'recibidos' => $media($fin['recibidos'])],
            'dias' => stock_por_dia($sim, min($desde, date('Y-m-d', strtotime("$hastaEf 12:00 -29 days"))), $hastaEf),
            'primer_dia' => array_key_first($sim['por_dia']),
        ]);

    case 'records':                                 // Puestas → Mejor día: récords de siempre
        responder(['records' => records_puesta()]);

    case 'anio':                                    // Informes → Resúmenes: el año
        responder(resumen_anio(isset($_GET['anio']) ? validar_entero($_GET['anio'], 'anio', 2000, (int) date('Y')) : null));

    case 'clima':
        // Puestas → 🌤️ Puestas, temperatura y luz: por día, huevos puestos y gallinas (censo al final del día),
        // del periodo y de los últimos 12 meses hasta la última recogida apuntada (o desde la primera puesta).
        // Solo días entre la primera y la última puesta: después de la última, aún no se ha recogido.
        [$desde, $hasta] = rango();
        $primera = db()->query('SELECT MIN(fecha) FROM puestas')->fetchColumn() ?: null;
        $ultima = db()->query('SELECT MAX(fecha) FROM puestas')->fetchColumn() ?: null;
        $out = ['ubicacion' => ubicacion(), 'primera_puesta' => $primera, 'ultima_puesta' => $ultima,
                'periodo' => null, 'anual' => null, 'dias' => new stdClass()];
        if ($primera) {
            $tope = min($ultima, date('Y-m-d'));
            $pDesde = max($desde, $primera);
            $pHasta = min($hasta, $tope);
            if ($pDesde <= $pHasta) $out['periodo'] = ['desde' => $pDesde, 'hasta' => $pHasta];
            $aDesde = max($primera, date('Y-m-d', strtotime($tope . ' -364 days')));
            $out['anual'] = ['desde' => $aDesde, 'hasta' => $tope];
            $ini = $out['periodo'] ? min($pDesde, $aDesde) : $aDesde;
            $fin = $out['periodo'] ? max($pHasta, $tope) : $tope;
            $out['dias'] = (object) puesta_y_censo($ini, $fin);
        }
        responder($out);

    case 'gastos':
        [$desde, $hasta] = rango();
        $st = db()->prepare('SELECT c.id AS categoria_id, c.nombre AS categoria,
                                    COUNT(g.id) AS n, COALESCE(SUM(g.importe_cent), 0) AS total_cent
                             FROM categorias c JOIN gastos g ON g.categoria_id = c.id
                             WHERE g.fecha BETWEEN ? AND ?
                             GROUP BY c.id ORDER BY total_cent DESC, c.nombre');
        $st->execute([$desde, $hasta]);
        $filas = $st->fetchAll();
        // diario: gasto medio al día según consumo, por categoría. gallinas_media: de los días con gallinas; null sin ninguna.
        $hoy = date('Y-m-d');
        $gallinas = $desde > $hoy ? [] : array_filter(array_column(puesta_y_censo($desde, min($hasta, $hoy)), 1));
        responder([
            'desde' => $desde, 'hasta' => $hasta, 'categorias' => $filas,
            'total_cent' => array_sum(array_column($filas, 'total_cent')),
            'diario' => gasto_diario($desde, $hasta),
            'gallinas_media' => $gallinas ? array_sum($gallinas) / count($gallinas) : null,
        ]);

    case 'compradores':
        // Compradores (ventas y regalos) y, aparte, el autoconsumo: por persona que lo apuntó y cada salida
        //   (autoconsumo.salidas: [{id, fecha, huevos, nota, edad_media, edad_min, edad_max}], la más reciente primero).
        //   frecuencia_dias: media de días entre entregas (días distintos con venta o regalo) en el periodo; null con menos de dos.
        //   precio_medio_cent: precio por docena de lo vendido (sin los regalos); null si no hubo ventas.
        [$desde, $hasta] = rango();
        $st = db()->prepare('SELECT v.id, v.fecha, v.huevos, v.gratis, v.total_cent, v.nota, c.id AS comprador_id, c.nombre AS comprador,
                                    c.autoconsumo, v.usuario_id, u.nombre AS autor, u.emoji AS autor_emoji
                             FROM ventas v JOIN compradores c ON c.id = v.comprador_id LEFT JOIN usuarios u ON u.id = v.usuario_id
                             WHERE v.fecha BETWEEN ? AND ? AND c.descarte = 0 ORDER BY v.fecha');
        $st->execute([$desde, $hasta]);
        $comp = []; $auto = []; $salidasAuto = [];
        $sim = stock_simular($hasta);
        $edades = $sim['edades'];   // frescura del autoconsumo: edad de sus huevos al salir
        $edadesTodas = [];
        foreach ($st->fetchAll() as $v) {
            $n = (int) $v['huevos'];
            if ($v['autoconsumo']) {
                $k = $v['usuario_id'] ?? 0;
                $a = &$auto[$k];
                $a ??= ['usuario_id' => $v['usuario_id'] === null ? null : (int) $v['usuario_id'],
                        'autor' => $v['autor'], 'autor_emoji' => $v['autor_emoji'], 'veces' => 0, 'huevos' => 0, 'fechas' => [], 'edades' => []];
                $a['veces']++; $a['huevos'] += $n; $a['fechas'][$v['fecha']] = true;
                foreach ($edades[(int) $v['id']] ?? [] as $e => $q) {
                    $a['edades'][$e] = ($a['edades'][$e] ?? 0) + $q;
                    $edadesTodas[$e] = ($edadesTodas[$e] ?? 0) + $q;
                }
                unset($a);
                $ed = $edades[(int) $v['id']] ?? [];
                $salidasAuto[] = ['id' => (int) $v['id'], 'fecha' => $v['fecha'], 'huevos' => $n, 'nota' => (string) $v['nota'],
                                  'edad_media' => edad_media($ed), 'edad_min' => $ed ? min(array_keys($ed)) : null,
                                  'edad_max' => $ed ? max(array_keys($ed)) : null];
                continue;
            }
            $c = &$comp[$v['comprador_id']];
            $c ??= ['comprador_id' => (int) $v['comprador_id'], 'comprador' => $v['comprador'], 'huevos' => 0, 'huevos_gratis' => 0,
                    'huevos_vendidos' => 0, 'huevos_propios' => 0, 'ingresos_cent' => 0, 'fechas' => []];
            $c['huevos'] += $n;
            $c['huevos_propios'] += $sim['salidas'][(int) $v['id']]['propios'] ?? $n;   // para el neto: solo cuestan los propios
            if ($v['gratis']) $c['huevos_gratis'] += $n; else $c['huevos_vendidos'] += $n;
            $c['ingresos_cent'] += (int) $v['total_cent'];
            $c['fechas'][$v['fecha']] = true;
            unset($c);
        }
        $frecuencia = function (array $fechas): ?float {
            if (count($fechas) < 2) return null;
            $f = array_keys($fechas);
            return round((strtotime(end($f)) - strtotime($f[0])) / 86400 / (count($f) - 1), 1);
        };
        $precio = fn(int $cent, int $huevos): ?int => $huevos ? (int) round($cent * 12 / $huevos) : null;
        $ultima = db()->prepare('SELECT MAX(fecha) FROM ventas WHERE comprador_id = ?');
        foreach ($comp as &$c) {
            $ultima->execute([$c['comprador_id']]);
            $c['ultima'] = $ultima->fetchColumn() ?: null;
            $c['frecuencia_dias'] = $frecuencia($c['fechas']);
            $c['entregas'] = count($c['fechas']);
            $c['precio_medio_cent'] = $precio($c['ingresos_cent'], $c['huevos_vendidos']);
            unset($c['fechas']);
        }
        unset($c);
        $comp = array_values($comp);
        usort($comp, fn($a, $b) => [$b['ingresos_cent'], $a['comprador']] <=> [$a['ingresos_cent'], $b['comprador']]);
        $tot = [];
        foreach (['huevos', 'huevos_gratis', 'huevos_vendidos', 'huevos_propios', 'ingresos_cent'] as $k) $tot[$k] = array_sum(array_column($comp, $k));
        $tot['precio_medio_cent'] = $precio($tot['ingresos_cent'], $tot['huevos_vendidos']);

        $todas = [];
        foreach ($auto as &$a) {
            $todas += $a['fechas'];
            $a['ultima'] = array_key_last($a['fechas']);
            $a['frecuencia_dias'] = $frecuencia($a['fechas']);
            $a['edad_media'] = edad_media($a['edades']);
            $a['edad_max'] = $a['edades'] ? max(array_keys($a['edades'])) : null;
            unset($a['fechas'], $a['edades']);
        }
        unset($a);
        $auto = array_values($auto);
        usort($auto, fn($a, $b) => [$b['huevos'], (string) $a['autor']] <=> [$a['huevos'], (string) $b['autor']]);
        ksort($todas);
        responder(['desde' => $desde, 'hasta' => $hasta, 'compradores' => $comp, 'totales' => $tot,
                   'autoconsumo' => ['personas' => $auto, 'salidas' => array_reverse($salidasAuto), 'veces' => array_sum(array_column($auto, 'veces')),
                                     'huevos' => array_sum(array_column($auto, 'huevos')),
                                     'ultima' => array_key_last($todas), 'frecuencia_dias' => $frecuencia($todas),
                                     'edad_media' => edad_media($edadesTodas),
                                     'edad_max' => $edadesTodas ? max(array_keys($edadesTodas)) : null]]);

    case 'salud':                                   // Informes → Dinero: el semáforo; no depende del periodo
        responder(salud_financiera());

    case 'resultados':                              // Informes → Dinero: ingresos y beneficio por meses y semanas
        responder(resultados_periodos());

    case 'balance':
        [$desde, $hasta] = rango();
        $ingresos = escalar('SELECT COALESCE(SUM(total_cent), 0) FROM ventas WHERE fecha BETWEEN ? AND ?', [$desde, $hasta]);
        $gastos   = escalar('SELECT COALESCE(SUM(importe_cent), 0) FROM gastos WHERE fecha BETWEEN ? AND ?', [$desde, $hasta]);
        $puestos  = escalar($sumaPuestas, [$desde, $hasta]);
        $recibidos = escalar($sumaEntradas, [$desde, $hasta]);
        // Origen real de cada salida del periodo (propios o recibidos), según la simulación del stock: cada salida
        // dice de qué origen sale y, si se completó con el otro, se sabe cuántos huevos salieron de cada uno.
        $sim = stock_simular($hasta);
        $st = db()->prepare('SELECT v.id, v.fecha, v.huevos, v.total_cent, v.gratis, v.precio_docena_cent, c.id AS comprador_id,
                                    c.nombre AS comprador, c.autoconsumo, c.descarte
                             FROM ventas v JOIN compradores c ON c.id = v.comprador_id WHERE v.fecha BETWEEN ? AND ?');
        $st->execute([$desde, $hasta]);
        $salidasPeriodo = $st->fetchAll();
        $vacio = ['propios' => 0, 'recibidos' => 0];
        $salidasOrigen = ['vendidos' => $vacio, 'regalados' => $vacio, 'autoconsumo' => $vacio, 'descartados' => $vacio];
        $ingresosPropiosF = 0.0;
        // Precio medio de venta del periodo (por docena) y lo regalado valorado a precio de venta: cada regalo al
        // precio de su comprador (se guarda aunque sea gratis) o, si no tiene, al precio medio.
        $precioMedio = precio_medio_venta($desde, $hasta, $sim)['todos']['docena_cent'];
        $regaladoValor = 0;
        // Frescura de lo entregado (ventas, regalos y autoconsumo; no los descartes): huevos por grado y edad al salir.
        $fresGrados = array_fill(0, count(FRESCURA_LIMITES) + 1, 0);
        $fresHuevos = 0; $fresEdades = 0; $fresComp = [];
        foreach ($salidasPeriodo as $v) {
            if ($v['descarte'] || $v['autoconsumo']) continue;   // el autoconsumo tiene su frescura en tipo=compradores
            if ($v['gratis']) {
                $p = (int) $v['precio_docena_cent'] ?: ($precioMedio ?? 0);
                $regaladoValor += (int) round((int) $v['huevos'] * $p / 12);
            }
            $edadesSalida = $sim['edades'][(int) $v['id']] ?? [];
            if (!$edadesSalida) continue;
            $fc = &$fresComp[$v['comprador_id']];
            $fc ??= ['comprador' => $v['comprador'], 'autoconsumo' => (bool) $v['autoconsumo'], 'huevos' => 0, 'edades' => 0,
                     'edad_max' => 0, 'viejos' => 0, 'salidas' => 0, 'suma_min' => 0, 'suma_max' => 0, 'propios' => 0];
            foreach ($edadesSalida as $e => $q) {
                $fresGrados[grado_frescura($e)] += $q;
                $fresHuevos += $q; $fresEdades += $e * $q;
                $fc['huevos'] += $q; $fc['edades'] += $e * $q; $fc['edad_max'] = max($fc['edad_max'], $e);
                if ($e >= FRESCURA_PRONTO) $fc['viejos'] += $q;
            }
            // Rango: edad del huevo más reciente y del más antiguo de cada salida, de media según los huevos de cada una (como la edad
            // media, que así queda siempre dentro).
            $n = array_sum($edadesSalida);
            $fc['salidas']++;
            $fc['propios'] += (int) ($sim['salidas'][(int) $v['id']]['propios'] ?? $v['huevos']);   // de qué origen salió de verdad
            $fc['suma_min'] += $n * min(array_keys($edadesSalida));
            $fc['suma_max'] += $n * max(array_keys($edadesSalida));
            unset($fc);
        }
        $fresComp = array_values(array_map(fn($c) => ['comprador' => $c['comprador'], 'autoconsumo' => $c['autoconsumo'],
            'huevos' => $c['huevos'], 'edad_media' => round($c['edades'] / $c['huevos'], 1), 'edad_max' => $c['edad_max'],
            'viejos' => $c['viejos'], 'salidas' => $c['salidas'], 'propios' => $c['propios'],
            'rango' => [round($c['suma_min'] / $c['huevos'], 1), round($c['suma_max'] / $c['huevos'], 1)]], $fresComp));
        usort($fresComp, fn($a, $b) => [$b['edad_media'], $a['comprador']] <=> [$a['edad_media'], $b['comprador']]);
        foreach ($salidasPeriodo as $v) {
            $n = (int) $v['huevos'];
            $t = $sim['salidas'][(int) $v['id']] ?? ['propios' => $n, 'recibidos' => 0];
            $tipo = $v['descarte'] ? 'descartados' : ($v['autoconsumo'] ? 'autoconsumo' : ($v['gratis'] ? 'regalados' : 'vendidos'));
            foreach ($t as $o => $q) $salidasOrigen[$tipo][$o] += $q;
            // Ingresos de huevos propios: el importe de cada venta repartido según los huevos de cada origen.
            if ($n > 0) $ingresosPropiosF += (int) $v['total_cent'] * $t['propios'] / $n;
        }
        $ingresosPropios = (int) round($ingresosPropiosF);
        // Stock al final del periodo (o hoy, si el periodo llega más allá): cuenta como consumo propio.
        $finStock = min($hasta, date('Y-m-d'));
        $poolFin = ($finStock === $hasta ? $sim : stock_simular($finStock))['pool'];
        $stockFinOrigen = array_map(fn($m) => array_sum(array_column($m, 1)), $poolFin);
        // Stock al inicio: al final del día anterior al periodo (como mucho, hoy).
        $iniStock = min(date('Y-m-d', strtotime($desde . ' -1 day')), date('Y-m-d'));
        $stockIniOrigen = array_map(fn($m) => array_sum(array_column($m, 1)), stock_simular($iniStock)['pool']);
        // Coste por docena puesta (producción propia; los huevos recibidos no cuentan).
        //  - solo gastos:           gastos / docenas puestas
        //  - descontando ingresos:  (gastos − ingresos propios) / docenas puestas; los ingresos propios son
        //    los de los huevos propios vendidos (no los de los recibidos).
        // null si no hay puestas.
        // Coste del periodo para el coste por docena: los gastos por fecha de compra, salvo los de categorías
        // que se reparten (Pienso, Saneamiento), que cuentan según se consumen, y los de inmovilizado, que se
        // amortizan (sacos_lib.php). El balance de caja no cambia.
        $cp = costes_periodo($desde, $hasta);
        $repartoCompras = $cp['reparto_compras'];
        $repartoConsumido = $cp['reparto_consumido'];
        $coste = $cp['coste'];
        $porDocena = fn(int $cent): ?int => $puestos > 0 ? (int) round($cent * 12 / $puestos) : null;
        responder([
            'desde' => $desde, 'hasta' => $hasta,
            'puestos'       => $puestos,
            'recibidos'     => $recibidos,
            // Salidas: vendidos (cobrados), regalados (gratis a otros) y autoconsumo (los comemos nosotros).
            'vendidos'      => escalar(SQL_SALIDAS . ' AND c.autoconsumo = 0 AND c.descarte = 0 AND v.gratis = 0', [$desde, $hasta]),
            'regalados'     => escalar(SQL_SALIDAS . ' AND c.autoconsumo = 0 AND c.descarte = 0 AND v.gratis = 1', [$desde, $hasta]),
            'autoconsumo'   => escalar(SQL_SALIDAS . ' AND c.autoconsumo = 1', [$desde, $hasta]),
            'descartados'   => escalar(SQL_SALIDAS . ' AND c.descarte = 1', [$desde, $hasta]),   // tirados: restan stock, no son consumo
            // Las mismas salidas por origen: {vendidos|regalados|autoconsumo: {propios, recibidos}}.
            'salidas_origen'  => $salidasOrigen,
            'stock_ini'       => max(0, stock_total($iniStock)),
            'stock_ini_origen' => $stockIniOrigen,   // {propios, recibidos}
            'stock_ini_fecha' => $iniStock,
            'stock_fin'       => max(0, stock_total($finStock)),
            'stock_fin_origen' => $stockFinOrigen,   // {propios, recibidos}
            'stock_fin_fecha' => $finStock,
            'ingresos_cent' => $ingresos,
            'gastos_cent'   => $gastos,
            'balance_cent'  => $ingresos - $gastos,
            'reparto_categorias'     => array_column(categorias_sacos(), 'nombre'),
            'reparto_compras_cent'   => $repartoCompras,
            'reparto_consumido_cent' => $repartoConsumido,
            // Por categoría: comprado, consumido y, de lo comprado en el periodo, lo que seguía sin consumir al final.
            'reparto_detalle'        => reparto_detalle($desde, $hasta),
            'conversion'             => conversion_pienso($desde, $hasta),   // índice de conversión del pienso
            // Inmovilizado: comprado en el periodo, amortización del periodo y detalle por categoría (mismas claves).
            'inmovilizado_compras_cent' => $cp['inmovilizado_compras'],
            'amortizacion_cent'      => $cp['amortizacion'],
            'inmovilizado_detalle'   => inmovilizado_detalle($desde, $hasta),
            'coste_cent'             => $coste,
            'coste_docena_cent'      => $porDocena($coste),
            'ingresos_propios_cent'  => $ingresosPropios,
            'ingresos_recibidos_cent' => $ingresos - $ingresosPropios,
            'coste_neto_docena_cent' => $porDocena($coste - $ingresosPropios),
            'precio_medio_cent'      => $precioMedio,
            'regalados_valor_cent'   => $regaladoValor,
            'super'                  => super_compra($salidasPeriodo, $sim, min($hasta, date('Y-m-d'))),   // comprar esos huevos en el supermercado
            // grados: huevos de cada grado (recién puestos, extrafrescos, frescos, consumir pronto, pasados) al salir.
            'frescura' => ['huevos' => $fresHuevos, 'grados' => $fresGrados,
                           'edad_media' => $fresHuevos ? round($fresEdades / $fresHuevos, 1) : null, 'compradores' => $fresComp],
        ]);

    case 'acumulado':
        // Ingresos, gastos (caja) y coste según consumo acumulados día a día desde el 1 de enero del año
        // (hasta hoy si es el año en curso) o, con anio=ultimos, en los 365 días que acaban hoy. primer_anio: el primer año con algún movimiento, para moverse entre años.
        $hoy = date('Y-m-d');
        $anioHoy = (int) date('Y');
        $primeraFecha = db()->query("SELECT MIN(f) FROM (SELECT MIN(fecha) AS f FROM puestas UNION ALL SELECT MIN(fecha) FROM ventas
                                     UNION ALL SELECT MIN(fecha) FROM gastos UNION ALL SELECT MIN(fecha) FROM entradas)")->fetchColumn();
        $primerAnio = $primeraFecha ? (int) substr((string) $primeraFecha, 0, 4) : $anioHoy;
        $ultimos = ($_GET['anio'] ?? '') === 'ultimos';
        $anio = $ultimos ? $anioHoy : validar_entero($_GET['anio'] ?? $anioHoy, 'anio', 2000, $anioHoy);
        $desde = $ultimos ? date('Y-m-d', strtotime("$hoy -364 days")) : sprintf('%04d-01-01', $anio);
        $hasta = min(sprintf('%04d-12-31', $anio), $hoy);
        $porDia = function (string $sql) use ($desde, $hasta): array {
            $st = db()->prepare($sql);
            $st->execute([$desde, $hasta]);
            return array_map('intval', $st->fetchAll(PDO::FETCH_KEY_PAIR));
        };
        $ing = $porDia('SELECT fecha, SUM(total_cent) FROM ventas WHERE fecha BETWEEN ? AND ? GROUP BY fecha');
        // Gastos de caja sin el inmovilizado (es una inversión: su compra aplastaría la gráfica); va aparte, en inmovilizado_cent.
        $gas = $porDia('SELECT g.fecha, SUM(g.importe_cent) FROM gastos g JOIN categorias c ON c.id = g.categoria_id
                        WHERE c.amortiza = 0 AND g.fecha BETWEEN ? AND ? GROUP BY g.fecha');
        // Ingresos de huevos propios por día: el importe de cada venta repartido según el origen real de sus huevos (como el balance).
        $sim = stock_simular($hasta);
        $ingProp = [];
        $st = db()->prepare('SELECT id, fecha, huevos, total_cent FROM ventas WHERE total_cent > 0 AND fecha BETWEEN ? AND ?');
        $st->execute([$desde, $hasta]);
        foreach ($st->fetchAll() as $v) {
            $n = (int) $v['huevos'];
            $prop = $sim['salidas'][(int) $v['id']]['propios'] ?? $n;
            if ($n > 0) $ingProp[$v['fecha']] = ($ingProp[$v['fecha']] ?? 0) + (int) $v['total_cent'] * $prop / $n;
        }
        $coste = coste_acumulado($desde, $hasta);
        $cp = costes_periodo($desde, $hasta);
        $dias = [];
        $aIng = $aGas = 0;
        $aProp = 0.0;
        // Ingresos si se vendiera todo, al precio medio de lo vendido en el periodo (null si no hay ventas).
        $precio = precio_medio_venta($desde, $hasta, $sim);
        $ideal = ingresos_ideales($desde, $hasta, $precio);
        $aIdeal = array_map(fn($x) => $x === null ? null : 0, $ideal);
        foreach ($coste as $d => $c) {
            foreach ($ideal as $cuales => $x) $aIdeal[$cuales] = $x[$d] ?? $aIdeal[$cuales];
            $aIng += $ing[$d] ?? 0;
            $aProp += $ingProp[$d] ?? 0;
            $aGas += $gas[$d] ?? 0;
            // [fecha, ingresos, gastos (caja, sin inmovilizado), coste según consumo, ingresos propios,
            //  si se vendiera todo, ídem solo propios, amortización (incluida en el coste)]
            $dias[] = [$d, $aIng, $aGas, $c['coste'], (int) round($aProp), $aIdeal['todos'], $aIdeal['propios'], $c['amortizacion']];
        }
        $hayInmov = (bool) amortizables();
        responder(['anio' => $ultimos ? 'ultimos' : $anio, 'primer_anio' => min($primerAnio, $anio), 'ultimo_anio' => $anioHoy,
                   'hay_sacos' => (bool) categorias_sacos() || $hayInmov, 'hay_inmovilizado' => $hayInmov,
                   // Inmovilizado comprado en el periodo (hasta hoy) y su amortización (incluida en el coste según consumo).
                   'inmovilizado_cent' => $cp['inmovilizado_compras'],
                   'amortizacion_cent' => $cp['amortizacion'],
                   // Precio medio por docena de lo vendido en el periodo: {todos, propios}.
                   'precio_medio_cent' => array_map(fn($x) => $x['docena_cent'], $precio),
                   'dias' => $dias]);

    case 'exportar':
        // Todos los movimientos del periodo en CSV (separado por «;», decimales con coma y BOM: se abre bien en Excel/LibreOffice).
        [$desde, $hasta] = rango();
        $filas = [];
        $q = function (string $sql) use ($desde, $hasta): array {
            $st = db()->prepare($sql);
            $st->execute([$desde, $hasta]);
            return $st->fetchAll();
        };
        $eur = fn(?int $c): string => $c === null ? '' : number_format($c / 100, 2, ',', '');
        $autor = 'LEFT JOIN usuarios u ON u.id = t.usuario_id';
        foreach ($q("SELECT t.fecha, t.huevos, t.nota, u.nombre AS autor FROM puestas t $autor WHERE t.fecha BETWEEN ? AND ? ORDER BY t.fecha, t.id") as $r) {
            $filas[] = [$r['fecha'], 'Recogida', '', $r['huevos'], '', '', $r['nota'], $r['autor']];
        }
        foreach ($q("SELECT t.fecha, t.huevos, t.origen, u.nombre AS autor FROM entradas t $autor WHERE t.fecha BETWEEN ? AND ? ORDER BY t.fecha, t.id") as $r) {
            $filas[] = [$r['fecha'], 'Recibidos', $r['origen'], $r['huevos'], '', '', '', $r['autor']];
        }
        foreach ($q("SELECT t.fecha, t.huevos, t.precio_docena_cent, t.total_cent, t.gratis, t.nota, t.motivo, c.nombre AS comprador,
                            c.autoconsumo, c.descarte, u.nombre AS autor
                     FROM ventas t JOIN compradores c ON c.id = t.comprador_id $autor WHERE t.fecha BETWEEN ? AND ? ORDER BY t.fecha, t.id") as $r) {
            $tipo = $r['descarte'] ? 'Descarte' : ($r['autoconsumo'] ? 'Autoconsumo' : ($r['gratis'] ? 'Regalo' : 'Venta'));
            $venta = $tipo === 'Venta';
            $nota = trim(($r['descarte'] && $r['motivo'] !== '' ? $r['motivo'] . ($r['nota'] !== '' ? ' · ' : '') : '') . $r['nota']);
            $filas[] = [$r['fecha'], $tipo, $r['descarte'] ? '' : $r['comprador'], $r['huevos'],
                        $venta ? $eur((int) $r['precio_docena_cent']) : '', $venta ? $eur((int) $r['total_cent']) : '', $nota, $r['autor']];
        }
        foreach ($q("SELECT t.fecha, t.importe_cent, t.descripcion, c.nombre AS categoria, u.nombre AS autor
                     FROM gastos t JOIN categorias c ON c.id = t.categoria_id $autor WHERE t.fecha BETWEEN ? AND ? ORDER BY t.fecha, t.id") as $r) {
            $filas[] = [$r['fecha'], 'Gasto', $r['categoria'], '', '', $eur(-(int) $r['importe_cent']), $r['descripcion'], $r['autor']];
        }
        foreach ($q("SELECT t.fecha, t.cantidad, t.motivo, t.descripcion, u.nombre AS autor FROM gallinas t $autor WHERE t.fecha BETWEEN ? AND ? ORDER BY t.fecha, t.id") as $r) {
            $n = (int) $r['cantidad'];
            $filas[] = [$r['fecha'], $n > 0 ? 'Alta de gallinas' : 'Baja de gallinas', $r['motivo'], $n, '', '', $r['descripcion'], $r['autor']];
        }
        foreach (['llegada' => 'Llegada de un gallo', 'baja' => 'Baja de un gallo'] as $col => $tipo) {
            foreach ($q("SELECT t.$col AS fecha, t.nombre, t.descripcion, u.nombre AS autor FROM gallos t $autor WHERE t.$col BETWEEN ? AND ? ORDER BY t.$col, t.id") as $r) {
                $filas[] = [$r['fecha'], $tipo, $r['nombre'], $col === 'baja' ? -1 : 1, '', '', $r['descripcion'], $r['autor']];
            }
        }
        foreach ($q("SELECT t.fecha, t.texto, u.nombre AS autor FROM diario t $autor WHERE t.fecha BETWEEN ? AND ? ORDER BY t.fecha, t.id") as $r) {
            $filas[] = [$r['fecha'], 'Nota del diario', '', '', '', '', $r['texto'], $r['autor']];
        }
        foreach ($q("SELECT t.fecha, t.nota, u.nombre AS autor FROM tareas_hechas t $autor WHERE t.tarea = 'limpieza' AND t.fecha BETWEEN ? AND ? ORDER BY t.fecha") as $r) {
            $filas[] = [$r['fecha'], 'Limpieza del gallinero', '', '', '', '', $r['nota'], $r['autor']];
        }
        foreach ($q("SELECT t.*, u.nombre AS autor FROM revisiones t $autor WHERE t.fecha BETWEEN ? AND ? ORDER BY t.id") as $r) {
            $filas[] = [$r['fecha'], 'Revisión de stock', '', $r['propios'] + $r['recibidos'], '', '',
                        "Contados {$r['propios']} propios y {$r['recibidos']} recibidos; la app decía {$r['propios_app']} y {$r['recibidos_app']}", $r['autor']];
        }
        usort($filas, fn($a, $b) => $a[0] <=> $b[0]);   // estable: dentro del día, en el orden de arriba
        $csv = fopen('php://temp', 'w+');
        fwrite($csv, "\xEF\xBB\xBF");
        fputcsv($csv, ['Fecha', 'Tipo', 'Quién / categoría', 'Cantidad', 'Precio docena (€)', 'Importe (€)', 'Nota', 'Apuntado por'], ';', '"', '');
        foreach ($filas as $f) {
            // Evita que una hoja de cálculo interprete como fórmula un texto que empiece por = + - @.
            $f = array_map(fn($v) => is_string($v) && $v !== '' && strpbrk($v[0], '=+@') !== false ? "'" . $v : $v, $f);
            fputcsv($csv, array_map(fn($v) => $v ?? '', $f), ';', '"', '');
        }
        rewind($csv);
        header('Content-Type: text/csv; charset=utf-8');
        header("Content-Disposition: attachment; filename=\"chicken-run-{$desde}_{$hasta}.csv\"");
        header('Cache-Control: no-store');
        echo stream_get_contents($csv);
        exit;

    default:
        error_json('Tipo de informe no válido');
}
