<?php
// Lo común de los tests: aserciones, fechas y datos de prueba. $argv[1]: carpeta temporal que prepara ejecutar.php.
declare(strict_types=1);

$DIR = realpath($argv[1] ?? '') ?: '';
if (!str_contains($DIR, '/ponedero-tests-') || !is_file("$DIR/api/config.php")) exit("Usa: php tests/ejecutar.php\n");
date_default_timezone_set('Europe/Madrid');
error_reporting(E_ALL);
set_error_handler(fn(int $n, string $m, string $f, int $l) => error_reporting() & $n ? throw new ErrorException($m, 0, $n, $f, $l) : true);

define('HOY', date('Y-m-d'));
$TESTS = [];

final class Fallo extends Exception {}

/** Día relativo a hoy: D(-9) es hace nueve días. */
function D(int $n): string
{
    return (new DateTimeImmutable(HOY))->modify("$n days")->format('Y-m-d');
}

function test(string $nombre, callable $f): void
{
    global $TESTS;
    $TESTS[$nombre] = $f;
}

function igual(mixed $esperado, mixed $real, string $que = ''): void
{
    if ($esperado === $real) return;
    $v = fn($x) => json_encode($x, JSON_UNESCAPED_UNICODE | JSON_PRESERVE_ZERO_FRACTION);
    throw new Fallo(($que ? "$que: " : '') . 'esperado ' . $v($esperado) . ', sale ' . $v($real));
}

function cerca(float $esperado, float $real, float $margen, string $que = ''): void
{
    if (abs($esperado - $real) > $margen) throw new Fallo(($que ? "$que: " : '') . "esperado $esperado ± $margen, sale $real");
}

/** Inserta una fila y devuelve su id. */
function alta(PDO $p, string $tabla, array $fila): int
{
    $p->prepare("INSERT INTO $tabla(" . implode(', ', array_keys($fila)) . ') VALUES (' . implode(', ', array_fill(0, count($fila), '?')) . ')')
        ->execute(array_values($fila));
    return (int) $p->lastInsertId();
}

function categoria(PDO $p, string $nombre): int
{
    $st = $p->prepare('SELECT id FROM categorias WHERE nombre = ?');
    $st->execute([$nombre]);
    return (int) $st->fetchColumn() ?: throw new Fallo("Falta la categoría $nombre");
}

function puestas(PDO $p, string $fecha, int $huevos, ?int $usuario = null): void
{
    alta($p, 'puestas', ['fecha' => $fecha, 'huevos' => $huevos, 'usuario_id' => $usuario]);
}

function gasto(PDO $p, string $fecha, string $categoria, int $cent, array $mas = []): int
{
    return alta($p, 'gastos', ['fecha' => $fecha, 'categoria_id' => categoria($p, $categoria), 'importe_cent' => $cent] + $mas);
}

/** Comedero que cuesta 1,00 € por cada día de su único año de vida útil (366 € si ese año tiene 29 de febrero). */
function comedero(PDO $p, string $fecha): int
{
    $f = new DateTimeImmutable($fecha);
    $cent = 100 * $f->diff($f->modify('+12 months'))->days;
    gasto($p, $fecha, 'Inmovilizado', $cent, ['vida_meses' => 12]);
    return $cent;
}

function ejecutar(string $grupo, callable $antes, callable $despues): never
{
    global $TESTS;
    $mal = 0;
    foreach ($TESTS as $nombre => $f) {
        try {
            $antes();
            $f();
            echo "ok    $nombre\n";
        } catch (Throwable $e) {
            $mal++;
            echo "FALLA $nombre\n      " . $e->getMessage() . ($e instanceof Fallo ? '' : ' (' . $e::class . ' en ' . basename($e->getFile()) . ':' . $e->getLine() . ')') . "\n";
        } finally {
            $despues();
        }
    }
    if (date('Y-m-d') !== HOY) { echo "AVISO: ha cambiado el día durante los tests; repítelos.\n"; $mal++; }
    printf("%s: %d tests, %d fallos\n\n", $grupo, count($TESTS), $mal);
    exit($mal ? 1 : 0);
}
