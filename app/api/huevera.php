<?php
// Público, SIN sesión: los huevos de una venta, para quien tiene su enlace (huevera.html?c=código).
// GET ?c → {entrega, hoy, saludo, caduca (último día del enlace, o null), lotes: [[día en que entraron en casa, huevos], …]}. Nada más: ni origen, ni precio, ni apellidos (saludo: nombre_saludo()).
declare(strict_types=1);
require __DIR__ . '/comun.php';
require __DIR__ . '/huevera_lib.php';
if (metodo() !== 'GET') metodo_no_permitido();

$c = $_GET['c'] ?? '';
if (!is_string($c) || !preg_match('/^[\w-]{22}$/D', $c)) error_json('Este enlace no existe, ha caducado o se ha anulado', 404);
enlaces_caducar();
$st = db()->prepare('SELECT v.id, v.fecha, e.lotes, c.nombre FROM enlaces e JOIN ventas v ON v.id = e.venta_id JOIN compradores c ON c.id = v.comprador_id WHERE e.codigo = ?');
$st->execute([$c]);
$e = $st->fetch() ?: error_json('Este enlace no existe, ha caducado o se ha anulado', 404);
responder(['entrega' => $e['fecha'], 'hoy' => date('Y-m-d'), 'saludo' => nombre_saludo($e['nombre']), 'caduca' => enlace_caduca((int) $e['id']), 'lotes' => json_decode($e['lotes'], true)]);
