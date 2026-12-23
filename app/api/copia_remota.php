<?php
// Descarga de la copia de la base de datos SIN sesión, con un token de servicio (para la copia externa nocturna).
// GET con la cabecera «X-Ponedero-Token: <token>» (o «Authorization: Bearer <token>»).
//   → la BD actual (VACUUM INTO), con «X-Sha256» para comprobar que llegó entera.
// Los tokens (ámbito «copia») se crean y revocan en Ajustes → Copias (copia.php?accion=tokens). Solo se guarda su sha256.
// Un token incorrecto cuenta como un login fallido de esa IP (mismo límite de 429).
declare(strict_types=1);
require __DIR__ . '/comun.php';

if (metodo() !== 'GET') metodo_no_permitido();

requerir_token('copia');

$cuando = date('Y-m-d H:i:s');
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
