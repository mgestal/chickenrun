<?php
// GET: estado de la sesión.  GET ?accion=usuarios: nombres y avatares para el desplegable del login (público).
// POST ?accion=login|logout|password|nombre {nombre}|avatar|preferencias {por_pagina}
// POST ?accion=entrar_como {id}: un administrador pasa a actuar como otro usuario.  POST ?accion=volver: vuelve a su usuario.
declare(strict_types=1);
require __DIR__ . '/comun.php';

$m = metodo();

if ($m === 'GET' && ($_GET['accion'] ?? '') === 'usuarios') {
    responder(db()->query('SELECT nombre, emoji FROM usuarios WHERE activo = 1 ORDER BY nombre COLLATE NOCASE')->fetchAll());
}

if ($m === 'GET') {
    $u = usuario_actual();
    session_write_close();
    responder(datos_sesion($u));
}

if ($m !== 'POST') {
    metodo_no_permitido();
}

comprobar_csrf();
$accion = $_GET['accion'] ?? '';
$d = cuerpo_json();

switch ($accion) {
    case 'login':
        $pdo = db();
        $ahora = time();
        if (login_bloqueado($pdo, $ahora)) {        // 10 fallos en 15 min desde esta IP
            sleep(1);
            error_json('Demasiados intentos. Espera unos minutos.', 429);
        }

        $nombre = is_string($d['usuario'] ?? null) ? trim($d['usuario']) : '';
        $pass   = is_string($d['password'] ?? null) ? $d['password'] : '';
        $st = $pdo->prepare('SELECT id, nombre, hash, emoji, admin FROM usuarios WHERE nombre = ? AND activo = 1');
        $st->execute([$nombre]);
        $fila = $st->fetch();

        if (!$fila || !password_verify($pass, $fila['hash'])) {
            login_fallo($pdo, $ahora);
            sleep(1);
            error_json('Usuario o contraseña incorrectos', 401);
        }

        if (password_needs_rehash($fila['hash'], PASSWORD_DEFAULT)) {
            $pdo->prepare('UPDATE usuarios SET hash = ? WHERE id = ?')
                ->execute([password_hash($pass, PASSWORD_DEFAULT), $fila['id']]);
        }

        iniciar_sesion();
        session_regenerate_id(true);
        $_SESSION['uid']     = (int) $fila['id'];
        $_SESSION['usuario'] = $fila['nombre'];
        $_SESSION['inicio']  = $ahora;
        $u = usuario_actual();
        session_write_close();
        responder(datos_sesion($u));

    case 'entrar_como':
        $u = usuario_actual();
        if ($u === null) {
            error_json('No autenticado', 401);
        }
        $real = $u['real'] ?? $u;                  // quien manda es el administrador real
        if ($u['real'] === null && !$u['admin']) {
            error_json('Solo para administradores', 403);
        }
        $id = filter_var($d['id'] ?? null, FILTER_VALIDATE_INT);
        $st = db()->prepare('SELECT activo FROM usuarios WHERE id = ?');
        $st->execute([$id]);
        $activo = $id === false ? false : $st->fetchColumn();
        if ($activo === false) {
            error_json('Usuario no encontrado', 404);
        }
        if (!$activo) {
            error_json('Ese usuario está desactivado', 409);
        }
        session_regenerate_id(true);
        $_SESSION['uid'] = $id;
        if ($id === $real['id']) {                 // él mismo: «modo usuario» (sin menús de administrador)
            unset($_SESSION['real_uid']);
            $_SESSION['modo_usuario'] = 1;
        } else {
            $_SESSION['real_uid'] = $real['id'];
            unset($_SESSION['modo_usuario']);
        }
        $u = usuario_actual();
        session_write_close();
        responder(datos_sesion($u));

    case 'volver':
        $u = usuario_actual();
        if ($u === null) {
            error_json('No autenticado', 401);
        }
        if ($u['real'] !== null) {
            session_regenerate_id(true);
            $_SESSION['uid'] = $u['real']['id'];
            unset($_SESSION['real_uid'], $_SESSION['modo_usuario']);
            $u = usuario_actual();
        }
        session_write_close();
        responder(datos_sesion($u));

    case 'logout':
        iniciar_sesion();
        $_SESSION = [];
        $p = session_get_cookie_params();
        setcookie(session_name(), '', [
            'expires' => time() - 3600, 'path' => $p['path'], 'secure' => $p['secure'],
            'httponly' => true, 'samesite' => 'Strict',
        ]);
        session_destroy();
        responder(['autenticado' => false]);

    case 'password':
        $u = usuario_actual();
        if ($u === null) {
            error_json('No autenticado', 401);
        }
        if ($u['real'] !== null && $u['real']['id'] !== $u['id']) {
            error_json('No se puede cambiar la contraseña de otra persona. Vuelve a tu usuario.', 403);
        }
        $actual = is_string($d['actual'] ?? null) ? $d['actual'] : '';
        $nueva  = is_string($d['nueva'] ?? null) ? $d['nueva'] : '';
        if (strlen($nueva) < 8) {
            error_json('La nueva contraseña debe tener al menos 8 caracteres');
        }
        $st = db()->prepare('SELECT hash FROM usuarios WHERE id = ?');
        $st->execute([$u['id']]);
        $hash = $st->fetchColumn();
        if (!$hash || !password_verify($actual, $hash)) {
            sleep(1);
            error_json('La contraseña actual no es correcta', 403);
        }
        db()->prepare('UPDATE usuarios SET hash = ? WHERE id = ?')
            ->execute([password_hash($nueva, PASSWORD_DEFAULT), $u['id']]);
        session_regenerate_id(true);
        session_write_close();
        responder(['ok' => true]);

    case 'nombre':
        $u = usuario_actual();
        if ($u === null) {
            error_json('No autenticado', 401);
        }
        if ($u['real'] !== null && $u['real']['id'] !== $u['id']) {
            error_json('No se puede cambiar aquí el nombre de otra persona. Hazlo en Ajustes → Administración.', 403);
        }
        $nombre = leer_nombre_usuario($d['nombre'] ?? null, $u['id']);
        db()->prepare('UPDATE usuarios SET nombre = ? WHERE id = ?')->execute([$nombre, $u['id']]);
        $_SESSION['usuario'] = $nombre;
        $u = usuario_actual();
        session_write_close();
        responder(datos_sesion($u));

    case 'avatar':
        $u = usuario_actual();
        if ($u === null) {
            error_json('No autenticado', 401);
        }
        session_write_close();
        $emoji = $d['emoji'] ?? null;
        if (!is_string($emoji) || !in_array($emoji, AVATARES, true)) {
            error_json('Avatar no válido');
        }
        db()->prepare('UPDATE usuarios SET emoji = ? WHERE id = ?')->execute([$emoji, $u['id']]);
        responder(['ok' => true, 'emoji' => $emoji]);

    case 'preferencias':
        $u = usuario_actual();
        if ($u === null) {
            error_json('No autenticado', 401);
        }
        session_write_close();
        $n = validar_entero($d['por_pagina'] ?? null, 'por_pagina', 5, 500);
        db()->prepare('UPDATE usuarios SET por_pagina = ? WHERE id = ?')->execute([$n, $u['id']]);
        responder(['ok' => true, 'por_pagina' => $n]);

    default:
        error_json('Acción no válida');
}
