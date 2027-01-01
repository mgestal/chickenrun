<?php
// Censo de gallinas (gallinas_lib.php). Verlo, todos; apuntar altas y bajas, solo los administradores.
// GET ?desde&hasta → {hoy, movimientos, gallos, motivos} y, si se da el periodo: tasa, dias (tasa_por_dia), hitos (hitos_puesta) semana (puesta_por_dia_semana: último año), control (control_puesta), tendencia (tendencia_puesta) y reparto (reparto_puesta: último año)
// GET ?lotes=1 → {lotes, gallos (los que siguen)}: lotes_gallinas(), para la edad
// POST {fecha, tipo: alta|baja, cantidad > 0, motivo, descripcion?, importe_cent?}   PUT {id, ...}   DELETE ?id
// importe_cent: solo en las altas por compra; crea (o cambia, o borra) el gasto de la categoría Gallinas.
declare(strict_types=1);
require __DIR__ . '/comun.php';
require __DIR__ . '/diario_lib.php';   // incluye gallinas_lib.php
$yo = requerir_sesion();
if (metodo() !== 'GET' && !$yo['admin']) {
    error_json('Solo los administradores pueden apuntar altas y bajas de gallinas', 403);
}

function leer_movimiento(array $d): array
{
    $fecha = validar_fecha($d['fecha'] ?? null);
    if ($fecha > date('Y-m-d')) error_json('No se pueden apuntar movimientos en el futuro');
    $tipo = $d['tipo'] ?? '';
    if (!in_array($tipo, ['alta', 'baja'], true)) error_json("Campo 'tipo': usa alta o baja");
    $n = validar_entero($d['cantidad'] ?? null, 'cantidad', 1, 10000);
    $motivos = $tipo === 'alta' ? MOTIVOS_ALTA : MOTIVOS_BAJA;
    $motivo = $d['motivo'] ?? '';
    if (!is_string($motivo) || !isset($motivos[$motivo])) error_json('Motivo no válido');
    $importe = null;
    if ($tipo === 'alta' && $motivo === 'compra' && ($d['importe_cent'] ?? null) !== null && $d['importe_cent'] !== '') {
        $importe = validar_entero($d['importe_cent'], 'importe_cent', 0, 100000000);
    }
    return ['fecha' => $fecha, 'cantidad' => $tipo === 'alta' ? $n : -$n, 'motivo' => $motivo,
            'descripcion' => validar_texto($d['descripcion'] ?? '', 'descripcion', 1200, false), 'importe' => $importe];
}

function movimiento(int $id): array
{
    $st = db()->prepare(SQL_GALLINAS . ' WHERE g.id = ?');
    $st->execute([$id]);
    $m = $st->fetch() ?: error_json('Movimiento no encontrado', 404);
    $m['cantidad'] = (int) $m['cantidad'];
    $m['motivo_txt'] = motivo_gallinas($m);
    return $m;
}

/** Id de la categoría de gastos de las gallinas (la crea si no existe). */
function categoria_gallinas(): int
{
    $st = db()->prepare('SELECT id FROM categorias WHERE nombre = ? COLLATE NOCASE');
    $st->execute([CATEGORIA_GALLINAS]);
    $id = $st->fetchColumn();
    if ($id) return (int) $id;
    db()->prepare('INSERT INTO categorias(nombre) VALUES (?)')->execute([CATEGORIA_GALLINAS]);
    return (int) db()->lastInsertId();
}

/** Recorta un texto UTF-8 a $max bytes sin partir caracteres (gastos.php limita la descripción a 300 bytes). */
function recortar(string $s, int $max): string
{
    $s = substr($s, 0, $max);
    while ($s !== '' && !preg_match('//u', $s)) $s = substr($s, 0, -1);
    return $s;
}

/** Crea, cambia o borra el gasto de la compra según el movimiento. Devuelve el gasto_id resultante. */
function sincronizar_gasto(array $m, ?int $gastoId, int $uid): ?int
{
    if ($m['importe'] === null) {
        if ($gastoId) db()->prepare('DELETE FROM gastos WHERE id = ?')->execute([$gastoId]);
        return null;
    }
    $n = $m['cantidad'];
    $desc = 'Compra de ' . $n . ($n === 1 ? ' gallina' : ' gallinas') . ($m['descripcion'] !== '' ? ': ' . $m['descripcion'] : '');
    if ($gastoId) {
        $st = db()->prepare('UPDATE gastos SET fecha = ?, descripcion = ?, importe_cent = ? WHERE id = ?');
        $st->execute([$m['fecha'], recortar($desc, 300), $m['importe'], $gastoId]);
        if ($st->rowCount()) return $gastoId;          // si lo borraron desde Gastos, se crea otro
    }
    db()->prepare('INSERT INTO gastos(fecha, categoria_id, descripcion, importe_cent, usuario_id) VALUES (?, ?, ?, ?, ?)')
        ->execute([$m['fecha'], categoria_gallinas(), recortar($desc, 300), $m['importe'], $uid]);
    return (int) db()->lastInsertId();
}

/** Ejecuta un cambio en una transacción y comprueba que el censo no quede en negativo ningún día. */
function en_transaccion(callable $f): mixed
{
    db()->exec('BEGIN IMMEDIATE');
    try {
        $r = $f();
        $error = error_censo();
    } catch (Throwable $e) {
        db()->exec('ROLLBACK');
        throw $e;
    }
    if ($error !== null) {
        db()->exec('ROLLBACK');
        error_json($error, 409);
    }
    db()->exec('COMMIT');
    return $r;
}

switch (metodo()) {
    case 'GET':
        if (!empty($_GET['lotes'])) responder(['lotes' => lotes_gallinas(), 'gallos' => array_values(array_filter(gallos(), fn($g) => !$g['baja']))]);
        $r = ['hoy' => gallinas_en(), 'movimientos' => movimientos_gallinas(), 'gallos' => gallos(),
              'motivos' => ['alta' => MOTIVOS_ALTA, 'baja' => MOTIVOS_BAJA]];
        $desde = fecha_opcional('desde');
        $hasta = fecha_opcional('hasta');
        if ($desde && $hasta) $r += ['tasa' => tasa_puesta($desde, $hasta), 'dias' => tasa_por_dia($desde, $hasta), 'hitos' => hitos_puesta($desde, $hasta),
                                    'semana' => puesta_por_dia_semana(), 'control' => control_puesta($desde, $hasta), 'reparto' => reparto_puesta(),
                                    'tendencia' => tendencia_puesta()];
        responder($r);

    case 'POST':
        $m = leer_movimiento(cuerpo_json());
        $id = en_transaccion(function () use ($m, $yo) {
            $gasto = sincronizar_gasto($m, null, $yo['id']);
            db()->prepare('INSERT INTO gallinas(fecha, cantidad, motivo, descripcion, gasto_id, usuario_id) VALUES (?, ?, ?, ?, ?, ?)')
                ->execute([$m['fecha'], $m['cantidad'], $m['motivo'], $m['descripcion'], $gasto, $yo['id']]);
            return (int) db()->lastInsertId();
        });
        responder(movimiento($id) + ['hoy' => gallinas_en()], 201);

    case 'PUT':
        $d = cuerpo_json();
        $id = validar_entero($d['id'] ?? null, 'id', 1);
        $antes = movimiento($id);
        $m = leer_movimiento($d);
        en_transaccion(function () use ($m, $id, $antes, $yo) {
            $gasto = sincronizar_gasto($m, $antes['gasto_id'] ? (int) $antes['gasto_id'] : null, $yo['id']);
            db()->prepare('UPDATE gallinas SET fecha = ?, cantidad = ?, motivo = ?, descripcion = ?, gasto_id = ? WHERE id = ?')
                ->execute([$m['fecha'], $m['cantidad'], $m['motivo'], $m['descripcion'], $gasto, $id]);
        });
        responder(movimiento($id) + ['hoy' => gallinas_en()]);

    case 'DELETE':
        $antes = movimiento(id_param());
        en_transaccion(function () use ($antes) {
            db()->prepare('DELETE FROM gallinas WHERE id = ?')->execute([$antes['id']]);
            if ($antes['gasto_id']) db()->prepare('DELETE FROM gastos WHERE id = ?')->execute([$antes['gasto_id']]);
        });
        responder(['ok' => true, 'hoy' => gallinas_en()]);

    default:
        metodo_no_permitido();
}
