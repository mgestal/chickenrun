<?php
// Ponedero — gamificación: clasificación, trofeos, rachas y medallas.
// Todo se calcula al vuelo a partir de las recogidas con autor (puestas.usuario_id NOT NULL):
// las puestas anteriores a los usuarios no cuentan.
declare(strict_types=1);

require_once __DIR__ . '/comun.php';
require_once __DIR__ . '/gallinas_lib.php';

const MEDALLAS = [
    'primer_huevo' => ['emoji' => '🐣', 'nombre' => 'Primer huevo',          'texto' => 'Apunta tu primera recogida'],
    'docena'       => ['emoji' => '🥚', 'nombre' => 'Primera docena',        'texto' => 'Recoge 12 huevos en total'],
    'carton'       => ['emoji' => '🧺', 'nombre' => 'Cartón lleno',          'texto' => 'Recoge 30 huevos en total'],
    'cien'         => ['emoji' => '💯', 'nombre' => '100 huevos',            'texto' => 'Recoge 100 huevos en total'],
    'racha7'       => ['emoji' => '🔥', 'nombre' => 'Racha de 7 días',       'texto' => 'Recoge huevos 7 días seguidos'],
    'record'       => ['emoji' => '🌟', 'nombre' => 'Récord del gallinero',  'texto' => 'Supera el récord de huevos recogidos por una persona en un día'],
    'adivino'      => ['emoji' => '🎯', 'nombre' => 'Adivino',               'texto' => 'Acierta exactamente cuántos huevos habrá un día'],
    'centenario'   => ['emoji' => '🎖️', 'nombre' => 'Huevo centenario',      'texto' => 'Recoge el huevo número 100, 200, 300… del gallinero (se puede ganar varias veces)'],
    'profeta'      => ['emoji' => '🗓️', 'nombre' => 'Profeta semanal',       'texto' => 'Gana la apuesta semanal: queda más cerca que nadie (bot incluido) del total de huevos de la semana (se puede ganar varias veces)'],
    // Únicas: solo las tiene quien tiene la mejor marca; pasan a quien la supere (en empate, la conserva quien llegó antes).
    'docena_expres' => ['emoji' => '⚡', 'nombre' => 'Docena exprés',      'texto' => 'Llega a tu primera docena en menos días que nadie', 'unica' => true],
    'racha_larga'   => ['emoji' => '👑', 'nombre' => 'Racha más larga',    'texto' => 'Ten la racha de días seguidos más larga del gallinero', 'unica' => true],
    'madrugador'    => ['emoji' => '🐓', 'nombre' => 'El más madrugador',  'texto' => 'Apunta una recogida más temprano que nadie (desde las 5:00, el mismo día)', 'unica' => true],
    'arcade'        => ['emoji' => '🕹️', 'nombre' => 'Récord arcade',      'texto' => 'Ten la mejor puntuación de Atrapa huevos (Juegos → Arcade)', 'unica' => true],
    'carrera'       => ['emoji' => '🏁', 'nombre' => 'Gallina veloz',      'texto' => 'Ten la mejor puntuación de la Carrera de la gallina (Juegos → Arcade)', 'unica' => true],
    'zorros'        => ['emoji' => '🦊', 'nombre' => 'Guardián del gallinero', 'texto' => 'Ten la mejor puntuación de Guarda el gallinero (Juegos → Arcade)', 'unica' => true],
    'picotea'       => ['emoji' => '🌽', 'nombre' => 'Pico de oro',        'texto' => 'Ten la mejor puntuación de Picotea (Juegos → Arcade)', 'unica' => true],
    'pollitos'      => ['emoji' => '🐤', 'nombre' => 'Mamá gallina',       'texto' => 'Ten la mejor puntuación de Pollitos en fila (Juegos → Arcade)', 'unica' => true],
    'bomba'         => ['emoji' => '💥', 'nombre' => 'Dinamitera',         'texto' => 'Ten la mejor puntuación de Huevo bomba (Juegos → Arcade)', 'unica' => true],
    'vuela'         => ['emoji' => '🪶', 'nombre' => 'Pollito volador',    'texto' => 'Ten la mejor puntuación de Vuela, pollito (Juegos → Arcade)', 'unica' => true],
    'invasores'     => ['emoji' => '🛡️', 'nombre' => 'Defensora del corral', 'texto' => 'Ten la mejor puntuación de Invasores del corral (Juegos → Arcade)', 'unica' => true],
    'duelo'         => ['emoji' => '🤠', 'nombre' => 'Pistolera más rápida', 'texto' => 'Ten la mejor puntuación de Duelo al amanecer (Juegos → Arcade)', 'unica' => true],
    'tirachinas'    => ['emoji' => '🪵', 'nombre' => 'Tiradora certera',   'texto' => 'Ten la mejor puntuación de Tirachinas del corral (Juegos → Arcade)', 'unica' => true],
    'tractor'       => ['emoji' => '🚜', 'nombre' => 'Tractorista',        'texto' => 'Ten la mejor puntuación de Tractor a la feria (Juegos → Arcade)', 'unica' => true],
];

// Minijuegos de Juegos → Arcade (arcade.php). El mejor récord de cada juego da su medalla única
// (ARCADE_MEDALLAS: juego → código de medalla); no cuentan en el ranking de huevos.
const ARCADE_JUEGOS = ['atrapa' => 'Atrapa huevos', 'carrera' => 'Carrera de la gallina',
    'gallinero' => 'Guarda el gallinero', 'picotea' => 'Picotea', 'pollitos' => 'Pollitos en fila',
    'bomba' => 'Huevo bomba', 'vuela' => 'Vuela, pollito', 'invasores' => 'Invasores del corral', 'duelo' => 'Duelo al amanecer',
    'tirachinas' => 'Tirachinas del corral', 'tractor' => 'Tractor a la feria'];
const ARCADE_MEDALLAS = ['atrapa' => 'arcade', 'carrera' => 'carrera', 'gallinero' => 'zorros',
    'picotea' => 'picotea', 'pollitos' => 'pollitos', 'bomba' => 'bomba', 'vuela' => 'vuela', 'invasores' => 'invasores', 'duelo' => 'duelo',
    'tirachinas' => 'tirachinas', 'tractor' => 'tractor'];

const MADRUGADOR_DESDE = '05:00:00';   // antes de esa hora es trasnochar, no madrugar
// Reglas configurables en Ajustes → Gamificación (valores por defecto en AJUSTES_DEFECTO):
//   «adivina»: por los huevos de un día se apuesta desde adivina_apertura (20:30) del anterior hasta
//   adivina_cierre (18:00) de ese día o hasta que se apunta la primera recogida de ese día, lo que llegue antes;
//   entre medias no se puede. Una apuesta por persona y día, sin cambios.
//   Se resuelven a adivina_resultado (20:00). Puntos según la diferencia: exacto, a uno y a dos.
//   oro_prob: huevo de oro, 1 de cada N tiradas (una por persona y día, solo hoy); 0 = desactivado.
/** Reglas del juego leídas de los ajustes: cierre, apertura, resultado, puntos [dif => puntos] y oro. */
function reglas_juego(): array
{
    static $r = null;
    if ($r !== null) return $r;
    $a = ajustes();
    return $r = [
        'cierre' => $a['adivina_cierre'], 'apertura' => $a['adivina_apertura'], 'resultado' => $a['adivina_resultado'],
        'puntos' => [0 => (int) $a['adivina_exacto'], 1 => (int) $a['adivina_a_uno'], 2 => (int) $a['adivina_a_dos']],
        'oro' => (int) $a['oro_prob'],
    ];
}

/** Primer día cuyas apuestas aún no están resueltas: hoy antes de la hora del resultado; mañana desde entonces. */
function adivina_limite(): string
{
    return date('H:i') < reglas_juego()['resultado'] ? date('Y-m-d') : date('Y-m-d', strtotime('+1 day'));
}

/** ¿Hay ya alguna recogida apuntada con fecha de hoy? Desde ese momento no se puede apostar por hoy. */
function hay_recogida_hoy(): bool
{
    $st = db()->prepare('SELECT 1 FROM puestas WHERE fecha = ? LIMIT 1');
    $st->execute([date('Y-m-d')]);
    return (bool) $st->fetchColumn();
}

/**
 * Día por el que se puede apostar ahora mismo: hoy hasta la hora de cierre, salvo que ya se haya apuntado alguna
 * recogida de hoy (entonces se cierra en ese momento); mañana desde la apertura. null si está cerrado.
 */
function adivina_objetivo(): ?string
{
    $h = date('H:i');
    if ($h < reglas_juego()['cierre']) return hay_recogida_hoy() ? null : date('Y-m-d');
    if ($h >= reglas_juego()['apertura']) return date('Y-m-d', strtotime('+1 day'));
    return null;
}

/** Tira el dado del huevo de oro tras guardar una recogida de hoy. Una sola tirada por persona y día. */
function tirar_huevo_de_oro(int $uid, string $fecha, int $recogida): bool
{
    $n = reglas_juego()['oro'];
    if ($fecha !== date('Y-m-d') || $n < 1) return false;
    $st = db()->prepare('INSERT OR IGNORE INTO oro_tiradas(usuario_id, fecha) VALUES (?, ?)');
    $st->execute([$uid, $fecha]);
    if ($st->rowCount() === 0 || random_int(1, $n) !== 1) return false;
    db()->prepare('UPDATE puestas SET oro = 1 WHERE id = ?')->execute([$recogida]);
    return true;
}

/** Huevos de oro por persona (opcionalmente en un rango): [uid => n]. */
function oros(?string $desde = null, ?string $hasta = null): array
{
    $sql = 'SELECT usuario_id, COUNT(*) FROM puestas WHERE oro = 1 AND usuario_id IS NOT NULL';
    $args = [];
    if ($desde !== null) { $sql .= ' AND fecha BETWEEN ? AND ?'; $args = [$desde, $hasta]; }
    $st = db()->prepare($sql . ' GROUP BY usuario_id');
    $st->execute($args);
    return array_map('intval', $st->fetchAll(PDO::FETCH_KEY_PAIR));
}

// ---------------------------------------------------------------- Gallina-bot
// Un jugador más de «adivina», que maneja la app (nombre editable en Ajustes → Gamificación; ajustes bot_*).
// Apuesta una vez por día, la primera vez que alguien abre el juego con las apuestas de ese día abiertas, y
// solo con los datos de los días anteriores. En los resultados es el usuario_id 0 (BOT_ID); no entra en el ranking
// de huevos ni gana medallas.
const BOT_ID = 0;
const BOT_EMOJI = '🤖';

function bot_activo(): bool
{
    return ajustes()['bot_activo'] === '1';
}

function bot_persona(): array
{
    return ['id' => BOT_ID, 'nombre' => ajustes()['bot_nombre'] ?: 'Gallinator', 'emoji' => BOT_EMOJI, 'bot' => true];
}

/** Horas de luz (de la salida a la puesta del sol) un día en una latitud. */
function horas_luz(string $fecha, float $lat): float
{
    $n = (int) date('z', strtotime($fecha)) + 1;
    $decl = deg2rad(23.44) * sin(2 * M_PI * (284 + $n) / 365);
    $phi = deg2rad($lat);
    $cosH = (sin(deg2rad(-0.833)) - sin($phi) * sin($decl)) / (cos($phi) * cos($decl));
    return 2 * rad2deg(acos(max(-1.0, min(1.0, $cosH)))) / 15;
}

/**
 * Lo que apuesta el bot por los huevos de $dia, con los días anteriores: la puesta por gallina y día de la
 * última semana (60 %) y de las dos últimas (40 %), por las gallinas que hay; sin censo, la media de huevos
 * por día. Si se sabe la ubicación, se corrige por cuánto ha cambiado la luz (si hay más luz, ponen más).
 * ['huevos' => n, 'razon' => [...]] o null si aún no hay puestas.
 */
function bot_prediccion(string $dia): ?array
{
    $primera = db()->query('SELECT MIN(fecha) FROM puestas')->fetchColumn();
    if (!$primera || $primera >= $dia) return null;
    $ayer = date('Y-m-d', strtotime("$dia -1 day"));
    $ventana = function (int $n) use ($dia, $ayer, $primera): array {
        $desde = max(date('Y-m-d', strtotime("$dia -$n days")), $primera);
        $st = db()->prepare('SELECT COALESCE(SUM(huevos), 0) FROM puestas WHERE fecha BETWEEN ? AND ?');
        $st->execute([$desde, $ayer]);
        $dias = (int) round((strtotime($ayer . ' 12:00') - strtotime($desde . ' 12:00')) / 86400) + 1;
        $t = tasa_puesta($desde, $ayer);
        return ['desde' => $desde, 'media' => (int) $st->fetchColumn() / max(1, $dias),
                'por_gallina' => $t && $t['gallina_dias'] ? $t['puestos'] / $t['gallina_dias'] : null];
    };
    $v7 = $ventana(7);
    $v14 = $ventana(14);
    $gallinas = gallinas_en($ayer);
    $razon = ['media7' => round($v7['media'], 2), 'media14' => round($v14['media'], 2), 'gallinas' => null,
              'por_gallina' => null, 'luz_min' => null];
    if ($v7['por_gallina'] !== null && $v14['por_gallina'] !== null && $gallinas > 0) {
        $porGallina = 0.6 * $v7['por_gallina'] + 0.4 * $v14['por_gallina'];
        $estimacion = $porGallina * $gallinas;
        $razon['gallinas'] = $gallinas;
        $razon['por_gallina'] = round($porGallina, 3);
    } else {
        $estimacion = 0.6 * $v7['media'] + 0.4 * $v14['media'];
    }
    $ub = ubicacion();
    if ($ub) {
        // Luz del día frente a la de mitad de la ventana (hace una semana).
        $luzDia = horas_luz($dia, $ub['lat']);
        $luzRef = horas_luz(date('Y-m-d', strtotime("$dia -7 days")), $ub['lat']);
        if ($luzRef > 0) $estimacion *= $luzDia / $luzRef;
        $razon['luz_min'] = (int) round(($luzDia - $luzRef) * 60);
    }
    $razon['estimacion'] = round($estimacion, 2);
    return ['huevos' => max(0, (int) round($estimacion)), 'razon' => $razon];
}

/**
 * Previsión de puestas de la semana en curso (lunes a domingo), con el mismo cálculo que Gallinator:
 * los días pasados, lo apuntado; hoy, lo apuntado o la estimación si es mayor; los que faltan, la estimación
 * de hoy corregida por la luz de cada día. null si no hay datos para estimar.
 * → {desde, hasta, llevamos, previstos (lo que falta), total, dias: [[fecha, huevos, 'real'|'hoy'|'prevision']]}
 */
function prevision_semana(): ?array
{
    $hoy = date('Y-m-d');
    $p = bot_prediccion($hoy);
    if ($p === null) return null;
    $est = (float) $p['razon']['estimacion'];
    $lunes = date('Y-m-d', strtotime('monday this week'));
    $domingo = date('Y-m-d', strtotime("$lunes +6 days"));
    $st = db()->prepare('SELECT fecha, SUM(huevos) FROM puestas WHERE fecha BETWEEN ? AND ? GROUP BY fecha');
    $st->execute([$lunes, $domingo]);
    $real = array_map('intval', $st->fetchAll(PDO::FETCH_KEY_PAIR));
    $ub = ubicacion();
    $luzHoy = $ub ? horas_luz($hoy, $ub['lat']) : 0;
    $dias = []; $llevamos = 0; $total = 0.0;
    for ($d = $lunes; $d <= $domingo; $d = date('Y-m-d', strtotime("$d +1 day"))) {
        $r = $real[$d] ?? 0;
        if ($d < $hoy) { $dias[] = [$d, $r, 'real']; $llevamos += $r; $total += $r; continue; }
        $e = $est * ($luzHoy > 0 ? horas_luz($d, $ub['lat']) / $luzHoy : 1);
        if ($d === $hoy) {
            $llevamos += $r;
            $h = max($r, $e);
            $dias[] = [$d, (int) round($h), 'hoy'];
            $total += $h;
        } else {
            $dias[] = [$d, (int) round($e), 'prevision'];
            $total += $e;
        }
    }
    $total = (int) round($total);
    return ['desde' => $lunes, 'hasta' => $domingo, 'llevamos' => $llevamos, 'previstos' => max(0, $total - $llevamos),
            'total' => max($total, $llevamos), 'dias' => $dias];
}

/** El bot apuesta por $dia si aún no lo ha hecho (y está activo). */
function bot_apostar(string $dia): void
{
    if (!bot_activo()) return;
    $st = db()->prepare('SELECT 1 FROM predicciones_bot WHERE fecha = ?');
    $st->execute([$dia]);
    if ($st->fetchColumn()) return;
    $p = bot_prediccion($dia);
    if ($p === null) return;
    db()->prepare('INSERT OR IGNORE INTO predicciones_bot(fecha, huevos, razon, creado) VALUES (?, ?, ?, ?)')
        ->execute([$dia, $p['huevos'], json_encode($p['razon']), date('Y-m-d H:i:s')]);
}

/** Cómo calculó el bot su apuesta de un día (null si no apostó). */
function bot_razon(string $dia): ?array
{
    $st = db()->prepare('SELECT razon FROM predicciones_bot WHERE fecha = ?');
    $st->execute([$dia]);
    $r = $st->fetchColumn();
    return $r ? json_decode($r, true) : null;
}

/** Apuestas de un día, incluida la del bot si está activo: [uid => huevos] por orden de apuesta. */
function apuestas_dia(string $dia): array
{
    $st = db()->prepare('SELECT usuario_id, huevos FROM (
                             SELECT usuario_id, huevos, creado FROM predicciones WHERE fecha = ?
                             UNION ALL SELECT 0, huevos, creado FROM predicciones_bot WHERE fecha = ? AND ?)
                         ORDER BY creado');
    $st->execute([$dia, $dia, bot_activo() ? 1 : 0]);
    return array_map('intval', $st->fetchAll(PDO::FETCH_KEY_PAIR));
}

function puntos_adivina(int $apuesta, int $real): int
{
    return reglas_juego()['puntos'][abs($apuesta - $real)] ?? 0;
}

/** Apuestas ya resueltas (días anteriores y hoy desde las 20:00), con lo que hubo y los puntos: [['fecha','usuario_id','huevos','total','puntos']]. */
function adivina_resueltas(?string $desde = null, ?string $hasta = null): array
{
    $sql = 'SELECT a.fecha, a.usuario_id, a.huevos,
                   COALESCE((SELECT SUM(p.huevos) FROM puestas p WHERE p.fecha = a.fecha), 0) AS total
            FROM (SELECT fecha, usuario_id, huevos FROM predicciones
                  UNION ALL SELECT fecha, 0, huevos FROM predicciones_bot WHERE ?) a WHERE a.fecha < ?';
    $args = [bot_activo() ? 1 : 0, adivina_limite()];
    if ($desde !== null) { $sql .= ' AND a.fecha BETWEEN ? AND ?'; array_push($args, $desde, $hasta); }
    $st = db()->prepare($sql . ' ORDER BY a.fecha, a.usuario_id');
    $st->execute($args);
    $out = [];
    foreach ($st as $r) {
        $r = ['fecha' => $r['fecha'], 'usuario_id' => (int) $r['usuario_id'], 'huevos' => (int) $r['huevos'], 'total' => (int) $r['total']];
        $out[] = $r + ['puntos' => puntos_adivina($r['huevos'], $r['total'])];
    }
    return $out;
}

/**
 * Estado de «adivina los huevos» para una persona:
 *   objetivo: día por el que se puede apostar ahora (null = cerrado); mia: su apuesta por ese día;
 *   apostado: quién ha apostado ya por él (sin cifras); hoy: apuestas de hoy con cifras, solo entre
 *   el cierre y el anuncio de ganadores, y lo que llevamos; ultimo: el último día resuelto.
 */
function adivina_estado(int $uid, array $usuarios): array
{
    $hoy = date('Y-m-d');
    $objetivo = adivina_objetivo();
    if (bot_activo()) $usuarios[BOT_ID] = bot_persona();
    $persona = fn(int $id) => $usuarios[$id] ?? ['id' => $id, 'nombre' => '?', 'emoji' => '❔'];

    $paraObjetivo = [];
    if ($objetivo) {
        bot_apostar($objetivo);
        $paraObjetivo = apuestas_dia($objetivo);
    }
    $paraHoy = [];
    if ($objetivo !== $hoy && adivina_limite() === $hoy) {
        $paraHoy = apuestas_dia($hoy);
    }
    $st = db()->prepare('SELECT COALESCE(SUM(huevos), 0) FROM puestas WHERE fecha = ?');
    $st->execute([$hoy]);
    $llevamos = (int) $st->fetchColumn();

    $resueltas = adivina_resueltas();
    $ultimoDia = $resueltas ? end($resueltas)['fecha'] : null;
    $ultimo = null;
    if ($ultimoDia) {
        $del = array_values(array_filter($resueltas, fn($r) => $r['fecha'] === $ultimoDia));
        usort($del, fn($a, $b) => $b['puntos'] <=> $a['puntos']);
        $ultimo = ['fecha' => $ultimoDia, 'total' => $del[0]['total'], 'bot_razon' => bot_activo() ? bot_razon($ultimoDia) : null,
                   'apuestas' => array_map(fn($r) => $persona($r['usuario_id']) + ['huevos' => $r['huevos'], 'puntos' => $r['puntos']], $del)];
    }

    // Duelo del mes: días en que la familia (su mejor apuesta) quedó más cerca que el bot, y al revés.
    $duelo = null;
    if (bot_activo()) {
        $duelo = ['familia' => 0, 'bot' => 0, 'empates' => 0];
        $porDia = [];
        foreach ($resueltas as $r) if ($r['fecha'] >= date('Y-m-01')) $porDia[$r['fecha']][] = $r;
        foreach ($porDia as $rs) {
            $bot = null;
            $fam = null;
            foreach ($rs as $r) {
                $dif = abs($r['huevos'] - $r['total']);
                if ($r['usuario_id'] === BOT_ID) $bot = $dif; else $fam = min($fam ?? PHP_INT_MAX, $dif);
            }
            if ($bot === null || $fam === null) continue;
            $duelo[$fam < $bot ? 'familia' : ($fam > $bot ? 'bot' : 'empates')]++;
        }
    }

    $mes = date('Y-m-01');
    $puntos = [];
    foreach ($usuarios as $id => $u) $puntos[$id] = $u + ['mes' => 0, 'total' => 0, 'exactos' => 0];
    foreach ($resueltas as $r) {
        if (!isset($puntos[$r['usuario_id']])) continue;
        $puntos[$r['usuario_id']]['total'] += $r['puntos'];
        if ($r['fecha'] >= $mes) $puntos[$r['usuario_id']]['mes'] += $r['puntos'];
        if ($r['huevos'] === $r['total']) $puntos[$r['usuario_id']]['exactos']++;
    }
    $puntos = array_values(array_filter($puntos, fn($p) => $p['total'] > 0));
    usort($puntos, fn($a, $b) => [$b['mes'], $b['total'], $a['nombre']] <=> [$a['mes'], $a['total'], $b['nombre']]);

    return [
        'objetivo' => $objetivo,
        // Cerrada antes de la hora porque ya hay recogidas de hoy (para explicarlo en la tarjeta).
        'cerrada_recogida' => $objetivo === null && date('H:i') < reglas_juego()['cierre'],
        'mia' => $paraObjetivo[$uid] ?? null,
        'apostado' => array_map($persona, array_keys($paraObjetivo)),        // quién ha apostado (sin cifras)
        'hoy' => ['fecha' => $hoy, 'llevamos' => $llevamos,
                  'apuestas' => array_map(fn($id, $h) => $persona($id) + ['huevos' => $h], array_keys($paraHoy), $paraHoy),
                  'bot_razon' => $paraHoy && isset($paraHoy[BOT_ID]) ? bot_razon($hoy) : null],
        'ultimo' => $ultimo,
        'bot' => bot_activo() ? bot_persona() + ['duelo' => $duelo] : null,
        'puntos' => $puntos,
        'reglas' => ['exacto' => reglas_juego()['puntos'][0], 'a_uno' => reglas_juego()['puntos'][1],
                     'a_dos' => reglas_juego()['puntos'][2], 'cierre' => reglas_juego()['cierre'],
                     'apertura' => reglas_juego()['apertura'], 'resultado' => reglas_juego()['resultado']],
    ];
}

// ---------------------------------------------------------------- Apuesta semanal
// Cuántos huevos recogeremos entre todos de lunes a domingo. Se apuesta el sábado y el domingo anteriores, hasta
// las SEMANA_CIERRE del domingo; una apuesta por persona y semana, sin cambios. Se resuelve el domingo a la hora del
// resultado. Puntos según la diferencia (SEMANA_PUNTOS); quien queda más cerca (bot incluido) gana la semana y
// la medalla 🗓️ (si el más cercano es el bot, nadie de la familia la gana esa semana). La gallina-bot apuesta su
// estimación diaria (bot_prediccion) × 7.
const SEMANA_PUNTOS = [0 => 10, 2 => 5, 5 => 2];   // diferencia máxima => puntos (el primer tramo que encaje)
const SEMANA_CIERRE = '22:00';                     // el domingo, a esta hora, se cierra la apuesta de la semana siguiente

/** Lunes de la semana por la que se puede apostar ahora (null si está cerrado: del domingo a las 22:00 al viernes). */
function semana_objetivo(): ?string
{
    $n = (int) date('N');
    if ($n === 6 || ($n === 7 && date('H:i') < SEMANA_CIERRE)) return date('Y-m-d', strtotime('next monday'));
    return null;
}

/** ¿Está resuelta la semana que empieza en $lunes? (desde la hora del resultado de su domingo) */
function semana_resuelta(string $lunes): bool
{
    $dom = date('Y-m-d', strtotime("$lunes +6 days"));
    $hoy = date('Y-m-d');
    return $dom < $hoy || ($dom === $hoy && date('H:i') >= reglas_juego()['resultado']);
}

function puntos_semana(int $apuesta, int $real): int
{
    foreach (SEMANA_PUNTOS as $dif => $p) if (abs($apuesta - $real) <= $dif) return $p;
    return 0;
}

/** La gallina-bot apuesta por la semana de $lunes si aún no lo ha hecho: su estimación de hoy × 7. */
function semana_bot_apostar(string $lunes): void
{
    if (!bot_activo()) return;
    $st = db()->prepare('SELECT 1 FROM predicciones_semana WHERE usuario_id = 0 AND lunes = ?');
    $st->execute([$lunes]);
    if ($st->fetchColumn()) return;
    $p = bot_prediccion(date('Y-m-d'));
    if ($p === null) return;
    $razon = $p['razon'] + ['semana' => round($p['razon']['estimacion'] * 7, 1)];
    db()->prepare('INSERT OR IGNORE INTO predicciones_semana(usuario_id, lunes, huevos, razon, creado) VALUES (0, ?, ?, ?, ?)')
        ->execute([$lunes, max(0, (int) round($p['razon']['estimacion'] * 7)), json_encode($razon), date('Y-m-d H:i:s')]);
}

/** Apuestas de una semana (la del bot solo si está activo): [uid => huevos] por orden de apuesta. */
function semana_apuestas(string $lunes): array
{
    $st = db()->prepare('SELECT usuario_id, huevos FROM predicciones_semana WHERE lunes = ? AND (usuario_id <> 0 OR ?) ORDER BY creado, id');
    $st->execute([$lunes, bot_activo() ? 1 : 0]);
    return array_map('intval', $st->fetchAll(PDO::FETCH_KEY_PAIR));
}

/** Huevos recogidos (todas las recogidas, con o sin autor) de la semana de $lunes hasta hoy. */
function semana_total(string $lunes): int
{
    $st = db()->prepare('SELECT COALESCE(SUM(huevos), 0) FROM puestas WHERE fecha BETWEEN ? AND ?');
    $st->execute([$lunes, date('Y-m-d', strtotime("$lunes +6 days"))]);
    return (int) $st->fetchColumn();
}

/**
 * Semanas resueltas, de la más antigua a la más reciente:
 * [lunes => ['total', 'apuestas' => [uid => ['huevos', 'puntos', 'dif']], 'ganadores' => [uid, …] (los más cercanos)]].
 */
function semanas_resueltas(): array
{
    static $cache = null;
    if ($cache !== null) return $cache;
    $st = db()->prepare('SELECT usuario_id, lunes, huevos FROM predicciones_semana WHERE usuario_id <> 0 OR ? ORDER BY lunes, creado, id');
    $st->execute([bot_activo() ? 1 : 0]);
    $out = [];
    foreach ($st as $r) {
        $l = $r['lunes'];
        if (!semana_resuelta($l)) continue;
        $out[$l] ??= ['total' => semana_total($l), 'apuestas' => [], 'ganadores' => []];
        $h = (int) $r['huevos'];
        $out[$l]['apuestas'][(int) $r['usuario_id']] = ['huevos' => $h, 'puntos' => puntos_semana($h, $out[$l]['total']),
                                                         'dif' => abs($h - $out[$l]['total'])];
    }
    foreach ($out as &$s) {
        $min = min(array_column($s['apuestas'], 'dif'));
        $s['ganadores'] = array_keys(array_filter($s['apuestas'], fn($a) => $a['dif'] === $min));
    }
    unset($s);
    return $cache = $out;
}

/** Semanas ganadas por cada persona de la familia (sin el bot): [uid => n]. */
function profetas(): array
{
    $n = [];
    foreach (semanas_resueltas() as $s) foreach ($s['ganadores'] as $uid) if ($uid !== BOT_ID) $n[$uid] = ($n[$uid] ?? 0) + 1;
    return $n;
}

/**
 * Estado de la apuesta semanal para una persona:
 *   objetivo: lunes de la semana por la que se puede apostar (null = cerrado); mia: su apuesta; apostado: quién ha
 *   apostado ya (sin cifras); actual: la semana en curso con lo que llevamos y, una vez cerradas, las apuestas con
 *   cifras; ultima: la última semana resuelta; puntos: clasificación (puntos y semanas ganadas); reglas.
 */
function semana_estado(int $uid, array $usuarios): array
{
    if (bot_activo()) $usuarios[BOT_ID] = bot_persona();
    $persona = fn(int $id) => $usuarios[$id] ?? ['id' => $id, 'nombre' => '?', 'emoji' => '❔'];
    $objetivo = semana_objetivo();
    $paraObjetivo = [];
    if ($objetivo) {
        semana_bot_apostar($objetivo);
        $paraObjetivo = semana_apuestas($objetivo);
    }
    $hoy = date('Y-m-d');
    $lunes = lunes_de($hoy);
    $actual = null;
    if ($objetivo !== $lunes && !semana_resuelta($lunes)) {
        $ap = semana_apuestas($lunes);
        $actual = ['lunes' => $lunes, 'domingo' => date('Y-m-d', strtotime("$lunes +6 days")), 'llevamos' => semana_total($lunes),
                   'dia' => (int) date('N'),
                   'apuestas' => array_map(fn($id, $h) => $persona($id) + ['huevos' => $h], array_keys($ap), $ap)];
    }
    $res = semanas_resueltas();
    $ultima = null;
    if ($res) {
        $l = array_key_last($res);
        $s = $res[$l];
        $ap = [];
        foreach ($s['apuestas'] as $id => $a) $ap[] = $persona($id) + $a + ['gana' => in_array($id, $s['ganadores'], true)];
        usort($ap, fn($a, $b) => [$a['dif'], $a['nombre']] <=> [$b['dif'], $b['nombre']]);
        $ultima = ['lunes' => $l, 'domingo' => date('Y-m-d', strtotime("$l +6 days")), 'total' => $s['total'], 'apuestas' => $ap];
    }
    $puntos = [];
    foreach ($res as $s) {
        foreach ($s['apuestas'] as $id => $a) {
            if (!isset($usuarios[$id])) continue;
            $puntos[$id] ??= $persona($id) + ['puntos' => 0, 'ganadas' => 0, 'apuestas' => 0, 'exactas' => 0];
            $puntos[$id]['puntos'] += $a['puntos'];
            $puntos[$id]['apuestas']++;
            if ($a['dif'] === 0) $puntos[$id]['exactas']++;
            if (in_array($id, $s['ganadores'], true)) $puntos[$id]['ganadas']++;
        }
    }
    $puntos = array_values($puntos);
    usort($puntos, fn($a, $b) => [$b['puntos'], $b['ganadas'], $a['nombre']] <=> [$a['puntos'], $a['ganadas'], $b['nombre']]);
    $puntosTxt = [];
    foreach (SEMANA_PUNTOS as $d => $p) $puntosTxt[] = ['dif' => $d, 'puntos' => $p];
    return [
        'objetivo' => $objetivo,
        // Cerrada antes de la hora porque ya hay recogidas de hoy (para explicarlo en la tarjeta).
        'cerrada_recogida' => $objetivo === null && date('H:i') < reglas_juego()['cierre'],
        'objetivo_domingo' => $objetivo ? date('Y-m-d', strtotime("$objetivo +6 days")) : null,
        'mia' => $paraObjetivo[$uid] ?? null,
        'apostado' => array_map($persona, array_keys($paraObjetivo)),
        'actual' => $actual,
        'ultima' => $ultima,
        'puntos' => $puntos,
        'reglas' => ['puntos' => $puntosTxt, 'cierre' => SEMANA_CIERRE, 'resultado' => reglas_juego()['resultado']],
    ];
}

function lunes_de(string $f): string
{
    return date('Y-m-d', strtotime($f . ' -' . (((int) date('N', strtotime($f))) - 1) . ' days'));
}

/** Usuarios: [id => ['id','nombre','emoji']] por nombre. */
function juego_usuarios(): array
{
    $out = [];
    foreach (db()->query('SELECT id, nombre, emoji FROM usuarios ORDER BY nombre COLLATE NOCASE') as $u) {
        $out[(int) $u['id']] = ['id' => (int) $u['id'], 'nombre' => $u['nombre'], 'emoji' => $u['emoji']];
    }
    return $out;
}

/** Huevos recogidos por persona y día: [uid => [fecha => huevos]] (fechas en orden). */
function juego_diario(): array
{
    $out = [];
    $q = db()->query('SELECT usuario_id, fecha, SUM(huevos) AS h FROM puestas
                      WHERE usuario_id IS NOT NULL GROUP BY usuario_id, fecha ORDER BY fecha');
    foreach ($q as $r) {
        $out[(int) $r['usuario_id']][$r['fecha']] = (int) $r['h'];
    }
    return $out;
}

/**
 * Huevos centenarios: el huevo número 100, 200, 300… del gallinero, contando todas las recogidas
 * (también las anteriores a los usuarios) por fecha y hora de apunte. Se lo lleva quien apuntó la
 * recogida que lo contiene; si no tiene autor, no es de nadie.
 * ['usuarios' => [uid => [100, 300, …]], 'recogidas' => [puesta_id => [100, …]]].
 */
function centenarios(): array
{
    $out = ['usuarios' => [], 'recogidas' => []];
    $acum = 0;
    foreach (db()->query('SELECT id, usuario_id, huevos FROM puestas ORDER BY fecha, creado, id') as $r) {
        $antes = $acum;
        $acum += (int) $r['huevos'];
        for ($n = intdiv($antes, 100) * 100 + 100; $n <= $acum; $n += 100) {
            $out['recogidas'][(int) $r['id']][] = $n;
            if ($r['usuario_id'] !== null) $out['usuarios'][(int) $r['usuario_id']][] = $n;
        }
    }
    return $out;
}

/** Suma de huevos por persona entre dos fechas (incluidas). */
function suma_rango(array $diario, int $uid, string $desde, string $hasta): int
{
    $t = 0;
    foreach ($diario[$uid] ?? [] as $f => $h) {
        if ($f >= $desde && $f <= $hasta) $t += $h;
    }
    return $t;
}

/** Clasificación de todos los usuarios en un rango, con puesto (los empates comparten puesto). */
function clasificacion(array $usuarios, array $diario, string $desde, string $hasta): array
{
    $filas = [];
    foreach ($usuarios as $uid => $u) {
        $filas[] = $u + ['huevos' => suma_rango($diario, $uid, $desde, $hasta)];
    }
    usort($filas, fn($a, $b) => [$b['huevos'], $a['nombre']] <=> [$a['huevos'], $b['nombre']]);
    $puesto = 0; $anterior = null;
    foreach ($filas as $i => &$f) {
        if ($f['huevos'] !== $anterior) { $puesto = $i + 1; $anterior = $f['huevos']; }
        $f['puesto'] = $f['huevos'] > 0 ? $puesto : null;
    }
    unset($f);
    return $filas;
}

/** Ganadores de un rango (los que comparten el máximo, si es > 0). */
function ganadores(array $usuarios, array $diario, string $desde, string $hasta): ?array
{
    $c = clasificacion($usuarios, $diario, $desde, $hasta);
    if (!$c || $c[0]['huevos'] <= 0) return null;
    $max = $c[0]['huevos'];
    return [
        'desde' => $desde, 'hasta' => $hasta, 'huevos' => $max,
        'ganadores' => array_values(array_map(
            fn($f) => ['id' => $f['id'], 'nombre' => $f['nombre'], 'emoji' => $f['emoji']],
            array_filter($c, fn($f) => $f['huevos'] === $max)
        )),
    ];
}

/** Rachas de días consecutivos: [actual, mejor]. La actual vale si llega a hoy o a ayer. */
function rachas(array $dias): array
{
    $mejor = 0; $run = 0; $prev = null;
    foreach (array_keys($dias) as $f) {
        $run = ($prev !== null && date('Y-m-d', strtotime($prev . ' +1 day')) === $f) ? $run + 1 : 1;
        $mejor = max($mejor, $run);
        $prev = $f;
    }
    $hoy = date('Y-m-d');
    $ayer = date('Y-m-d', strtotime('-1 day'));
    $actual = ($prev === $hoy || $prev === $ayer) ? $run : 0;
    return [$actual, $mejor];
}

/**
 * Medallas únicas: quién tiene ahora cada una y con qué marca.
 * [codigo => ['uids' => [...], 'valor' => texto]]. Mejor marca; en empate, quien llegó antes (si fue el mismo día, la comparten).
 */
function titulos(array $diario): array
{
    $mejor = function (array $cands): ?array {   // cands: [uid => [marca, fecha, texto]], marca menor = mejor
        if (!$cands) return null;
        uasort($cands, fn($a, $b) => [$a[0], $a[1]] <=> [$b[0], $b[1]]);
        $top = reset($cands);
        $uids = array_keys(array_filter($cands, fn($c) => $c[0] === $top[0] && $c[1] === $top[1]));
        return ['uids' => $uids, 'valor' => $top[2]];
    };

    $docena = []; $racha = [];
    foreach ($diario as $uid => $dias) {
        if (!$dias) continue;
        // Docena exprés: días desde la primera recogida hasta llegar a 12 (ambos incluidos).
        $primera = array_key_first($dias); $acum = 0;
        foreach ($dias as $f => $h) {
            $acum += $h;
            if ($acum >= 12) {
                $n = (int) ((strtotime($f) - strtotime($primera)) / 86400) + 1;
                $docena[$uid] = [$n, $f, $n === 1 ? '1 día' : "$n días"];
                break;
            }
        }
        // Racha más larga: la mejor racha y el día en que la alcanzó por primera vez.
        $max = 0; $cuando = null; $run = 0; $prev = null;
        foreach (array_keys($dias) as $f) {
            $run = ($prev !== null && date('Y-m-d', strtotime($prev . ' +1 day')) === $f) ? $run + 1 : 1;
            if ($run > $max) { $max = $run; $cuando = $f; }
            $prev = $f;
        }
        if ($max >= 2) $racha[$uid] = [-$max, $cuando, "$max días"];
    }

    // Madrugador: hora más temprana a la que se apuntó una recogida del mismo día (desde MADRUGADOR_DESDE).
    $madrugada = [];
    $q = db()->prepare("SELECT usuario_id, creado FROM puestas
                        WHERE usuario_id IS NOT NULL AND substr(creado, 1, 10) = fecha AND substr(creado, 12, 8) >= ?");
    $q->execute([MADRUGADOR_DESDE]);
    foreach ($q as $r) {
        $uid = (int) $r['usuario_id'];
        $hora = substr($r['creado'], 11, 8);
        $c = [$hora, $r['creado'], substr($hora, 0, 5)];
        if (!isset($madrugada[$uid]) || [$c[0], $c[1]] < [$madrugada[$uid][0], $madrugada[$uid][1]]) $madrugada[$uid] = $c;
    }

    // Récords arcade: la mejor puntuación de cada juego (en empate, quien llegó antes).
    $arcade = [];
    $q = db()->query('SELECT juego, usuario_id, puntos, creado FROM arcade_partidas WHERE puntos > 0');
    foreach ($q as $r) {
        $cod = ARCADE_MEDALLAS[$r['juego']] ?? null;
        if (!$cod) continue;
        $uid = (int) $r['usuario_id'];
        $c = [-(int) $r['puntos'], $r['creado'], $r['puntos'] . ' puntos'];
        $a = $arcade[$cod][$uid] ?? null;
        if (!$a || [$c[0], $c[1]] < [$a[0], $a[1]]) $arcade[$cod][$uid] = $c;
    }

    $out = [
        'docena_expres' => $mejor($docena),
        'racha_larga'   => $mejor($racha),
        'madrugador'    => $mejor($madrugada),
    ];
    foreach (ARCADE_MEDALLAS as $cod) $out[$cod] = $mejor($arcade[$cod] ?? []);
    return array_filter($out);
}

/** Medallas conseguidas por cada persona: [uid => [codigo, ...]]. */
function medallas(array $diario, ?array $titulos = null): array
{
    $titulos ??= titulos($diario);
    $centenarios = centenarios()['usuarios'];
    $profetas = profetas();
    $adivinos = [];
    foreach (adivina_resueltas() as $r) if ($r['huevos'] === $r['total']) $adivinos[$r['usuario_id']] = true;
    $out = [];
    // Récord: lo gana quien, en un día, supera (estrictamente) el máximo diario de cualquier persona
    // en los días anteriores. Una vez ganada, la medalla no se pierde aunque otro lo supere después.
    $porFecha = [];
    foreach ($diario as $uid => $dias) {
        foreach ($dias as $f => $h) $porFecha[$f][$uid] = $h;
    }
    ksort($porFecha);
    $record = null;
    $conRecord = [];
    foreach ($porFecha as $f => $personas) {
        $maxDia = max($personas);
        if ($record !== null) {
            foreach ($personas as $uid => $h) if ($h > $record) $conRecord[$uid] = true;
        }
        $record = max($record ?? 0, $maxDia);
    }
    foreach ($diario as $uid => $dias) {
        $total = array_sum($dias);
        [, $mejorRacha] = rachas($dias);
        $m = [];
        if ($total > 0) $m[] = 'primer_huevo';
        if ($total >= 12) $m[] = 'docena';
        if ($total >= 30) $m[] = 'carton';
        if ($total >= 100) $m[] = 'cien';
        if ($mejorRacha >= 7) $m[] = 'racha7';
        if (isset($conRecord[$uid])) $m[] = 'record';
        if (isset($adivinos[$uid])) $m[] = 'adivino';
        if (!empty($centenarios[$uid])) $m[] = 'centenario';
        if (!empty($profetas[$uid])) $m[] = 'profeta';
        foreach ($titulos as $codigo => $t) if (in_array($uid, $t['uids'], true)) $m[] = $codigo;
        $out[$uid] = $m;
    }
    foreach ($profetas as $uid => $_) if (!isset($out[$uid])) $out[$uid] = ['profeta'];
    // Quien tiene un récord arcade sin haber recogido huevos también lo luce.
    foreach (ARCADE_MEDALLAS as $cod) {
        foreach ($titulos[$cod]['uids'] ?? [] as $uid) if (!isset($diario[$uid])) $out[$uid][] = $cod;
    }
    return $out;
}

/** Trofeos por periodos completos ya terminados: [uid => ['semanas' => n, 'meses' => n]]. */
function trofeos(array $usuarios, array $diario): array
{
    $out = [];
    foreach ($usuarios as $uid => $_) $out[$uid] = ['semanas' => 0, 'meses' => 0];
    $fechas = [];
    foreach ($diario as $dias) $fechas = array_merge($fechas, array_keys($dias));
    if (!$fechas) return $out;
    $primera = min($fechas);
    $hoy = date('Y-m-d');

    for ($l = lunes_de($primera); ($fin = date('Y-m-d', strtotime("$l +6 days"))) < $hoy; $l = date('Y-m-d', strtotime("$l +7 days"))) {
        foreach (ganadores($usuarios, $diario, $l, $fin)['ganadores'] ?? [] as $g) $out[$g['id']]['semanas']++;
    }
    for ($m = substr($primera, 0, 7) . '-01'; ($fin = date('Y-m-t', strtotime($m))) < $hoy; $m = date('Y-m-01', strtotime("$m +1 month"))) {
        foreach (ganadores($usuarios, $diario, $m, $fin)['ganadores'] ?? [] as $g) $out[$g['id']]['meses']++;
    }
    return $out;
}

/** Datos completos para la vista Ranking y la ventana del campeón. */
function juego_estado(int $yoId = 0): array
{
    $usuarios = juego_usuarios();
    $diario = juego_diario();
    $hoy = date('Y-m-d');
    $lunes = lunes_de($hoy);
    $mes = date('Y-m-01');
    $lunesAnt = date('Y-m-d', strtotime("$lunes -7 days"));
    $mesAnt = date('Y-m-01', strtotime("$mes -1 month"));
    $tit = titulos($diario);
    $med = medallas($diario, $tit);
    $tro = trofeos($usuarios, $diario);
    $oro = oros();
    $cen = centenarios()['usuarios'];
    $pro = profetas();

    $personas = [];
    foreach ($usuarios as $uid => $u) {
        [$racha, $mejor] = rachas($diario[$uid] ?? []);
        $personas[] = $u + [
            'total' => array_sum($diario[$uid] ?? []),
            'racha' => $racha, 'mejor_racha' => $mejor,
            'medallas' => $med[$uid] ?? [],
            'trofeos' => $tro[$uid],
            'oros' => $oro[$uid] ?? 0,
            'centenarios' => $cen[$uid] ?? [],
            'profeta' => $pro[$uid] ?? 0,   // semanas ganadas en la apuesta semanal
        ];
    }
    return [
        'semana' => periodo($usuarios, $diario, $lunes, date('Y-m-d', strtotime("$lunes +6 days"))),
        'mes' => periodo($usuarios, $diario, $mes, date('Y-m-t')),
        'anio' => periodo($usuarios, $diario, date('Y-01-01'), date('Y-12-31')),
        'siempre' => ['desde' => primera_fecha($diario) ?? $hoy, 'hasta' => $hoy]
                     + periodo($usuarios, $diario, '0000-01-01', '9999-12-31'),
        'semana_pasada' => ganadores($usuarios, $diario, $lunesAnt, date('Y-m-d', strtotime("$lunesAnt +6 days"))),
        'mes_pasado' => ganadores($usuarios, $diario, $mesAnt, date('Y-m-t', strtotime($mesAnt))),
        'personas' => $personas,
        'medallas' => MEDALLAS,
        'titulos' => $tit,
        'adivina' => adivina_estado($yoId, $usuarios),
        'semanal' => semana_estado($yoId, $usuarios),
    ];
}

/** Un periodo del ranking: fechas y clasificación. */
function periodo(array $usuarios, array $diario, string $desde, string $hasta): array
{
    return ['desde' => $desde, 'hasta' => $hasta,
            'clasificacion' => clasificacion($usuarios, $diario, $desde, $hasta)];
}

/** Resumen de un mes (AAAA-MM) para la persona $yo: totales, protagonistas, su mes y, si es admin, el dinero. */
function resumen_mes(string $mes, array $yo): array
{
    $desde = "$mes-01";
    $hasta = date('Y-m-t', strtotime($desde));
    $hoy = date('Y-m-d');
    $hastaEf = min($hasta, $hoy);
    $usuarios = juego_usuarios();
    $diario = juego_diario();
    $pdo = db();
    // El bot puede ser el mejor adivino del mes (pero no entra en la clasificación de huevos).
    $persona = fn(int $id) => $usuarios[$id] ?? ($id === BOT_ID ? bot_persona() : ['id' => $id, 'nombre' => '?', 'emoji' => '❔']);

    // Huevos del mes (todas las puestas, con o sin autor)
    $st = $pdo->prepare('SELECT fecha, SUM(huevos) FROM puestas WHERE fecha BETWEEN ? AND ? GROUP BY fecha ORDER BY fecha');
    $st->execute([$desde, $hasta]);
    $dias = array_map('intval', $st->fetchAll(PDO::FETCH_KEY_PAIR));
    $total = array_sum($dias);
    $mejorDia = null;
    foreach ($dias as $f => $h) if (!$mejorDia || $h > $mejorDia['huevos']) $mejorDia = ['fecha' => $f, 'huevos' => $h];
    $antDesde = date('Y-m-01', strtotime("$desde -1 month"));
    $st->execute([$antDesde, date('Y-m-t', strtotime($antDesde))]);
    $totalAnt = array_sum(array_map('intval', $st->fetchAll(PDO::FETCH_KEY_PAIR)));
    $diasMes = $desde > $hoy ? 0 : (int) ((strtotime($hastaEf) - strtotime($desde)) / 86400) + 1;

    $clas = clasificacion($usuarios, $diario, $desde, $hasta);

    // Mejor racha dentro del mes
    $racha = null;
    foreach ($diario as $uid => $ds) {
        $enMes = array_filter($ds, fn($f) => $f >= $desde && $f <= $hasta, ARRAY_FILTER_USE_KEY);
        [, $mejor] = rachas($enMes);
        if ($mejor >= 2 && (!$racha || $mejor > $racha['dias'])) $racha = ['dias' => $mejor, 'personas' => [$persona($uid)]];
        elseif ($racha && $mejor === $racha['dias']) $racha['personas'][] = $persona($uid);
    }

    // Madrugador del mes
    $st = $pdo->prepare("SELECT usuario_id, substr(creado, 12, 5) AS hora FROM puestas
                         WHERE usuario_id IS NOT NULL AND fecha BETWEEN ? AND ? AND substr(creado, 1, 10) = fecha
                           AND substr(creado, 12, 8) >= ? ORDER BY substr(creado, 12, 8), creado LIMIT 1");
    $st->execute([$desde, $hasta, MADRUGADOR_DESDE]);
    $m = $st->fetch();
    $madrugador = $m ? $persona((int) $m['usuario_id']) + ['hora' => $m['hora']] : null;

    // Huevos de oro y adivinos del mes
    $orosMes = [];
    foreach (oros($desde, $hasta) as $uid => $n) $orosMes[] = $persona($uid) + ['n' => $n];
    $pts = [];
    foreach (adivina_resueltas($desde, $hasta) as $r) $pts[$r['usuario_id']] = ($pts[$r['usuario_id']] ?? 0) + $r['puntos'];
    arsort($pts);
    $adivino = null;
    if ($pts && reset($pts) > 0) {
        $max = reset($pts);
        $adivino = ['puntos' => $max, 'personas' => array_map($persona, array_keys(array_filter($pts, fn($p) => $p === $max)))];
    }

    // Salidas de huevos
    $st = $pdo->prepare('SELECT COALESCE(SUM(CASE WHEN c.autoconsumo = 0 AND c.descarte = 0 AND v.gratis = 0 THEN v.huevos END), 0) AS vendidos,
                                COALESCE(SUM(CASE WHEN c.autoconsumo = 0 AND c.descarte = 0 AND v.gratis = 1 THEN v.huevos END), 0) AS regalados,
                                COALESCE(SUM(CASE WHEN c.autoconsumo = 1 THEN v.huevos END), 0) AS autoconsumo,
                                COALESCE(SUM(CASE WHEN c.descarte = 1 THEN v.huevos END), 0) AS descartados,
                                COALESCE(SUM(v.total_cent), 0) AS ingresos
                         FROM ventas v JOIN compradores c ON c.id = v.comprador_id WHERE v.fecha BETWEEN ? AND ?');
    $st->execute([$desde, $hasta]);
    $sal = array_map('intval', $st->fetch());

    // Tu mes
    $mia = null;
    foreach ($clas as $f) if ($f['id'] === $yo['id']) $mia = $f;
    $misDias = array_filter($diario[$yo['id']] ?? [], fn($f) => $f >= $desde && $f <= $hasta, ARRAY_FILTER_USE_KEY);
    $miMejor = null;
    foreach ($misDias as $f => $h) if (!$miMejor || $h > $miMejor['huevos']) $miMejor = ['fecha' => $f, 'huevos' => $h];
    [, $miRacha] = rachas($misDias);

    $out = [
        'mes' => $mes, 'desde' => $desde, 'hasta' => $hasta, 'en_curso' => $hasta >= $hoy,
        'total' => $total, 'total_anterior' => $totalAnt, 'dias_anotados' => count($dias),
        'media' => $diasMes ? round($total / $diasMes, 1) : 0, 'mejor_dia' => $mejorDia,
        'podio' => array_values(array_filter($clas, fn($f) => $f['puesto'] !== null && $f['puesto'] <= 3)),
        'racha' => $racha, 'madrugador' => $madrugador, 'oros' => $orosMes, 'adivino' => $adivino,
        'salidas' => ['vendidos' => $sal['vendidos'], 'regalados' => $sal['regalados'], 'autoconsumo' => $sal['autoconsumo'], 'descartados' => $sal['descartados']],
        'tu' => ['huevos' => $mia['huevos'] ?? 0, 'puesto' => $mia['puesto'] ?? null,
                 'dias' => count($misDias), 'mejor_dia' => $miMejor, 'racha' => $miRacha, 'oros' => oros($desde, $hasta)[$yo['id']] ?? 0],
    ];
    if ($yo['admin']) {
        $st = $pdo->prepare('SELECT COALESCE(SUM(importe_cent), 0) FROM gastos WHERE fecha BETWEEN ? AND ?');
        $st->execute([$desde, $hasta]);
        $gastos = (int) $st->fetchColumn();
        $out['dinero'] = ['ingresos_cent' => $sal['ingresos'], 'gastos_cent' => $gastos, 'balance_cent' => $sal['ingresos'] - $gastos];
    }
    return $out;
}

/** Primera fecha con una recogida con autor (null si aún no hay ninguna). */
function primera_fecha(array $diario): ?string
{
    $fechas = [];
    foreach ($diario as $dias) if ($dias) $fechas[] = array_key_first($dias);
    return $fechas ? min($fechas) : null;
}

/** Medallas actuales de una persona (para detectar las nuevas al guardar). */
function medallas_de(int $uid): array
{
    return medallas(juego_diario())[$uid] ?? [];
}

/** Reacción tras apuntar una recogida: posición en la semana de esa fecha y medallas nuevas. */
function juego_reaccion(int $uid, string $fecha, array $medallasAntes, int $recogidaId = 0): array
{
    $usuarios = juego_usuarios();
    $diario = juego_diario();
    $lunes = lunes_de($fecha);
    $domingo = date('Y-m-d', strtotime("$lunes +6 days"));
    $c = clasificacion($usuarios, $diario, $lunes, $domingo);
    $yo = null; $delante = null;
    foreach ($c as $i => $f) {
        if ($f['id'] === $uid) { $yo = $f; break; }
    }
    // La persona inmediatamente por delante (con más huevos).
    foreach (array_reverse($c) as $f) {
        if ($yo && $f['huevos'] > $yo['huevos']) { $delante = $f; break; }
    }
    $empatados = $yo ? count(array_filter($c, fn($f) => $f['id'] !== $uid && $f['huevos'] === $yo['huevos'])) : 0;
    $nuevas = array_values(array_diff(medallas($diario)[$uid] ?? [], $medallasAntes));
    [$racha] = rachas($diario[$uid] ?? []);
    return [
        'esta_semana' => $lunes === lunes_de(date('Y-m-d')),
        'huevos_semana' => $yo['huevos'] ?? 0,
        'puesto' => $yo['puesto'] ?? null,
        'empatados' => $empatados,
        'delante' => $delante ? ['nombre' => $delante['nombre'], 'emoji' => $delante['emoji'], 'diferencia' => $delante['huevos'] - $yo['huevos']] : null,
        'racha' => $racha,
        'medallas_nuevas' => array_map(fn($k) => ['codigo' => $k] + MEDALLAS[$k], $nuevas),
        'centenarios' => $recogidaId ? centenarios()['recogidas'][$recogidaId] ?? [] : [],
        'oro' => false,
    ];
}

if (PHP_SAPI !== 'cli' && realpath($_SERVER['SCRIPT_FILENAME'] ?? '') === __FILE__) {
    error_json('No encontrado', 404);
}
