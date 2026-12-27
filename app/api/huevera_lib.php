<?php
// Enlace público con los huevos de una venta o un regalo (F14): qué día entró en casa cada uno, sin decir si son propios o recibidos.
// Del comprador solo sale lo que da nombre_saludo().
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

/**
 * Cómo saludar a un comprador: el nombre de pila si parece «Nombre Apellido» («Carmen Pérez» → Carmen, «María José Pérez» → María José);
 * el nombre entero si es un parentesco, un negocio o una descripción («Tía Carmen», «Bar La Plaza», «Vecina del 3»).
 */
function nombre_saludo(string $nombre): string
{
    $p = preg_split('/\s+/u', trim($nombre));
    $resto = array_filter(array_slice($p, 1), fn($x) => !preg_match('/^(de|del|la|las|los|y|e|i|da|do|dos)$/u', $x));
    $otro = '/^(t[ií][oa]s?|abuel[oa]s?|prim[oa]s?|cuñad[oa]s?|suegr[oa]s?|herman[oa]s?|padrin[oa]|madrina|mamá|papá|vecin[oa]s?|amig[oa]s?|compañer[oa]s?|famil(ia|iares)|casa|don|doña|d\.|dña\.|sr\.?|sra\.?|señora?|dra?\.?|bar|café|cafetería|restaurante|mesón|taberna|hotel|hostal|panadería|pastelería|frutería|carnicería|tienda|súper|supermercado|mercado|cooperativa|asociación|colegio|escuela|club|grupo|oficina|peluquería|farmacia|taller|el|la|los|las)$/iu';
    if (!$resto || preg_match($otro, $p[0]) || preg_grep('/^\p{Lu}/u', $resto, PREG_GREP_INVERT)) return implode(' ', $p);
    // Nombres compuestos corrientes: la segunda palabra también es del nombre.
    $compuesto = '/^(María|Maria|Mª|M\.ª|Mari|José|Jose|Juan|Luis|Ana|Rosa|Miguel|Francisco|Marco|Víctor|Carlos|Pedro|Eva|Marta|Jesús|Ángel|Manuel|Antonio) (José|Jose|María|Maria|Mª|Carmen|Luis|Luisa|Manuel|Antonio|Ángel|Ángeles|Carlos|Pablo|Ramón|Miguel|Isabel|Teresa|Jesús|Dolores|Pilar|Elena|Belén|Rosa|Javier|Ignacio|Francisco|Alberto|Alfonso|Enrique|Cristina|Mar|Paz|Luz|Victoria|Mercedes|Rosario|Fernando|Andrés|Eduardo)$/u';
    if (preg_match($compuesto, "$p[0] $p[1]")) return "$p[0] $p[1]";
    return preg_match('/^(María|Maria|Mª|M\.ª) (de|del) (la |los |las )?(\p{Lu}\S+)/u', implode(' ', $p), $m) ? $m[0] : $p[0];
}

/** Saludo del comprador de una venta; ErrorRegla si la venta no existe. */
function saludo_de(int $venta): string
{
    $st = db()->prepare('SELECT c.nombre FROM ventas v JOIN compradores c ON c.id = v.comprador_id WHERE v.id = ?');
    $st->execute([$venta]);
    $n = $st->fetchColumn();
    return $n === false ? throw new ErrorRegla('Venta no encontrada', 404) : nombre_saludo($n);
}

/** Anula los enlaces que han pasado su vigencia (ajuste enlaces_dias; el último día aún funcionan). Sin cron: se llama antes de usar los enlaces. */
function enlaces_caducar(): void
{
    $dias = (int) ajustes()['enlaces_dias'];
    if ($dias === 0) return;
    $limite = date('Y-m-d', strtotime("today -$dias days"));   // creado empieza por la fecha: se compara como texto
    $st = db()->prepare('SELECT 1 FROM enlaces WHERE creado < ? LIMIT 1');   // casi nunca hay: así no se bloquea la base en cada visita
    $st->execute([$limite]);
    if ($st->fetchColumn()) db()->prepare('DELETE FROM enlaces WHERE creado < ?')->execute([$limite]);
}

/** Último día en que funciona el enlace de una venta; null si no tiene o no caduca. */
function enlace_caduca(int $venta): ?string
{
    $dias = (int) ajustes()['enlaces_dias'];
    $st = db()->prepare('SELECT substr(creado, 1, 10) FROM enlaces WHERE venta_id = ?');
    $st->execute([$venta]);
    $f = $st->fetchColumn();
    return $f && $dias ? date('Y-m-d', strtotime("$f 12:00 +$dias days")) : null;
}

/** Enlaces en vigor por comprador: [{id, nombre, fechas: [día en que se creó cada uno]}, …]. */
function enlaces_por_comprador(): array
{
    $r = [];
    foreach (db()->query('SELECT c.id, c.nombre, substr(e.creado, 1, 10) AS creado FROM enlaces e JOIN ventas v ON v.id = e.venta_id JOIN compradores c ON c.id = v.comprador_id
                          ORDER BY c.nombre COLLATE NOCASE, e.creado') as $f) {
        $r[$f['id']] ??= ['id' => (int) $f['id'], 'nombre' => $f['nombre'], 'fechas' => []];
        $r[$f['id']]['fechas'][] = $f['creado'];
    }
    return array_values($r);
}

/** Anula los enlaces de un comprador, o todos con null. Devuelve cuántos. */
function enlaces_anular(?int $comprador): int
{
    if ($comprador === null) return db()->exec('DELETE FROM enlaces');
    $st = db()->prepare('DELETE FROM enlaces WHERE venta_id IN (SELECT id FROM ventas WHERE comprador_id = ?)');
    $st->execute([$comprador]);
    return $st->rowCount();
}

/** Código del enlace de una venta, o null si no tiene. */
function enlace_de(int $venta): ?string
{
    $st = db()->prepare('SELECT codigo FROM enlaces WHERE venta_id = ?');
    $st->execute([$venta]);
    return $st->fetchColumn() ?: null;
}

/** La huevera tal como se entregó: {entrega, lotes}. Si hay enlace, los huevos fijos que enseña; si no, los calcula sin guardar nada. */
function huevera_entregada(int $venta): array
{
    $st = db()->prepare('SELECT v.fecha, e.lotes FROM ventas v LEFT JOIN enlaces e ON e.venta_id = v.id WHERE v.id = ?');
    $st->execute([$venta]);
    $v = $st->fetch() ?: throw new ErrorRegla('Venta no encontrada', 404);
    return ['entrega' => $v['fecha'], 'lotes' => $v['lotes'] === null ? huevera_lotes($venta) : json_decode($v['lotes'], true)];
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
