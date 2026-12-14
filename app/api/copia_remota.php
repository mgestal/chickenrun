<?php
// Descarga de la copia de la base de datos SIN sesión, con un token de servicio (para la copia externa nocturna).
// GET con la cabecera «X-Ponedero-Token: <token>» (o «Authorization: Bearer <token>»).
//   → la BD actual (VACUUM INTO), con «X-Sha256» para comprobar que llegó entera.
// Los tokens se crean y revocan en Ajustes → Copias (copia.php?accion=tokens). Solo se guarda su sha256.
// Un token incorrecto cuenta como un login fallido (mismo límite de 429).
declare(strict_types=1);
require __DIR__ . '/comun.php';

if (metodo() !== 'GET') metodo_no_permitido();

function token_recibido(): string
{
    $t = $_SERVER['HTTP_X_PONEDERO_TOKEN'] ?? '';
    if ($t === '') {
        $a = $_SERVER['HTTP_AUTHORIZATION'] ?? $_SERVER['REDIRECT_HTTP_AUTHORIZATION'] ?? '';
        if (preg_match('/^Bearer\s+(\S+)$/i', $a, $m)) $t = $m[1];
    }
    return is_string($t) ? trim($t) : '';
}

$pdo = db();
$ahora = time();
$pdo->prepare('DELETE FROM login_fallos WHERE ts < ?')->execute([$ahora - LOGIN_VENTANA]);
if ((int) $pdo->query('SELECT COUNT(*) FROM login_fallos')->fetchColumn() >= LOGIN_MAX_FALLOS) {
    sleep(1);
    error_json('Demasiados intentos. Espera unos minutos.', 429);
}

$token = token_recibido();
$fila = null;
if ($token !== '' && strlen($token) <= 200) {
    $hash = hash('sha256', $token);
    foreach ($pdo->query('SELECT id, hash FROM tokens')->fetchAll() as $t) {
        if (hash_equals($t['hash'], $hash)) { $fila = $t; break; }
    }
}
if ($fila === null) {
    $pdo->prepare('INSERT INTO login_fallos(ts) VALUES (?)')->execute([$ahora]);
    sleep(1);
    error_json('No autorizado', 401);
}

$cuando = date('Y-m-d H:i:s');
$pdo->prepare('UPDATE tokens SET ultimo_uso = ? WHERE id = ?')->execute([$cuando, $fila['id']]);
poner_ajuste('copia_externa_ultima', $cuando);

$tmp = PONEDERO_DIR_DATOS . '/remota-' . bin2hex(random_bytes(6)) . '.db';
register_shutdown_function(static function () use ($tmp): void { if (is_file($tmp)) @unlink($tmp); });
volcar_bd($tmp);

header('Content-Type: application/octet-stream');
header('Content-Disposition: attachment; filename="chickenrun-' . date('Y-m-d-Hi') . '.db"');
header('Content-Length: ' . filesize($tmp));
header('X-Sha256: ' . hash_file('sha256', $tmp));
header('Cache-Control: no-store');
readfile($tmp);
exit;
