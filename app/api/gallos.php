<?php
// Gallos (gallinas_lib.php): uno por fila, aparte del censo de gallinas. Verlos, todos; cambiarlos, solo los administradores.
// GET → {gallos, motivos (de baja)}   POST {nombre?, llegada, descripcion?, baja?, motivo_baja?}   PUT {id, ...}   DELETE ?id
declare(strict_types=1);
require __DIR__ . '/comun.php';
require_once __DIR__ . '/gallinas_lib.php';
$yo = requerir_sesion();
if (metodo() !== 'GET' && !$yo['admin']) {
    error_json('Solo los administradores pueden apuntar gallos', 403);
}

/** Valores del formulario, en el orden de las columnas: nombre, llegada, descripcion, baja, motivo_baja. */
function leer_gallo(array $d): array
{
    $llegada = validar_fecha($d['llegada'] ?? null, 'llegada');
    if ($llegada > date('Y-m-d')) error_json('El gallo no puede llegar en el futuro');
    $baja = ($d['baja'] ?? '') === '' ? null : validar_fecha($d['baja'], 'baja');
    $motivo = null;
    if ($baja !== null) {
        if ($baja > date('Y-m-d')) error_json('La baja no puede ser en el futuro');
        if ($baja < $llegada) error_json('La baja no puede ser anterior a la llegada');
        $motivo = $d['motivo_baja'] ?? '';
        if (!is_string($motivo) || !isset(MOTIVOS_BAJA[$motivo])) error_json('Motivo no válido');
    }
    return [validar_texto($d['nombre'] ?? '', 'nombre', 160, false), $llegada,
            validar_texto($d['descripcion'] ?? '', 'descripcion', 1200, false), $baja, $motivo];
}

function gallo(int $id): array
{
    foreach (gallos() as $g) if ($g['id'] === $id) return $g;
    error_json('Gallo no encontrado', 404);
}

switch (metodo()) {
    case 'GET':
        responder(['gallos' => gallos(), 'motivos' => MOTIVOS_BAJA]);

    case 'POST':
        $v = leer_gallo(cuerpo_json());
        db()->prepare('INSERT INTO gallos(nombre, llegada, descripcion, baja, motivo_baja, usuario_id) VALUES (?, ?, ?, ?, ?, ?)')
            ->execute([...$v, $yo['id']]);
        responder(gallo((int) db()->lastInsertId()), 201);

    case 'PUT':
        $d = cuerpo_json();
        $id = gallo(validar_entero($d['id'] ?? null, 'id', 1))['id'];
        db()->prepare('UPDATE gallos SET nombre = ?, llegada = ?, descripcion = ?, baja = ?, motivo_baja = ? WHERE id = ?')
            ->execute([...leer_gallo($d), $id]);
        responder(gallo($id));

    case 'DELETE':
        db()->prepare('DELETE FROM gallos WHERE id = ?')->execute([gallo(id_param())['id']]);
        responder(['ok' => true]);

    default:
        metodo_no_permitido();
}
