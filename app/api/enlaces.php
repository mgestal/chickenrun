<?php
// Enlaces públicos de las ventas y los regalos (solo administradores). La página que abren es huevera.html (datos: huevera.php).
// GET ?venta_id → {codigo (null si no tiene), saludo (el nombre que verá el comprador)}   GET ?venta_id&huevera=1 → {entrega, lotes}: la huevera entregada, haya enlace o no
// POST {venta_id} → {codigo} (lo crea, o devuelve el que hay)   DELETE ?id (de la venta): lo anula
declare(strict_types=1);
require __DIR__ . '/comun.php';
require __DIR__ . '/huevera_lib.php';
requerir_admin();

switch (metodo()) {
    case 'GET':
        $venta = validar_entero($_GET['venta_id'] ?? null, 'venta_id', 1);
        responder(empty($_GET['huevera']) ? ['codigo' => enlace_de($venta), 'saludo' => saludo_de($venta)] : huevera_entregada($venta));

    case 'POST':
        responder(['codigo' => enlace_crear(validar_entero(cuerpo_json()['venta_id'] ?? null, 'venta_id', 1))], 201);

    case 'DELETE':
        db()->prepare('DELETE FROM enlaces WHERE venta_id = ?')->execute([id_param()]);
        responder(['ok' => true]);

    default:
        metodo_no_permitido();
}
