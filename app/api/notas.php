<?php
// Notas del gallinero, sin fecha (Calendario → Notas). Leerlas, todos; cambiarlas, solo los administradores.
// GET → {notas: [{id, titulo, texto, cambiado, autor, autor_emoji}]}, la última que cambió primero
// POST {titulo, texto}   PUT {id, titulo, texto}   DELETE ?id
declare(strict_types=1);
require __DIR__ . '/comun.php';
$yo = requerir_sesion();
if (metodo() !== 'GET' && !$yo['admin']) {
    error_json('Solo los administradores pueden cambiar las notas', 403);
}

/** [titulo, texto] del formulario. */
function leer_nota(array $d): array
{
    return [validar_texto($d['titulo'] ?? '', 'titulo', 320), validar_texto($d['texto'] ?? '', 'texto', 20000)];
}

function notas(): array
{
    return db()->query('SELECT n.id, n.titulo, n.texto, n.cambiado, u.nombre AS autor, u.emoji AS autor_emoji
                        FROM notas n LEFT JOIN usuarios u ON u.id = n.usuario_id ORDER BY n.cambiado DESC, n.id DESC')->fetchAll();
}

switch (metodo()) {
    case 'GET':
        responder(['notas' => notas()]);

    case 'POST':
        db()->prepare('INSERT INTO notas(titulo, texto, usuario_id, cambiado) VALUES (?, ?, ?, ?)')
            ->execute([...leer_nota(cuerpo_json()), $yo['id'], date('Y-m-d H:i:s')]);
        responder(['id' => (int) db()->lastInsertId()], 201);

    case 'PUT':
        $d = cuerpo_json();
        $id = validar_entero($d['id'] ?? null, 'id', 1);
        $st = db()->prepare('UPDATE notas SET titulo = ?, texto = ?, cambiado = ? WHERE id = ?');
        $st->execute([...leer_nota($d), date('Y-m-d H:i:s'), $id]);
        if ($st->rowCount() === 0) error_json('Nota no encontrada', 404);
        responder(['id' => $id]);

    case 'DELETE':
        $st = db()->prepare('DELETE FROM notas WHERE id = ?');
        $st->execute([id_param()]);
        if ($st->rowCount() === 0) error_json('Nota no encontrada', 404);
        responder(['ok' => true]);

    default:
        metodo_no_permitido();
}
