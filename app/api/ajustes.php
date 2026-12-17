<?php
// GET → ajustes   PUT {clave: valor, ...} (solo claves permitidas)
declare(strict_types=1);
require __DIR__ . '/comun.php';
requerir_admin();

const EDITABLES = ['precio_min_cent', 'precio_max_cent', 'precio_paso_cent',
                   'hucha_pct', 'lat', 'lon', 'copias_diarias', 'encargos_entregados',
                   'adivina_cierre', 'adivina_apertura', 'adivina_resultado', 'adivina_exacto', 'adivina_a_uno',
                   'adivina_a_dos', 'oro_prob', 'bot_activo', 'bot_nombre', 'arcade_velocidad'];

function validar_hora(mixed $v, string $campo): string
{
    if (!is_string($v) || !preg_match('/^([01]\d|2[0-3]):[0-5]\d$/', $v)) error_json("Campo '$campo': hora no válida (HH:MM)");
    return $v;
}

switch (metodo()) {
    case 'GET':
        responder(ajustes());

    case 'PUT':
        $d = cuerpo_json();
        $extra = array_diff(array_keys($d), EDITABLES);
        if ($extra) error_json('Clave no permitida: ' . implode(', ', $extra));
        $n = array_intersect_key($d, array_flip(EDITABLES)) + ajustes();

        $min  = validar_entero($n['precio_min_cent'], 'precio_min_cent', 0, 100000);
        $max  = validar_entero($n['precio_max_cent'], 'precio_max_cent', 0, 100000);
        $paso = validar_entero($n['precio_paso_cent'], 'precio_paso_cent', 1, 100000);
        if ($min > $max) error_json('El precio mínimo no puede ser mayor que el máximo');
        if (intdiv($max - $min, $paso) > 200) error_json('Demasiadas opciones de precio; aumenta el paso');

        $pct = validar_entero($n['hucha_pct'], 'hucha_pct', 0, 100);
        $lat = trim((string) $n['lat']);
        $lon = trim((string) $n['lon']);
        if (($lat === '') !== ($lon === '')) error_json('Indica latitud y longitud, o deja las dos vacías');
        if ($lat !== '' && (!is_numeric($lat) || abs((float) $lat) > 90 || !is_numeric($lon) || abs((float) $lon) > 180)) {
            error_json('Ubicación no válida');
        }

        $enteros = [
            'copias_diarias' => validar_entero($n['copias_diarias'], 'copias_diarias', 1, 60),
            'encargos_entregados' => validar_entero($n['encargos_entregados'], 'encargos_entregados', 0, 100),
            'adivina_exacto' => validar_entero($n['adivina_exacto'], 'adivina_exacto', 0, 100),
            'adivina_a_uno' => validar_entero($n['adivina_a_uno'], 'adivina_a_uno', 0, 100),
            'adivina_a_dos' => validar_entero($n['adivina_a_dos'], 'adivina_a_dos', 0, 100),
            'oro_prob' => validar_entero($n['oro_prob'], 'oro_prob', 0, 1000),
            'arcade_velocidad' => validar_entero($n['arcade_velocidad'], 'arcade_velocidad', 50, 200),
        ];
        if ($enteros['oro_prob'] === 1) error_json('Huevo de oro: con 1 saldría siempre; pon 2 o más (0 = sin huevos de oro)');
        $cierre = validar_hora($n['adivina_cierre'], 'adivina_cierre');
        $apertura = validar_hora($n['adivina_apertura'], 'adivina_apertura');
        $resultado = validar_hora($n['adivina_resultado'], 'adivina_resultado');
        if ($cierre >= $apertura) error_json('Las apuestas del día siguiente tienen que abrirse después del cierre');
        if ($resultado < $cierre) error_json('Los ganadores no se pueden anunciar antes de cerrar las apuestas');
        $botNombre = validar_texto($n['bot_nombre'], 'bot_nombre', 60);
        if (preg_match('/[<>]/', $botNombre)) error_json('El nombre del bot no puede llevar < ni >');

        db()->beginTransaction();
        foreach ($enteros as $k => $v) poner_ajuste($k, (string) $v);
        poner_ajuste('adivina_cierre', $cierre);
        poner_ajuste('adivina_apertura', $apertura);
        poner_ajuste('adivina_resultado', $resultado);
        poner_ajuste('hucha_pct', (string) $pct);
        poner_ajuste('bot_activo', (string) validar_bool($n['bot_activo']));
        poner_ajuste('bot_nombre', $botNombre);
        poner_ajuste('lat', $lat === '' ? '' : (string) round((float) $lat, 4));
        poner_ajuste('lon', $lon === '' ? '' : (string) round((float) $lon, 4));
        poner_ajuste('precio_min_cent', (string) $min);
        poner_ajuste('precio_max_cent', (string) $max);
        poner_ajuste('precio_paso_cent', (string) $paso);
        db()->commit();
        responder(ajustes());

    default:
        metodo_no_permitido();
}
