<?php
// GET → [{id, nombre, sacos, amortiza, vida_anios, pienso, usos}]   POST {nombre}   PUT {id, nombre}, {id, vida_anios} o
// {id, pienso: bool} (categoría de sacos que es pienso: cuenta en el índice de conversión)
// (vida útil por defecto de una categoría que se amortiza)   DELETE ?id (solo si no está en uso)
declare(strict_types=1);
require __DIR__ . '/comun.php';
requerir_admin();

function nombre_libre(string $nombre, int $excepto = 0): void
{
    $st = db()->prepare('SELECT 1 FROM categorias WHERE nombre = ? COLLATE NOCASE AND id <> ?');
    $st->execute([$nombre, $excepto]);
    if ($st->fetchColumn()) error_json("Ya existe la categoría «{$nombre}»", 409);
}

switch (metodo()) {
    case 'GET':
        responder(db()->query('SELECT c.id, c.nombre, c.sacos, c.amortiza, c.vida_anios, c.pienso, COUNT(g.id) AS usos
                               FROM categorias c LEFT JOIN gastos g ON g.categoria_id = c.id
                               GROUP BY c.id ORDER BY c.nombre COLLATE NOCASE')->fetchAll());

    case 'POST':
        $d = cuerpo_json();
        $nombre = validar_texto($d['nombre'] ?? null, 'nombre', 60);
        nombre_libre($nombre);
        db()->prepare('INSERT INTO categorias(nombre) VALUES (?)')->execute([$nombre]);
        responder(['id' => (int) db()->lastInsertId(), 'nombre' => $nombre], 201);

    case 'PUT':
        $d = cuerpo_json();
        $id = validar_entero($d['id'] ?? null, 'id', 1);
        if (array_key_exists('pienso', $d)) {
            $p = validar_bool($d['pienso']);
            $st = db()->prepare('UPDATE categorias SET pienso = ? WHERE id = ? AND sacos = 1');
            $st->execute([$p, $id]);
            if ($st->rowCount() === 0) error_json('Solo las categorías que van en sacos pueden ser pienso', 404);
            responder(['id' => $id, 'pienso' => (bool) $p]);
        }
        if (array_key_exists('vida_anios', $d)) {
            $anios = $d['vida_anios'];
            if (!is_numeric($anios) || (float) $anios < 0.5 || (float) $anios > 50) error_json('Años de vida útil no válidos (entre 0,5 y 50)');
            $st = db()->prepare('UPDATE categorias SET vida_anios = ? WHERE id = ? AND amortiza = 1');
            $st->execute([round((float) $anios * 2) / 2, $id]);
            if ($st->rowCount() === 0) error_json('Categoría no encontrada', 404);
            responder(['id' => $id, 'vida_anios' => round((float) $anios * 2) / 2]);
        }
        $nombre = validar_texto($d['nombre'] ?? null, 'nombre', 60);
        nombre_libre($nombre, $id);
        $st = db()->prepare('UPDATE categorias SET nombre = ? WHERE id = ?');
        $st->execute([$nombre, $id]);
        if ($st->rowCount() === 0) error_json('Categoría no encontrada', 404);
        responder(['id' => $id, 'nombre' => $nombre]);

    case 'DELETE':
        $id = id_param();
        $st = db()->prepare('SELECT COUNT(*) FROM gastos WHERE categoria_id = ?');
        $st->execute([$id]);
        if ((int) $st->fetchColumn() > 0) error_json('La categoría tiene gastos y no se puede borrar', 409);
        $st = db()->prepare('DELETE FROM categorias WHERE id = ?');
        $st->execute([$id]);
        if ($st->rowCount() === 0) error_json('Categoría no encontrada', 404);
        responder(['ok' => true]);

    default:
        metodo_no_permitido();
}
