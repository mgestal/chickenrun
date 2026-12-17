<?php
// Juegos → Arcade: minijuegos (ARCADE_JUEGOS en juego_lib.php). Para todos los usuarios.
// GET ?juego=atrapa → {juego, nombre, mio: {record, partidas}, top: [...], semana: [...], titular}
//   top / semana: la mejor partida de cada persona (de siempre / desde el lunes), las 5 primeras:
//   [{id, nombre, emoji, puntos, huevos, creado}]. titular: quien tiene la medalla 🕹️ (o null).
// POST {juego, puntos, huevos, segundos} → guarda la partida y devuelve lo mismo que el GET más
//   {partida: {puntos, record_personal, record_absoluto, medalla}} (medalla: la acaba de ganar).
// Las puntuaciones imposibles (más de ARCADE_MAX_POR_SEGUNDO de media) se rechazan.
declare(strict_types=1);
require __DIR__ . '/comun.php';
require __DIR__ . '/juego_lib.php';
$yo = requerir_sesion();

const ARCADE_MAX_POR_SEGUNDO = 8;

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

function estado_arcade(string $juego, int $uid): array
{
    $st = db()->prepare('SELECT MAX(puntos) AS record, COUNT(*) AS n FROM arcade_partidas WHERE juego = ? AND usuario_id = ?');
    $st->execute([$juego, $uid]);
    $m = $st->fetch();
    $titular = null;
    if ($juego === ARCADE_MEDALLA) {
        $t = titulos(juego_diario())['arcade'] ?? null;
        $titular = $t ? $t['uids'] : null;
    }
    return [
        'juego' => $juego, 'nombre' => ARCADE_JUEGOS[$juego],
        'mio' => ['record' => $m['record'] === null ? null : (int) $m['record'], 'partidas' => (int) $m['n']],
        'top' => mejores($juego),
        'semana' => mejores($juego, lunes_de(date('Y-m-d')) . ' 00:00:00'),
        'titular' => $titular,
    ];
}

switch (metodo()) {
    case 'GET':
        responder(estado_arcade(juego_param($_GET['juego'] ?? null), $yo['id']));

    case 'POST':
        $d = cuerpo_json();
        $juego = juego_param($d['juego'] ?? null);
        $puntos = validar_entero($d['puntos'] ?? null, 'puntos', 0, 1000000);
        $huevos = validar_entero($d['huevos'] ?? 0, 'huevos', 0, 1000000);
        $segundos = validar_entero($d['segundos'] ?? null, 'segundos', 1, 86400);
        if ($puntos > $segundos * ARCADE_MAX_POR_SEGUNDO + 10) error_json('Puntuación no válida');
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
