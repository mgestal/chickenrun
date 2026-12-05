<?php
// Crea un usuario administrador (o cambia la contraseña de uno que ya existe). Solo desde la línea de comandos.
// Sirve para la primera instalación: una base de datos nueva no tiene usuarios. El resto se dan de alta
// después desde la app (Ajustes → Administración).
//
// Uso (desde la carpeta de la app):  php tools/crear_usuario.php [nombre]
// La base de datos se crea sola en la carpeta de datos (api/config.php; por defecto, datos/ junto a la app).
declare(strict_types=1);

if (PHP_SAPI !== 'cli') {
    http_response_code(404);
    exit;
}

require __DIR__ . '/../api/comun.php';

function leer_oculto(string $prompt): string
{
    fwrite(STDOUT, $prompt);
    $tty = function_exists('posix_isatty') && posix_isatty(STDIN);
    if ($tty) shell_exec('stty -echo');
    $linea = fgets(STDIN);
    if ($tty) {
        shell_exec('stty echo');
        fwrite(STDOUT, PHP_EOL);
    }
    return rtrim((string) $linea, "\r\n");
}

if (!is_dir(PONEDERO_DIR_DATOS) && !mkdir(PONEDERO_DIR_DATOS, 0750, true) || !is_writable(PONEDERO_DIR_DATOS)) {
    fwrite(STDERR, 'No se puede escribir en ' . PONEDERO_DIR_DATOS . ". Ejecútalo con un usuario que pueda.\n");
    exit(1);
}

$nombre = trim($argv[1] ?? '');
if ($nombre === '') {
    fwrite(STDOUT, 'Nombre: ');
    $nombre = trim((string) fgets(STDIN));
}
if (!preg_match('/^[\p{L}\p{N} _.\-]{1,40}$/u', $nombre)) {
    fwrite(STDERR, "Nombre no válido (letras, números, espacios, _ . -; hasta 40).\n");
    exit(1);
}

$p1 = leer_oculto('Contraseña: ');
$p2 = leer_oculto('Repite la contraseña: ');
if ($p1 !== $p2) {
    fwrite(STDERR, "Las contraseñas no coinciden.\n");
    exit(1);
}
if (strlen($p1) < 8) {
    fwrite(STDERR, "La contraseña debe tener al menos 8 caracteres.\n");
    exit(1);
}

db()->prepare("INSERT INTO usuarios(nombre, hash, emoji, admin) VALUES (?, ?, ?, 1)
               ON CONFLICT(nombre) DO UPDATE SET hash = excluded.hash, admin = 1, activo = 1")
    ->execute([$nombre, password_hash($p1, PASSWORD_DEFAULT), AVATARES[0]]);
@chmod(PONEDERO_DB, 0640);

fwrite(STDOUT, "Administrador «{$nombre}» guardado en " . PONEDERO_DB . ".\n");
