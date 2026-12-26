<?php
// Compradores internos: el del autoconsumo y el de los descartes. Se crean la primera vez que hacen falta.
declare(strict_types=1);

/** Id del comprador de autoconsumo; si no hay ninguno, lo crea ($crear) o devuelve null. */
function comprador_autoconsumo(bool $crear): ?int
{
    $id = db()->query('SELECT id FROM compradores WHERE autoconsumo = 1 ORDER BY id LIMIT 1')->fetchColumn();
    if ($id !== false) return (int) $id;
    if (!$crear) return null;
    $usado = db()->query("SELECT 1 FROM compradores WHERE nombre = 'Autoconsumo' COLLATE NOCASE")->fetchColumn();
    db()->prepare('INSERT INTO compradores(nombre, precio_docena_cent, autoconsumo) VALUES (?, 0, 1)')
        ->execute([$usado ? 'Casa' : 'Autoconsumo']);
    return (int) db()->lastInsertId();
}

/** Id del comprador interno de los descartes (lo crea si no existe). */
function comprador_descarte(): int
{
    $id = db()->query('SELECT id FROM compradores WHERE descarte = 1 ORDER BY id LIMIT 1')->fetchColumn();
    if ($id) return (int) $id;
    $nombre = COMPRADOR_DESCARTE;
    $st = db()->prepare('SELECT 1 FROM compradores WHERE nombre = ? COLLATE NOCASE');
    $st->execute([$nombre]);
    if ($st->fetchColumn()) $nombre = 'Huevos descartados';
    db()->prepare('INSERT INTO compradores(nombre, precio_docena_cent, descarte) VALUES (?, 0, 1)')->execute([$nombre]);
    return (int) db()->lastInsertId();
}
