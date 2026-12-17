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
    $st = db()->prepare('SELECT id, fecha, descripcion, importe_cent, apertura FROM gastos
                         WHERE categoria_id = ? AND apertura IS NOT NULL ORDER BY apertura, id');
    $st->execute([$categoria]);
    $sacos = $st->fetchAll();
    $n = count($sacos);
    $diasTerminados = 0;
    $centTerminados = 0;
    foreach ($sacos as $i => &$s) {
        $s['id'] = (int) $s['id'];
        $s['importe_cent'] = (int) $s['importe_cent'];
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

/** Lo consumido de todas las categorías que se reparten en [desde, hasta], en céntimos. */
function coste_repartido(string $desde, string $hasta): int
{
    $total = 0;
    foreach (categorias_sacos() as $c) {
        $total += coste_sacos(sacos_linea((int) $c['id'], (int) $c['saco_dias']), $desde, $hasta);
    }
    return $total;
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

/** Comprueba que no se abrió otro saco de la misma categoría ese día y que no es una fecha futura. */
function apertura_valida(string $apertura, int $id, int $categoria): void
{
    if ($apertura > date('Y-m-d')) error_json('La fecha de apertura no puede ser futura');
    $st = db()->prepare('SELECT descripcion FROM gastos WHERE categoria_id = ? AND apertura = ? AND id <> ?');
    $st->execute([$categoria, $apertura, $id]);
    if (($otro = $st->fetchColumn()) !== false) {
        error_json('Ese día ya se abrió otro de la misma categoría' . ($otro !== '' ? " («{$otro}»)" : ''), 409);
    }
}
