<?php
// Enlace público con los huevos de una venta o un regalo (F14): qué día entró en casa cada uno, sin decir si son propios o recibidos.
// La tabla enlaces guarda una copia fija de los huevos: corregir después una recogida u otra salida no cambia lo que ve quien lo recibió.
declare(strict_types=1);
require_once __DIR__ . '/stock_lib.php';

/** Huevos de una venta por el día en que entraron en casa: [[fecha, huevos], …], los más antiguos primero. ErrorRegla si no puede tener enlace. */
function huevera_lotes(int $venta): array
{
    $st = db()->prepare('SELECT v.fecha, v.huevos, c.autoconsumo, c.descarte FROM ventas v JOIN compradores c ON c.id = v.comprador_id WHERE v.id = ?');
    $st->execute([$venta]);
    $v = $st->fetch() ?: throw new ErrorRegla('Venta no encontrada', 404);
    if ((int) $v['autoconsumo'] || (int) $v['descarte']) throw new ErrorRegla('Solo las ventas y los regalos tienen enlace');
    $edades = stock_simular(max($v['fecha'], date('Y-m-d')))['edades'][$venta] ?? [];
    if (array_sum($edades) !== (int) $v['huevos']) {
        throw new ErrorRegla('No se sabe de qué día son todos los huevos de esta salida: faltan recogidas o huevos recibidos por apuntar', 409);
    }
    krsort($edades);
    $lotes = [];
    foreach ($edades as $edad => $n) $lotes[] = [date('Y-m-d', strtotime($v['fecha'] . " 12:00 -$edad days")), $n];
    return $lotes;
}

/** Código del enlace de una venta, o null si no tiene. */
function enlace_de(int $venta): ?string
{
    $st = db()->prepare('SELECT codigo FROM enlaces WHERE venta_id = ?');
    $st->execute([$venta]);
    return $st->fetchColumn() ?: null;
}

/** Crea el enlace de una venta (o devuelve el que ya tiene). */
function enlace_crear(int $venta): string
{
    if ($c = enlace_de($venta)) return $c;
    $lotes = huevera_lotes($venta);
    $c = rtrim(strtr(base64_encode(random_bytes(16)), '+/', '-_'), '=');
    db()->prepare('INSERT INTO enlaces(venta_id, codigo, lotes, creado) VALUES (?, ?, ?, ?)')->execute([$venta, $c, json_encode($lotes), date('Y-m-d H:i:s')]);
    return $c;
}

/** Tras corregir una venta: su enlace, si lo tiene, pasa a mostrar los huevos nuevos; si ya no puede tenerlo, se anula. */
function enlace_rehacer(int $venta): void
{
    if (!enlace_de($venta)) return;
    try {
        db()->prepare('UPDATE enlaces SET lotes = ? WHERE venta_id = ?')->execute([json_encode(huevera_lotes($venta)), $venta]);
    } catch (ErrorRegla) {
        db()->prepare('DELETE FROM enlaces WHERE venta_id = ?')->execute([$venta]);
    }
}
