<?php
// Precio de los huevos en el supermercado y ahorro del gallinero frente a comprarlos (F02).
// Se apunta a mano en Ajustes → Ventas: el precio por docena de los camperos, con la fecha desde la que vale, y la
// talla M como un porcentaje de ese precio. Se guarda en ajustes (super_precios, super_m_pct y super_revisado).
declare(strict_types=1);

// Precios de partida: Mercadona, según super.facua.org (26 dic 2026). La M: 2,85 € ÷ 3,35 € = 85 %.
const SUPER_PRECIOS  = [['desde' => '2026-07-03', 'cent' => 335]];
const SUPER_M_PCT    = 85;
const SUPER_REVISADO = '2026-12-26';

/** {precios: [{desde, cent}] por fecha, m_pct, revisado}: lo guardado o, si no hay nada, los precios de partida. */
function super_precios(): array
{
    $a = ajustes();
    return ['precios'  => json_decode($a['super_precios'] ?? '', true) ?: SUPER_PRECIOS,
            'm_pct'    => (int) ($a['super_m_pct'] ?? SUPER_M_PCT),
            'revisado' => $a['super_revisado'] ?? SUPER_REVISADO];
}

/** Precio por docena de los camperos en $fecha, en céntimos. Antes del primer precio apuntado vale ese primero. */
function super_precio(array $precios, string $fecha): int
{
    $cent = $precios[0]['cent'];
    foreach ($precios as $p) if ($p['desde'] <= $fecha) $cent = $p['cent'];
    return $cent;
}

/** Guarda que desde $desde los camperos cuestan $cent: los precios anteriores se conservan y los posteriores se quitan. */
function poner_super_precio(int $cent, string $desde, int $mPct): void
{
    if ($desde > date('Y-m-d')) throw new ErrorRegla('El precio de supermercado no puede empezar en el futuro', 400);
    $precios = array_values(array_filter(super_precios()['precios'], fn($p) => $p['desde'] < $desde));
    if (!$precios || end($precios)['cent'] !== $cent) $precios[] = ['desde' => $desde, 'cent' => $cent];
    poner_ajuste('super_precios', json_encode($precios));
    poner_ajuste('super_m_pct', (string) $mPct);
    poner_ajuste('super_revisado', date('Y-m-d'));
}

/**
 * Lo que habría costado comprar los huevos propios que salieron en el periodo, al precio de supermercado del día de cada
 * salida: {comidos|regalados: {huevos, camperos_cent, m_cent}}, más los precios por docena al final del periodo.
 * El ahorro es eso menos lo que costó producirlos (coste según consumo × esos huevos ÷ puestos) o, contando todo el
 * gallinero, menos el coste − los ingresos de huevos propios. $salidas: filas de ventas con
 * {id, fecha, huevos, gratis, autoconsumo, descarte}; $sim: stock_simular(), para el origen real de cada una.
 */
function super_compra(array $salidas, array $sim, string $hasta): array
{
    ['precios' => $precios, 'm_pct' => $mPct, 'revisado' => $revisado] = super_precios();
    $precioM = fn(int $cent): int => (int) round($cent * $mPct / 100);
    $r = array_fill_keys(['comidos', 'regalados'], ['huevos' => 0, 'camperos_cent' => 0.0, 'm_cent' => 0.0]);
    foreach ($salidas as $v) {
        if ($v['descarte'] || (!$v['autoconsumo'] && !$v['gratis'])) continue;
        $n = $sim['salidas'][(int) $v['id']]['propios'] ?? (int) $v['huevos'];
        $cent = super_precio($precios, $v['fecha']);
        $x = &$r[$v['autoconsumo'] ? 'comidos' : 'regalados'];
        $x['huevos'] += $n;
        $x['camperos_cent'] += $n * $cent / 12;
        $x['m_cent'] += $n * $precioM($cent) / 12;
        unset($x);
    }
    foreach ($r as &$x) foreach (['camperos_cent', 'm_cent'] as $k) $x[$k] = (int) round($x[$k]);
    unset($x);
    $cent = super_precio($precios, $hasta);
    return $r + ['camperos_docena_cent' => $cent, 'm_docena_cent' => $precioM($cent), 'revisado' => $revisado];
}
