<?php
// Sacos (solo administradores): gastos que se reparten según se consumen (Pienso, Saneamiento…; ver sacos_lib.php).
// GET → {hoy, lineas: [{categoria_id, categoria, saco_dias, sacos: [...], reserva: [...], media | null}]}
//   sacos: abiertos alguna vez, del más reciente al más antiguo, con huevos puestos mientras duraron
//   y coste por docena (el que está en uso, con lo repartido hasta hoy).
// POST {id, apertura?} → abre un saco de la reserva (apertura = hoy por defecto).
// PUT {categoria_id, saco_dias} → duración prevista mientras la categoría no tenga ningún saco terminado.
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
    $st = db()->prepare('SELECT id, fecha, descripcion, importe_cent FROM gastos
                         WHERE categoria_id = ? AND apertura IS NULL ORDER BY fecha, id');
    $st->execute([$c['id']]);
    return [
        'categoria_id' => (int) $c['id'],
        'categoria' => $c['nombre'],
        'saco_dias' => (int) $c['saco_dias'],
        'sacos' => array_reverse($sacos),
        'reserva' => $st->fetchAll(),
        'media' => $terminados ? [
            'sacos' => $terminados,
            'dias' => round($dias / $terminados, 1),
            'coste_docena_cent' => $huevos ? (int) round($cent * 12 / $huevos) : null,
        ] : null,
    ];
}

switch (metodo()) {
    case 'GET':
        responder(['hoy' => date('Y-m-d'), 'lineas' => array_map('linea', categorias_sacos())]);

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
