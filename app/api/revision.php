<?php
// Revisión de stock (solo administradores). Ver revision_lib.php.
// GET → {revisiones: todas, la más reciente primero}
// POST {propios, recibidos (contados), visto: {propios, recibidos} (lo que decía la app), faltan?: autoconsumo | descarte} → {stock, por_origen}
declare(strict_types=1);
require __DIR__ . '/comun.php';
require __DIR__ . '/revision_lib.php';
require __DIR__ . '/juego_lib.php';
$yo = requerir_admin();
if (metodo() === 'GET') responder(['revisiones' => revisiones('0000-01-01', '9999-12-31')]);
if (metodo() !== 'POST') metodo_no_permitido();

$d = cuerpo_json();
$leer = fn(mixed $x, string $campo): array => is_array($x)
    ? ['propios' => validar_entero($x['propios'] ?? null, "$campo: propios", 0, 100000), 'recibidos' => validar_entero($x['recibidos'] ?? null, "$campo: recibidos", 0, 100000)]
    : error_json("Falta '$campo'");
$contado = $leer($d, 'contados');
$visto = $leer($d['visto'] ?? null, 'visto');
// Una recogida de hoy cierra las apuestas de hoy: como en puestas.php, la gallina-bot apuesta antes.
if ($contado['propios'] > $visto['propios'] && adivina_objetivo() === date('Y-m-d')) bot_apostar(date('Y-m-d'));
db()->beginTransaction();
revisar_stock($contado, $visto, is_string($d['faltan'] ?? null) ? $d['faltan'] : null, (int) $yo['id']);
db()->commit();
responder(['stock' => stock_total(), 'por_origen' => stock_por_origen()], 201);
