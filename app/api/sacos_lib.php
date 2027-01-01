<?php
// Gastos que se reparten según se consumen («sacos»): los de las categorías con sacos = 1 (Pienso y Saneamiento).
// Cada gasto de esas categorías es un saco (o paca, o lote). Cada categoría es una línea independiente:
//   - un saco se abre el día de su «apertura» y se cierra solo el día antes de abrir el siguiente de su
//     misma categoría (solo hay uno abierto por categoría; abrir paja no cierra el pienso);
//   - el saco en uso se reparte hasta hoy, al ritmo de los ya terminados de su categoría (días por euro).
//     Mientras no haya ninguno terminado se usa la duración prevista de la categoría (categorias.saco_dias);
//   - un saco comprado y sin abrir (apertura NULL) está en reserva y todavía no cuesta nada.
// El resto de categorías cuentan el día de la compra. El balance de dinero siempre usa la fecha de compra;
// el reparto solo cambia el coste por docena.
declare(strict_types=1);
require_once __DIR__ . '/gallinas_lib.php';   // gallos()

const SQL_GASTO_DIRECTO = 'c.sacos = 0 AND c.amortiza = 0';   // cuenta entero el día de la compra (c: categorias)
const SACOS_AVISO_DIAS = 7;   // con lo que queda para estos días o menos, toca comprar (prevision_sacos)

/** Días de $a a $b ($b − $a). */
function dias_entre(string $a, string $b): int
{
    return (int) round((strtotime($b . ' 12:00') - strtotime($a . ' 12:00')) / 86400);
}

function huevos_puestos(string $desde, string $hasta): int
{
    $st = db()->prepare('SELECT COALESCE(SUM(huevos), 0) FROM puestas WHERE fecha BETWEEN ? AND ?');
    $st->execute([$desde, $hasta]);
    return (int) $st->fetchColumn();
}

/** Categorías que se reparten: [{id, nombre, saco_dias}]. */
function categorias_sacos(): array
{
    return db()->query('SELECT id, nombre, saco_dias FROM categorias WHERE sacos = 1 ORDER BY id')->fetchAll();
}

/**
 * Sacos abiertos de una categoría en orden de apertura. Cada uno lleva: cierre (último día, null el que
 * está en uso), dias (los que duró o lleva, incluido hoy) y dias_reparto (entre los que se reparte su precio).
 * El que está en uso añade dias_previstos, fin_previsto y fuente ('historial' o 'ajuste').
 */
function sacos_linea(int $categoria, int $diasDefecto): array
{
    $hoy = date('Y-m-d');
    $st = db()->prepare('SELECT id, fecha, descripcion, importe_cent, apertura, kg, lugar FROM gastos
                         WHERE categoria_id = ? AND apertura IS NOT NULL ORDER BY apertura, id');
    $st->execute([$categoria]);
    $sacos = $st->fetchAll();
    $n = count($sacos);
    $diasTerminados = 0;
    $centTerminados = 0;
    foreach ($sacos as $i => &$s) {
        $s['id'] = (int) $s['id'];
        $s['importe_cent'] = (int) $s['importe_cent'];
        $s['kg'] = $s['kg'] === null ? null : (float) $s['kg'];
        if ($i < $n - 1) {
            $sig = $sacos[$i + 1]['apertura'];
            $s['cierre'] = date('Y-m-d', strtotime($sig . ' -1 day'));
            $s['dias'] = max(1, dias_entre($s['apertura'], $sig));
            $s['dias_reparto'] = $s['dias'];
            $s['en_uso'] = false;
            $diasTerminados += $s['dias'];
            $centTerminados += $s['importe_cent'];
        }
    }
    unset($s);
    if ($n) {
        $s = &$sacos[$n - 1];
        $s['cierre'] = null;
        $s['en_uso'] = true;
        $s['dias'] = max(1, dias_entre($s['apertura'], $hoy) + 1);
        if ($diasTerminados && $centTerminados) {
            $prev = (int) round($s['importe_cent'] * $diasTerminados / $centTerminados);   // mismo ritmo: días por euro
            $s['fuente'] = 'historial';
        } elseif ($diasTerminados) {
            $prev = (int) round($diasTerminados / ($n - 1));                             // sacos gratis: duración media
            $s['fuente'] = 'historial';
        } else {
            $prev = $diasDefecto;
            $s['fuente'] = 'ajuste';
        }
        $s['dias_previstos'] = max(1, $prev);
        $s['fin_previsto'] = date('Y-m-d', strtotime($s['apertura'] . ' +' . ($s['dias_previstos'] - 1) . ' days'));
        // Si ya dura más de lo previsto, su precio se reparte entre los días que lleva.
        $s['dias_reparto'] = max($s['dias_previstos'], $s['dias']);
        unset($s);
    }
    return $sacos;
}

/**
 * Para cuánto queda de una categoría de sacos (id y saco_dias en $c): lo que falta del saco abierto (fin_previsto) más los
 * sacos sin abrir, al ritmo de los terminados (días por euro) o, si no hay, con la duración prevista de la categoría.
 * → {categoria_id, dias (después de hoy), hasta (último día con existencias), sin_abrir, pasado (el abierto ya dura más de lo
 *    previsto), fin_previsto (del abierto o null), avisar}, o null si no hay ningún saco.
 */
function prevision_sacos(array $c): ?array
{
    $hoy = date('Y-m-d');
    $sacos = sacos_linea((int) $c['id'], (int) $c['saco_dias']);
    $uso = $sacos ? $sacos[count($sacos) - 1] : null;
    $st = db()->prepare('SELECT importe_cent FROM gastos WHERE categoria_id = ? AND apertura IS NULL');
    $st->execute([$c['id']]);
    $reserva = array_map('intval', $st->fetchAll(PDO::FETCH_COLUMN));
    if (!$uso && !$reserva) return null;
    $terminados = array_filter($sacos, fn($s) => !$s['en_uso']);
    $dias = array_sum(array_column($terminados, 'dias'));
    $cent = array_sum(array_column($terminados, 'importe_cent'));
    $quedan = $uso ? dias_entre($hoy, $uso['fin_previsto']) : 0;
    $total = max(0, $quedan);
    foreach ($reserva as $importe) {
        $total += !$dias ? (int) $c['saco_dias'] : ($cent ? (int) round($importe * $dias / $cent) : (int) round($dias / count($terminados)));
    }
    return ['categoria_id' => (int) $c['id'], 'dias' => $total, 'hasta' => date('Y-m-d', strtotime("$hoy +$total days")),
            'sin_abrir' => count($reserva), 'pasado' => $quedan < 0, 'fin_previsto' => $uso['fin_previsto'] ?? null,
            'avisar' => $total <= SACOS_AVISO_DIAS];
}

/** prevision_sacos() de la categoría del pienso, para el aviso de Inicio. */
function prevision_pienso(): ?array
{
    foreach (categorias_sacos() as $c) if (strcasecmp($c['nombre'], CATEGORIA_PIENSO) === 0) return prevision_sacos($c);
    return null;
}

/** Parte del precio de unos sacos que corresponde a los días de [desde, hasta] (sin pasar de hoy), en céntimos. */
function coste_sacos(array $linea, string $desde, string $hasta): int
{
    $hoy = date('Y-m-d');
    $total = 0.0;
    foreach ($linea as $s) {
        $ini = max($s['apertura'], $desde);
        $fin = min($s['cierre'] ?? $hoy, $hasta);
        if ($fin < $ini) continue;
        $total += $s['importe_cent'] * (dias_entre($ini, $fin) + 1) / $s['dias_reparto'];
    }
    return (int) round($total);
}

/**
 * Índice de conversión del pienso en [desde, hasta] (desde el primer día del censo y sin pasar de hoy). Los kg de cada saco de la categoría
 * CATEGORIA_PIENSO se reparten por igual entre sus días, como su precio (sacos_linea). Solo cuentan los días cubiertos por
 * sacos con peso, y los huevos y las gallinas de esos mismos días, para que un saco sin kg no falsee la cifra.
 * → {kg, dias, dias_periodo, huevos, gallina_dias, gallo_dias, kg_docena, g_gallina_dia (por ave: los gallos también comen), sin_kg (sacos del periodo sin peso)}
 *   o null si no hay categoría de pienso que vaya en sacos, ni censo ni recogidas.
 */
function conversion_pienso(string $desde, string $hasta): ?array
{
    $hoy = date('Y-m-d');
    if ($hasta > $hoy) $hasta = $hoy;
    // Desde que hay gallinas en el censo (o, sin censo, desde la primera recogida): el pienso de los días en que aún
    // no ponían también cuesta huevos. Además, «Todo» empieza en el año 2000.
    $primera = db()->query('SELECT MIN(fecha) FROM gallinas')->fetchColumn()
        ?: db()->query('SELECT MIN(fecha) FROM puestas')->fetchColumn();
    if (!$primera) return null;
    if ($desde < $primera) $desde = $primera;
    $st = db()->prepare('SELECT id, saco_dias FROM categorias WHERE sacos = 1 AND nombre = ? COLLATE NOCASE');
    $st->execute([CATEGORIA_PIENSO]);
    $cats = $st->fetchAll();
    if (!$cats || $desde > $hasta) return null;
    $kgDia = [];
    $sinKg = 0;
    foreach ($cats as $c) {
        foreach (sacos_linea((int) $c['id'], (int) $c['saco_dias']) as $s) {
            $ini = max($s['apertura'], $desde);
            $fin = min($s['cierre'] ?? $hoy, $hasta);
            if ($fin < $ini) continue;
            if (!$s['kg']) { $sinKg++; continue; }
            $porDia = $s['kg'] / $s['dias_reparto'];
            for ($d = $ini; $d <= $fin; $d = date('Y-m-d', strtotime($d . ' +1 day'))) $kgDia[$d] = ($kgDia[$d] ?? 0) + $porDia;
        }
    }
    $out = ['kg' => 0.0, 'dias' => count($kgDia), 'dias_periodo' => dias_entre($desde, $hasta) + 1, 'huevos' => 0,
            'gallina_dias' => 0, 'gallo_dias' => 0, 'kg_docena' => null, 'g_gallina_dia' => null, 'sin_kg' => $sinKg];
    if (!$kgDia) return $out;
    ksort($kgDia);
    $primero = array_key_first($kgDia);
    $ultimo = array_key_last($kgDia);
    $st = db()->prepare('SELECT fecha, SUM(huevos) FROM puestas WHERE fecha BETWEEN ? AND ? GROUP BY fecha');
    $st->execute([$primero, $ultimo]);
    $huevos = array_map('intval', $st->fetchAll(PDO::FETCH_KEY_PAIR));
    $st = db()->prepare('SELECT fecha, SUM(cantidad) FROM gallinas WHERE fecha > ? AND fecha <= ? GROUP BY fecha');
    $st->execute([$primero, $ultimo]);
    $cambios = array_map('intval', $st->fetchAll(PDO::FETCH_KEY_PAIR));
    $st = db()->prepare('SELECT COALESCE(SUM(cantidad), 0) FROM gallinas WHERE fecha <= ?');
    $st->execute([$primero]);
    $n = (int) $st->fetchColumn();
    $gallos = gallos();
    for ($d = $primero; $d <= $ultimo; $d = date('Y-m-d', strtotime($d . ' +1 day'))) {
        if ($d !== $primero) $n += $cambios[$d] ?? 0;
        if (!isset($kgDia[$d])) continue;
        $out['kg'] += $kgDia[$d];
        $out['huevos'] += $huevos[$d] ?? 0;
        $out['gallina_dias'] += max(0, $n);
        $out['gallo_dias'] += gallos_en($gallos, $d);
    }
    $out['kg'] = round($out['kg'], 2);
    if ($out['huevos']) $out['kg_docena'] = round($out['kg'] / ($out['huevos'] / 12), 3);
    if ($out['gallina_dias']) $out['g_gallina_dia'] = round($out['kg'] * 1000 / ($out['gallina_dias'] + $out['gallo_dias']), 1);
    return $out;
}

/**
 * Detalle por categoría que se reparte, para el balance: [{nombre, compras_cent, consumido_cent, sin_consumir_cent,
 *  inicio_cent, fin_cent}] (inicio/fin: valor del almacén al final de la víspera del periodo y al final del periodo u hoy).
 *  - compras: lo comprado en [desde, hasta];
 *  - consumido: lo repartido a los días de [desde, hasta] (de sacos comprados en cualquier fecha);
 *  - sin_consumir: de lo comprado en el periodo, lo que seguía sin consumir al final (o hoy, si el periodo llega
 *    más allá): sacos sin abrir enteros y los abiertos menos lo repartido hasta entonces.
 */
/**
 * Valor del almacén de una categoría al final del día $dia (sin pasar de hoy), en céntimos sin redondear:
 * lo comprado hasta ese día menos lo consumido de esos sacos hasta entonces (sin abrir, enteros).
 */
function existencias(array $linea, int $categoria, string $dia): float
{
    $dia = min($dia, date('Y-m-d'));
    $st = db()->prepare('SELECT id, importe_cent FROM gastos WHERE categoria_id = ? AND fecha <= ?');
    $st->execute([$categoria, $dia]);
    $total = 0.0;
    foreach ($st->fetchAll() as $g) {
        $sc = $linea[(int) $g['id']] ?? null;
        $consumido = 0.0;
        if ($sc && $sc['apertura'] <= $dia) {
            $f = min($sc['cierre'] ?? $dia, $dia);
            $consumido = $sc['importe_cent'] * (dias_entre($sc['apertura'], $f) + 1) / $sc['dias_reparto'];
        }
        $total += max(0.0, (int) $g['importe_cent'] - $consumido);
    }
    return $total;
}

function reparto_detalle(string $desde, string $hasta): array
{
    $fin = min($hasta, date('Y-m-d'));
    $vispera = date('Y-m-d', strtotime($desde . ' -1 day'));
    $r = [];
    foreach (categorias_sacos() as $c) {
        $linea = [];
        foreach (sacos_linea((int) $c['id'], (int) $c['saco_dias']) as $sc) $linea[$sc['id']] = $sc;
        $st = db()->prepare('SELECT id, importe_cent FROM gastos WHERE categoria_id = ? AND fecha BETWEEN ? AND ?');
        $st->execute([$c['id'], $desde, $hasta]);
        $compras = 0;
        $sinConsumir = 0;
        foreach ($st->fetchAll() as $g) {
            $compras += (int) $g['importe_cent'];
            $sc = $linea[(int) $g['id']] ?? null;   // null: sin abrir
            $consumido = $sc ? coste_sacos([$sc], $sc['apertura'], $fin) : 0;
            $sinConsumir += max(0, (int) $g['importe_cent'] - $consumido);
        }
        $r[] = ['nombre' => $c['nombre'], 'compras_cent' => $compras,
                'consumido_cent' => coste_sacos(array_values($linea), $desde, $hasta), 'sin_consumir_cent' => $sinConsumir,
                'inicio_cent' => (int) round(existencias($linea, (int) $c['id'], $vispera)),
                'fin_cent' => (int) round(existencias($linea, (int) $c['id'], $fin))];
    }
    return $r;
}

/** Comprueba que no se abrió otro saco de la misma categoría ese día y que no es una fecha futura (si no, ErrorRegla). */
function apertura_valida(string $apertura, int $id, int $categoria): void
{
    if ($apertura > date('Y-m-d')) throw new ErrorRegla('La fecha de apertura no puede ser futura');
    $st = db()->prepare('SELECT descripcion FROM gastos WHERE categoria_id = ? AND apertura = ? AND id <> ?');
    $st->execute([$categoria, $apertura, $id]);
    if (($otro = $st->fetchColumn()) !== false) {
        throw new ErrorRegla('Ese día ya se abrió otro de la misma categoría' . ($otro !== '' ? " («{$otro}»)" : ''), 409);
    }
}

// ---------------------------------------------------------------- Inmovilizado (amortización)
// Gastos de las categorías con amortiza = 1 (comederos, gallinero, cierre…). Cada uno se amortiza de forma lineal,
// sin valor residual, desde el día de la compra durante su vida útil (gastos.vida_meses; si falta, la de la
// categoría): su precio se reparte por igual entre todos los días. Si se da de baja antes (gastos.baja), lo que
// quedaba por amortizar cuenta ese día. Como los sacos, solo cuenta hasta hoy. En caja cuenta el día de la compra.

/** Gastos amortizables: cada uno con fin (último día de su vida útil), dias (de su vida útil) y ultimo (fin o baja). */
function amortizables(): array
{
    $r = db()->query('SELECT g.id, g.fecha, g.descripcion, g.importe_cent, g.vida_meses, g.baja, g.categoria_id,
                             c.nombre AS categoria, c.vida_anios
                      FROM gastos g JOIN categorias c ON c.id = g.categoria_id WHERE c.amortiza = 1 ORDER BY g.fecha, g.id')->fetchAll();
    foreach ($r as &$g) $g = amort_preparar($g);
    return $r;
}

/** Añade a un gasto amortizable vida_meses (efectiva), fin, dias y ultimo. */
function amort_preparar(array $g): array
{
    $g['importe_cent'] = (int) $g['importe_cent'];
    $g['vida_meses'] = max(1, (int) ($g['vida_meses'] ?? round((float) ($g['vida_anios'] ?? VIDA_ANIOS_DEFECTO) * 12)));
    $g['fin'] = date('Y-m-d', strtotime($g['fecha'] . ' +' . $g['vida_meses'] . ' months -1 day'));
    $g['dias'] = dias_entre($g['fecha'], $g['fin']) + 1;
    $g['ultimo'] = $g['baja'] && $g['baja'] < $g['fin'] ? $g['baja'] : $g['fin'];
    return $g;
}

/** Lo amortizado de un gasto hasta el final de $dia (sin pasar de hoy), en céntimos sin redondear. */
function amortizado(array $g, string $dia): float
{
    $dia = min($dia, date('Y-m-d'));
    if ($dia < $g['fecha']) return 0.0;
    if ($dia >= $g['ultimo']) return (float) $g['importe_cent'];
    return $g['importe_cent'] * (dias_entre($g['fecha'], $dia) + 1) / $g['dias'];
}

/** Amortización de [desde, hasta] de unos gastos amortizables, en céntimos. */
function amortizacion(array $lista, string $desde, string $hasta): int
{
    $vispera = date('Y-m-d', strtotime($desde . ' -1 day'));
    $t = 0.0;
    foreach ($lista as $g) $t += amortizado($g, $hasta) - amortizado($g, $vispera);
    return (int) round($t);
}

/**
 * Detalle por categoría amortizable, con las mismas claves que reparto_detalle() (consumido = amortizado):
 * [{nombre, amortiza: true, compras_cent, consumido_cent, sin_consumir_cent, inicio_cent, fin_cent}].
 * inicio/fin: valor pendiente de amortizar al final de la víspera del periodo y al final del periodo (u hoy).
 */
function inmovilizado_detalle(string $desde, string $hasta): array
{
    $fin = min($hasta, date('Y-m-d'));
    $vispera = date('Y-m-d', strtotime($desde . ' -1 day'));
    $cats = db()->query('SELECT id, nombre FROM categorias WHERE amortiza = 1 ORDER BY id')->fetchAll(PDO::FETCH_KEY_PAIR);
    $r = [];
    foreach ($cats as $id => $nombre) {
        $r[$id] = ['nombre' => $nombre, 'amortiza' => true, 'compras_cent' => 0, 'consumido_cent' => 0.0,
                   'sin_consumir_cent' => 0.0, 'inicio_cent' => 0.0, 'fin_cent' => 0.0];
    }
    foreach (amortizables() as $g) {
        $c = &$r[(int) $g['categoria_id']];
        if ($g['fecha'] >= $desde && $g['fecha'] <= $hasta) {
            $c['compras_cent'] += $g['importe_cent'];
            $c['sin_consumir_cent'] += $g['importe_cent'] - amortizado($g, $fin);
        }
        $c['consumido_cent'] += amortizado($g, $hasta) - amortizado($g, $vispera);
        if ($g['fecha'] <= $vispera) $c['inicio_cent'] += $g['importe_cent'] - amortizado($g, $vispera);
        if ($g['fecha'] <= $fin) $c['fin_cent'] += $g['importe_cent'] - amortizado($g, $fin);
        unset($c);
    }
    foreach ($r as &$c) {
        foreach (['consumido_cent', 'sin_consumir_cent', 'inicio_cent', 'fin_cent'] as $k) $c[$k] = (int) round($c[$k]);
    }
    unset($c);
    return array_values($r);
}

/**
 * Coste según consumo de [desde, hasta], en céntimos: {consumido (sacos), amortizacion, coste}. Es el único sitio con
 * la fórmula: coste = gastos directos (ni sacos ni inmovilizado) + sacos consumidos + amortización.
 * $lineas: sacos_linea() de cada categoría que se reparte; $amort: amortizables().
 */
function coste_segun_consumo(int $directos, array $lineas, array $amort, string $desde, string $hasta): array
{
    $consumido = 0;
    foreach ($lineas as $l) $consumido += coste_sacos($l, $desde, $hasta);
    $amortizacion = amortizacion($amort, $desde, $hasta);
    return ['consumido' => $consumido, 'amortizacion' => $amortizacion, 'coste' => $directos + $consumido + $amortizacion];
}

/**
 * Gasto medio al día de cada categoría que se reparte (Pienso, Saneamiento) o se amortiza, en [desde, hasta] sin pasar de hoy:
 * [{nombre, amortiza, desde, dias, total_cent, dia_cent}]. Lo consumido o amortizado ÷ los días con gasto: desde el primer saco abierto
 * (o la primera compra) hasta el último día. Las categorías sin gasto en el periodo no salen.
 */
function gasto_diario(string $desde, string $hasta): array
{
    $hasta = min($hasta, date('Y-m-d'));
    $r = [];
    $poner = function (string $nombre, bool $amortiza, string $ini, string $fin, int $total) use (&$r): void {
        if ($fin < $ini || $total <= 0) return;
        $dias = dias_entre($ini, $fin) + 1;
        $r[] = ['nombre' => $nombre, 'amortiza' => $amortiza, 'desde' => $ini, 'dias' => $dias,
                'total_cent' => $total, 'dia_cent' => (int) round($total / $dias)];
    };
    foreach (categorias_sacos() as $c) {
        $l = sacos_linea((int) $c['id'], (int) $c['saco_dias']);
        if ($l) $poner($c['nombre'], false, max($desde, $l[0]['apertura']), $hasta, coste_sacos($l, $desde, $hasta));
    }
    $porCategoria = [];
    foreach (amortizables() as $g) $porCategoria[(int) $g['categoria_id']][] = $g;
    foreach ($porCategoria as $l) {
        $poner($l[0]['categoria'], true, max($desde, $l[0]['fecha']), min($hasta, max(array_column($l, 'ultimo'))), amortizacion($l, $desde, $hasta));
    }
    return $r;
}

/** Sacos de cada categoría que se reparte: una sacos_linea() por categoría. */
function sacos_lineas(): array
{
    return array_map(fn($c) => sacos_linea((int) $c['id'], (int) $c['saco_dias']), categorias_sacos());
}

/**
 * Gastos de [desde, hasta] en caja y según consumo: {gastos (caja), reparto_compras, reparto_consumido,
 * inmovilizado_compras, amortizacion, coste (coste_segun_consumo)}.
 */
function costes_periodo(string $desde, string $hasta): array
{
    $suma = function (string $donde) use ($desde, $hasta): int {
        $st = db()->prepare("SELECT COALESCE(SUM(g.importe_cent), 0) FROM gastos g JOIN categorias c ON c.id = g.categoria_id
                             WHERE $donde AND g.fecha BETWEEN ? AND ?");
        $st->execute([$desde, $hasta]);
        return (int) $st->fetchColumn();
    };
    $c = coste_segun_consumo($suma(SQL_GASTO_DIRECTO), sacos_lineas(), amortizables(), $desde, $hasta);
    return ['gastos' => $suma('1'), 'reparto_compras' => $suma('c.sacos = 1'), 'reparto_consumido' => $c['consumido'],
            'inmovilizado_compras' => $suma('c.amortiza = 1'), 'amortizacion' => $c['amortizacion'], 'coste' => $c['coste']];
}

const SALUD_MARGEN = 400;   // céntimos: hasta ± 4 € de resultado, el semáforo está en ámbar

/** Color del semáforo para un resultado en céntimos. */
function salud_color(int $cent): string
{
    return $cent > SALUD_MARGEN ? 'verde' : ($cent < -SALUD_MARGEN ? 'rojo' : 'ambar');
}

/**
 * Semáforo de Informes: el mes en curso hasta hoy y los últimos 30 días. Resultado = todo lo cobrado − gastos según consumo, sin la
 * amortización del inmovilizado. El mes se compara con los mismos días del anterior (entero, si hoy es el último del mes) y los 30 días,
 * con los 30 anteriores; antes es null si entonces aún no había recogidas desde el primer día.
 * → {mes, dias30: {desde, hasta, ingresos_cent, coste_cent, resultado_cent, color, antes: {desde, hasta, resultado_cent} | null}}
 */
function salud_financiera(?string $hoy = null): array
{
    $hoy ??= date('Y-m-d');
    $mas = fn(string $f, string $x) => date('Y-m-d', strtotime("$f 12:00 $x"));
    $st = db()->prepare('SELECT COALESCE(SUM(total_cent), 0) FROM ventas WHERE fecha BETWEEN ? AND ?');
    $cifras = function (string $desde, string $hasta) use ($st): array {
        $st->execute([$desde, $hasta]);
        $ingresos = (int) $st->fetchColumn();
        $c = costes_periodo($desde, $hasta);
        $coste = $c['coste'] - $c['amortizacion'];
        return ['desde' => $desde, 'hasta' => $hasta, 'ingresos_cent' => $ingresos, 'coste_cent' => $coste, 'resultado_cent' => $ingresos - $coste];
    };
    $primera = db()->query('SELECT MIN(fecha) FROM puestas')->fetchColumn() ?: null;
    $frente = function (array $ahora, string $desde, string $hasta) use ($cifras, $primera): array {
        $antes = $primera && $primera <= $desde ? $cifras($desde, $hasta) : null;
        return $ahora + ['color' => salud_color($ahora['resultado_cent']), 'antes' => $antes];
    };
    $mes = substr($hoy, 0, 8) . '01';
    $antMes = $mas($mes, '-1 month');
    $antFin = date('Y-m-t', strtotime($antMes));
    $antHasta = $hoy === date('Y-m-t', strtotime($hoy)) ? $antFin : min($antFin, substr($antMes, 0, 8) . substr($hoy, 8));
    return ['mes' => $frente($cifras($mes, $hoy), $antMes, $antHasta),
            'dias30' => $frente($cifras($mas($hoy, '-29 days'), $hoy), $mas($hoy, '-59 days'), $mas($hoy, '-30 days'))];
}

const RESULTADOS_PERIODOS = 12;   // meses y semanas de la gráfica de ingresos y beneficio

/**
 * Ingresos, coste y resultado de los últimos meses y semanas (de lunes a domingo), con las cuentas del semáforo: todo lo cobrado − gastos según consumo,
 * sin la amortización. Desde el mes o la semana de la primera recogida; el último llega hasta hoy.
 * → {meses, semanas: [{desde, hasta, ingresos_cent, coste_cent, resultado_cent, en_curso}]}, del más antiguo al más reciente.
 */
function resultados_periodos(?string $hoy = null): array
{
    $hoy ??= date('Y-m-d');
    $primera = db()->query('SELECT MIN(fecha) FROM puestas')->fetchColumn() ?: null;
    if (!$primera || $primera > $hoy) return ['meses' => [], 'semanas' => []];
    $lineas = sacos_lineas();
    $ventas = db()->prepare('SELECT COALESCE(SUM(total_cent), 0) FROM ventas WHERE fecha BETWEEN ? AND ?');
    $directos = db()->prepare('SELECT COALESCE(SUM(g.importe_cent), 0) FROM gastos g JOIN categorias c ON c.id = g.categoria_id
                               WHERE ' . SQL_GASTO_DIRECTO . ' AND g.fecha BETWEEN ? AND ?');
    $mas = fn(string $f, string $x) => date('Y-m-d', strtotime("$f 12:00 $x"));
    $serie = function (string $ini, string $paso) use ($hoy, $primera, $lineas, $ventas, $directos, $mas): array {
        $out = [];
        for ($d = $ini; count($out) < RESULTADOS_PERIODOS; $d = $mas($d, "-1 $paso")) {
            $fin = $mas($mas($d, "+1 $paso"), '-1 day');
            if ($fin < $primera) break;
            $h = min($fin, $hoy);
            $ventas->execute([$d, $h]);
            $directos->execute([$d, $h]);
            $ingresos = (int) $ventas->fetchColumn();
            $coste = coste_segun_consumo((int) $directos->fetchColumn(), $lineas, [], $d, $h)['coste'];
            $out[] = ['desde' => $d, 'hasta' => $h, 'ingresos_cent' => $ingresos, 'coste_cent' => $coste, 'resultado_cent' => $ingresos - $coste, 'en_curso' => $fin >= $hoy];
        }
        return array_reverse($out);
    };
    return ['meses' => $serie(substr($hoy, 0, 8) . '01', 'month'), 'semanas' => $serie($mas($hoy, '-' . (date('N', strtotime($hoy)) - 1) . ' days'), 'week')];
}

/** Coste según consumo acumulado desde $desde hasta cada día: [fecha => coste_segun_consumo()]. El último día coincide con costes_periodo(). */
function coste_acumulado(string $desde, string $hasta): array
{
    $st = db()->prepare('SELECT g.fecha, SUM(g.importe_cent) FROM gastos g JOIN categorias c ON c.id = g.categoria_id
                         WHERE ' . SQL_GASTO_DIRECTO . ' AND g.fecha BETWEEN ? AND ? GROUP BY g.fecha');
    $st->execute([$desde, $hasta]);
    $porDia = array_map('intval', $st->fetchAll(PDO::FETCH_KEY_PAIR));
    $lineas = sacos_lineas();
    $amort = amortizables();
    $directos = 0;
    $r = [];
    for ($d = $desde; $d <= $hasta; $d = date('Y-m-d', strtotime("$d +1 day"))) {
        $directos += $porDia[$d] ?? 0;
        $r[$d] = coste_segun_consumo($directos, $lineas, $amort, $desde, $d);
    }
    return $r;
}
