<?php
// Tests de las reglas de negocio. Uso, desde la raíz: php tests/ejecutar.php [--rapido] [carpeta app]
// Sin dependencias. Cada grupo trabaja con una copia temporal de app/api y su propia base de datos, que se borran al
// terminar: nunca se lee ni se escribe en app/datos ni en /var/lib/ponedero.
//   reglas.php → funciones de los *_lib.php.   api.php → Escenarios de las Features, por HTTP con el servidor de PHP.
//   calculos.js → cálculos de app/js/nucleo/estadistica.js y qr.js. Necesita Node.
//   pantallas.mjs → Escenarios de la interfaz, en Chromium a 400 px con datos ficticios (pantallas_datos.php). Sin Chromium no se
//     comprueban y se avisa. CAPTURAS=carpeta guarda una imagen de cada pantalla. Con --rapido no se lanzan.
//   modulos.js → imports, capas y ciclos de app/js, y las listas de index.html y sw.js. Necesita Node (20 o posterior).
// Termina con código 0 si todo pasa y todos los Escenarios tienen test.
declare(strict_types=1);

$rapido = in_array('--rapido', $argv, true);
$args = array_values(array_diff(array_slice($argv, 1), ['--rapido']));
$app = realpath($args[0] ?? dirname(__DIR__) . '/app') ?: exit("No existe la carpeta de la app\n");
$raiz = sys_get_temp_dir() . '/ponedero-tests-' . bin2hex(random_bytes(6));
mkdir($raiz, 0700);

function borrar(string $ruta): void
{
    if (is_dir($ruta) && !is_link($ruta)) {
        foreach (array_diff(scandir($ruta), ['.', '..']) as $f) borrar("$ruta/$f");
        rmdir($ruta);
    } else {
        unlink($ruta);
    }
}
/** Copia una carpeta sin datos/ ni api/config.php. */
function copiar(string $de, string $a): void
{
    mkdir($a, 0700);
    foreach (array_diff(scandir($de), ['.', '..', 'datos', 'config.php']) as $f) is_dir("$de/$f") ? copiar("$de/$f", "$a/$f") : copy("$de/$f", "$a/$f");
}
register_shutdown_function(fn() => is_dir($raiz) && borrar($raiz));

$ini = microtime(true);
$procesos = [];
foreach (['reglas', 'api'] as $grupo) {
    $dir = "$raiz/$grupo";
    mkdir("$dir/api", 0700, true);
    mkdir("$dir/datos", 0700);
    foreach (glob("$app/api/*.php") as $f) if (basename($f) !== 'config.php') copy($f, "$dir/api/" . basename($f));
    file_put_contents("$dir/api/config.php", "<?php\ndefine('PONEDERO_DIR_DATOS', dirname(__DIR__) . '/datos');\n");
    $p = proc_open([PHP_BINARY, __DIR__ . "/$grupo.php", $dir], [1 => ['file', "$dir/salida", 'w'], 2 => ['file', "$dir/salida", 'a']], $tubos);
    $procesos[$grupo] = [$p, "$dir/salida"];
}
$p = proc_open(['node', '--expose-internals', __DIR__ . '/modulos.js', $app], [1 => ['file', "$raiz/modulos", 'w'], 2 => ['file', "$raiz/modulos", 'a']], $tubos);
if ($p) $procesos['modulos'] = [$p, "$raiz/modulos"];
mkdir("$raiz/js", 0700);
file_put_contents("$raiz/js/package.json", '{"type": "module"}');
foreach (['estadistica', 'qr', 'util'] as $f) if (is_file("$app/js/nucleo/$f.js")) copy("$app/js/nucleo/$f.js", "$raiz/js/$f.js");
$c = proc_open(['node', __DIR__ . '/calculos.js', "$raiz/js"], [1 => ['file', "$raiz/calculos", 'w'], 2 => ['file', "$raiz/calculos", 'a']], $tubos);
if ($c) $procesos['calculos'] = [$c, "$raiz/calculos"];

// Las pantallas usan una copia completa de la app (sin sus datos).
$chromium = '';
foreach (['chromium', 'chromium-browser', 'google-chrome'] as $n) $chromium = $chromium ?: trim((string) shell_exec("command -v $n 2>/dev/null"));
$sinPantallas = $rapido ? 'con --rapido' : ($chromium ? '' : 'falta Chromium');
if (!$sinPantallas) {
    $dir = "$raiz/pantallas";
    copiar($app, $dir);
    mkdir("$dir/datos", 0700);
    file_put_contents("$dir/api/config.php", "<?php\ndefine('PONEDERO_DIR_DATOS', dirname(__DIR__) . '/datos');\n");
    $n = proc_open(['node', '--experimental-websocket', '--no-warnings', __DIR__ . '/pantallas.mjs', $dir, $chromium], [1 => ['file', "$raiz/salida-pantallas", 'w'], 2 => ['file', "$raiz/salida-pantallas", 'a']], $tubos);
    if ($n) $procesos['pantallas'] = [$n, "$raiz/salida-pantallas"];
}
$mal = !$p;   // sin Node no se comprueban los módulos: no se da por bueno
$salida = $p ? '' : "FALLA módulos de app/js: hace falta Node\n";
foreach ($procesos as [$p, $fichero]) {
    while (($e = proc_get_status($p))['running']) usleep(20000);
    if ($e['exitcode'] !== 0) $mal = true;
    $salida .= file_get_contents($fichero);
}
echo $salida;

// Trazabilidad: cada Escenario de docs/product/features/ tiene un test con su ID.
$escenarios = [];
foreach (glob(dirname(__DIR__) . '/docs/product/features/*.feature') as $f) {
    preg_match_all('/@(F\d+-S\d+)/', file_get_contents($f), $m);
    array_push($escenarios, ...$m[1]);
}
preg_match_all('/^ok +(F\d+-S\d+)/m', $salida, $m);
$pantallas = [];
if ($sinPantallas) preg_match_all("/t\('(F\d+-S\d+)/", file_get_contents(__DIR__ . '/pantallas.mjs'), $x) && $pantallas = $x[1];
$sin = array_diff($escenarios, $m[1], $pantallas);
if ($sin) echo 'Escenarios sin un test que pase: ' . implode(', ', $sin) . "\n";
$mal = $mal || $sin;
printf("%s · %d de %d Escenarios%s · %.1f s\n", $mal ? 'FALLA' : 'TODO PASA', count(array_intersect($escenarios, $m[1])), count($escenarios),
    $sinPantallas ? " · SIN COMPROBAR las pantallas ($sinPantallas): " . implode(', ', $pantallas) : '', microtime(true) - $ini);
exit($mal ? 1 : 0);
