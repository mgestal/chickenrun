<?php
// Sacos (solo administradores): gastos que se reparten según se consumen (Pienso, Saneamiento…; ver sacos_lib.php).
// GET → {hoy, lineas: [{categoria_id, categoria, saco_dias, sacos: [...], reserva: [...], media | null}]}
//   sacos: abiertos alguna vez, del más reciente al más antiguo, con huevos puestos mientras duraron
//   y coste por docena (el que está en uso, con lo repartido hasta hoy). prevision: prevision_sacos().
// POST {id, apertura?} → abre un saco de la reserva (apertura = hoy por defecto).
// PUT {categoria_id, saco_dias} → duración prevista mientras la categoría no tenga ningún saco terminado.
// La respuesta del GET lleva también inmovilizado (pantalla Almacén): {categorias: [{id, nombre, vida_anios}],
//   elementos: [gasto + vida_efectiva_meses, fin, ultimo, amortizado_cent, pendiente_cent, cuota_mes_cent, activo],
//   totales: {compra_cent, amortizado_cent, pendiente_cent, cuota_mes_cent}} (el más reciente primero).
declare(strict_types=1);
require __DIR__ . '/comun.php';
require __DIR__ . '/sacos_lib.php';
requerir_admin();

function linea(array $c): array
{
    $hoy = date('Y-m-d');
    $sacos = sacos_linea((int) $c['id'], (int) $c['saco_dias']);
    $dias = $cent = $huevos = 0;
    foreach ($sacos as &$s) {
        $s['huevos'] = huevos_puestos($s['apertura'], $s['cierre'] ?? $hoy);
        // Lo gastado: todo el saco si está terminado; la parte de hasta hoy si está en uso.
        $s['consumido_cent'] = $s['en_uso'] ? coste_sacos([$s], $s['apertura'], $hoy) : $s['importe_cent'];
        $s['coste_docena_cent'] = $s['huevos'] ? (int) round($s['consumido_cent'] * 12 / $s['huevos']) : null;
        if (!$s['en_uso']) {
            $dias += $s['dias'];
            $cent += $s['importe_cent'];
            $huevos += $s['huevos'];
        }
    }
    unset($s);
    $terminados = count($sacos) - ($sacos ? 1 : 0);
    $st = db()->prepare('SELECT id, fecha, descripcion, importe_cent, kg, lugar FROM gastos
                         WHERE categoria_id = ? AND apertura IS NULL ORDER BY fecha, id');
    $st->execute([$c['id']]);
    return [
        'categoria_id' => (int) $c['id'],
        'categoria' => $c['nombre'],
        'saco_dias' => (int) $c['saco_dias'],
        'pienso' => strcasecmp($c['nombre'], CATEGORIA_PIENSO) === 0,
        'sacos' => array_reverse($sacos),
        'reserva' => $st->fetchAll(),
        'prevision' => prevision_sacos($c),
        'media' => $terminados ? [
            'sacos' => $terminados,
            'dias' => round($dias / $terminados, 1),
            'coste_docena_cent' => $huevos ? (int) round($cent * 12 / $huevos) : null,
        ] : null,
    ];
}

/** Inmovilizado: cada elemento con lo amortizado hasta hoy, lo pendiente y lo que se amortiza al mes. */
function inmovilizado(): array
{
    $hoy = date('Y-m-d');
    $cats = db()->query('SELECT id, nombre, vida_anios FROM categorias WHERE amortiza = 1 ORDER BY id')->fetchAll();
    $st = db()->query('SELECT g.*, c.nombre AS categoria, c.vida_anios, 1 AS amortiza, u.nombre AS autor, u.emoji AS autor_emoji
                       FROM gastos g JOIN categorias c ON c.id = g.categoria_id LEFT JOIN usuarios u ON u.id = g.usuario_id
                       WHERE c.amortiza = 1 ORDER BY g.fecha DESC, g.id DESC');
    $el = [];
    $t = ['compra_cent' => 0, 'amortizado_cent' => 0, 'pendiente_cent' => 0, 'cuota_mes_cent' => 0];
    foreach ($st->fetchAll() as $g) {
        $a = amort_preparar($g);
        $hecho = (int) round(amortizado($a, $hoy));
        $activo = $a['fecha'] <= $hoy && $hoy < $a['ultimo'];
        $cuota = $activo ? (int) round($a['importe_cent'] / $a['vida_meses']) : 0;
        $el[] = $g + ['vida_efectiva_meses' => $a['vida_meses'], 'fin' => $a['fin'], 'ultimo' => $a['ultimo'],
                      'amortizado_cent' => $hecho, 'pendiente_cent' => $a['importe_cent'] - $hecho,
                      'cuota_mes_cent' => $cuota, 'activo' => $activo];
        $t['compra_cent'] += $a['importe_cent'];
        $t['amortizado_cent'] += $hecho;
        $t['pendiente_cent'] += $a['importe_cent'] - $hecho;
        $t['cuota_mes_cent'] += $cuota;
    }
    return ['categorias' => $cats, 'elementos' => $el, 'totales' => $t];
}

switch (metodo()) {
    case 'GET':
        responder(['hoy' => date('Y-m-d'), 'lineas' => array_map('linea', categorias_sacos()), 'inmovilizado' => inmovilizado()]);

    case 'POST':
        $d = cuerpo_json();
        $id = validar_entero($d['id'] ?? null, 'id', 1);
        $apertura = isset($d['apertura']) ? validar_fecha($d['apertura'], 'apertura') : date('Y-m-d');
        $st = db()->prepare('SELECT g.apertura, g.categoria_id FROM gastos g JOIN categorias c ON c.id = g.categoria_id WHERE g.id = ? AND c.sacos = 1');
        $st->execute([$id]);
        $act = $st->fetch() ?: error_json('Saco no encontrado', 404);
        if ($act['apertura'] !== null) error_json('Ese saco ya está abierto', 409);
        apertura_valida($apertura, $id, (int) $act['categoria_id']);
        db()->prepare('UPDATE gastos SET apertura = ? WHERE id = ?')->execute([$apertura, $id]);
        responder(['ok' => true]);

    case 'PUT':
        $d = cuerpo_json();
        $cat = validar_entero($d['categoria_id'] ?? null, 'categoria_id', 1);
        $dias = validar_entero($d['saco_dias'] ?? null, 'saco_dias', 1, 365);
        $st = db()->prepare('UPDATE categorias SET saco_dias = ? WHERE id = ? AND sacos = 1');
        $st->execute([$dias, $cat]);
        if ($st->rowCount() === 0 && !db()->query('SELECT 1 FROM categorias WHERE sacos = 1 AND id = ' . $cat)->fetchColumn()) {
            error_json('Categoría no encontrada', 404);
        }
        responder(['ok' => true]);

    default:
        metodo_no_permitido();
}
