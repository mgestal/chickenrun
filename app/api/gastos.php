<?php
// GET ?desde&hasta&categoria_id   POST {fecha, categoria_id, descripcion, importe_cent, apertura?, kg?, lugar?}
// GET ?accion=lugares → lugares de compra ya usados (los más usados primero), para sugerirlos.
// kg: peso del saco (solo en categorías que se reparten); con él, Informes calcula el índice de conversión del pienso.
// apertura: solo en categorías que se reparten (Pienso, Saneamiento): día en que se abrió; null/'' = en reserva.
// vida_anios y baja: solo en categorías que se amortizan (Inmovilizado): vida útil en años (se guarda en meses) y
// día en que se retiró antes de tiempo (null = sigue en uso). Cada gasto amortizable lleva en la respuesta
// amortizado_cent (hasta hoy), pendiente_cent, fin (último día de su vida útil) y ultimo (fin o baja).
// PUT {id, ...}   DELETE ?id
declare(strict_types=1);
require __DIR__ . '/comun.php';
require __DIR__ . '/sacos_lib.php';
$yo = requerir_admin();

function leer_gasto(array $d, int $id = 0): array
{
    $cat = validar_entero($d['categoria_id'] ?? null, 'categoria_id', 1);
    $st = db()->prepare('SELECT sacos, amortiza FROM categorias WHERE id = ?');
    $st->execute([$cat]);
    $c = $st->fetch();
    if ($c === false) error_json('La categoría no existe');
    $sacos = $c['sacos'];
    $fecha = validar_fecha($d['fecha'] ?? null);
    $vida = null;
    $baja = null;
    if ((int) $c['amortiza']) {
        $anios = $d['vida_anios'] ?? null;
        if (!is_numeric($anios) || (float) $anios < 0.5 || (float) $anios > 50) error_json('Años de vida útil no válidos (entre 0,5 y 50)');
        $vida = (int) round((float) $anios * 12);
        if (($d['baja'] ?? '') !== '' && $d['baja'] !== null) {
            $baja = validar_fecha($d['baja'], 'baja');
            if ($baja < $fecha) error_json('La baja no puede ser anterior a la compra');
            if ($baja > date('Y-m-d')) error_json('La fecha de baja no puede ser futura');
        }
    }
    $kg = null;
    if ((int) $sacos && ($d['kg'] ?? '') !== '' && $d['kg'] !== null) {
        if (!is_numeric($d['kg']) || (float) $d['kg'] <= 0 || (float) $d['kg'] > 5000) error_json('Peso no válido (kg, más de 0 y hasta 5000)');
        $kg = round((float) $d['kg'], 2);
    }
    $apertura = null;
    if ((int) $sacos && ($d['apertura'] ?? '') !== '' && $d['apertura'] !== null) {
        $apertura = validar_fecha($d['apertura'], 'apertura');
        apertura_valida($apertura, $id, $cat);
    }
    return [
        $fecha,
        $cat,
        validar_texto($d['descripcion'] ?? '', 'descripcion', 300, false),
        validar_entero($d['importe_cent'] ?? null, 'importe_cent', 0, 100000000),
        $apertura,
        $vida,
        $baja,
        $kg,
        validar_texto($d['lugar'] ?? '', 'lugar', 80, false),
    ];
}

const SQL_GASTO = 'SELECT g.*, c.nombre AS categoria, c.sacos, c.amortiza, c.vida_anios, u.nombre AS autor, u.emoji AS autor_emoji
                   FROM gastos g JOIN categorias c ON c.id = g.categoria_id LEFT JOIN usuarios u ON u.id = g.usuario_id';

/** Añade los datos de amortización a un gasto de una categoría que se amortiza. */
function con_amortizacion(array $g): array
{
    if (!(int) $g['amortiza']) return $g;
    $a = amort_preparar($g);
    $hecho = (int) round(amortizado($a, date('Y-m-d')));
    return $g + ['vida_efectiva_meses' => $a['vida_meses'], 'fin' => $a['fin'], 'ultimo' => $a['ultimo'],
                 'amortizado_cent' => $hecho, 'pendiente_cent' => $a['importe_cent'] - $hecho];
}

function gasto(int $id): array
{
    $st = db()->prepare(SQL_GASTO . ' WHERE g.id = ?');
    $st->execute([$id]);
    return con_amortizacion($st->fetch() ?: error_json('Gasto no encontrado', 404));
}

switch (metodo()) {
    case 'GET':
        if (($_GET['accion'] ?? '') === 'lugares') {
            responder(db()->query("SELECT lugar FROM gastos WHERE lugar <> '' GROUP BY lugar COLLATE NOCASE
                                   ORDER BY COUNT(*) DESC, MAX(fecha) DESC LIMIT 30")->fetchAll(PDO::FETCH_COLUMN));
        }
        $where = [];
        $args = [];
        if ($v = fecha_opcional('desde')) { $where[] = 'g.fecha >= ?'; $args[] = $v; }
        if ($v = fecha_opcional('hasta')) { $where[] = 'g.fecha <= ?'; $args[] = $v; }
        if (($_GET['categoria_id'] ?? '') !== '') {
            $where[] = 'g.categoria_id = ?';
            $args[] = validar_entero($_GET['categoria_id'], 'categoria_id', 1);
        }
        $sql = SQL_GASTO
             . ($where ? ' WHERE ' . implode(' AND ', $where) : '')
             . ' ORDER BY g.fecha DESC, g.id DESC' . ($where ? '' : ' LIMIT 50');
        $st = db()->prepare($sql);
        $st->execute($args);
        responder(array_map('con_amortizacion', $st->fetchAll()));

    case 'POST':
        $v = leer_gasto(cuerpo_json());
        $v[] = $yo['id'];
        db()->prepare('INSERT INTO gastos(fecha, categoria_id, descripcion, importe_cent, apertura, vida_meses, baja, kg, lugar, usuario_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')->execute($v);
        responder(gasto((int) db()->lastInsertId()), 201);

    case 'PUT':
        $d = cuerpo_json();
        $id = validar_entero($d['id'] ?? null, 'id', 1);
        gasto($id);
        $v = leer_gasto($d, $id);
        $v[] = $id;
        db()->prepare('UPDATE gastos SET fecha = ?, categoria_id = ?, descripcion = ?, importe_cent = ?, apertura = ?, vida_meses = ?, baja = ?, kg = ?, lugar = ? WHERE id = ?')->execute($v);
        responder(gasto($id));

    case 'DELETE':
        $st = db()->prepare('DELETE FROM gastos WHERE id = ?');
        $st->execute([id_param()]);
        if ($st->rowCount() === 0) error_json('Gasto no encontrado', 404);
        responder(['ok' => true]);

    default:
        metodo_no_permitido();
}
