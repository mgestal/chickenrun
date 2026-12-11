<?php
// Diario del gallinero: las notas que se apuntan a mano (tabla diario) más las entradas automáticas, que se
// calculan al leer a partir de sus datos (así siempre cuadran si se corrigen):
//   - altas y bajas de gallinas (tabla gallinas);
//   - apertura de sacos de las categorías que se reparten (gastos.apertura): pienso, saneamiento…
declare(strict_types=1);
require_once __DIR__ . '/gallinas_lib.php';

/** Entradas del diario en [desde, hasta], en orden cronológico. Cada una lleva `tipo`: nota | gallinas | saco. */
function diario_entradas(string $desde, string $hasta): array
{
    $out = [];
    $st = db()->prepare('SELECT d.id, d.fecha, d.texto, d.creado, u.nombre AS autor, u.emoji AS autor_emoji
                         FROM diario d LEFT JOIN usuarios u ON u.id = d.usuario_id WHERE d.fecha BETWEEN ? AND ?');
    $st->execute([$desde, $hasta]);
    foreach ($st->fetchAll() as $n) {
        $out[] = ['tipo' => 'nota', 'orden' => 2, 'clave' => (int) $n['id']] + $n;
    }
    foreach (movimientos_gallinas($desde, $hasta) as $m) {
        $out[] = ['tipo' => 'gallinas', 'orden' => 0, 'clave' => (int) $m['id'], 'fecha' => $m['fecha'], 'mov' => $m];
    }
    $st = db()->prepare('SELECT g.*, c.nombre AS categoria, c.sacos FROM gastos g JOIN categorias c ON c.id = g.categoria_id
                         WHERE c.sacos = 1 AND g.apertura BETWEEN ? AND ?');
    $st->execute([$desde, $hasta]);
    foreach ($st->fetchAll() as $g) {
        $out[] = ['tipo' => 'saco', 'orden' => 1, 'clave' => (int) $g['id'], 'fecha' => $g['apertura'],
                  'saneamiento' => (bool) preg_match('/sanea/i', $g['categoria']), 'gasto' => $g];
    }
    usort($out, fn($a, $b) => strcmp($a['fecha'], $b['fecha']) ?: ($a['orden'] <=> $b['orden']) ?: ($a['clave'] <=> $b['clave']));
    return $out;
}

/** Días con alguna entrada del diario en [desde, hasta]: {fecha: n}. */
function diario_dias(string $desde, string $hasta): array
{
    $dias = [];
    foreach (diario_entradas($desde, $hasta) as $e) {
        $dias[$e['fecha']] = ($dias[$e['fecha']] ?? 0) + 1;
    }
    return $dias;
}
