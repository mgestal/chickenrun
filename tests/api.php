<?php
// Escenarios de docs/product/features/, por HTTP: permisos, validación, reglas y guardado juntos. El nombre empieza por su ID.
// Las fechas son relativas a hoy («1 de diciembre» = D(-9), «10 de diciembre» = D(0)).
declare(strict_types=1);
require __DIR__ . '/base.php';

$s = stream_socket_server('tcp://127.0.0.1:0');
$BASE = 'http://' . stream_socket_get_name($s, false);
fclose($s);
$servidor = proc_open([PHP_BINARY, '-d', 'display_errors=0', '-d', 'log_errors=1', '-d', "error_log=$DIR/errores", '-S', substr($BASE, 7), '-t', $DIR],
    [1 => ['file', '/dev/null', 'w'], 2 => ['file', '/dev/null', 'w']], $tubos);
register_shutdown_function(function () use ($servidor) { proc_terminate($servidor); proc_close($servidor); });

$COOKIE = [];
/** Petición a la API como $quien. Devuelve [código, datos]. */
function pide(string $metodo, string $ruta, ?array $datos = null, string $quien = 'Ana'): array
{
    global $BASE, $COOKIE;
    $cab = ['X-Ponedero: 1', 'Content-Type: application/json'];
    if (isset($COOKIE[$quien])) $cab[] = 'Cookie: ' . $COOKIE[$quien];
    $r = file_get_contents("$BASE/api/$ruta", false, stream_context_create(['http' => ['method' => $metodo, 'header' => $cab,
        'content' => $datos === null ? '' : json_encode($datos), 'ignore_errors' => true, 'timeout' => 10]]));
    foreach ($http_response_header as $h) if (preg_match('/^Set-Cookie: (PONEDERO=[^;]+)/i', $h, $m)) $COOKIE[$quien] = $m[1];
    return [(int) explode(' ', $http_response_header[0])[1], json_decode($r, true)];
}
/** Como pide(), pero falla si el código no es el esperado; devuelve solo los datos. */
function bien(int $codigo, string $metodo, string $ruta, ?array $datos = null, string $quien = 'Ana'): array
{
    [$c, $d] = pide($metodo, $ruta, $datos, $quien);
    igual($codigo, $c, "$metodo $ruta " . ($d['error'] ?? ''));
    return $d;
}

for ($i = 0; $i < 200 && !($c = @stream_socket_client('tcp://' . substr($BASE, 7), $en, $es, 1)); $i++) usleep(25000);
if (!$c) exit("No arranca el servidor de pruebas\n");
fclose($c);
pide('GET', 'auth.php?accion=usuarios');   // crea la base de datos
$P = new PDO("sqlite:$DIR/datos/ponedero.db", null, null, [PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION, PDO::ATTR_TIMEOUT => 5]);
foreach (['Ana' => 1, 'Leo' => 0] as $nombre => $admin) {
    alta($P, 'usuarios', ['nombre' => $nombre, 'hash' => password_hash('prueba', PASSWORD_BCRYPT, ['cost' => 4]), 'admin' => $admin]);
    if (pide('POST', 'auth.php?accion=login', ['usuario' => $nombre, 'password' => 'prueba'], $nombre)[0] !== 200) exit("No entra $nombre\n");
}
const ANA = 1;
const LEO = 2;
$VECINA = 0;

function recibidos(string $fecha, int $huevos): void
{
    alta($GLOBALS['P'], 'entradas', ['fecha' => $fecha, 'huevos' => $huevos]);
}
function vende(int $codigo, int $huevos, array $mas = []): array
{
    return bien($codigo, 'POST', 'ventas.php', $mas + ['fecha' => HOY, 'comprador_id' => $GLOBALS['VECINA'], 'huevos' => $huevos]);
}
function n_ventas(): int
{
    return (int) $GLOBALS['P']->query('SELECT COUNT(*) FROM ventas')->fetchColumn();
}
/** La venta guardada, como sale en el listado (con el origen real de sus huevos). */
function ultima_venta(): array
{
    return bien(200, 'GET', 'ventas.php')[0];
}
function balance(): array
{
    return bien(200, 'GET', 'informes.php?tipo=balance&desde=' . D(-9) . '&hasta=' . HOY);
}
function stock(): array
{
    return bien(200, 'GET', 'informes.php?tipo=stock');
}

// ---------------------------------------------------------------- F01 Stock por origen

function dos_lotes(): void { global $P; puestas($P, D(-9), 6); puestas($P, HOY, 6); }

/** Los días de la rotación, por fecha: [propios, recibidos]. */
function dias_stock(int $desde): array
{
    $dias = bien(200, 'GET', 'informes.php?tipo=rotacion&desde=' . D($desde) . '&hasta=' . HOY)['dias'];
    return array_combine(array_column($dias, 0), array_map(fn($d) => [$d[1], $d[2]], $dias));
}

test('F01-S8 El stock de cada día, por origen', function () {
    global $P;
    puestas($P, D(-9), 6);
    alta($P, 'entradas', ['fecha' => D(-5), 'huevos' => 12]);
    vende(201, 4, ['fecha' => D(-3), 'origen' => 'propios']);
    $d = dias_stock(0);
    igual([D(-9), HOY, 10], [array_key_first($d), array_key_last($d), count($d)]);
    igual([[6, 0], [6, 0], [6, 12], [6, 12], [2, 12], [2, 12]], array_map(fn($n) => $d[D($n)], [-9, -6, -5, -4, -3, 0]));
    igual(stock()['por_origen'], ['propios' => $d[HOY][0], 'recibidos' => $d[HOY][1]]);
});
test('F01-S9 Un periodo largo se enseña entero', function () {
    global $P;
    puestas($P, D(-50), 6);
    puestas($P, D(-10), 5);
    $d = dias_stock(-44);
    igual([D(-44), 45, [6, 0], [11, 0]], [array_key_first($d), count($d), $d[D(-44)], $d[HOY]]);
});
test('F01-S1 Una venta se lleva los propios más antiguos', function () {
    dos_lotes();
    vende(201, 6);
    igual(['propios' => [D(-9), D(-9)]], ultima_venta()['lotes']);
    igual([['fecha' => HOY, 'huevos' => 6, 'origen' => 'propios']], stock()['lotes']);
});
test('F01-S2 El autoconsumo se lleva los más recientes', function () {
    dos_lotes();
    bien(201, 'POST', 'autoconsumo.php', ['fecha' => HOY, 'huevos' => 6], 'Leo');
    igual(['propios' => [HOY, HOY]], ultima_venta()['lotes']);
});
test('F01-S3 Sin huevos bastantes y sin completar, no se guarda', function () {
    global $P;
    puestas($P, HOY, 4); recibidos(HOY, 12);
    igual(true, str_starts_with(vende(409, 6)['error'], 'Solo hay 4 huevos propios'));
    igual(0, n_ventas());
});
test('F01-S4 Con «Completar», toma lo que falta del otro origen', function () {
    global $P;
    puestas($P, HOY, 4); recibidos(HOY, 12);
    vende(201, 6, ['completar' => 1]);
    igual([4, 2], [ultima_venta()['huevos_propios'], ultima_venta()['huevos_recibidos']]);
});
test('F01-S5 Los descartes restan stock pero no son ventas', function () {
    global $P;
    puestas($P, HOY, 12);
    vende(201, 3, ['descarte' => 1, 'motivo' => 'pasado']);
    igual(9, stock()['stock']);
    igual([3, 0], [balance()['descartados'], balance()['vendidos']]);
});
test('F01-S6 Una salida mixta lleva el reparto que se elige', function () {
    global $P;
    puestas($P, HOY, 10); recibidos(HOY, 6);
    vende(201, 12, ['origen' => 'mixto', 'propios' => 8]);
    igual([8, 4], [ultima_venta()['huevos_propios'], ultima_venta()['huevos_recibidos']]);
    igual(['propios' => 2, 'recibidos' => 2], stock()['por_origen']);
});
test('F01-S12 Qué huevos entran en el aviso', function () {
    global $P;
    igual([], bien(200, 'GET', 'informes.php?tipo=resumen', null, 'Leo')['avisos_stock']);
    foreach ([17 => 1, 18 => 2, 21 => 4, 22 => 8, 29 => 32] as $dias => $n) puestas($P, D(-$dias), $n);
    alta($P, 'entradas', ['fecha' => D(-28), 'huevos' => 16]);
    igual([['pasados', 32, D(-1), 'propios'], ['pronto', 24, HOY, 'recibidos'], ['proximos', 6, D(1), 'propios']],
        array_map(fn($a) => [$a['grado'], $a['huevos'], $a['limite'], $a['origen']], bien(200, 'GET', 'informes.php?tipo=resumen', null, 'Leo')['avisos_stock']));
});
test('F01-S7 Una mixta no se guarda si falta una parte', function () {
    global $P;
    puestas($P, HOY, 10); recibidos(HOY, 2);
    igual(true, str_contains(vende(409, 12, ['origen' => 'mixto', 'propios' => 8])['error'], 'solo hay 2 recibidos (pides 4)'));
    igual(0, n_ventas());
});

// ---------------------------------------------------------------- F02 Coste por docena

function saco_30_dias(): void
{
    global $P;
    $P->exec("UPDATE categorias SET saco_dias = 30 WHERE nombre = 'Pienso'");
    gasto($P, D(-9), 'Pienso', 3000, ['apertura' => D(-9)]);
    puestas($P, D(-9), 60); puestas($P, HOY, 60);
}

test('F02-S1 Costes de producción con un saco repartido por días', function () {
    saco_30_dias();
    igual([1000, 100, 3000], [balance()['coste_cent'], balance()['coste_docena_cent'], balance()['gastos_cent']]);
});
test('F02-S2 Los recibidos no cuentan en el denominador', function () {
    saco_30_dias();
    recibidos(HOY, 60);
    igual([1000, 100, 60], [balance()['coste_cent'], balance()['coste_docena_cent'], balance()['recibidos']]);
});
test('F02-S3 Sin puestas no hay coste por docena', function () {
    global $P;
    gasto($P, HOY, 'Medicamentos', 500);
    igual([500, null], [balance()['coste_cent'], balance()['coste_docena_cent']]);
});
// El interruptor está en el navegador, que resta amortizacion_cent (y inmovilizado_compras_cent en caja): aquí, las cifras.
test('El semáforo, solo para administradores', function () {
    bien(403, 'GET', 'informes.php?tipo=salud', null, 'Leo');
    bien(403, 'GET', 'informes.php?tipo=resultados', null, 'Leo');
    igual(['mes', 'dias30'], array_keys(bien(200, 'GET', 'informes.php?tipo=salud')));
});
test('F02-S4 Sin amortización, el coste por docena queda a cero', function () {
    global $P;
    comedero($P, D(-9)); puestas($P, HOY, 120);
    igual([100, 0], [balance()['coste_docena_cent'], balance()['coste_cent'] - balance()['amortizacion_cent']]);
});
test('F02-S6 El balance sin amortización quita el inmovilizado', function () {
    global $P;
    $precio = comedero($P, D(-9));
    $b = balance();
    igual([-1000, -$precio], [$b['ingresos_cent'] - $b['coste_cent'], $b['balance_cent']]);
    igual([0, 0], [$b['coste_cent'] - $b['amortizacion_cent'], $b['gastos_cent'] - $b['inmovilizado_compras_cent']]);
});

/** Última fila del acumulado de este año: [ingresos, ingresos propios, si se vendiera todo, ídem solo propios]. */
function acumulado_hoy(): array
{
    $d = bien(200, 'GET', 'informes.php?tipo=acumulado')['dias'];
    $u = end($d);
    return [$u[1], $u[4], $u[5], $u[6]];
}
test('F02-S7 Regalos y autoconsumo no cambian el precio medio', function () {
    global $P;
    puestas($P, HOY, 48);
    vende(201, 12, ['precio_docena_cent' => 300]);
    vende(201, 12, ['precio_docena_cent' => 300, 'gratis' => true]);
    bien(201, 'POST', 'autoconsumo.php', ['fecha' => HOY, 'huevos' => 6]);
    igual([300, 300, 1200, 1200], acumulado_hoy());
});
test('F02-S8 «Solo huevos propios» decide qué huevos y ventas cuentan', function () {
    global $P;
    puestas($P, HOY, 24); recibidos(HOY, 24);
    vende(201, 12, ['precio_docena_cent' => 400, 'origen' => 'propios']);
    vende(201, 12, ['precio_docena_cent' => 200, 'origen' => 'recibidos']);
    igual([600, 400, 1200, 800], acumulado_hoy());
});
test('F02-S9 Sin ventas no hay precio medio', function () {
    global $P;
    puestas($P, HOY, 48);
    igual([0, 0, null, null], acumulado_hoy());
});

test('F02-S10 El acumulado sin amortización quita el inmovilizado', function () {
    global $P;
    comedero($P, HOY); gasto($P, HOY, 'Medicamentos', 500);
    $d = bien(200, 'GET', 'informes.php?tipo=acumulado')['dias'];
    $u = end($d);
    igual([600, 500], [$u[3], $u[3] - $u[7]]);
});

test('F02-S26 El acumulado de los últimos 365 días', function () {
    global $P;
    puestas($P, D(-366), 48);
    vende(201, 12, ['fecha' => D(-365), 'precio_docena_cent' => 500]);
    vende(201, 12, ['fecha' => D(-364), 'precio_docena_cent' => 300]);
    $r = bien(200, 'GET', 'informes.php?tipo=acumulado&anio=ultimos');
    igual(['ultimos', 365, D(-364), HOY], [$r['anio'], count($r['dias']), $r['dias'][0][0], end($r['dias'])[0]]);
    igual([300, (int) substr(D(-366), 0, 4)], [end($r['dias'])[1], $r['primer_anio']]);
    bien(400, 'GET', 'informes.php?tipo=acumulado&anio=otro');
});

test('Frescura por comprador: el rango cuenta los huevos de cada entrega, como la edad media', function () {
    global $P;
    puestas($P, D(-8), 10); puestas($P, HOY, 2);
    vende(201, 10); vende(201, 2);   // 10 huevos de 8 días y 2 de hoy
    $c = balance()['frescura']['compradores'][0];
    igual([6.7, [6.7, 6.7], 2], [$c['edad_media'], $c['rango'], $c['salidas']]);
});

function precio_super(int $codigo, int $cent, string $desde, int $pct = 80, string $quien = 'Ana'): array
{
    return bien($codigo, 'PUT', 'ajustes.php', ['super_campero_cent' => $cent, 'super_desde' => $desde, 'super_m_pct' => $pct], $quien);
}
function come(int $huevos, string $fecha = HOY, array $mas = []): void
{
    bien(201, 'POST', 'autoconsumo.php', $mas + ['fecha' => $fecha, 'huevos' => $huevos]);
}
// El ahorro (comprarlos − producirlos, o − coste + ingresos propios) lo resta el navegador, que aplica «Sin amortización»: aquí, con las cifras de la API.
/** Balance del ejemplo de F02-S11 y F02-S14. */
function balance_super(): array
{
    global $P;
    precio_super(200, 300, D(-30));
    puestas($P, HOY, 60); gasto($P, HOY, 'Medicamentos', 500);
    come(24); vende(201, 12, ['precio_docena_cent' => 400, 'gratis' => true]); vende(201, 12, ['precio_docena_cent' => 400]);
    return balance();
}
test('F02-S11 Ahorro contando solo el coste de producción', function () {
    $b = balance_super(); $s = $b['super'];
    $producir = fn(int $huevos): int => (int) round($b['coste_cent'] * $huevos / $b['puestos']);
    $comidos = $producir($s['comidos']['huevos']);
    $todos = $producir($s['comidos']['huevos'] + $s['regalados']['huevos']);
    igual([200, 400, 280], [$comidos, $s['comidos']['camperos_cent'] - $comidos, $s['comidos']['m_cent'] - $comidos]);
    igual([600, 420], [$s['comidos']['camperos_cent'] + $s['regalados']['camperos_cent'] - $todos,
                       $s['comidos']['m_cent'] + $s['regalados']['m_cent'] - $todos]);
    igual([300, 240], [$s['camperos_docena_cent'], $s['m_docena_cent']]);
});
test('F02-S14 Ahorro contando los gastos y las ventas de todo el gallinero', function () {
    $b = balance_super(); $s = $b['super'];
    $gallinero = $b['coste_cent'] - $b['ingresos_propios_cent'];
    igual([100, 500, 380], [$gallinero, $s['comidos']['camperos_cent'] - $gallinero, $s['comidos']['m_cent'] - $gallinero]);
    igual([800, 620], [$s['comidos']['camperos_cent'] + $s['regalados']['camperos_cent'] - $gallinero,
                       $s['comidos']['m_cent'] + $s['regalados']['m_cent'] - $gallinero]);
});
test('F02-S12 Los huevos recibidos no cuentan como ahorro', function () {
    global $P;
    puestas($P, HOY, 12); recibidos(HOY, 12);
    come(12, HOY, ['origen' => 'propios']); come(12, HOY, ['origen' => 'recibidos']);
    $b = balance();
    igual([24, 12, 12], [$b['autoconsumo'], $b['super']['comidos']['huevos'], $b['salidas_origen']['autoconsumo']['recibidos']]);
});
test('F02-S13 Un precio nuevo no cambia lo comido antes', function () {
    global $P;
    precio_super(200, 300, D(-30)); precio_super(200, 400, HOY);
    puestas($P, D(-1), 24);
    come(12, D(-1)); come(12);
    igual(700, balance()['super']['comidos']['camperos_cent']);
});
test('Supermercado: no se guardan precios imposibles ni los cambia quien no administra', function () {
    precio_super(400, 0, HOY); precio_super(400, 300, D(1)); precio_super(400, 300, HOY, 5); precio_super(403, 300, HOY, 80, 'Leo');
});

// ---------------------------------------------------------------- F03 Arcade

function partida(int $codigo, int $puntos, string $quien, string $juego = 'vuela'): array
{
    return bien($codigo, 'POST', 'arcade.php', ['juego' => $juego, 'puntos' => $puntos, 'segundos' => 20], $quien);
}
/** Récord anterior, de ayer (así el orden de llegada no depende del segundo). */
function record_de(int $usuario, int $puntos): void
{
    alta($GLOBALS['P'], 'arcade_partidas', ['usuario_id' => $usuario, 'juego' => 'vuela', 'puntos' => $puntos, 'segundos' => 60, 'creado' => D(-1) . ' 12:00:00']);
}

test('F03-S1 Un récord absoluto da la medalla del juego', function () {
    $r = partida(201, 12, 'Leo');
    igual(['puntos' => 12, 'record_personal' => true, 'record_absoluto' => true, 'medalla' => true], $r['partida']);
    igual([[LEO], 'Pollito volador'], [$r['titular'], $r['medalla']['nombre']]);
});
test('F03-S2 Una puntuación imposible no se guarda', function () {
    igual('Puntuación no válida', partida(400, 200, 'Leo')['error']);
    igual(0, (int) $GLOBALS['P']->query('SELECT COUNT(*) FROM arcade_partidas')->fetchColumn());
});
test('F03-S3 Un juego que no existe no se guarda', function () {
    igual('Juego desconocido', partida(400, 1, 'Leo', 'parchis')['error']);
});
test('F03-S4 Si otra persona supera el récord, la medalla cambia de dueño', function () {
    record_de(LEO, 30);
    igual([ANA], partida(201, 31, 'Ana')['titular']);
});
test('F03-S5 En empate, la medalla se queda con quien llegó antes', function () {
    record_de(LEO, 30);
    igual([LEO], partida(201, 30, 'Ana')['titular']);
});

// ---------------------------------------------------------------- F04 Importe y F05 Juego

test('F04-S1 Una venta que no llega a la docena', function () {
    puestas($GLOBALS['P'], HOY, 30);
    igual(292, vende(201, 10, ['precio_docena_cent' => 350, 'total_cent' => 1])['total_cent']);
});
test('F04-S2 Un regalo no genera ingresos', function () {
    puestas($GLOBALS['P'], HOY, 30);
    igual(0, vende(201, 12, ['precio_docena_cent' => 350, 'gratis' => 1])['total_cent']);
    igual([0, 12], [balance()['ingresos_cent'], balance()['regalados']]);
});
test('F05-S1 Una recogida sin autor suma al stock, pero no al ranking', function () {
    global $P;
    puestas($P, HOY, 5); puestas($P, HOY, 3, LEO);
    $r = bien(200, 'GET', 'juego.php?accion=periodo&desde=' . HOY . '&hasta=' . HOY);
    igual(3, array_sum(array_column($r['clasificacion'], 'huevos')));
    igual(8, stock()['stock']);
});
test('F05-S3 Quien no ha recogido también sale', function () {
    global $P;
    $dia = date('Y-m-01', strtotime('-1 month'));            // un mes terminado: el actual puede tener un solo día
    alta($P, 'puestas', ['fecha' => $dia, 'huevos' => 3, 'usuario_id' => LEO]);
    alta($P, 'puestas', ['fecha' => date('Y-m-d', strtotime("$dia +1 day")), 'huevos' => 2, 'usuario_id' => LEO]);
    $c = bien(200, 'GET', 'juego.php?accion=resumen&mes=' . substr($dia, 0, 7))['clasificacion'];
    igual([[LEO, 1, 5, 2], [ANA, null, 0, 0]], array_map(fn($f) => [$f['id'], $f['puesto'], $f['huevos'], $f['dias']], $c));
});
test('F05-S2 Un cambio de puntos afecta a las apuestas ya resueltas', function () {
    global $P;
    puestas($P, D(-3), 4, LEO);
    alta($P, 'predicciones', ['usuario_id' => LEO, 'fecha' => D(-3), 'huevos' => 4]);
    $puntos = function (): int {
        foreach (bien(200, 'GET', 'juego.php', null, 'Leo')['adivina']['puntos'] as $x) if ($x['id'] === LEO) return $x['total'];
        throw new Fallo('Leo no sale en los puntos');
    };
    igual(3, $puntos());
    $P->exec("UPDATE ajustes SET valor = '5' WHERE clave = 'adivina_exacto'");
    igual(5, $puntos());
});

/** Deja abiertas las apuestas de mañana (o las de hoy) a cualquier hora. */
function apuestas_abiertas(bool $manana): void
{
    $GLOBALS['P']->exec("UPDATE ajustes SET valor = '" . ($manana ? '00:00' : '24:00') . "' WHERE clave IN ('adivina_cierre', 'adivina_apertura')");
}
function apuestas_leo(): array
{
    return $GLOBALS['P']->query('SELECT fecha, huevos FROM predicciones WHERE usuario_id = ' . LEO)->fetchAll(PDO::FETCH_NUM);
}
test('F05-S4 Cambiar la apuesta de mañana', function () {
    apuestas_abiertas(true);
    bien(200, 'POST', 'juego.php?accion=adivina', ['huevos' => 4], 'Leo');
    $a = bien(200, 'POST', 'juego.php?accion=adivina', ['huevos' => 24, 'para' => D(1)], 'Leo');
    igual([24, true], [$a['mia'], $a['cambiable']]);
    igual([[D(1), 24]], apuestas_leo());
});
test('F05-S5 El mismo día ya no se cambia', function () {
    apuestas_abiertas(false);
    alta($GLOBALS['P'], 'predicciones', ['usuario_id' => LEO, 'fecha' => HOY, 'huevos' => 4]);
    bien(409, 'POST', 'juego.php?accion=adivina', ['huevos' => 24], 'Leo');
    igual(false, bien(200, 'GET', 'juego.php', null, 'Leo')['adivina']['cambiable']);
    igual([[HOY, 4]], apuestas_leo());
});
test('F05-S6 El mismo día se puede apostar por primera vez', function () {
    apuestas_abiertas(false);
    bien(200, 'POST', 'juego.php?accion=adivina', ['huevos' => 5], 'Leo');
    igual([[HOY, 5]], apuestas_leo());
});
test('F05-S8 Una pantalla antigua no cambia la apuesta de otro día', function () {
    apuestas_abiertas(true);
    bien(200, 'POST', 'juego.php?accion=adivina', ['huevos' => 4], 'Leo');
    bien(409, 'POST', 'juego.php?accion=adivina', ['huevos' => 24, 'para' => HOY], 'Leo');
    igual([[D(1), 4]], apuestas_leo());
});

// ---------------------------------------------------------------- F10 Notas en el calendario

function calendario(string $quien): array { return bien(200, 'GET', 'informes.php?tipo=calendario&desde=' . D(-1) . '&hasta=' . HOY, null, $quien)['diario']; }
test('F10-S1 Un día con dos notas y una limpieza', function () {
    foreach (['Una gallina clueca', 'Empieza la muda'] as $t) alta($GLOBALS['P'], 'diario', ['fecha' => HOY, 'texto' => $t, 'usuario_id' => ANA]);
    alta($GLOBALS['P'], 'tareas_hechas', ['tarea' => 'limpieza', 'fecha' => HOY, 'usuario_id' => LEO]);
    $d = calendario('Ana');
    igual([HOY], array_keys($d));
    igual([['limpieza', null], ['nota', 'Una gallina clueca'], ['nota', 'Empieza la muda']], array_map(fn($e) => [$e['tipo'], $e['texto'] ?? null], $d[HOY]));
});
test('F10-S2 Quien no es administrador no recibe las notas', function () {
    alta($GLOBALS['P'], 'diario', ['fecha' => HOY, 'texto' => 'Una gallina clueca', 'usuario_id' => ANA]);
    igual([], calendario('Leo'));
});

// ---------------------------------------------------------------- F11 Temperatura media y lluvia de la estación

/** Envía el tiempo de ayer como la estación (sin sesión, con token) y devuelve [código, lo guardado de ayer]. */
function envia_ayer(array $mas): array
{
    global $BASE, $P;
    static $token = null;
    $token ??= bien(201, 'POST', 'copia.php?accion=tokens', ['nombre' => 'Estación', 'ambito' => 'tiempo'])['token'];
    $P->exec('DELETE FROM tiempo');
    $dia = $mas + ['fecha' => D(-1), 'max' => 14, 'min' => 4, 'hr_media' => 80, 'ith' => 57, 'estres' => 0, 'horas' => 24];
    file_get_contents("$BASE/api/tiempo_remoto.php", false, stream_context_create(['http' => ['method' => 'POST', 'ignore_errors' => true,
        'header' => ["X-Ponedero-Token: $token", 'Content-Type: application/json'], 'content' => json_encode(['dias' => [$dia]])]]));
    return [(int) explode(' ', $http_response_header[0])[1], bien(200, 'GET', 'tiempo.php?desde=' . D(-1) . '&hasta=' . HOY, null, 'Leo')['dias'][D(-1)] ?? null];
}
test('F11-S4 La estación envía la media del día', function () {
    [$c, $t] = envia_ayer(['media' => 7.5]);
    igual([200, 7.5], [$c, (float) $t['media']]);
});
test('F11-S5 Un envío sin media sigue valiendo', function () {
    [$c, $t] = envia_ayer([]);
    igual([200, 14.0, null], [$c, (float) $t['max'], $t['media']]);
});
test('F11-S6 Una media imposible se rechaza', function () {
    igual([400, null], envia_ayer(['media' => 20]));
});
test('F11-S8 La estación envía la lluvia del día', function () {
    [$c, $t] = envia_ayer(['lluvia' => 12.4]);
    igual([200, 12.4], [$c, $t['lluvia']]);
});
test('F11-S9 Un envío sin lluvia no es un día seco', function () {
    [$c, $t] = envia_ayer([]);
    igual([200, true, null], [$c, array_key_exists('lluvia', $t), $t['lluvia']]);
    igual(0.0, (float) envia_ayer(['lluvia' => 0])[1]['lluvia']);
});
test('F11-S10 Una lluvia imposible se rechaza', function () {
    igual([400, null], envia_ayer(['lluvia' => -1]));
});
test('F11-S12 La estación se quedó sin datos a mitad del día', function () {
    igual([200, null], envia_ayer(['horas' => 10]));
    igual([200, true], [($r = envia_ayer(['horas' => 18]))[0], $r[1] !== null]);
    envia_ayer(['fecha' => HOY, 'horas' => 1]);
    igual(1, bien(200, 'GET', 'tiempo.php?desde=' . HOY . '&hasta=' . HOY, null, 'Leo')['dias'][HOY]['horas']);
});
test('F11-S14 Un envío que no dice el origen', function () {
    [$c, $t] = envia_ayer([]);
    igual([200, true, null], [$c, array_key_exists('horas_sensor', $t), $t['horas_sensor']]);
    igual([20, 0], [envia_ayer(['horas_sensor' => 20])[1]['horas_sensor'], envia_ayer(['horas_sensor' => 0])[1]['horas_sensor']]);
});
test('F11-S15 Unas horas del sensor imposibles se rechazan', function () {
    igual([400, null], envia_ayer(['horas' => 10, 'horas_sensor' => 11]));
});

// ---------------------------------------------------------------- F12 Nombre de usuario

function entra(string $nombre): int { return pide('POST', 'auth.php?accion=login', ['usuario' => $nombre, 'password' => 'prueba'], "sesión de $nombre")[0]; }
function nombre_leo(): string { return $GLOBALS['P']->query('SELECT nombre FROM usuarios WHERE id = ' . LEO)->fetchColumn(); }
test('F12-S1 Leo cambia su nombre', function () {
    puestas($GLOBALS['P'], HOY, 3, LEO);
    igual('Leonardo', bien(200, 'POST', 'auth.php?accion=nombre', ['nombre' => ' Leonardo '], 'Leo')['usuario']);
    igual([200, 401], [entra('Leonardo'), entra('Leo')]);
    $c = bien(200, 'GET', 'juego.php?accion=periodo&desde=' . HOY . '&hasta=' . HOY)['clasificacion'];
    igual([['Leonardo', 3]], array_values(array_map(fn($f) => [$f['nombre'], $f['huevos']], array_filter($c, fn($f) => $f['huevos'] > 0))));
});
test('F12-S2 Un nombre que ya existe', function () {
    bien(409, 'POST', 'auth.php?accion=nombre', ['nombre' => 'ana'], 'Leo');
    igual('Leo', nombre_leo());
});
test('F12-S3 Un nombre vacío', function () {
    bien(400, 'POST', 'auth.php?accion=nombre', ['nombre' => '   '], 'Leo');
    igual('Leo', nombre_leo());
});
test('F12-S4 Un administrador que ha entrado como otra persona', function () {
    bien(200, 'POST', 'auth.php?accion=entrar_como', ['id' => LEO]);
    try { bien(403, 'POST', 'auth.php?accion=nombre', ['nombre' => 'Leonardo']); } finally { bien(200, 'POST', 'auth.php?accion=volver'); }
    igual('Leo', nombre_leo());
    bien(200, 'PUT', 'usuarios.php', ['id' => LEO, 'nombre' => 'Leonardo']);
    igual('Leonardo', nombre_leo());
});

// ---------------------------------------------------------------- F13 Gasto diario

/** Gasto diario de los últimos 10 días: [categoría => [céntimos al día, días]]. */
function gasto_diario_10(): array
{
    return array_column(array_map(fn($c) => [$c['nombre'], [$c['dia_cent'], $c['dias']]], resumen_gastos()['diario']), 1, 0);
}
function resumen_gastos(): array { return bien(200, 'GET', 'informes.php?tipo=gastos&desde=' . D(-9) . '&hasta=' . HOY); }
function pienso_1_euro(string $fecha): void
{
    $GLOBALS['P']->exec("UPDATE categorias SET saco_dias = 30 WHERE nombre = 'Pienso'");
    gasto($GLOBALS['P'], $fecha, 'Pienso', 3000, ['apertura' => $fecha]);
}
test('F13-S1 Pienso y saneamiento de todo el periodo', function () {
    pienso_1_euro(D(-9));
    $GLOBALS['P']->exec("UPDATE categorias SET saco_dias = 60 WHERE nombre = 'Saneamiento'");
    gasto($GLOBALS['P'], D(-9), 'Saneamiento', 600, ['apertura' => D(-9)]);
    gasto($GLOBALS['P'], HOY, 'Medicamentos', 500);   // no se reparte: no sale
    igual(['Pienso' => [100, 10], 'Saneamiento' => [10, 10]], gasto_diario_10());
});
test('F13-S2 Los días anteriores al primer saco no cuentan', function () {
    pienso_1_euro(D(-4));
    igual(['Pienso' => [100, 5]], gasto_diario_10());
});
test('F13-S3 Un saco sin abrir no cuesta nada todavía', function () {
    gasto($GLOBALS['P'], D(-9), 'Pienso', 3000);
    igual([], gasto_diario_10());
});
test('F13-S4 Gasto por gallina', function () {
    pienso_1_euro(D(-9));
    igual(null, resumen_gastos()['gallinas_media']);
    alta($GLOBALS['P'], 'gallinas', ['fecha' => D(-9), 'cantidad' => 10, 'motivo' => 'compra']);
    $r = resumen_gastos();
    igual(10.0, (float) ($r['diario'][0]['dia_cent'] / $r['gallinas_media']));
});
test('F13-S5 Incluir amortizaciones', function () {
    pienso_1_euro(D(-9)); comedero($GLOBALS['P'], D(-9));
    $d = resumen_gastos()['diario'];
    igual([200, 100], [array_sum(array_column($d, 'dia_cent')), array_sum(array_column(array_filter($d, fn($c) => !$c['amortiza']), 'dia_cent'))]);
});

// ---------------------------------------------------------------- F14 Enlace de la huevera

function crea_enlace(int $venta, int $codigo = 201, string $quien = 'Ana'): ?string { return bien($codigo, 'POST', 'enlaces.php', ['venta_id' => $venta], $quien)['codigo'] ?? null; }
function huevera(string $codigo): array { return pide('GET', "huevera.php?c=$codigo", null, 'nadie'); }
/** Venta de 6 huevos de hoy: 2 propios y 2 recibidos de hace 9 días, y 2 propios de hace 4. */
function venta_mixta(): array
{
    puestas($GLOBALS['P'], D(-9), 2); recibidos(D(-9), 2); puestas($GLOBALS['P'], D(-4), 2);
    return vende(201, 6, ['origen' => 'mixto', 'propios' => 4]);
}
test('F14-S1 Una venta con huevos propios y recibidos', function () {
    [$c, $h] = huevera(crea_enlace((int) venta_mixta()['id']));
    igual([200, ['entrega' => HOY, 'hoy' => HOY, 'saludo' => 'Vecina', 'caduca' => D(21), 'lotes' => [[D(-9), 4], [D(-4), 2]]]], [$c, $h]);   // y ninguna clave más
});
test('F14-S2 Un enlace que no existe', function () {
    igual([404, 404, 404], [huevera(str_repeat('a', 22))[0], huevera('')[0], huevera("'or'1")[0]]);
});
test('F14-S3 Solo los administradores crean enlaces', function () {
    $id = (int) venta_mixta()['id'];
    crea_enlace($id, 403, 'Leo');
    bien(403, 'GET', "enlaces.php?venta_id=$id", null, 'Leo');
    bien(401, 'GET', "enlaces.php?venta_id=$id", null, 'nadie');
});
test('F14-S4 Anular un enlace', function () {
    $id = (int) venta_mixta()['id'];
    $c = crea_enlace($id);
    igual([$c, $c], [crea_enlace($id), bien(200, 'GET', "enlaces.php?venta_id=$id")['codigo']]);
    bien(200, 'DELETE', "enlaces.php?id=$id");
    igual(404, huevera($c)[0]);
    if (crea_enlace($id) === $c) throw new Fallo('el código se repite');
});
test('F14-S5 Una recogida corregida después', function () {
    $v = venta_mixta();
    $c = crea_enlace((int) $v['id']);
    $GLOBALS['P']->exec("UPDATE puestas SET huevos = 3 WHERE fecha = '" . D(-9) . "'");
    bien(200, 'PUT', 'ventas.php', ['nota' => 'otra nota'] + array_intersect_key($v, array_flip(['id', 'fecha', 'comprador_id', 'huevos', 'antiguedad', 'origen'])) + ['propios' => 4]);
    igual([[D(-9), 4], [D(-4), 2]], huevera($c)[1]['lotes']);
});
test('F14-S6 Cambia la cantidad de la venta', function () {
    $v = venta_mixta();
    $c = crea_enlace((int) $v['id']);
    bien(200, 'PUT', 'ventas.php', ['id' => $v['id'], 'fecha' => HOY, 'comprador_id' => $GLOBALS['VECINA'], 'huevos' => 4, 'origen' => 'propios']);
    igual([[D(-9), 2], [D(-4), 2]], huevera($c)[1]['lotes']);
});
test('F14-S7 Una venta borrada', function () {
    $v = venta_mixta();
    $c = crea_enlace((int) $v['id']);
    bien(200, 'DELETE', "ventas.php?id={$v['id']}");
    igual(404, huevera($c)[0]);
});
test('F14-S8 Faltan huevos por apuntar', function () {
    puestas($GLOBALS['P'], HOY, 12);
    $id = (int) vende(201, 12)['id'];
    $GLOBALS['P']->exec('UPDATE puestas SET huevos = 6');
    crea_enlace($id, 409);
});
test('F14-S9 El autoconsumo no tiene enlace', function () {
    puestas($GLOBALS['P'], HOY, 4);
    $casa = alta($GLOBALS['P'], 'compradores', ['nombre' => 'Casa F14', 'precio_docena_cent' => 0, 'autoconsumo' => 1]);
    crea_enlace((int) vende(201, 2, ['comprador_id' => $casa])['id'], 400);
});

test('F14-S15 La huevera de una venta de hace días', function () {
    puestas($GLOBALS['P'], D(-9), 2); puestas($GLOBALS['P'], D(-4), 2);
    $id = (int) vende(201, 4, ['fecha' => D(-3)])['id'];
    $esperado = ['entrega' => D(-3), 'lotes' => [[D(-9), 2], [D(-4), 2]]];
    igual($esperado, bien(200, 'GET', "enlaces.php?venta_id=$id&huevera=1"));
    igual(null, bien(200, 'GET', "enlaces.php?venta_id=$id")['codigo']);   // mirar no crea el enlace
    bien(403, 'GET', "enlaces.php?venta_id=$id&huevera=1", null, 'Leo');
    crea_enlace($id);
    $GLOBALS['P']->exec("UPDATE puestas SET huevos = 3 WHERE fecha = '" . D(-9) . "'");
    igual($esperado, bien(200, 'GET', "enlaces.php?venta_id=$id&huevera=1"));   // con enlace, los mismos huevos fijos
    bien(404, 'GET', 'enlaces.php?venta_id=99999&huevera=1');
});

test('F14-S17 El nombre del saludo', function () {
    puestas($GLOBALS['P'], HOY, 30);
    foreach (['Carmen Pérez' => 'Carmen', 'María José Pérez' => 'María José', 'Ana de la Torre' => 'Ana', 'Tía Carmen' => 'Tía Carmen', 'Vecina del 3' => 'Vecina del 3',
              'Bar La Plaza' => 'Bar La Plaza', 'Óscar' => 'Óscar', 'Compañera de oficina' => 'Compañera de oficina', 'María del Carmen Pérez' => 'María del Carmen'] as $nombre => $saludo) {
        $id = (int) vende(201, 2, ['comprador_id' => alta($GLOBALS['P'], 'compradores', ['nombre' => $nombre, 'precio_docena_cent' => 300])])['id'];
        igual($saludo, bien(200, 'GET', "enlaces.php?venta_id=$id")['saludo'], $nombre);
        igual($saludo, huevera(crea_enlace($id))[1]['saludo'], $nombre);
    }
});

/** Cambia el día en que se creó el enlace de una venta. */
function enlace_creado(int $venta, string $dia): void { $GLOBALS['P']->exec("UPDATE enlaces SET creado = '$dia 10:00:00' WHERE venta_id = $venta"); }
test('F14-S19 Vigencia de 3 semanas', function () {
    puestas($GLOBALS['P'], D(-30), 12);
    [$a, $b] = [(int) vende(201, 6)['id'], (int) vende(201, 6)['id']];
    [$ca, $cb] = [crea_enlace($a), crea_enlace($b)];
    enlace_creado($a, D(-21)); enlace_creado($b, D(-22));
    igual([200, HOY, 404], [huevera($ca)[0], huevera($ca)[1]['caduca'], huevera($cb)[0]]);
    igual([$ca, HOY], array_values(array_intersect_key(bien(200, 'GET', "enlaces.php?venta_id=$a"), ['codigo' => 1, 'caduca' => 1])));
    igual(null, bien(200, 'GET', "enlaces.php?venta_id=$b")['codigo']);
    $nuevo = bien(201, 'POST', 'enlaces.php', ['venta_id' => $b]);
    if ($nuevo['codigo'] === $cb) throw new Fallo('el código se repite');
    igual(D(21), $nuevo['caduca']);
});
test('F14-S20 Cambiar la vigencia', function () {
    $id = (int) venta_mixta()['id'];
    $c = crea_enlace($id);
    enlace_creado($id, D(-10));
    bien(403, 'PUT', 'ajustes.php', ['enlaces_dias' => 30], 'Leo');
    bien(400, 'PUT', 'ajustes.php', ['enlaces_dias' => -1]);
    bien(200, 'PUT', 'ajustes.php', ['enlaces_dias' => 30]);
    igual(D(20), bien(200, 'GET', "enlaces.php?venta_id=$id")['caduca']);
    bien(200, 'PUT', 'ajustes.php', ['enlaces_dias' => 0]);
    enlace_creado($id, D(-400));
    igual([200, null, null], [huevera($c)[0], huevera($c)[1]['caduca'], bien(200, 'GET', "enlaces.php?venta_id=$id")['caduca']]);
    enlace_creado($id, D(-10));
    bien(200, 'PUT', 'ajustes.php', ['enlaces_dias' => 7]);
    igual(404, huevera($c)[0]);
    bien(200, 'PUT', 'ajustes.php', ['enlaces_dias' => 21]);
});
/** Dos ventas de Carmen y una de la vecina, con enlace. Devuelve [id de Carmen, códigos]. */
function tres_enlaces(): array
{
    puestas($GLOBALS['P'], HOY, 12);
    $carmen = alta($GLOBALS['P'], 'compradores', ['nombre' => 'Carmen Pérez', 'precio_docena_cent' => 300]);
    return [$carmen, array_map(fn($c) => crea_enlace((int) vende(201, 2, ['comprador_id' => $c])['id']), [$carmen, $carmen, $GLOBALS['VECINA']])];
}
test('F14-S21 Anular los enlaces de un comprador', function () {
    [$carmen, $cod] = tres_enlaces();
    igual([['id' => $carmen, 'nombre' => 'Carmen Pérez', 'fechas' => [HOY, HOY]], ['id' => (int) $GLOBALS['VECINA'], 'nombre' => 'Vecina', 'fechas' => [HOY]]],
        bien(200, 'GET', 'enlaces.php?resumen=1')['compradores']);
    bien(403, 'GET', 'enlaces.php?resumen=1', null, 'Leo');
    bien(403, 'DELETE', "enlaces.php?comprador_id=$carmen", null, 'Leo');
    foreach (['', '0', 'x'] as $malo) bien(400, 'DELETE', "enlaces.php?comprador_id=$malo");
    $n = n_ventas();
    igual(2, bien(200, 'DELETE', "enlaces.php?comprador_id=$carmen")['anulados']);
    igual([404, 404, 200, $n], [...array_map(fn($c) => huevera($c)[0], $cod), n_ventas()]);
});
test('F14-S22 Anular los enlaces de todos los compradores', function () {
    [, $cod] = tres_enlaces();
    igual(3, bien(200, 'DELETE', 'enlaces.php?comprador_id=todos')['anulados']);
    igual([404, 404, 404, []], [...array_map(fn($c) => huevera($c)[0], $cod), bien(200, 'GET', 'enlaces.php?resumen=1')['compradores']]);
});

// ---------------------------------------------------------------- F15 Ventas de un encargo

test('F15-S1 Entregar un encargo', function () {
    puestas($GLOBALS['P'], D(-5), 24);
    $p = bien(201, 'POST', 'pedidos.php', ['fecha' => D(-4), 'comprador_id' => $GLOBALS['VECINA'], 'huevos' => 12, 'nota' => 'Para el lunes'])['id'];
    vende(201, 6);
    vende(201, 12, ['pedido_id' => $p]);
    igual([[12, D(-4), 'Para el lunes'], [6, null, null]], array_map(fn($v) => [$v['huevos'], $v['encargo_fecha'], $v['encargo_nota']], bien(200, 'GET', 'ventas.php')));
    $e = bien(200, 'GET', 'pedidos.php');
    igual([[], 1, false], [$e['pendientes'], $e['n_entregados'], isset($e['entregados'])]);
});

// ---------------------------------------------------------------- F17 Ficha del comprador

function carmen(): int { return alta($GLOBALS['P'], 'compradores', ['nombre' => 'Carmen Pérez', 'precio_docena_cent' => 300]); }
function ficha(int $id): array { return bien(200, 'GET', "compradores.php?ficha=$id"); }
test('F17-S1 Resumen de un comprador', function () {
    puestas($GLOBALS['P'], D(-21), 60);
    $c = carmen();
    $v = fn(int $n, int $h, array $mas = []) => vende(201, $h, $mas + ['fecha' => D($n), 'comprador_id' => $c, 'precio_docena_cent' => 300]);
    $v(-20, 12); $v(-10, 12);
    $id = (int) $v(0, 6, ['gratis' => true])['id'];
    vende(201, 12);
    crea_enlace($id);
    $p = bien(201, 'POST', 'pedidos.php', ['comprador_id' => $c, 'huevos' => 12])['id'];
    bien(201, 'POST', 'pedidos.php', ['comprador_id' => $GLOBALS['VECINA'], 'huevos' => 6]);
    $f = ficha($c);
    igual(['entregas' => 3, 'huevos' => 30, 'huevos_gratis' => 6, 'ingresos_cent' => 600, 'primera' => D(-20), 'ultima' => HOY], array_slice($f['resumen'], 0, 6));
    igual([10.0, 1], [(float) $f['resumen']['frecuencia_dias'], $f['resumen']['ultima_gratis']]);
    igual([$p], array_column($f['pendientes'], 'id'));
    igual([['venta_id' => $id, 'fecha' => HOY, 'huevos' => 6, 'caduca' => D(21)]], $f['enlaces']);
});
test('F17-S2 Cantidad habitual', function () {
    puestas($GLOBALS['P'], D(-30), 200);
    $c = carmen();
    igual([null, null, 0], [ficha($c)['resumen']['habitual'], ficha($c)['resumen']['frecuencia_dias'], ficha($c)['resumen']['entregas']]);
    foreach ([-20 => 12, -19 => 6, -18 => 12, -17 => 18] as $n => $h) vende(201, $h, ['fecha' => D($n), 'comprador_id' => $c]);
    igual(12, ficha($c)['resumen']['habitual']);
    vende(201, 18, ['fecha' => D(-16), 'comprador_id' => $c]);   // 12 y 18, dos veces cada una
    igual(18, ficha($c)['resumen']['habitual']);
    foreach ([-15 => 6, -14 => 6, -13 => 6] as $n => $h) vende(201, $h, ['fecha' => D($n), 'comprador_id' => $c]);
    foreach ([-12 => 10, -11 => 10, -10 => 10] as $n => $h) vende(201, $h, ['fecha' => D($n), 'comprador_id' => $c]);
    igual(10, ficha($c)['resumen']['habitual']);   // en total hay más de 6 (4), pero en las 6 últimas empatan
});
test('F17-S3 Notas del comprador', function () {
    puestas($GLOBALS['P'], D(-3), 12);
    $c = carmen();
    bien(200, 'PUT', 'compradores.php', ['id' => $c, 'nota' => 'Prefiere los sábados']);
    bien(200, 'PUT', 'compradores.php', ['id' => $c, 'precio_docena_cent' => 250]);
    igual(['Prefiere los sábados', 250], [ficha($c)['comprador']['nota'], ficha($c)['comprador']['precio_docena_cent']]);
    $cod = crea_enlace((int) vende(201, 6, ['comprador_id' => $c])['id']);
    igual(false, str_contains(json_encode(huevera($cod)[1], JSON_UNESCAPED_UNICODE), 'sábados'));
    bien(400, 'PUT', 'compradores.php', ['id' => $c, 'nota' => str_repeat('a', 301)]);
});
test('F17-S4 Solo para administradores', function () {
    bien(403, 'GET', 'compradores.php?ficha=' . $GLOBALS['VECINA'], null, 'Leo');
});
test('F17-S5 Un comprador que no existe', function () {
    bien(404, 'GET', 'compradores.php?ficha=999');
    puestas($GLOBALS['P'], HOY, 6);
    vende(201, 1, ['descarte' => true, 'motivo' => 'roto']);
    $d = (int) $GLOBALS['P']->query('SELECT id FROM compradores WHERE descarte = 1')->fetchColumn();
    bien(404, 'GET', "compradores.php?ficha=$d");
});

// ---------------------------------------------------------------- F18 Edad de las gallinas

function lotes(): array { return array_map(fn($l) => [$l['desde'], $l['compra'], $l['llegaron'], $l['quedan']], bien(200, 'GET', 'gallinas.php?lotes=1')['lotes']); }
function censo(int $n, int $cantidad, string $motivo): void { alta($GLOBALS['P'], 'gallinas', ['fecha' => D($n), 'cantidad' => $cantidad, 'motivo' => $motivo]); }
test('F18-S1 El censo inicial con su compra en Gastos', function () {
    gasto($GLOBALS['P'], D(-100), 'Gallinas', 8000);
    gasto($GLOBALS['P'], D(-101), 'Pienso', 2000);
    censo(-60, 8, 'inicial');
    igual([[D(-100), true, 8, 8]], lotes());
});
test('F18-S2 Un alta sin compra apuntada', function () {
    censo(-60, 8, 'inicial');
    igual([[D(-60), false, 8, 8]], lotes());
});
test('F18-S3 Dos lotes y una baja', function () {
    bien(201, 'POST', 'gallinas.php', ['fecha' => D(-300), 'tipo' => 'alta', 'cantidad' => 6, 'motivo' => 'compra', 'importe_cent' => 6000]);
    gasto($GLOBALS['P'], D(-52), 'Gallinas', 3000);   // apuntada en Gastos, sin enlazar
    censo(-50, 3, 'compra');
    censo(-10, -1, 'muerte');
    igual([[D(-300), true, 6, 5], [D(-52), true, 3, 3]], lotes());
    censo(-5, -5, 'venta');
    igual([[D(-52), true, 3, 3]], lotes());
});

// ---------------------------------------------------------------- F19 Gallos

function bruno(array $mas = []): array { return bien(201, 'POST', 'gallos.php', $mas + ['nombre' => 'Bruno', 'llegada' => D(-9)]); }
function pienso_por_ave(): array
{
    $c = bien(200, 'GET', 'informes.php?tipo=balance&desde=' . D(-9) . '&hasta=' . HOY)['conversion'];
    return [$c['gallina_dias'], $c['gallo_dias'], (float) $c['g_gallina_dia']];
}
function saco_10_kg(): void
{
    $GLOBALS['P']->exec("UPDATE categorias SET saco_dias = 10 WHERE nombre = 'Pienso'");
    gasto($GLOBALS['P'], D(-9), 'Pienso', 1000, ['apertura' => D(-9), 'kg' => 10]);
}
test('F19-S1 Apuntar un gallo', function () {
    censo(-20, 8, 'compra');
    puestas($GLOBALS['P'], D(-5), 6);
    $url = 'gallinas.php?desde=' . D(-9) . '&hasta=' . HOY;
    $antes = bien(200, 'GET', $url);
    bruno(['llegada' => D(-10)]);
    $r = bien(200, 'GET', $url);
    igual([8, $antes['tasa'], $antes['dias']], [$r['hoy'], $r['tasa'], $r['dias']]);
    igual([['Bruno', D(-10), null]], array_map(fn($g) => [$g['nombre'], $g['llegada'], $g['baja']], $r['gallos']));
    igual(['Bruno'], array_column(bien(200, 'GET', 'gallinas.php?lotes=1')['gallos'], 'nombre'));
});
test('F19-S2 Gramos de pienso por ave', function () {
    censo(-20, 9, 'compra');
    saco_10_kg();
    igual([90, 0, 111.1], pienso_por_ave());
    bruno();
    igual([90, 10, 100.0], pienso_por_ave());
});
test('F19-S3 Un gallo que ya no está', function () {
    censo(-20, 9, 'compra');
    saco_10_kg();
    $id = bruno()['id'];
    bien(200, 'PUT', 'gallos.php', ['id' => $id, 'nombre' => 'Bruno', 'llegada' => D(-9), 'baja' => D(-4), 'motivo_baja' => 'regalo']);
    igual([90, 5, 105.3], pienso_por_ave());
    $e = array_filter(bien(200, 'GET', 'diario.php?desde=' . D(-9) . '&hasta=' . HOY)['entradas'], fn($e) => $e['tipo'] === 'gallo');
    igual([[D(-9), false], [D(-4), true]], array_values(array_map(fn($e) => [$e['fecha'], $e['baja']], $e)));
    igual([], bien(200, 'GET', 'gallinas.php?lotes=1')['gallos']);
});
test('F19-S4 Fechas imposibles', function () {
    bien(400, 'POST', 'gallos.php', ['nombre' => 'Bruno', 'llegada' => D(1)]);
    bien(400, 'POST', 'gallos.php', ['nombre' => 'Bruno', 'llegada' => D(-3), 'baja' => D(-4), 'motivo_baja' => 'muerte']);
    igual([], bien(200, 'GET', 'gallos.php')['gallos']);
});
test('F19-S5 Un usuario que no es administrador', function () {
    $id = bruno()['id'];
    igual(['Bruno'], array_column(bien(200, 'GET', 'gallinas.php', null, 'Leo')['gallos'], 'nombre'));
    bien(403, 'POST', 'gallos.php', ['nombre' => 'Otro', 'llegada' => HOY], 'Leo');
    bien(403, 'PUT', 'gallos.php', ['id' => $id, 'nombre' => 'Otro', 'llegada' => HOY], 'Leo');
    bien(403, 'DELETE', "gallos.php?id=$id", null, 'Leo');
});

// ---------------------------------------------------------------- F20 Notas

function nota_nueva(string $titulo, string $texto = 'Texto'): int { return bien(201, 'POST', 'notas.php', ['titulo' => $titulo, 'texto' => $texto])['id']; }
function notas(string $quien = 'Ana'): array { return array_column(bien(200, 'GET', 'notas.php', null, $quien)['notas'], 'texto', 'titulo'); }
test('F20-S1 Guardar una nota', function () {
    nota_nueva('Mezcla de pienso', "Maíz: 50 %\nTrigo: 30 %\nGuisantes: 20 %");
    igual(['Mezcla de pienso' => "Maíz: 50 %\nTrigo: 30 %\nGuisantes: 20 %"], notas());
});
test('F20-S2 Corregir una nota', function () {
    $id = nota_nueva('Mezcla de pienso');
    nota_nueva('Germinar semillas');
    igual(['Germinar semillas', 'Mezcla de pienso'], array_keys(notas()));
    $GLOBALS['P']->exec("UPDATE notas SET cambiado = '2026-01-01 10:00:00'");
    bien(200, 'PUT', 'notas.php', ['id' => $id, 'titulo' => 'Mezcla de pienso', 'texto' => 'Otra']);
    igual(['Mezcla de pienso' => 'Otra', 'Germinar semillas' => 'Texto'], notas());
    igual(['Mezcla de pienso', 'Germinar semillas'], array_keys(notas()));
});
test('F20-S3 Una nota sin título o sin texto', function () {
    bien(400, 'POST', 'notas.php', ['titulo' => ' ', 'texto' => 'Texto']);
    bien(400, 'POST', 'notas.php', ['titulo' => 'Mezcla', 'texto' => '']);
    igual([], notas());
});
test('F20-S4 Un usuario que no es administrador', function () {
    $id = nota_nueva('Mezcla de pienso');
    igual(['Mezcla de pienso' => 'Texto'], notas('Leo'));
    bien(403, 'POST', 'notas.php', ['titulo' => 'Otra', 'texto' => 'x'], 'Leo');
    bien(403, 'PUT', 'notas.php', ['id' => $id, 'titulo' => 'Otra', 'texto' => 'x'], 'Leo');
    bien(403, 'DELETE', "notas.php?id=$id", null, 'Leo');
});
test('Un usuario que ha apuntado un gallo o una nota no se puede borrar', function () {
    $P = $GLOBALS['P'];
    foreach (['gallos' => ['llegada' => HOY], 'notas' => ['titulo' => 'a', 'texto' => 'b', 'cambiado' => HOY]] as $tabla => $datos) {
        $id = alta($P, $tabla, $datos + ['usuario_id' => LEO]);
        bien(409, 'DELETE', 'usuarios.php?id=' . LEO);
        $P->exec("DELETE FROM $tabla WHERE id = $id");
    }
});

// ---------------------------------------------------------------- Permisos

test('El dinero es solo para administradores', function () {
    foreach (['ventas.php', 'gastos.php', 'pedidos.php', 'informes.php?tipo=balance', 'informes.php?tipo=gastos', 'informes.php?tipo=acumulado'] as $r) {
        bien(403, 'GET', $r, null, 'Leo');
        bien(401, 'GET', $r, null, 'nadie');
    }
});

// ---------------------------------------------------------------- F02 Aviso de pienso

function saco_pienso_6_dias(): void   // uno terminado de 10 días y otro igual que lleva 4: quedan 6 después de hoy
{
    global $P;
    gasto($P, D(-13), 'Pienso', 1000, ['apertura' => D(-13)]);
    gasto($P, D(-3), 'Pienso', 1000, ['apertura' => D(-3)]);
}
test('F02-S15 Queda pienso para 6 días y avisa', function () {
    saco_pienso_6_dias();
    $p = bien(200, 'GET', 'informes.php?tipo=resumen')['pienso'];
    igual([6, D(6), 0, true], [$p['dias'], $p['hasta'], $p['sin_abrir'], $p['avisar']]);
    igual(null, bien(200, 'GET', 'informes.php?tipo=resumen', null, 'Leo')['pienso']);
});
test('F02-S16 Con un saco sin abrir no avisa', function () {
    global $P;
    saco_pienso_6_dias();
    gasto($P, HOY, 'Pienso', 1000);
    $p = bien(200, 'GET', 'informes.php?tipo=resumen')['pienso'];
    igual([16, 1, false], [$p['dias'], $p['sin_abrir'], $p['avisar']]);
});

// ---------------------------------------------------------------- F06 Tareas

function tareas(string $quien = 'Leo'): array { return array_column(bien(200, 'GET', 'informes.php?tipo=resumen', null, $quien)['tareas'], null, 'tarea'); }

test('F06-S1 El agua toca a los 2 días', function () {
    igual([null, null, null], array_column(tareas(), 'faltan'));
    bien(201, 'POST', 'tareas.php', ['tarea' => 'agua', 'fecha' => D(-2)], 'Leo');
    bien(201, 'POST', 'tareas.php', ['tarea' => 'comida', 'fecha' => D(-2)], 'Leo');
    igual([0, 3, 'Leo'], [tareas()['agua']['faltan'], tareas()['comida']['faltan'], tareas()['agua']['ultima']['autor']]);
    bien(400, 'POST', 'tareas.php', ['tarea' => 'agua', 'fecha' => D(1)], 'Leo');
    bien(400, 'POST', 'tareas.php', ['tarea' => 'otra'], 'Leo');
});
test('F06-S2 Un periodo a cero quita la tarea', function () {
    bien(200, 'PUT', 'ajustes.php', ['tarea_comida_dias' => 0]);
    igual(['limpieza', 'agua'], array_keys(tareas()));
});
test('F06-S3 La limpieza sale en el diario y el agua no', function () {
    bien(201, 'POST', 'tareas.php', ['tarea' => 'limpieza', 'nota' => 'paja nueva'], 'Leo');
    bien(409, 'POST', 'tareas.php', ['tarea' => 'limpieza'], 'Leo');
    bien(201, 'POST', 'tareas.php', ['tarea' => 'agua'], 'Leo');
    bien(201, 'POST', 'tareas.php', ['tarea' => 'agua'], 'Ana');   // ya estaba: no la duplica ni cambia de autor
    igual('Leo', tareas()['agua']['ultima']['autor']);
    $d = bien(200, 'GET', 'diario.php?desde=' . HOY . '&hasta=' . HOY);
    igual([['limpieza'], 'paja nueva', HOY], [array_column($d['entradas'], 'tipo'), $d['entradas'][0]['limpieza']['nota'], $d['primera']]);
});
test('F06-S4 Leo no puede deshacer lo que apuntó Ana', function () {
    bien(201, 'POST', 'tareas.php', ['tarea' => 'agua'], 'Ana');
    $id = tareas()['agua']['ultima']['id'];
    bien(403, 'DELETE', "tareas.php?id=$id", null, 'Leo');
    bien(200, 'DELETE', "tareas.php?id=$id", null, 'Ana');
    igual(null, tareas()['agua']['ultima']);
});

// ---------------------------------------------------------------- F07 Revisión de stock

function revisa(int $codigo, array $contado, array $visto, ?string $faltan = null, string $quien = 'Ana'): array
{
    $o = fn(array $x) => ['propios' => $x[0], 'recibidos' => $x[1]];
    return bien($codigo, 'POST', 'revision.php', $o($contado) + ['visto' => $o($visto), 'faltan' => $faltan], $quien);
}
test('F07-S1 Los que faltan salen como autoconsumo o descarte', function () {
    global $P;
    puestas($P, HOY, 12); recibidos(HOY, 6);
    revisa(403, [10, 6], [12, 6], 'autoconsumo', 'Leo');
    revisa(201, [10, 6], [12, 6], 'autoconsumo');
    igual([1, 2, 2, 0], [ultima_venta()['autoconsumo'], ultima_venta()['huevos'], ultima_venta()['huevos_propios'], ultima_venta()['total_cent']]);
    igual(['propios' => 10, 'recibidos' => 6], stock()['por_origen']);
    igual(['propios' => 10, 'recibidos' => 5], revisa(201, [10, 5], [10, 6], 'descarte')['por_origen']);
    igual([1, 1], [ultima_venta()['descarte'], ultima_venta()['huevos_recibidos']]);
});
test('F07-S2 Los propios que sobran entran como recogida sin autor', function () {
    global $P;
    puestas($P, D(-1), 4);
    igual(['propios' => 7, 'recibidos' => 2], revisa(201, [7, 2], [4, 0])['por_origen']);
    igual([[3, null]], $P->query("SELECT huevos, usuario_id FROM puestas WHERE nota = 'Revisión de stock'")->fetchAll(PDO::FETCH_NUM));
    igual([], bien(200, 'GET', 'entradas.php?accion=origenes'));
});
test('F07-S3 Si cuadra, solo se guarda la revisión', function () {
    global $P;
    puestas($P, HOY, 4);
    igual(null, stock()['revision']);
    revisa(201, [4, 0], [4, 0]);
    igual([1, 0], [(int) $P->query('SELECT COUNT(*) FROM puestas')->fetchColumn(), n_ventas()]);
    igual([HOY, 4, 4], [stock()['revision']['fecha'], stock()['revision']['propios'], stock()['revision']['propios_app']]);
});
test('F07-S4 El stock cambia mientras se cuenta', function () {
    global $P;
    puestas($P, HOY, 6);
    revisa(409, [4, 0], [4, 0]);
    igual(null, stock()['revision']);
});
test('F07-S5 Faltan huevos y no se dice por qué', function () {
    global $P;
    puestas($P, HOY, 4);
    revisa(400, [3, 0], [4, 0]);
    igual([null, 0], [stock()['revision'], n_ventas()]);
});

test('F06-S5 La revisión de stock toca cada mes, solo para los administradores', function () {
    global $P;
    igual([false, null], [isset(tareas()['stock']), tareas('Ana')['stock']['faltan']]);
    foreach (['Ana', 'Leo'] as $q) bien(400, 'POST', 'tareas.php', ['tarea' => 'stock'], $q);
    alta($P, 'revisiones', ['fecha' => D(-40), 'propios_app' => 0, 'recibidos_app' => 0, 'propios' => 0, 'recibidos' => 0, 'usuario_id' => ANA]);
    igual([true, 'Ana'], [tareas('Ana')['stock']['faltan'] < 0, tareas('Ana')['stock']['ultima']['autor']]);
    revisa(201, [0, 0], [0, 0]);
    igual([HOY, true], [tareas('Ana')['stock']['ultima']['fecha'], tareas('Ana')['stock']['faltan'] >= 28]);
    bien(200, 'PUT', 'ajustes.php', ['tarea_stock_meses' => 0]);
    igual(false, isset(tareas('Ana')['stock']));
    bien(200, 'PUT', 'ajustes.php', ['tarea_stock_meses' => 1]);
});
test('F07-S6 Ver las revisiones anteriores', function () {
    global $P;
    alta($P, 'revisiones', ['fecha' => D(-35), 'propios_app' => 9, 'recibidos_app' => 0, 'propios' => 7, 'recibidos' => 0, 'usuario_id' => ANA]);
    puestas($P, HOY, 4);
    revisa(201, [4, 0], [4, 0]);
    $r = bien(200, 'GET', 'revision.php')['revisiones'];
    igual([[HOY, 4, 4, 'Ana'], [D(-35), 9, 7, 'Ana']], array_map(fn($x) => [$x['fecha'], $x['propios_app'], $x['propios'], $x['autor']], $r));
    bien(403, 'GET', 'revision.php', null, 'Leo');
    $d = bien(200, 'GET', 'diario.php?desde=' . D(-35) . '&hasta=' . D(-35));
    igual([D(-35), 7], [$d['primera'], array_column($d['entradas'], null, 'tipo')['revision']['revision']['propios']]);
});

// ---------------------------------------------------------------- F08 Gráficas de puesta

function graficas(string $desde, string $hasta = HOY): array
{
    return bien(200, 'GET', "gallinas.php?desde=$desde&hasta=$hasta", null, 'Leo');
}
test('F08-S1 Los hitos del periodo, por fecha', function () {
    global $P;
    $cat = $P->query('SELECT nombre, id FROM categorias')->fetchAll(PDO::FETCH_KEY_PAIR);
    foreach (['Pienso' => -5, 'Saneamiento' => -4] as $c => $n) {
        alta($P, 'gastos', ['fecha' => D($n), 'categoria_id' => $cat[$c], 'importe_cent' => 1234, 'apertura' => D($n), 'descripcion' => 'a 12,34']);
    }
    alta($P, 'gallinas', ['fecha' => D(-20), 'cantidad' => 5, 'motivo' => 'inicial']);
    alta($P, 'gallinas', ['fecha' => D(-2), 'cantidad' => -1, 'motivo' => 'muerte']);
    bien(201, 'POST', 'tareas.php', ['tarea' => 'limpieza', 'fecha' => D(-3)], 'Leo');
    igual([['fecha' => D(-5), 'tipo' => 'pienso', 'texto' => 'Saco de pienso abierto'],
           ['fecha' => D(-3), 'tipo' => 'limpieza', 'texto' => 'Limpieza del gallinero'],
           ['fecha' => D(-2), 'tipo' => 'gallinas', 'texto' => '−1 gallina (Muerte)']], graficas(D(-6))['hitos']);
});
test('F08-S2 Muere una gallina', function () {
    global $P;
    alta($P, 'gallinas', ['fecha' => D(-20), 'cantidad' => 5, 'motivo' => 'inicial']);
    alta($P, 'gallinas', ['fecha' => D(-1), 'cantidad' => -1, 'motivo' => 'muerte']);
    puestas($P, D(-2), 4); puestas($P, D(-1), 4);
    igual([0.8, 1.0], array_map('floatval', array_column(graficas(D(-6))['dias'], 'tasa')));
});
test('F08-S3 Los días sin recoger al final no cuentan como cero', function () {
    global $P;
    alta($P, 'gallinas', ['fecha' => D(-20), 'cantidad' => 5, 'motivo' => 'inicial']);
    puestas($P, D(-3), 4); puestas($P, D(-1), 4);
    igual([D(-3), D(-2), D(-1)], array_column(graficas(D(-6))['dias'], 'fecha'));
});
test('F08-S4 La media usa también los días anteriores al periodo', function () {
    global $P;
    alta($P, 'gallinas', ['fecha' => D(-20), 'cantidad' => 5, 'motivo' => 'inicial']);
    puestas($P, D(-7), 5);
    for ($i = -6; $i <= 0; $i++) puestas($P, D($i), 4);
    igual([0.83, 0.8], array_map(fn($d) => round($d['media7'], 2), graficas(D(-1))['dias']));
    igual([null, 0.83], array_map(fn($x) => $x === null ? null : round($x, 2), array_slice(array_column(graficas(D(-2))['dias'], 'media7'), 0, 2)));
});

test('F08-S5 Cinco semanas con puestas distintas', function () {
    global $P;
    foreach ([-35 => 3, -28 => 5, -21 => 6, -14 => 2, -7 => 4, 0 => 20] as $n => $h) puestas($P, D($n), $h);
    $s = graficas(D(-6))['semana'];
    igual([D(-35), D(-1)], [$s['desde'], $s['hasta']]);
    $d = $s['dias'][date('N', strtotime(HOY)) - 1];
    igual([5, 4.0, 4.0, 3.0, 5.0, 2, 6, []], [$d['n'], (float) $d['media'], (float) $d['mediana'], (float) $d['q1'], (float) $d['q3'], $d['bajo'], $d['alto'], $d['atipicos']]);
    igual(35, array_sum(array_column($s['dias'], 'n')));
});
test('F08-S6 Un día fuera de lo normal', function () {
    global $P;
    igual(null, graficas(D(-6))['semana']);
    foreach ([-35 => 4, -28 => 4, -21 => 5, -14 => 4, -7 => 20] as $n => $h) puestas($P, D($n), $h);
    $d = graficas(D(-6))['semana']['dias'][date('N', strtotime(HOY)) - 1];
    igual([4, 5, [20]], [$d['bajo'], $d['alto'], $d['atipicos']]);
});

/** 10 gallinas y una recogida por día: el último valor es de ayer. */
function dias_puesta(array $huevos): void
{
    global $P;
    alta($P, 'gallinas', ['fecha' => D(-90), 'cantidad' => 10, 'motivo' => 'inicial', 'usuario_id' => 1]);
    foreach ($huevos as $i => $h) if ($h) puestas($P, D($i - count($huevos)), $h);
}
$alterna = fn(int $n) => array_map(fn($i) => $i % 2 ? 8 : 6, range(0, $n - 1));
test('F08-S7 La puesta baja de lo normal', function () use ($alterna) {
    dias_puesta([...$alterna(28), 4, 4, 4]);
    $c = graficas(D(-2))['control'];
    $d = end($c['dias']);
    igual([D(-1), 0.4, 0.7, 0.55, 0.85, 'bajo'], [$d['fecha'], round($d['media3'], 2), round($d['centro'], 2), round($d['bajo'], 2), round($d['alto'], 2), $d['fuera']]);
    igual(30, count($c['dias']));
});
test('F08-S8 Aún no se sabe qué es lo normal', function () use ($alterna) {
    global $P;
    igual([null, null], [graficas(D(-6))['control'], graficas(D(-6))['reparto']]);
    dias_puesta($alterna(16));
    igual([], array_values(array_filter(array_column(graficas(D(-6))['control']['dias'], 'centro'), fn($x) => $x !== null)));
    puestas($P, D(-17), 7);
    $dias = graficas(D(-6))['control']['dias'];
    igual([17, true, true], [count($dias), end($dias)['centro'] !== null, $dias[15]['centro'] === null]);
});
test('F08-S9 Un día se olvida la recogida', function () use ($alterna) {
    dias_puesta([...$alterna(30), 0, 14, 6, 8]);
    $dias = array_slice(graficas(D(-6))['control']['dias'], -4);
    igual([[null, null, null, null], [0, 14, 6, 8]], [array_column($dias, 'fuera'), array_column($dias, 'huevos')]);
});
$veces = fn(int $n, int $h) => array_fill(0, $n, $h);
$pasos = fn() => array_map(fn($e) => [$e['fecha'], $e['sentido'], round($e['de'] * 10, 6), round($e['a'] * 10, 6)], graficas(D(-1))['tendencia']['escalones']);
test('F08-S19 La puesta sube de verdad', function () use ($veces, $pasos) {
    dias_puesta([...$veces(20, 5), ...$veces(20, 7)]);
    igual([[D(-14), 'sube', 5.0, 6.0], [D(-7), 'sube', 6.0, 7.0]], $pasos());
    $t = graficas(D(-1))['tendencia'];
    igual([['sentido' => 'sube', 'desde' => D(-14)], 10, 40, null, D(-1)], [$t['estado'], $t['gallinas'], count($t['dias']), $t['dias'][12]['media'], end($t['dias'])['fecha']]);
});
test('F08-S20 El ruido de cada día no hace escalones', function () use ($alterna) {
    global $P;
    igual(null, graficas(D(-1))['tendencia']);
    dias_puesta($alterna(13));
    igual([null, []], [graficas(D(-1))['tendencia']['estado'], graficas(D(-1))['tendencia']['escalones']]);
    for ($n = 14; $n <= 60; $n++) puestas($P, D(-$n), $n % 2 ? 6 : 8);
    igual([[], ['sentido' => 'estable', 'desde' => D(-47)]], [graficas(D(-1))['tendencia']['escalones'], graficas(D(-1))['tendencia']['estado']]);
});
test('F08-S21 Cambiar de sentido cuesta el doble', function () use ($veces, $pasos) {
    global $P;
    dias_puesta([...$veces(20, 5), ...$veces(14, 7), ...$veces(20, 6), ...$veces(14, 5)]);
    igual([['sube', 7.0], ['baja', 5.0]], array_map(fn($e) => [$e[1], $e[3]], array_slice($pasos(), 1)));
    igual([D(-1), 'baja', 7.0, 5.0], $pasos()[2]);   // la media no llega a 5 hasta el último día
    $P->exec("DELETE FROM puestas WHERE fecha >= '" . D(-14) . "'");
    igual(2, count($pasos()));
});
test('F08-S22 Comprar gallinas no es una tendencia', function () use ($veces) {
    global $P;
    dias_puesta([...$veces(30, 6), ...$veces(30, 12)]);
    alta($P, 'gallinas', ['fecha' => D(-30), 'cantidad' => 10, 'motivo' => 'compra', 'usuario_id' => 1]);
    $t = graficas(D(-1))['tendencia'];
    igual([[], 20, 1.41], [$t['escalones'], $t['gallinas'], round($t['umbral'], 2)]);
});
test('F08-S10 Los días sin recogida no deforman el reparto', function () {
    global $P;
    dias_puesta([6, 6, 0, 12, 6]);
    puestas($P, HOY, 20);
    $r = graficas(D(-1))['reparto'];
    igual([[[6, 10], [6, 10], [6, 10]], 2, 10, D(-5), D(-1)], [$r['dias'], $r['quitados'], $r['gallinas'], $r['desde'], $r['hasta']]);
});

test('F08-S14 La conversión a huevos usa las gallinas de hoy', function () {
    global $P;
    alta($P, 'gallinas', ['fecha' => D(-8), 'cantidad' => 7, 'motivo' => 'inicial', 'usuario_id' => 1]);
    alta($P, 'gallinas', ['fecha' => D(-3), 'cantidad' => -1, 'motivo' => 'muerte', 'usuario_id' => 1]);
    for ($n = -8; $n < 0; $n++) puestas($P, D($n), 4);
    $r = graficas(D(-1))['reparto'];
    igual([6, 5, 3], [$r['gallinas'], count(array_keys(array_column($r['dias'], 1), 7)), count(array_keys(array_column($r['dias'], 1), 6))]);
});

// ---------------------------------------------------------------- F09 Récords de puesta

function records(): array { return bien(200, 'GET', 'informes.php?tipo=records', null, 'Leo')['records']; }
test('F09-S1 Mejor día, semana, mes y año', function () {
    global $P;
    igual(['records' => null], bien(200, 'GET', 'informes.php?tipo=records', null, 'Leo'));
    foreach (['2024-12-30' => 5, '2024-12-31' => 4, '2025-01-01' => 6, '2025-01-06' => 2] as $f => $n) puestas($P, $f, $n);
    $r = records();
    igual(['2025-01-01', 6], [$r['dia']['desde'], $r['dia']['huevos']]);
    igual(['2024-12-30', '2025-01-05', 15, 3], [$r['semana']['desde'], $r['semana']['hasta'], $r['semana']['huevos'], $r['semana']['dias']]);
    igual(['2024-12-01', '2024-12-31', 9], [$r['mes']['desde'], $r['mes']['hasta'], $r['mes']['huevos']]);
    igual(['2024-01-01', '2024-12-31', 9, 0], [$r['anio']['desde'], $r['anio']['hasta'], $r['anio']['huevos'], $r['anio']['actual']]);
});
test('F09-S2 Un récord repetido', function () {
    global $P;
    foreach (['2025-01-01' => 6, '2025-01-02' => 5, '2025-01-03' => 6] as $f => $n) puestas($P, $f, $n);
    igual(['2025-01-03', 1], [records()['dia']['desde'], records()['dia']['repetido']]);
    foreach (['2026-01-01' => 6, '2026-01-02' => 5, '2026-01-03' => 6] as $f => $n) puestas($P, $f, $n);
    $r = records();
    igual(['2026-01-03', 3], [$r['dia']['desde'], $r['dia']['repetido']]);
    igual([['2025-12-29', 1], ['2026-01-01', 1], ['2026-01-01', 1]], array_map(fn($k) => [$r[$k]['desde'], $r[$k]['repetido']], ['semana', 'mes', 'anio']));
    igual(['dias' => 3, 'desde' => '2026-01-01', 'hasta' => '2026-01-03'], $r['racha']);
});
test('F09-S3 Un día sin huevos corta la racha', function () {
    global $P;
    foreach ([1, 2, 3, 5, 6] as $d) puestas($P, "2025-01-0$d", 2);
    igual(['dias' => 3, 'desde' => '2025-01-01', 'hasta' => '2025-01-03'], records()['racha']);
});

// ---------------------------------------------------------------- F23 Resúmenes del mes y del año

function anio(?int $a, string $quien = 'Leo'): array { return bien(200, 'GET', 'informes.php?tipo=anio' . ($a ? "&anio=$a" : ''), null, $quien); }
test('F23-S2 Quien no es administrador', function () {
    global $P;
    puestas($P, '2025-03-01', 6);
    alta($P, 'ventas', ['fecha' => '2025-03-02', 'comprador_id' => $GLOBALS['VECINA'], 'huevos' => 4, 'precio_docena_cent' => 300, 'total_cent' => 100]);
    $r = json_encode(anio(2025));
    foreach (['cent', 'Vecina'] as $x) igual(false, str_contains($r, $x), $x);
    foreach (['balance', 'compradores'] as $t) bien(403, 'GET', "informes.php?tipo=$t&desde=2025-01-01&hasta=2025-12-31", null, 'Leo');
});
test('F23-S10 El resumen del mes, hasta el primer mes con huevos', function () {
    global $P;
    $primero = fn() => bien(200, 'GET', 'juego.php?accion=resumen&mes=2025-03', null, 'Leo')['primer_mes'];
    gasto($P, '2024-01-05', 'Pienso', 100);
    igual(null, $primero());
    puestas($P, '2025-03-05', 3, LEO); puestas($P, '2024-11-09', 2);   // la primera, sin autor
    igual('2024-11', $primero());
});
test('F23-S4 Los récords del año', function () {
    global $P;
    alta($P, 'gallinas', ['fecha' => '2024-12-01', 'cantidad' => 4, 'motivo' => 'inicial']);
    foreach (['2024-12-31' => 20, '2025-01-01' => 4, '2025-03-01' => 6, '2025-03-02' => 9, '2025-12-31' => 5, '2026-01-01' => 9] as $f => $n) puestas($P, $f, $n);
    vende(201, 6, ['fecha' => '2025-03-02']);
    vende(201, 3, ['fecha' => '2025-03-02', 'descarte' => 1, 'motivo' => 'roto']);
    $r = anio(2025);
    igual([24, 365, 4, 6], [$r['huevos'], $r['dias'], $r['gallinas'], $r['por_gallina']]);
    cerca(24 / 365, $r['media'], 1e-9);
    cerca(24 / 1460, $r['tasa'], 1e-9);
    igual([4, 0, 15, 0, 0, 0, 0, 0, 0, 0, 0, 5], $r['meses']);
    igual(['2025-03-02', 9, '2025-03-01', 15], [$r['records']['dia']['desde'], $r['records']['dia']['huevos'], $r['records']['mes']['desde'], $r['records']['mes']['huevos']]);
    igual(['dias' => 2, 'desde' => '2025-03-01', 'hasta' => '2025-03-02'], $r['records']['racha']);
    igual(['vendidos' => 6, 'regalados' => 0, 'autoconsumo' => 0, 'descartados' => 3], $r['salidas']);
    igual(['al_final' => 4, 'altas' => 0, 'bajas' => 0], array_slice($r['censo'], 0, 3));
    igual([1, '2024-12-31', 20], [anio(2024)['dias'], anio(2024)['datos_desde'], anio(2024)['huevos']]);
});
test('F23-S11 Los peores, junto a los mejores', function () {
    global $P;
    puestas($P, '2025-01-15', 1);   // miércoles: ni enero ni esa semana están enteros
    igual(['dia' => null, 'semana' => null, 'mes' => null], anio(2025)['peores']);
    for ($d = '2025-01-16'; $d <= '2025-04-10'; $d = date('Y-m-d', strtotime("$d +1 day"))) {
        if (in_array($d, ['2025-02-04', '2025-03-20'], true)) continue;   // sin recogidas: 0 huevos
        puestas($P, $d, $d < '2025-03-01' ? 5 : 4);
    }
    $r = anio(2025);
    igual(['desde' => '2025-03-20', 'hasta' => '2025-03-20', 'huevos' => 0, 'repetido' => 1], $r['peores']['dia']);
    igual(['desde' => '2025-03-17', 'hasta' => '2025-03-23', 'huevos' => 24, 'repetido' => 0], $r['peores']['semana']);
    igual(['desde' => '2025-03-01', 'hasta' => '2025-03-31', 'huevos' => 120, 'repetido' => 0], $r['peores']['mes']);   // no abril, con 40, ni enero, con 81
    igual(135, $r['records']['mes']['huevos']);
    puestas($P, HOY, 1);   // hoy no ha terminado: no compite
    igual(true, (anio((int) date('Y'))['peores']['dia']['desde'] ?? '') !== HOY);
});
test('F23-S14 Adónde fueron los huevos propios', function () {
    global $P;
    puestas($P, '2025-03-01', 10); recibidos('2025-03-01', 12);
    vende(201, 8, ['fecha' => '2025-03-02', 'origen' => 'recibidos']);
    vende(201, 6, ['fecha' => '2025-03-02', 'origen' => 'propios']);
    vende(201, 6, ['fecha' => '2025-03-03', 'origen' => 'recibidos', 'completar' => 1, 'gratis' => 1]);   // 4 recibidos y 2 propios
    $r = anio(2025);
    igual(['vendidos' => 14, 'regalados' => 6, 'autoconsumo' => 0, 'descartados' => 0], $r['salidas']);
    igual(['vendidos' => 6, 'regalados' => 2, 'autoconsumo' => 0, 'descartados' => 0], $r['salidas_propios']);
});
test('F23-S5 Quién recogió más y quién ganó más apuestas', function () {
    global $P;
    puestas($P, '2025-03-03', 5, LEO); puestas($P, '2025-03-04', 2, ANA); puestas($P, '2024-03-04', 30, ANA);
    foreach ([['2025-03-03', LEO, 5], ['2025-03-03', ANA, 9], ['2024-03-04', ANA, 30]] as [$f, $u, $h]) alta($P, 'predicciones', ['fecha' => $f, 'usuario_id' => $u, 'huevos' => $h]);
    foreach ([[LEO, 7], [ANA, 20], [0, 8]] as [$u, $h]) alta($P, 'predicciones_semana', ['lunes' => '2025-03-03', 'usuario_id' => $u, 'huevos' => $h]);
    $r = anio(2025);
    igual([['Leo', 5, 1], ['Ana', 2, 2]], array_map(fn($f) => [$f['nombre'], $f['huevos'], $f['puesto']], $r['clasificacion']));
    igual([['Leo', 1, 1, 13], ['Ana', 0, 0, 0]], array_map(fn($f) => [$f['nombre'], $f['dias'], $f['semanas'], $f['puntos']], $r['apuestas']));
});
test('F23-S8 El mismo tramo del año anterior', function () {
    global $P;
    $a = (int) date('Y');
    $hace = $a - 1 . '-' . (date('m-d') === '02-29' ? '02-28' : date('m-d'));
    puestas($P, $a - 1 . '-01-01', 7); puestas($P, HOY, 3);
    if (date('m-d') !== '12-31') puestas($P, $a - 1 . '-12-31', 8);
    $r = anio($a);
    igual([true, true, $hace, 7], [$r['en_curso'], $r['anterior']['completo'], $r['anterior']['hasta'], $r['anterior']['huevos']]);
    igual(date('m-d') === '12-31' ? 0 : 8, $r['anterior']['meses'][11]);   // la gráfica lleva el año entero
    igual(null, anio($a - 1)['anterior']);
    bien(400, 'GET', 'informes.php?tipo=anio&anio=' . ($a + 1));
});
test('F23-S9 El año anterior está incompleto', function () {
    global $P;
    foreach (['2024-07-01' => 6, '2024-12-31' => 4, '2025-01-01' => 5] as $f => $n) puestas($P, $f, $n);
    $r = anio(2025);
    igual([false, '2024-07-01', '2024-12-31', 184], [$r['anterior']['completo'], $r['anterior']['datos_desde'], $r['anterior']['hasta'], $r['anterior']['dias']]);
    cerca(10 / 184, $r['anterior']['media'], 1e-9);
    igual([null, 2024, true], [$r['datos_desde'], $r['primer_anio'], $r['ultimo_anio'] >= 2026]);
});
function mes_frente(string $mes, string $quien = 'Leo'): ?array { return bien(200, 'GET', "juego.php?accion=resumen&mes=$mes", null, $quien)['comparacion']; }
test('F23-S15 Un mes terminado, frente al anterior', function () {
    global $P;
    foreach (['2025-01-31' => 9, '2025-02-01' => 6, '2025-02-28' => 8, '2025-03-01' => 10, '2025-03-31' => 21, '2025-04-01' => 50] as $f => $n) puestas($P, $f, $n);
    foreach (['2025-02-10' => 100, '2025-03-10' => 250] as $f => $cent) alta($P, 'ventas', ['fecha' => $f, 'comprador_id' => $GLOBALS['VECINA'], 'huevos' => 4, 'precio_docena_cent' => 300, 'total_cent' => $cent]);
    gasto($P, '2025-02-28', 'Pienso', 40); gasto($P, '2025-03-31', 'Pienso', 300); gasto($P, '2025-03-05', 'Inmovilizado', 9000, ['vida_meses' => 12]);
    $c = mes_frente('2025-03');
    igual([true, true, '2025-02-01', '2025-02-28', '2025-03-31'], [$c['entero'], $c['completo'], $c['antes']['desde'], $c['antes']['hasta'], $c['ahora']['hasta']]);
    igual([14, 28, 4, 31, 31, 4], [$c['antes']['huevos'], $c['antes']['dias'], $c['antes']['salidas']['vendidos'], $c['ahora']['huevos'], $c['ahora']['dias'], $c['ahora']['salidas']['vendidos']]);
    igual(false, str_contains(json_encode($c), 'cent'));   // Leo no es administrador
    $c = mes_frente('2025-03', 'Ana');
    igual(['ingresos_cent' => 100, 'gastos_cent' => 40, 'balance_cent' => 60, 'inmovilizado' => false], $c['antes']['dinero']);
    igual(['ingresos_cent' => 250, 'gastos_cent' => 300, 'balance_cent' => -50, 'inmovilizado' => true], $c['ahora']['dinero']);
});
test('F23-S16 El mes en curso, frente a los mismos días del anterior', function () {
    global $P;
    $este = date('Y-m'); $ant = date('Y-m', strtotime("$este-01 -1 month")); $dias = (int) date('t', strtotime("$ant-01"));
    $dia = (int) date('j');
    puestas($P, date('Y-m-d', strtotime("$ant-01 -1 day")), 1);
    for ($d = 1; $d <= $dias; $d++) puestas($P, sprintf('%s-%02d', $ant, $d), 2);
    if ($dia > 1) puestas($P, D(-1), 5);
    $c = mes_frente($este);   // hoy, sin huevos: hasta ayer
    if ($dia === 1) igual(null, $c);
    else igual([false, D(-1), 2 * min($dia - 1, $dias), 5], [$c['entero'], $c['ahora']['hasta'], $c['antes']['huevos'], $c['ahora']['huevos']]);
    puestas($P, HOY, 3);
    $c = mes_frente($este);
    $hasta = $dia === (int) date('t') ? $dias : min($dia, $dias);   // el último día ya son los dos meses enteros
    igual([$dia === (int) date('t'), HOY, sprintf('%s-%02d', $ant, $hasta), 2 * $hasta], [$c['entero'], $c['ahora']['hasta'], $c['antes']['hasta'], $c['antes']['huevos']]);
});
test('F23-S17 El mes anterior está incompleto', function () {
    global $P;
    foreach (['2025-11-09' => 6, '2025-11-30' => 5, '2025-12-01' => 7, '2025-12-31' => 7] as $f => $n) puestas($P, $f, $n);
    $c = mes_frente('2025-12', 'Ana');
    igual([false, '2025-11-09', 22, false], [$c['completo'], $c['datos_desde'], $c['antes']['dias'], isset($c['antes']['dinero'])]);
    cerca(11 / 22, $c['antes']['media'], 1e-9);
    igual(null, mes_frente('2025-11'));
});

ejecutar('API', function () {
    global $P, $VECINA;
    foreach (['pedidos', 'ventas', 'compradores', 'puestas', 'entradas', 'gastos', 'gallinas', 'gallos', 'predicciones', 'predicciones_bot',
              'predicciones_semana', 'arcade_partidas', 'oro_tiradas', 'tareas_hechas', 'revisiones', 'enlaces', 'diario', 'notas'] as $t) $P->exec("DELETE FROM $t");
    $P->exec("UPDATE ajustes SET valor = '3' WHERE clave = 'adivina_exacto'");
    $P->exec("UPDATE ajustes SET valor = '5' WHERE clave = 'tarea_comida_dias'");
    $P->exec("UPDATE usuarios SET nombre = 'Leo' WHERE id = " . LEO);
    foreach (['cierre' => '18:00', 'apertura' => '20:30'] as $k => $h) $P->exec("UPDATE ajustes SET valor = '$h' WHERE clave = 'adivina_$k'");
    $VECINA = alta($P, 'compradores', ['nombre' => 'Vecina', 'precio_docena_cent' => 300]);
}, function () {
    global $DIR;
    if (is_file("$DIR/errores")) { echo '      ' . file_get_contents("$DIR/errores"); unlink("$DIR/errores"); }
});
