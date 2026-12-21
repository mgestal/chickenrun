<?php
// Juegos → Arcade: minijuegos (ARCADE_JUEGOS en juego_lib.php). Para todos los usuarios.
// GET (sin juego) → [estado de cada juego de ARCADE_JUEGOS, en ese orden] (lo que pinta la pestaña Arcade).
// GET ?juego=<clave de ARCADE_JUEGOS> → {juego, nombre, mio: {record, partidas}, top: [...], semana: [...], titular, medalla, velocidad}
//   top / semana: la mejor partida de cada persona (de siempre / desde el lunes), las 5 primeras:
//   [{id, nombre, emoji, puntos, huevos, creado}]. titular: uids con la medalla del juego (o null).
//   medalla: {codigo, emoji, nombre}. velocidad: ajuste arcade_velocidad en % (100 = normal).
// POST {juego, puntos, huevos, segundos} → guarda la partida y devuelve lo mismo que el GET más
//   {partida: {puntos, record_personal, record_absoluto, medalla}} (medalla: la acaba de ganar).
// Las puntuaciones imposibles (más de ARCADE_MAX_POR_SEGUNDO de media, proporcional a la velocidad) se rechazan.
declare(strict_types=1);
require __DIR__ . '/comun.php';
require __DIR__ . '/juego_lib.php';
$yo = requerir_sesion();

// Puntos por segundo de media imposibles de superar jugando limpio (con margen).
const ARCADE_MAX_POR_SEGUNDO = ['atrapa' => 8, 'carrera' => 40, 'gallinero' => 6, 'picotea' => 700, 'pollitos' => 6,
    'bomba' => 150, 'vuela' => 2, 'invasores' => 100, 'duelo' => 250,
    'tirachinas' => 200, 'tractor' => 120];
// picotea: cazar 4 zorros asustados da 3000 en pocos segundos; invasores: el halcón da hasta 300 de golpe;
// duelo: cada ronda dura 4 s o más y da como mucho unos 760 (50 + lo que tarda el zorro en la 1.ª);
// tirachinas: el nivel 1 de un tiro da unos 315 (2 zorros, 3 bloques y 2 gallinas sobrantes) en 3 s;
// tractor: como mucho unos 64 m/s acelerando a tope, más 25 por saco

/** Velocidad de los juegos en % (Ajustes → Gamificación), 50-200. */
function arcade_velocidad(): int
{
    return max(50, min(200, (int) (ajustes()['arcade_velocidad'] ?? 100)));
}

function juego_param(?string $j): string
{
    if (!isset(ARCADE_JUEGOS[$j ?? ''])) error_json('Juego desconocido');
    return $j;
}

/** Mejor partida de cada persona en el juego (desde $desde), de más a menos puntos; en empate, la más antigua. */
function mejores(string $juego, string $desde = '0000-01-01', int $limite = 5): array
{
    $st = db()->prepare('SELECT a.usuario_id, a.puntos, a.huevos, a.creado, u.nombre, u.emoji
                         FROM arcade_partidas a JOIN usuarios u ON u.id = a.usuario_id
                         WHERE a.juego = ? AND a.creado >= ? ORDER BY a.puntos DESC, a.creado, a.id');
    $st->execute([$juego, $desde]);
    $out = [];
    foreach ($st as $r) {
        $uid = (int) $r['usuario_id'];
        if (isset($out[$uid])) continue;
        $out[$uid] = ['id' => $uid, 'nombre' => $r['nombre'], 'emoji' => $r['emoji'], 'puntos' => (int) $r['puntos'],
                      'huevos' => (int) $r['huevos'], 'creado' => $r['creado']];
        if (count($out) >= $limite) break;
    }
    return array_values($out);
}

/** $titulos: titulos(juego_diario()) ya calculados (al pedir todos los juegos a la vez se calculan una sola vez). */
function estado_arcade(string $juego, int $uid, ?array $titulos = null): array
{
    $st = db()->prepare('SELECT MAX(puntos) AS record, COUNT(*) AS n FROM arcade_partidas WHERE juego = ? AND usuario_id = ?');
    $st->execute([$juego, $uid]);
    $m = $st->fetch();
    $cod = ARCADE_MEDALLAS[$juego];
    $t = ($titulos ?? titulos(juego_diario()))[$cod] ?? null;
    $titular = $t ? $t['uids'] : null;
    return [
        'juego' => $juego, 'nombre' => ARCADE_JUEGOS[$juego],
        'mio' => ['record' => $m['record'] === null ? null : (int) $m['record'], 'partidas' => (int) $m['n']],
        'top' => mejores($juego),
        'semana' => mejores($juego, lunes_de(date('Y-m-d')) . ' 00:00:00'),
        'titular' => $titular,
        'medalla' => ['codigo' => $cod, 'emoji' => MEDALLAS[$cod]['emoji'], 'nombre' => MEDALLAS[$cod]['nombre']],
        'velocidad' => arcade_velocidad(),
    ];
}

switch (metodo()) {
    case 'GET':
        if (!isset($_GET['juego'])) {
            $titulos = titulos(juego_diario());
            responder(array_map(fn ($j) => estado_arcade($j, $yo['id'], $titulos), array_keys(ARCADE_JUEGOS)));
        }
        responder(estado_arcade(juego_param($_GET['juego']), $yo['id']));

    case 'POST':
        $d = cuerpo_json();
        $juego = juego_param($d['juego'] ?? null);
        $puntos = validar_entero($d['puntos'] ?? null, 'puntos', 0, 1000000);
        $huevos = validar_entero($d['huevos'] ?? 0, 'huevos', 0, 1000000);
        $segundos = validar_entero($d['segundos'] ?? null, 'segundos', 1, 86400);
        $max = $segundos * ARCADE_MAX_POR_SEGUNDO[$juego] * max(1, arcade_velocidad() / 100) + 60;
        if ($puntos > $max) error_json('Puntuación no válida');
        $antes = estado_arcade($juego, $yo['id']);
        $absoluto = $antes['top'][0]['puntos'] ?? 0;
        db()->prepare('INSERT INTO arcade_partidas(usuario_id, juego, puntos, huevos, segundos, creado) VALUES (?, ?, ?, ?, ?, ?)')
            ->execute([$yo['id'], $juego, $puntos, $huevos, $segundos, date('Y-m-d H:i:s')]);
        $ahora = estado_arcade($juego, $yo['id']);
        $tenia = in_array($yo['id'], $antes['titular'] ?? [], true);
        $tiene = in_array($yo['id'], $ahora['titular'] ?? [], true);
        responder($ahora + ['partida' => [
            'puntos' => $puntos,
            'record_personal' => $puntos > 0 && $puntos > ($antes['mio']['record'] ?? 0),
            'record_absoluto' => $puntos > 0 && $puntos > $absoluto,
            'medalla' => $tiene && !$tenia,
        ]], 201);

    default:
        metodo_no_permitido();
}
