<?php
// Público, SIN sesión: los huevos de una venta, para quien tiene su enlace (huevera.html?c=código).
// GET ?c → {entrega, hoy, lotes: [[día en que entraron en casa, huevos], …]}. Nada más: ni origen, ni comprador, ni precio.
declare(strict_types=1);
require __DIR__ . '/comun.php';
if (metodo() !== 'GET') metodo_no_permitido();

$c = $_GET['c'] ?? '';
if (!is_string($c) || !preg_match('/^[\w-]{22}$/D', $c)) error_json('Este enlace no existe o se ha anulado', 404);
$st = db()->prepare('SELECT v.fecha, e.lotes FROM enlaces e JOIN ventas v ON v.id = e.venta_id WHERE e.codigo = ?');
$st->execute([$c]);
$e = $st->fetch() ?: error_json('Este enlace no existe o se ha anulado', 404);
responder(['entrega' => $e['fecha'], 'hoy' => date('Y-m-d'), 'lotes' => json_decode($e['lotes'], true)]);
