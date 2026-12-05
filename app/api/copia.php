<?php
// Copias de seguridad (solo administradores).
// GET                     → descarga una copia de la base de datos tal y como está ahora.
// GET ?accion=lista       → [{nombre, tipo: diaria|antes, fecha, bytes}] copias guardadas en el servidor (copias_lib.php).
// GET ?nombre=…           → descarga una de esas copias.
// POST ?accion=subir      → multipart, campo «bd»: restaura la BD desde un fichero .db.
// POST ?accion=restaurar {nombre} → restaura una copia del servidor.
// Al restaurar se guarda antes lo que había (antes-restaurar-…), que aparece en la lista para deshacerlo.
declare(strict_types=1);
require __DIR__ . '/comun.php';
requerir_admin();

function enviar_fichero(string $f, string $nombre): never
{
    header('Content-Type: application/octet-stream');
    header('Content-Disposition: attachment; filename="' . $nombre . '"');
    header('Content-Length: ' . filesize($f));
    header('Cache-Control: no-store');
    readfile($f);
    exit;
}

/**
 * Fichero temporal en la carpeta de datos (mismo disco que la BD, para poder sustituirla con rename).
 * Se borra al terminar la petición (responder() y error_json() hacen exit, que se salta los finally).
 */
function temporal(string $prefijo): string
{
    $f = PONEDERO_DIR_DATOS . '/' . $prefijo . '-' . bin2hex(random_bytes(6)) . '.db';
    register_shutdown_function(static function () use ($f): void { if (is_file($f)) @unlink($f); });
    return $f;
}

$accion = $_GET['accion'] ?? '';

switch (metodo()) {
    case 'GET':
        if ($accion === 'lista') responder(copias_lista());
        if (isset($_GET['nombre'])) {
            $n = (string) $_GET['nombre'];
            enviar_fichero(copia_ruta($n), 'chickenrun-' . $n);
        }
        $tmp = temporal('copia');
        volcar_bd($tmp);
        poner_ajuste('backup_ultima', date('Y-m-d H:i:s'));
        enviar_fichero($tmp, 'chickenrun-' . date('Y-m-d-Hi') . '.db');

    case 'POST':
        $tmp = temporal('restaurar');
        if ($accion === 'subir') {
            $f = $_FILES['bd'] ?? null;
            if (!$f || $f['error'] === UPLOAD_ERR_NO_FILE) error_json('Elige un fichero .db');
            if (in_array($f['error'], [UPLOAD_ERR_INI_SIZE, UPLOAD_ERR_FORM_SIZE], true) || $f['size'] > COPIA_MAX_BYTES) {
                error_json('El fichero es demasiado grande');
            }
            if ($f['error'] !== UPLOAD_ERR_OK || !move_uploaded_file($f['tmp_name'], $tmp)) error_json('No se pudo subir el fichero');
        } elseif ($accion === 'restaurar') {
            $d = cuerpo_json();
            if (!copy(copia_ruta((string) ($d['nombre'] ?? '')), $tmp)) throw new RuntimeException('No se pudo leer la copia');
        } else {
            error_json('Acción no válida');
        }
        responder(['ok' => true] + restaurar_bd($tmp));

    default:
        metodo_no_permitido();
}
