<?php
// ?tipo=resumen | stock | calendario | gastos | compradores | balance   (con &desde&hasta salvo resumen)
declare(strict_types=1);
require __DIR__ . '/comun.php';
require __DIR__ . '/sacos_lib.php';
$yo = requerir_sesion();
// resumen, stock y calendario (huevos) son para todos; el resto (dinero) solo para administradores.
if (!in_array($_GET['tipo'] ?? '', ['resumen', 'stock', 'calendario'], true) && !$yo['admin']) {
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

/** Huevos en stock al final del día $hasta (por defecto, hoy). */
function stock(?string $hasta = null): int
{
    $h = $hasta ?? date('Y-m-d');
    return escalar('SELECT COALESCE((SELECT SUM(huevos) FROM puestas WHERE fecha <= ?), 0)
                         + COALESCE((SELECT SUM(huevos) FROM entradas WHERE fecha <= ?), 0)
                         - COALESCE((SELECT SUM(huevos) FROM ventas WHERE fecha <= ?), 0)', [$h, $h, $h]);
}

/**
 * Huevos que quedan en stock agrupados por día de entrada, del más antiguo al más nuevo
 * ([{fecha, huevos}]), suponiendo que todas las salidas (ventas, regalos y autoconsumo) se llevan
 * siempre los más viejos. Cuenta lo mismo que stock(): hasta hoy. Vacío si no queda stock.
 */
function stock_lotes(): array
{
    $h = date('Y-m-d');
    $salidas = escalar('SELECT COALESCE(SUM(huevos), 0) FROM ventas WHERE fecha <= ?', [$h]);
    $st = db()->prepare('SELECT fecha, SUM(h) FROM (SELECT fecha, huevos AS h FROM puestas WHERE fecha <= ?
                                                    UNION ALL SELECT fecha, huevos FROM entradas WHERE fecha <= ?)
                         GROUP BY fecha ORDER BY fecha');
    $st->execute([$h, $h]);
    $lotes = [];
    foreach ($st->fetchAll(PDO::FETCH_NUM) as [$fecha, $n]) {
        $n = (int) $n;
        $quitar = min($n, $salidas);   // lo que ya ha salido se descuenta de los días más antiguos
        $salidas -= $quitar;
        if ($n - $quitar > 0) $lotes[] = ['fecha' => $fecha, 'huevos' => $n - $quitar];
    }
    return $lotes;
}

/** Fecha del huevo más antiguo que queda en stock (ver stock_lotes). null si no queda stock. */
function stock_desde(): ?string
{
    return stock_lotes()[0]['fecha'] ?? null;
}

$sumaPuestas  = 'SELECT COALESCE(SUM(huevos), 0) FROM puestas WHERE fecha BETWEEN ? AND ?';
$sumaEntradas = 'SELECT COALESCE(SUM(huevos), 0) FROM entradas WHERE fecha BETWEEN ? AND ?';
const SQL_SALIDAS = 'SELECT COALESCE(SUM(v.huevos), 0) FROM ventas v JOIN compradores c ON c.id = v.comprador_id WHERE v.fecha BETWEEN ? AND ?';

switch ($_GET['tipo'] ?? '') {
    case 'resumen':
        $hoy = date('Y-m-d');
        $lunes = date('Y-m-d', strtotime('monday this week'));
        $domingo = date('Y-m-d', strtotime('sunday this week'));
        responder([
            'hoy'           => escalar($sumaPuestas, [$hoy, $hoy]),
            'semana'        => escalar($sumaPuestas, [$lunes, $domingo]),
            'mes'           => escalar($sumaPuestas, [date('Y-m-01'), date('Y-m-t')]),
            'stock'         => stock(),
            'stock_desde'   => stock_desde(),
            'fecha'         => $hoy,
        ]);

    case 'stock':   // para la vista gráfica del stock (hueveras)
        responder(['stock' => stock(), 'lotes' => stock_lotes(), 'fecha' => date('Y-m-d')]);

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
        ]);

    case 'gastos':
        [$desde, $hasta] = rango();
        $st = db()->prepare('SELECT c.id AS categoria_id, c.nombre AS categoria,
                                    COUNT(g.id) AS n, COALESCE(SUM(g.importe_cent), 0) AS total_cent
                             FROM categorias c JOIN gastos g ON g.categoria_id = c.id
                             WHERE g.fecha BETWEEN ? AND ?
                             GROUP BY c.id ORDER BY total_cent DESC, c.nombre');
        $st->execute([$desde, $hasta]);
        $filas = $st->fetchAll();
        responder([
            'desde' => $desde, 'hasta' => $hasta, 'categorias' => $filas,
            'total_cent' => array_sum(array_column($filas, 'total_cent')),
        ]);

    case 'compradores':
        [$desde, $hasta] = rango();
        $st = db()->prepare('SELECT c.id AS comprador_id, c.nombre AS comprador, c.autoconsumo,
                                    SUM(v.huevos) AS huevos,
                                    SUM(CASE WHEN v.gratis = 1 AND c.autoconsumo = 0 THEN v.huevos ELSE 0 END) AS huevos_gratis,
                                    SUM(v.total_cent) AS ingresos_cent,
                                    (SELECT MAX(u.fecha) FROM ventas u WHERE u.comprador_id = c.id) AS ultima
                             FROM ventas v JOIN compradores c ON c.id = v.comprador_id
                             WHERE v.fecha BETWEEN ? AND ?
                             GROUP BY c.id ORDER BY ingresos_cent DESC, c.nombre');
        $st->execute([$desde, $hasta]);
        $filas = $st->fetchAll();
        $tot = [];
        foreach (['huevos', 'huevos_gratis', 'ingresos_cent'] as $k) {
            $tot[$k] = array_sum(array_column($filas, $k));
        }
        responder(['desde' => $desde, 'hasta' => $hasta, 'compradores' => $filas, 'totales' => $tot]);

    case 'balance':
        [$desde, $hasta] = rango();
        $ingresos = escalar('SELECT COALESCE(SUM(total_cent), 0) FROM ventas WHERE fecha BETWEEN ? AND ?', [$desde, $hasta]);
        $gastos   = escalar('SELECT COALESCE(SUM(importe_cent), 0) FROM gastos WHERE fecha BETWEEN ? AND ?', [$desde, $hasta]);
        $puestos  = escalar($sumaPuestas, [$desde, $hasta]);
        $recibidos = escalar($sumaEntradas, [$desde, $hasta]);
        // Coste por docena puesta (producción propia; los huevos recibidos no cuentan).
        //  - solo gastos:           gastos / docenas puestas
        //  - descontando ingresos:  (gastos − ingresos propios) / docenas puestas, donde los ingresos
        //    propios son la parte de los ingresos proporcional a los huevos puestos frente a los
        //    recibidos: ingresos × puestos / (puestos + recibidos).
        // null si no hay puestas.
        $ingresosPropios = ($puestos + $recibidos) > 0 ? (int) round($ingresos * $puestos / ($puestos + $recibidos)) : 0;
        // Coste del periodo para el coste por docena: los gastos por fecha de compra, salvo los de categorías
        // que se reparten (Pienso, Saneamiento), que cuentan según se consumen (sacos_lib.php). El balance no cambia.
        $repartoCompras = escalar('SELECT COALESCE(SUM(g.importe_cent), 0) FROM gastos g JOIN categorias c ON c.id = g.categoria_id
                                   WHERE c.sacos = 1 AND g.fecha BETWEEN ? AND ?', [$desde, $hasta]);
        $repartoConsumido = coste_repartido($desde, $hasta);
        $coste = $gastos - $repartoCompras + $repartoConsumido;
        $porDocena = fn(int $cent): ?int => $puestos > 0 ? (int) round($cent * 12 / $puestos) : null;
        // Stock al final del periodo (o hoy, si el periodo llega más allá): cuenta como consumo propio.
        $finStock = min($hasta, date('Y-m-d'));
        responder([
            'desde' => $desde, 'hasta' => $hasta,
            'puestos'       => $puestos,
            'recibidos'     => $recibidos,
            // Salidas: vendidos (cobrados), regalados (gratis a otros) y autoconsumo (los comemos nosotros).
            'vendidos'      => escalar(SQL_SALIDAS . ' AND c.autoconsumo = 0 AND v.gratis = 0', [$desde, $hasta]),
            'regalados'     => escalar(SQL_SALIDAS . ' AND c.autoconsumo = 0 AND v.gratis = 1', [$desde, $hasta]),
            'autoconsumo'   => escalar(SQL_SALIDAS . ' AND c.autoconsumo = 1', [$desde, $hasta]),
            'stock_fin'       => max(0, stock($finStock)),
            'stock_fin_fecha' => $finStock,
            'ingresos_cent' => $ingresos,
            'gastos_cent'   => $gastos,
            'balance_cent'  => $ingresos - $gastos,
            'reparto_categorias'     => array_column(categorias_sacos(), 'nombre'),
            'reparto_compras_cent'   => $repartoCompras,
            'reparto_consumido_cent' => $repartoConsumido,
            'coste_cent'             => $coste,
            'coste_docena_cent'      => $porDocena($coste),
            'ingresos_propios_cent'  => $ingresosPropios,
            'coste_neto_docena_cent' => $porDocena($coste - $ingresosPropios),
        ]);

    default:
        error_json('Tipo de informe no válido');
}
