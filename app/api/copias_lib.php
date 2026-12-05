<?php
// Copias de la base de datos en el propio servidor (datos/copias/, protegida por datos/.htaccess).
//   - diaria-AAAA-MM-DD.db: la primera petición con sesión de cada día guarda una copia (InfinityFree no tiene cron).
//     Se conservan las últimas, tantas como diga el ajuste copias_diarias (7 por defecto).
//   - antes-restaurar-AAAA-MM-DD-HHMMSS.db: lo que había justo antes de cada restauración, para poder deshacerla.
//     Se conservan las COPIAS_ANTES últimas.
// Restaurar sustituye datos/ponedero.db por una copia comprobada (cabecera SQLite, integridad y tablas de la app).
declare(strict_types=1);

const COPIAS_ANTES   = 3;
const COPIA_MAX_BYTES = 50 * 1024 * 1024;
const COPIA_NOMBRE_RE = '/^(diaria-\d{4}-\d{2}-\d{2}|antes-restaurar-\d{4}-\d{2}-\d{2}-\d{6})\.db$/';

function copias_dir(): string
{
    $d = PONEDERO_DIR_DATOS . '/copias';
    if (!is_dir($d)) mkdir($d, 0700, true);
    return $d;
}

/** Copia coherente de la BD actual en $destino (que no debe existir). */
function volcar_bd(string $destino): void
{
    try {
        db()->exec('VACUUM INTO ' . db()->quote($destino));          // SQLite ≥ 3.27
    } catch (PDOException) {
        if (!copy(PONEDERO_DB, $destino)) throw new RuntimeException('No se pudo copiar la base de datos');
    }
}

/** Borra las copias más antiguas de un tipo, dejando las $deja más recientes (los nombres ordenan por fecha). */
function podar_copias(string $prefijo, int $deja): void
{
    $fs = glob(copias_dir() . '/' . $prefijo . '-*.db') ?: [];
    sort($fs);
    foreach (array_slice($fs, 0, max(0, count($fs) - $deja)) as $f) @unlink($f);
}

/** Copia del día, si todavía no existe. Nunca hace fallar la petición. */
function copia_diaria(): void
{
    $dir = PONEDERO_DIR_DATOS . '/copias';
    $f = $dir . '/diaria-' . date('Y-m-d') . '.db';
    if (is_file($f) || !is_file(PONEDERO_DB)) return;
    $lock = null;
    try {
        copias_dir();
        $lock = fopen($dir . '/.bloqueo', 'c');
        if (!$lock || !flock($lock, LOCK_EX | LOCK_NB)) return;     // otra petición la está haciendo
        if (is_file($f)) return;
        $tmp = $f . '.tmp';
        if (is_file($tmp)) unlink($tmp);
        volcar_bd($tmp);
        rename($tmp, $f);
        podar_copias('diaria', max(1, (int) ajustes()['copias_diarias']));
    } catch (Throwable $e) {
        error_log('[ponedero] copia diaria: ' . $e->getMessage());
    } finally {
        if ($lock) { flock($lock, LOCK_UN); fclose($lock); }
    }
}

/** Copias guardadas en el servidor, de la más reciente a la más antigua. */
function copias_lista(): array
{
    $out = [];
    foreach (glob(copias_dir() . '/*.db') ?: [] as $f) {
        $n = basename($f);
        if (!preg_match(COPIA_NOMBRE_RE, $n)) continue;
        $out[] = ['nombre' => $n, 'tipo' => str_starts_with($n, 'diaria-') ? 'diaria' : 'antes',
                  'fecha' => date('Y-m-d H:i:s', filemtime($f)), 'bytes' => filesize($f)];
    }
    usort($out, fn($a, $b) => strcmp($b['fecha'], $a['fecha']) ?: strcmp($b['nombre'], $a['nombre']));
    return $out;
}

/** Ruta de una copia del servidor a partir de su nombre (solo nombres válidos). */
function copia_ruta(string $nombre): string
{
    if (!preg_match(COPIA_NOMBRE_RE, $nombre)) error_json('Nombre de copia no válido');
    $f = copias_dir() . '/' . $nombre;
    if (!is_file($f)) error_json('Esa copia ya no existe', 404);
    return $f;
}

/**
 * Comprueba que $fichero es una BD de la app. Devuelve un resumen ({usuarios, recogidas, ventas, ultima}) o
 * responde con error. Deja el fichero en modo de diario clásico (no WAL).
 */
function comprobar_copia(string $fichero): array
{
    $cab = (string) @file_get_contents($fichero, false, null, 0, 16);
    if ($cab !== "SQLite format 3\0") error_json('El fichero no es una base de datos de la app (.db)');
    try {
        $p = new PDO('sqlite:' . $fichero, null, null, [PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION]);
        if ($p->query('PRAGMA integrity_check')->fetchColumn() !== 'ok') error_json('La copia está dañada');
        $tablas = $p->query("SELECT name FROM sqlite_master WHERE type = 'table'")->fetchAll(PDO::FETCH_COLUMN);
        foreach (['usuarios', 'ajustes', 'puestas', 'ventas', 'compradores', 'gastos'] as $t) {
            if (!in_array($t, $tablas, true)) error_json("La copia no es de esta app (falta la tabla «{$t}»)");
        }
        $usuarios = (int) $p->query('SELECT COUNT(*) FROM usuarios')->fetchColumn();
        if ($usuarios === 0) error_json('La copia no tiene usuarios: no podrías entrar');
        $resumen = [
            'usuarios' => $usuarios,
            'recogidas' => (int) $p->query('SELECT COUNT(*) FROM puestas')->fetchColumn(),
            'ventas' => (int) $p->query('SELECT COUNT(*) FROM ventas')->fetchColumn(),
            'ultima' => $p->query('SELECT MAX(fecha) FROM puestas')->fetchColumn() ?: null,
        ];
        $p->exec('PRAGMA journal_mode = DELETE');
        $p = null;
        return $resumen;
    } catch (PDOException $e) {
        error_log('[ponedero] comprobar copia: ' . $e->getMessage());
        error_json('No se pudo leer la copia: no parece una base de datos válida');
    }
}

/**
 * Sustituye la BD por $fichero (que debe estar en la carpeta de datos y se consume). Antes guarda lo que había
 * como antes-restaurar-…; devuelve el resumen de la copia restaurada y el nombre de esa copia de seguridad.
 */
function restaurar_bd(string $fichero): array
{
    $resumen = comprobar_copia($fichero);
    $antes = 'antes-restaurar-' . date('Y-m-d-His') . '.db';
    volcar_bd(copias_dir() . '/' . $antes);
    podar_copias('antes-restaurar', COPIAS_ANTES);
    if (!rename($fichero, PONEDERO_DB)) throw new RuntimeException('No se pudo sustituir la base de datos');
    return $resumen + ['copia_anterior' => $antes];
}

// Acceso directo a este fichero: nada que ver.
if (PHP_SAPI !== 'cli' && realpath($_SERVER['SCRIPT_FILENAME'] ?? '') === __FILE__) {
    http_response_code(404);
    exit;
}
