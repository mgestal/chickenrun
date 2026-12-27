<?php
// Enlaces públicos de las ventas y los regalos (solo administradores). La página que abren es huevera.html (datos: huevera.php).
// GET ?venta_id → {codigo (null si no tiene), saludo (el nombre que verá el comprador), caduca (último día, o null)}   GET ?venta_id&huevera=1 → {entrega, lotes}: la huevera entregada, haya enlace o no
// GET ?resumen=1 → {compradores: [{id, nombre, fechas}]}: los enlaces en vigor de cada comprador
// POST {venta_id} → {codigo, caduca} (lo crea, o devuelve el que hay)   DELETE ?id (de la venta): lo anula
// DELETE ?comprador_id=N|todos → {anulados}: anula todos los enlaces de un comprador, o los de todos
declare(strict_types=1);
require __DIR__ . '/comun.php';
require __DIR__ . '/huevera_lib.php';
requerir_admin();
enlaces_caducar();

switch (metodo()) {
    case 'GET':
        if (!empty($_GET['resumen'])) responder(['compradores' => enlaces_por_comprador()]);
        $venta = validar_entero($_GET['venta_id'] ?? null, 'venta_id', 1);
        responder(empty($_GET['huevera']) ? ['codigo' => enlace_de($venta), 'saludo' => saludo_de($venta), 'caduca' => enlace_caduca($venta)] : huevera_entregada($venta));

    case 'POST':
        $venta = validar_entero(cuerpo_json()['venta_id'] ?? null, 'venta_id', 1);
        responder(['codigo' => enlace_crear($venta), 'caduca' => enlace_caduca($venta)], 201);

    case 'DELETE':
        if (isset($_GET['comprador_id'])) {
            responder(['anulados' => enlaces_anular($_GET['comprador_id'] === 'todos' ? null : validar_entero($_GET['comprador_id'], 'comprador_id', 1))]);
        }
        db()->prepare('DELETE FROM enlaces WHERE venta_id = ?')->execute([id_param()]);
        responder(['ok' => true]);

    default:
        metodo_no_permitido();
}
