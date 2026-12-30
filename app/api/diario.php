<?php
// Diario del gallinero (solo administradores). Ver diario_lib.php.
// GET ?desde&hasta → {entradas, primera (fecha de la entrada más antigua, para la navegación)}
// POST {fecha, texto}   PUT {id, fecha, texto}   DELETE ?id   (solo las notas; las automáticas se cambian en su origen)
declare(strict_types=1);
require __DIR__ . '/comun.php';
require __DIR__ . '/diario_lib.php';
$yo = requerir_admin();

function leer_nota(array $d): array
{
    $fecha = validar_fecha($d['fecha'] ?? null);
    if ($fecha > date('Y-m-d')) error_json('No se pueden apuntar notas en el futuro');
    return [$fecha, validar_texto($d['texto'] ?? '', 'texto', 1200)];
}

function nota(int $id): array
{
    $st = db()->prepare('SELECT * FROM diario WHERE id = ?');
    $st->execute([$id]);
    return $st->fetch() ?: error_json('Nota no encontrada', 404);
}

switch (metodo()) {
    case 'GET':
        $desde = fecha_opcional('desde') ?? date('Y-m-01');
        $hasta = fecha_opcional('hasta') ?? date('Y-m-t');
        if ($desde > $hasta) error_json("'desde' es posterior a 'hasta'");
        $primera = db()->query("SELECT MIN(f) FROM (SELECT MIN(fecha) AS f FROM diario UNION ALL SELECT MIN(fecha) FROM gallinas UNION ALL SELECT MIN(llegada) FROM gallos
                                UNION ALL SELECT MIN(apertura) FROM gastos WHERE categoria_id IN (SELECT id FROM categorias WHERE sacos = 1)
                                UNION ALL SELECT MIN(fecha) FROM tareas_hechas WHERE tarea = 'limpieza'
                                UNION ALL SELECT MIN(fecha) FROM revisiones
                                UNION ALL SELECT MIN(fecha) FROM ventas WHERE comprador_id IN (SELECT id FROM compradores WHERE descarte = 1))")
            ->fetchColumn();
        responder(['entradas' => diario_entradas($desde, $hasta), 'primera' => $primera ?: null]);

    case 'POST':
        [$fecha, $texto] = leer_nota(cuerpo_json());
        db()->prepare('INSERT INTO diario(fecha, texto, usuario_id, creado) VALUES (?, ?, ?, ?)')
            ->execute([$fecha, $texto, $yo['id'], date('Y-m-d H:i:s')]);
        responder(nota((int) db()->lastInsertId()), 201);

    case 'PUT':
        $d = cuerpo_json();
        $id = validar_entero($d['id'] ?? null, 'id', 1);
        nota($id);
        [$fecha, $texto] = leer_nota($d);
        db()->prepare('UPDATE diario SET fecha = ?, texto = ? WHERE id = ?')->execute([$fecha, $texto, $id]);
        responder(nota($id));

    case 'DELETE':
        $st = db()->prepare('DELETE FROM diario WHERE id = ?');
        $st->execute([id_param()]);
        if ($st->rowCount() === 0) error_json('Nota no encontrada', 404);
        responder(['ok' => true]);

    default:
        metodo_no_permitido();
}
