<?php
// Gestión de usuarios (solo administradores).
// GET → [{id, nombre, emoji, admin, activo, recogidas, borrable}]
// POST {nombre, emoji, password, admin?}            → alta (contraseña de al menos 8 caracteres)
// PUT {id, nombre?, emoji?, admin?, activo?, password?} → cambia lo que llegue; password restablece la contraseña
// DELETE ?id                                        → solo si no ha apuntado nada (si no, se desactiva)
// Siempre tiene que quedar al menos un administrador activo, y nadie puede desactivarse ni borrarse a sí mismo.
declare(strict_types=1);
require __DIR__ . '/comun.php';
$yo = requerir_admin();

/** Tablas con usuario_id: si tiene algo en alguna, no se puede borrar. */
const TABLAS_AUTOR = ['puestas', 'ventas', 'entradas', 'gastos', 'predicciones', 'predicciones_semana', 'pedidos', 'arcade_partidas',
                      'tareas_hechas', 'revisiones'];

function listar(): array
{
    $usos = implode(' + ', array_map(fn($t) => "(SELECT COUNT(*) FROM $t x WHERE x.usuario_id = u.id)", TABLAS_AUTOR));
    return array_map(
        fn($u) => ['id' => (int) $u['id'], 'nombre' => $u['nombre'], 'emoji' => $u['emoji'], 'admin' => (bool) $u['admin'],
                   'activo' => (bool) $u['activo'], 'recogidas' => (int) $u['recogidas'], 'borrable' => (int) $u['usos'] === 0],
        db()->query("SELECT u.id, u.nombre, u.emoji, u.admin, u.activo,
                            (SELECT COUNT(*) FROM puestas p WHERE p.usuario_id = u.id) AS recogidas, $usos AS usos
                     FROM usuarios u ORDER BY u.activo DESC, u.nombre COLLATE NOCASE")->fetchAll()
    );
}

function leer_nombre(mixed $v, int $id = 0): string
{
    $n = validar_texto($v, 'nombre', 40);
    $st = db()->prepare('SELECT 1 FROM usuarios WHERE nombre = ? COLLATE NOCASE AND id <> ?');
    $st->execute([$n, $id]);
    if ($st->fetchColumn()) error_json('Ya hay un usuario con ese nombre', 409);
    return $n;
}

function leer_emoji(mixed $v): string
{
    if (!is_string($v) || !in_array($v, AVATARES, true)) error_json('Avatar no válido');
    return $v;
}

function leer_password(mixed $v): string
{
    if (!is_string($v) || strlen($v) < 8) error_json('La contraseña debe tener al menos 8 caracteres');
    return password_hash($v, PASSWORD_DEFAULT);
}

/** Dentro de una transacción: deshace y responde con error si no queda ningún administrador activo. */
function comprobar_admins(): void
{
    if ((int) db()->query('SELECT COUNT(*) FROM usuarios WHERE admin = 1 AND activo = 1')->fetchColumn() === 0) {
        db()->exec('ROLLBACK');
        error_json('Tiene que quedar al menos un administrador activo', 409);
    }
}

switch (metodo()) {
    case 'GET':
        responder(listar());

    case 'POST':
        $d = cuerpo_json();
        $fila = [leer_nombre($d['nombre'] ?? null), leer_password($d['password'] ?? null), leer_emoji($d['emoji'] ?? null),
                 validar_bool($d['admin'] ?? 0)];
        db()->prepare('INSERT INTO usuarios(nombre, hash, emoji, admin) VALUES (?, ?, ?, ?)')->execute($fila);
        responder(listar(), 201);

    case 'PUT':
        $d = cuerpo_json();
        $id = validar_entero($d['id'] ?? null, 'id', 1);
        $st = db()->prepare('SELECT 1 FROM usuarios WHERE id = ?');
        $st->execute([$id]);
        if (!$st->fetchColumn()) error_json('Usuario no encontrado', 404);
        $set = [];
        if (array_key_exists('nombre', $d)) $set['nombre'] = leer_nombre($d['nombre'], $id);
        if (array_key_exists('emoji', $d)) $set['emoji'] = leer_emoji($d['emoji']);
        if (array_key_exists('admin', $d)) $set['admin'] = validar_bool($d['admin']);
        if (array_key_exists('activo', $d)) {
            $set['activo'] = validar_bool($d['activo']);
            if (!$set['activo'] && $id === $yo['id']) error_json('No puedes desactivarte a ti mismo', 409);
        }
        if (isset($d['password']) && $d['password'] !== '') $set['hash'] = leer_password($d['password']);
        if ($set) {
            db()->exec('BEGIN IMMEDIATE');
            $cols = implode(', ', array_map(fn($c) => "$c = ?", array_keys($set)));
            db()->prepare("UPDATE usuarios SET $cols WHERE id = ?")->execute([...array_values($set), $id]);
            comprobar_admins();
            db()->exec('COMMIT');
        }
        responder(listar());

    case 'DELETE':
        $id = id_param();
        if ($id === $yo['id']) error_json('No puedes borrarte a ti mismo', 409);
        foreach (TABLAS_AUTOR as $t) {
            $st = db()->prepare("SELECT 1 FROM $t WHERE usuario_id = ? LIMIT 1");
            $st->execute([$id]);
            if ($st->fetchColumn()) error_json('Ya ha apuntado cosas en la app: desactívalo en lugar de borrarlo', 409);
        }
        db()->exec('BEGIN IMMEDIATE');
        db()->prepare('DELETE FROM oro_tiradas WHERE usuario_id = ?')->execute([$id]);
        $st = db()->prepare('DELETE FROM usuarios WHERE id = ?');
        $st->execute([$id]);
        if ($st->rowCount() === 0) {
            db()->exec('ROLLBACK');
            error_json('Usuario no encontrado', 404);
        }
        comprobar_admins();
        db()->exec('COMMIT');
        responder(listar());

    default:
        metodo_no_permitido();
}
