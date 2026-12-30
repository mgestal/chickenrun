<?php
// Tareas periódicas del gallinero: cada cuánto tocan y cuándo se hicieron por última vez (tabla tareas_hechas).
// El periodo está en Ajustes → Gallinero (0 = sin recordatorio). De las que se marcan, solo las limpiezas salen en el diario.
// La revisión de stock es solo para administradores y no se marca: cuenta la última guardada (tabla revisiones, revision_lib.php).
declare(strict_types=1);
require_once __DIR__ . '/sacos_lib.php';   // dias_entre()
require_once __DIR__ . '/revision_lib.php';   // ultima_revision()

const TAREAS = [
    'limpieza' => ['nombre' => 'Limpiar el gallinero', 'emoji' => '🧹', 'unidad' => 'meses', 'ajuste' => 'tarea_limpieza_meses'],
    'agua'     => ['nombre' => 'Revisar el agua', 'emoji' => '💧', 'unidad' => 'dias', 'ajuste' => 'tarea_agua_dias'],
    'comida'   => ['nombre' => 'Revisar la comida', 'emoji' => '🌽', 'unidad' => 'dias', 'ajuste' => 'tarea_comida_dias'],
    'stock'    => ['nombre' => 'Revisar el stock', 'emoji' => '🔎', 'unidad' => 'meses', 'ajuste' => 'tarea_stock_meses', 'admin' => true],
];
const SQL_TAREA_HECHA = 'SELECT t.*, u.nombre AS autor, u.emoji AS autor_emoji FROM tareas_hechas t LEFT JOIN usuarios u ON u.id = t.usuario_id';

/** Día en que vuelve a tocar: $n días o meses después (31 de diciembre + 2 meses = último día de febrero). */
function tarea_proxima(string $fecha, int $n, string $unidad): string
{
    if ($unidad === 'dias') return date('Y-m-d', strtotime("$fecha +$n days"));
    $mes = strtotime(substr($fecha, 0, 7) . "-01 +$n months");
    return date('Y-m-', $mes) . str_pad((string) min((int) substr($fecha, 8), (int) date('t', $mes)), 2, '0', STR_PAD_LEFT);
}

/** Tareas con recordatorio (con $admin, también las suyas): [{tarea, nombre, emoji, cada, unidad, ultima {id, fecha, nota, usuario_id, autor…} | null, toca | null, faltan | null}].
 *  faltan: días hasta que toque (0 = hoy, negativo = con retraso); null si nunca se ha hecho (toca ya). */
function tareas_estado(bool $admin): array
{
    $aj = ajustes();
    $out = [];
    foreach (TAREAS as $clave => $t) {
        $cada = (int) $aj[$t['ajuste']];
        if (!$cada || (!empty($t['admin']) && !$admin)) continue;
        if ($clave === 'stock') {
            $u = ultima_revision();
        } else {
            $st = db()->prepare(SQL_TAREA_HECHA . ' WHERE t.tarea = ? ORDER BY t.fecha DESC LIMIT 1');
            $st->execute([$clave]);
            $u = $st->fetch() ?: null;
        }
        $toca = $u ? tarea_proxima($u['fecha'], $cada, $t['unidad']) : null;
        $out[] = ['tarea' => $clave, 'nombre' => $t['nombre'], 'emoji' => $t['emoji'], 'cada' => $cada, 'unidad' => $t['unidad'],
                  'ultima' => $u, 'toca' => $toca, 'faltan' => $toca ? dias_entre(date('Y-m-d'), $toca) : null];
    }
    return $out;
}

/** Limpiezas apuntadas en [desde, hasta], para el diario. */
function limpiezas(string $desde, string $hasta): array
{
    $st = db()->prepare(SQL_TAREA_HECHA . " WHERE t.tarea = 'limpieza' AND t.fecha BETWEEN ? AND ? ORDER BY t.fecha");
    $st->execute([$desde, $hasta]);
    return $st->fetchAll();
}
