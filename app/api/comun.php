<?php
// Ponedero — núcleo común: configuración, conexión, esquema, sesión y utilidades JSON.
declare(strict_types=1);

// Carpeta de datos (BD y sesiones). En un hosting, api/config.php la define (p. ej. htdocs/datos, protegida por .htaccess);
// si no existe ese fichero, se usa la de la Raspberry, fuera de la web.
if (is_file(__DIR__ . '/config.php')) {
    require __DIR__ . '/config.php';
}
if (!defined('PONEDERO_DIR_DATOS')) {
    define('PONEDERO_DIR_DATOS', '/var/lib/ponedero');
}
define('PONEDERO_DB', PONEDERO_DIR_DATOS . '/ponedero.db');
define('PONEDERO_SESIONES', PONEDERO_DIR_DATOS . '/sesiones');
require_once __DIR__ . '/copias_lib.php';
const SESION_DURACION    = 30 * 24 * 3600;   // 30 días
const LOGIN_MAX_FALLOS   = 10;               // por IP y ventana (login_bloqueado)
const LOGIN_VENTANA      = 15 * 60;          // 15 minutos

date_default_timezone_set('Europe/Madrid');

const AJUSTES_DEFECTO = [
    'precio_min_cent'   => '300',
    'precio_max_cent'   => '400',
    'precio_paso_cent'  => '50',
    'backup_ultima'     => '',
    'copia_externa_ultima' => '',    // última descarga con token (copia_remota.php), para avisar si se deja de hacer
    'tiempo_estacion_ultima' => '',  // último envío de la estación meteorológica (tiempo_remoto.php)
    'lat'               => '',       // ubicación del gallinero (tiempo y horas de luz en el calendario)
    'lon'               => '',
    // Administración y gallinero
    'enlaces_dias'        => '21',   // vigencia de los enlaces de las hueveras, en días desde que se crean (0 = no caducan)
    'copias_diarias'      => '7',    // copias automáticas que se conservan en datos/copias/
    // Gamificación
    'adivina_cierre'    => '18:00',  // se apuesta por los huevos de un día hasta esta hora de ese día…
    'adivina_apertura'  => '20:30',  // …desde esta hora del día anterior
    'adivina_resultado' => '20:00',  // y los ganadores se anuncian a esta hora
    'adivina_exacto'    => '3',      // puntos por acertar exacto
    'adivina_a_uno'     => '1',      // por fallar por 1
    'adivina_a_dos'     => '0',      // por fallar por 2 (0 = no puntúa)
    'oro_prob'          => '20',     // huevo de oro: 1 de cada N recogidas (0 = sin huevos de oro)
    'bot_activo'        => '1',      // la gallina-bot también apuesta (juego_lib.php, bot_prediccion)
    'bot_nombre'        => 'Gallinator',
    'arcade_velocidad'  => '100',    // velocidad de los juegos de Arcade en % (50-200)
    // Tareas del gallinero (tareas_lib.php): cada cuánto tocan (0 = sin recordatorio)
    'tarea_limpieza_meses' => '2',
    'tarea_agua_dias'      => '2',
    'tarea_comida_dias'    => '5',
    'tarea_stock_meses'    => '1',   // revisión de stock (solo administradores)
];

// Versión del esquema (PRAGMA user_version). crear_esquema() solo se ejecuta si la BD tiene otra: revisarlo en
// cada petición costaba cientos de bloqueos de fichero, carísimos en el disco en red de un hosting compartido
// (502 del proxy). **Súbela en 1 cada vez que cambies crear_esquema(), sus migraciones o las semillas.**
const ESQUEMA_VERSION = 23;

const CATEGORIAS_SEMILLA = ['Pienso', 'Saneamiento', 'Medicamentos', 'Gallinas', 'Otros'];
const CATEGORIA_PIENSO = 'Pienso';                         // sus kg dan el índice de conversión (conversion_pienso)
const CATEGORIA_GALLINAS = 'Gallinas';                    // gastos de compra de gallinas (gallinas.php)
// Al añadir el censo de gallinas a una instalación que ya tiene puestas, se arranca con este número de
// gallinas, 3 días antes de la primera puesta. Después se corrige con altas y bajas.
const GALLINAS_INICIALES = 7;
// Descartes: huevos que se tiran o no se aprovechan. Son salidas (restan stock) al comprador interno con
// descarte = 1, que no sale en las listas de compradores; no cuentan como venta, regalo ni consumo.
const MOTIVOS_DESCARTE = ['pasado' => 'Fuera de fecha preferente', 'roto' => 'Roto', 'sucio' => 'Sucio', 'animales' => 'Para los animales', 'otro' => 'Otro'];
const COMPRADOR_DESCARTE = 'Descartes';
const NOTA_REVISION = 'Revisión de stock';                // nota (u origen) de los movimientos que crea una revisión (revision_lib.php)
const CATEGORIAS_SACOS   = ['Pienso', 'Saneamiento'];   // se reparten según se consumen (sacos_lib.php)
const CATEGORIA_INMOVILIZADO = 'Inmovilizado';          // se amortiza: comederos, gallinero, cierre… (sacos_lib.php)
const VIDA_ANIOS_DEFECTO = 5;                             // vida útil por defecto de la categoría Inmovilizado

// Avatares que puede elegir cada persona (Ajustes).
const AVATARES = ['🐔', '🐣', '🐥', '🦊', '🦉', '🐸', '🐰', '🐱', '🐶', '🐻', '🐼', '🦄', '🐝', '🦋', '🐢', '🐙', '🦁', '🐯', '🐮', '🐷'];

// ---------------------------------------------------------------- BD

function db(): PDO
{
    static $pdo = null;
    if ($pdo !== null) {
        return $pdo;
    }
    $pdo = new PDO('sqlite:' . PONEDERO_DB, null, null, [
        PDO::ATTR_ERRMODE            => PDO::ERRMODE_EXCEPTION,
        PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
        PDO::ATTR_TIMEOUT            => 5,
    ]);
    // Diario clásico (no WAL): evita ficheros -wal/-shm con propietario distinto
    // cuando el backup se ejecuta como root.
    $pdo->exec('PRAGMA foreign_keys = ON');
    $pdo->exec('PRAGMA busy_timeout = 5000');
    if ((int) $pdo->query('PRAGMA user_version')->fetchColumn() !== ESQUEMA_VERSION) {
        crear_esquema($pdo);                                 // BD nueva, restaurada o de una versión anterior
        $pdo->exec('PRAGMA user_version = ' . ESQUEMA_VERSION);
    }
    return $pdo;
}

function crear_esquema(PDO $pdo): void
{
    $nuevoCenso = !$pdo->query("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'gallinas'")->fetchColumn();
    $pdo->exec(<<<SQL
        CREATE TABLE IF NOT EXISTS usuarios (
            id     INTEGER PRIMARY KEY,
            nombre TEXT NOT NULL UNIQUE,
            hash   TEXT NOT NULL
        );
        CREATE TABLE IF NOT EXISTS ajustes (
            clave TEXT PRIMARY KEY,
            valor TEXT NOT NULL
        );
        -- Recogidas: cada persona apunta los huevos que recoge; la puesta del día es la suma.
        -- usuario_id NULL = registros anteriores a los usuarios (no cuentan en el ranking).
        CREATE TABLE IF NOT EXISTS puestas (
            id         INTEGER PRIMARY KEY,
            fecha      TEXT NOT NULL,
            huevos     INTEGER NOT NULL CHECK (huevos > 0),
            usuario_id INTEGER REFERENCES usuarios(id),
            creado     TEXT NOT NULL DEFAULT ''
        );
        CREATE TABLE IF NOT EXISTS categorias (
            id     INTEGER PRIMARY KEY,
            nombre TEXT NOT NULL UNIQUE COLLATE NOCASE
        );
        CREATE TABLE IF NOT EXISTS gastos (
            id           INTEGER PRIMARY KEY,
            fecha        TEXT NOT NULL,
            categoria_id INTEGER NOT NULL REFERENCES categorias(id),
            descripcion  TEXT NOT NULL DEFAULT '',
            importe_cent INTEGER NOT NULL CHECK (importe_cent >= 0)
        );
        CREATE INDEX IF NOT EXISTS idx_gastos_fecha ON gastos(fecha);
        CREATE TABLE IF NOT EXISTS compradores (
            id                 INTEGER PRIMARY KEY,
            nombre             TEXT NOT NULL UNIQUE COLLATE NOCASE,
            precio_docena_cent INTEGER NOT NULL CHECK (precio_docena_cent >= 0)
        );
        CREATE TABLE IF NOT EXISTS ventas (
            id                 INTEGER PRIMARY KEY,
            fecha              TEXT NOT NULL,
            comprador_id       INTEGER NOT NULL REFERENCES compradores(id),
            huevos             INTEGER NOT NULL CHECK (huevos > 0),
            precio_docena_cent INTEGER NOT NULL CHECK (precio_docena_cent >= 0),
            gratis             INTEGER NOT NULL DEFAULT 0 CHECK (gratis IN (0, 1)),
            pagado             INTEGER NOT NULL DEFAULT 1 CHECK (pagado IN (0, 1)),
            total_cent         INTEGER NOT NULL CHECK (total_cent >= 0)
        );
        CREATE INDEX IF NOT EXISTS idx_ventas_fecha ON ventas(fecha);
        -- Huevos que nos dan (no son producción propia). Puede haber varias por día.
        CREATE TABLE IF NOT EXISTS entradas (
            id     INTEGER PRIMARY KEY,
            fecha  TEXT NOT NULL,
            huevos INTEGER NOT NULL CHECK (huevos > 0),
            origen TEXT NOT NULL DEFAULT ''
        );
        CREATE INDEX IF NOT EXISTS idx_entradas_fecha ON entradas(fecha);
        -- Inicios de sesión fallidos (y tokens incorrectos): hora e IP (IPv6, su /64). Ver login_bloqueado().
        CREATE TABLE IF NOT EXISTS login_fallos (
            ts INTEGER NOT NULL,
            ip TEXT NOT NULL DEFAULT ''
        );
        -- Tokens de servicio para descargar la copia sin sesión (copia_remota.php). Solo se guarda el sha256.
        CREATE TABLE IF NOT EXISTS tokens (
            id         INTEGER PRIMARY KEY,
            nombre     TEXT NOT NULL,
            hash       TEXT NOT NULL UNIQUE,
            creado     TEXT NOT NULL,
            ultimo_uso TEXT
        );
        -- Tiempo medido por la estación meteorológica del gallinero (WeeWX), un resumen por día que envía
        -- la Raspberry con tiempo_remoto.php. Temperaturas en °C; lluvia en mm; ITH máximo de las medias horarias;
        -- estres = horas con ITH >= 75, estres_desde / estres_hasta = primera y última de esas horas (0-23).
        CREATE TABLE IF NOT EXISTS tiempo (
            fecha        TEXT PRIMARY KEY,
            max          REAL NOT NULL,
            min          REAL NOT NULL,
            media        REAL,
            lluvia       REAL,
            hr_media     REAL,
            ith          REAL,
            estres       INTEGER NOT NULL DEFAULT 0,
            estres_desde INTEGER,
            estres_hasta INTEGER,
            horas        INTEGER NOT NULL DEFAULT 0,
            horas_sensor INTEGER,
            actualizado  TEXT NOT NULL
        );
        -- «Adivina los huevos de mañana»: una apuesta por persona y día.
        CREATE TABLE IF NOT EXISTS predicciones (
            id         INTEGER PRIMARY KEY,
            usuario_id INTEGER NOT NULL REFERENCES usuarios(id),
            fecha      TEXT NOT NULL,
            huevos     INTEGER NOT NULL CHECK (huevos >= 0),
            creado     TEXT NOT NULL DEFAULT '',
            UNIQUE (usuario_id, fecha)
        );
        -- Huevo de oro: una sola tirada por persona y día (borrar y repetir no da otra oportunidad).
        -- Encargos de huevos: pendientes mientras entregado sea NULL; al entregarlos se apunta la venta.
        CREATE TABLE IF NOT EXISTS pedidos (
            id           INTEGER PRIMARY KEY,
            fecha        TEXT NOT NULL,
            comprador_id INTEGER NOT NULL REFERENCES compradores(id),
            huevos       INTEGER NOT NULL CHECK (huevos > 0),
            nota         TEXT NOT NULL DEFAULT '',
            usuario_id   INTEGER REFERENCES usuarios(id),
            entregado    TEXT,
            venta_id     INTEGER REFERENCES ventas(id) ON DELETE SET NULL
        );
        -- v19: enlace público de los huevos de una venta (huevera_lib.php). lotes: JSON [[día en casa, huevos], …], copia fija.
        CREATE TABLE IF NOT EXISTS enlaces (
            venta_id INTEGER PRIMARY KEY REFERENCES ventas(id) ON DELETE CASCADE,
            codigo   TEXT NOT NULL UNIQUE,
            lotes    TEXT NOT NULL,
            creado   TEXT NOT NULL
        );
        CREATE INDEX IF NOT EXISTS idx_pedidos_pendientes ON pedidos(entregado, fecha);
        CREATE TABLE IF NOT EXISTS oro_tiradas (
            usuario_id INTEGER NOT NULL,
            fecha      TEXT NOT NULL,
            PRIMARY KEY (usuario_id, fecha)
        );
        -- Censo de gallinas: altas (cantidad > 0) y bajas (cantidad < 0). Las gallinas de un día = suma hasta ese día.
        -- gasto_id: el gasto de una compra (categoría Gallinas), que se crea, cambia y borra con el alta.
        CREATE TABLE IF NOT EXISTS gallinas (
            id          INTEGER PRIMARY KEY,
            fecha       TEXT NOT NULL,
            cantidad    INTEGER NOT NULL CHECK (cantidad <> 0),
            motivo      TEXT NOT NULL,
            descripcion TEXT NOT NULL DEFAULT '',
            gasto_id    INTEGER REFERENCES gastos(id) ON DELETE SET NULL,
            usuario_id  INTEGER REFERENCES usuarios(id)
        );
        CREATE INDEX IF NOT EXISTS idx_gallinas_fecha ON gallinas(fecha);
        -- Gallos, uno por fila y aparte del censo: no cuentan en la puesta, sí en el pienso. baja: desde ese día ya no está.
        CREATE TABLE IF NOT EXISTS gallos (
            id          INTEGER PRIMARY KEY,
            nombre      TEXT NOT NULL DEFAULT '',
            llegada     TEXT NOT NULL,
            descripcion TEXT NOT NULL DEFAULT '',
            baja        TEXT,
            motivo_baja TEXT,
            usuario_id  INTEGER REFERENCES usuarios(id)
        );
        -- Apuesta semanal: el total de huevos de la semana que empieza el lunes `lunes`. Una por persona y semana;
        -- usuario_id 0 = la gallina-bot (por eso sin clave ajena), con razon (JSON) de cómo la calculó.
        CREATE TABLE IF NOT EXISTS predicciones_semana (
            id         INTEGER PRIMARY KEY,
            usuario_id INTEGER NOT NULL,
            lunes      TEXT NOT NULL,
            huevos     INTEGER NOT NULL CHECK (huevos >= 0),
            razon      TEXT NOT NULL DEFAULT '',
            creado     TEXT NOT NULL DEFAULT '',
            UNIQUE (usuario_id, lunes)
        );
        -- Apuestas de la gallina-bot (una por día; razon: JSON con cómo la calculó).
        CREATE TABLE IF NOT EXISTS predicciones_bot (
            fecha  TEXT PRIMARY KEY,
            huevos INTEGER NOT NULL CHECK (huevos >= 0),
            razon  TEXT NOT NULL DEFAULT '',
            creado TEXT NOT NULL DEFAULT ''
        );
        -- Diario del gallinero (solo administradores): una línea por anotación.
        CREATE TABLE IF NOT EXISTS diario (
            id         INTEGER PRIMARY KEY,
            fecha      TEXT NOT NULL,
            texto      TEXT NOT NULL,
            usuario_id INTEGER REFERENCES usuarios(id),
            creado     TEXT NOT NULL DEFAULT ''
        );
        CREATE INDEX IF NOT EXISTS idx_diario_fecha ON diario(fecha);
        -- Notas sin fecha (recetas, mezclas…). cambiado: última vez que se guardó; usuario_id: quien la creó.
        CREATE TABLE IF NOT EXISTS notas (
            id         INTEGER PRIMARY KEY,
            titulo     TEXT NOT NULL,
            texto      TEXT NOT NULL,
            usuario_id INTEGER REFERENCES usuarios(id),
            cambiado   TEXT NOT NULL
        );
        -- v16: tareas periódicas hechas (tarea: clave de TAREAS, tareas_lib.php). Una vez por tarea y día.
        CREATE TABLE IF NOT EXISTS tareas_hechas (
            id         INTEGER PRIMARY KEY,
            tarea      TEXT NOT NULL,
            fecha      TEXT NOT NULL,
            nota       TEXT NOT NULL DEFAULT '',
            usuario_id INTEGER REFERENCES usuarios(id),
            creado     TEXT NOT NULL DEFAULT '',
            UNIQUE (tarea, fecha)
        );
        -- v16: revisiones de stock: lo que decía la app y lo contado, por origen (revision_lib.php).
        CREATE TABLE IF NOT EXISTS revisiones (
            id            INTEGER PRIMARY KEY,
            fecha         TEXT NOT NULL,
            propios_app   INTEGER NOT NULL,
            recibidos_app INTEGER NOT NULL,
            propios       INTEGER NOT NULL,
            recibidos     INTEGER NOT NULL,
            usuario_id    INTEGER REFERENCES usuarios(id),
            creado        TEXT NOT NULL DEFAULT ''
        );
    SQL);

    // Migración: compradores.autoconsumo (huevos que comemos nosotros). Al crear la columna se
    // marca el comprador que ya se llamaba «Autoconsumo».
    $cols = array_column($pdo->query('PRAGMA table_info(compradores)')->fetchAll(PDO::FETCH_ASSOC), 'name');
    if (!in_array('autoconsumo', $cols, true)) {
        $pdo->exec('ALTER TABLE compradores ADD COLUMN autoconsumo INTEGER NOT NULL DEFAULT 0 CHECK (autoconsumo IN (0, 1))');
        $pdo->exec("UPDATE compradores SET autoconsumo = 1 WHERE nombre = 'Autoconsumo' COLLATE NOCASE");
    }

    migrar_usuarios_y_recogidas($pdo);
    if (!in_array('ip', columnas($pdo, 'login_fallos'), true)) {          // v11: el límite de login es por IP
        $pdo->exec("ALTER TABLE login_fallos ADD COLUMN ip TEXT NOT NULL DEFAULT ''");
    }
    $pdo->exec('CREATE INDEX IF NOT EXISTS idx_login_fallos_ip ON login_fallos(ip, ts)');
    $pdo->exec("DELETE FROM ajustes WHERE clave = 'hucha_pct'");                // v12: sin hucha (dejaba deducir las ventas)
    if (!in_array('ambito', columnas($pdo, 'tokens'), true)) {            // v14: tokens de copia o de la estación
        $pdo->exec("ALTER TABLE tokens ADD COLUMN ambito TEXT NOT NULL DEFAULT 'copia'");
    }
    // v17: temperatura media del día medida por la estación (null: enviada antes de la v169).
    if (!in_array('media', columnas($pdo, 'tiempo'), true)) $pdo->exec('ALTER TABLE tiempo ADD COLUMN media REAL');
    // v18: lluvia del día en mm medida por la estación (null: no enviada; no es lo mismo que 0).
    if (!in_array('lluvia', columnas($pdo, 'tiempo'), true)) $pdo->exec('ALTER TABLE tiempo ADD COLUMN lluvia REAL');
    // v23: cuántas de las horas son del sensor de dentro del gallinero; el resto, de la estación exterior (null: no se sabe).
    if (!in_array('horas_sensor', columnas($pdo, 'tiempo'), true)) $pdo->exec('ALTER TABLE tiempo ADD COLUMN horas_sensor INTEGER');
    if (!in_array('descarte', columnas($pdo, 'compradores'), true)) {      // descartes (ver MOTIVOS_DESCARTE)
        $pdo->exec('ALTER TABLE compradores ADD COLUMN descarte INTEGER NOT NULL DEFAULT 0 CHECK (descarte IN (0, 1))');
    }
    if (!in_array('nota', columnas($pdo, 'compradores'), true)) {          // v20: notas de la ficha del comprador
        $pdo->exec("ALTER TABLE compradores ADD COLUMN nota TEXT NOT NULL DEFAULT ''");
    }
    if (!in_array('motivo', columnas($pdo, 'ventas'), true)) {             // motivo del descarte ('' en las demás salidas)
        $pdo->exec("ALTER TABLE ventas ADD COLUMN motivo TEXT NOT NULL DEFAULT ''");
    }
    if (!in_array('oro', columnas($pdo, 'puestas'), true)) {
        $pdo->exec('ALTER TABLE puestas ADD COLUMN oro INTEGER NOT NULL DEFAULT 0');
    }
    if (!in_array('nota', columnas($pdo, 'puestas'), true)) {            // observaciones de la recogida
        $pdo->exec("ALTER TABLE puestas ADD COLUMN nota TEXT NOT NULL DEFAULT ''");
    }
    if (!in_array('nota', columnas($pdo, 'ventas'), true)) {             // observaciones de la salida
        $pdo->exec("ALTER TABLE ventas ADD COLUMN nota TEXT NOT NULL DEFAULT ''");
    }
    // Qué huevos se lleva cada salida (stock_lib.php). Las anteriores quedan como «los más antiguos, de
    // cualquier origen» (origen ''), que es como se calculaba el stock hasta ahora.
    if (!in_array('origen', columnas($pdo, 'ventas'), true)) {
        $pdo->exec("ALTER TABLE ventas ADD COLUMN antiguedad TEXT NOT NULL DEFAULT 'antiguos'");
        $pdo->exec("ALTER TABLE ventas ADD COLUMN origen TEXT NOT NULL DEFAULT ''");
        $pdo->exec('ALTER TABLE ventas ADD COLUMN completar INTEGER NOT NULL DEFAULT 0');
    }
    // Salida mixta (origen 'mixto', esquema 13): cuántos de sus huevos son propios; el resto, recibidos. NULL en las demás.
    if (!in_array('propios_fijos', columnas($pdo, 'ventas'), true)) {
        $pdo->exec('ALTER TABLE ventas ADD COLUMN propios_fijos INTEGER');
    }
    // Sacos de pienso: la categoría «Pienso» reparte su coste según se consume (ver sacos_lib.php).
    // Al crear las columnas, los gastos de pienso que ya había se dan por abiertos el día de la compra.
    if (!in_array('sacos', columnas($pdo, 'categorias'), true)) {
        $pdo->exec('ALTER TABLE categorias ADD COLUMN sacos INTEGER NOT NULL DEFAULT 0');
        $pdo->exec("UPDATE categorias SET sacos = 1 WHERE nombre = 'Pienso' COLLATE NOCASE");
    }
    if (!in_array('apertura', columnas($pdo, 'gastos'), true)) {
        $pdo->exec('ALTER TABLE gastos ADD COLUMN apertura TEXT');
        $pdo->exec('UPDATE gastos SET apertura = fecha WHERE categoria_id IN (SELECT id FROM categorias WHERE sacos = 1)');
    }
    // Duración prevista por categoría (antes, un ajuste único para el pienso) y Saneamiento también se reparte:
    // sus gastos que ya había se dan por abiertos el día de la compra.
    if (!in_array('saco_dias', columnas($pdo, 'categorias'), true)) {
        $pdo->exec('ALTER TABLE categorias ADD COLUMN saco_dias INTEGER NOT NULL DEFAULT 30');
        $pdo->exec("UPDATE categorias SET saco_dias = COALESCE((SELECT CAST(valor AS INTEGER) FROM ajustes WHERE clave = 'saco_dias'), 30)");
        $pdo->exec("UPDATE gastos SET apertura = fecha WHERE apertura IS NULL
                    AND categoria_id IN (SELECT id FROM categorias WHERE nombre = 'Saneamiento' COLLATE NOCASE AND sacos = 0)");
        $pdo->exec("UPDATE categorias SET sacos = 1 WHERE nombre = 'Saneamiento' COLLATE NOCASE");
    }
    // Inmovilizado (v9): categorías que se amortizan (vida útil por defecto en años) y, en cada gasto, su vida útil
    // en meses y la fecha de baja si se retiró antes de tiempo. Al crear las columnas se crea la categoría.
    $nuevoInmov = false;
    if (!in_array('amortiza', columnas($pdo, 'categorias'), true)) {
        $pdo->exec('ALTER TABLE categorias ADD COLUMN amortiza INTEGER NOT NULL DEFAULT 0');
        $pdo->exec('ALTER TABLE categorias ADD COLUMN vida_anios REAL NOT NULL DEFAULT ' . VIDA_ANIOS_DEFECTO);
        $nuevoInmov = true;
    }
    // Arcade (v10): una fila por partida de los minijuegos (Juegos → Arcade). puntos: la puntuación;
    // huevos y segundos, para mostrar y para descartar puntuaciones imposibles.
    $pdo->exec('CREATE TABLE IF NOT EXISTS arcade_partidas (
        id         INTEGER PRIMARY KEY,
        usuario_id INTEGER NOT NULL REFERENCES usuarios(id),
        juego      TEXT NOT NULL,
        puntos     INTEGER NOT NULL,
        huevos     INTEGER NOT NULL DEFAULT 0,
        segundos   INTEGER NOT NULL DEFAULT 0,
        creado     TEXT NOT NULL
    )');
    $pdo->exec('CREATE INDEX IF NOT EXISTS idx_arcade_juego ON arcade_partidas(juego, puntos)');
    if (!in_array('vida_meses', columnas($pdo, 'gastos'), true)) {
        $pdo->exec('ALTER TABLE gastos ADD COLUMN vida_meses INTEGER');
        $pdo->exec('ALTER TABLE gastos ADD COLUMN baja TEXT');
    }
    // v15: peso del saco y lugar de compra. Después de crear categorias.sacos, que migrar_kg_lugar() necesita.
    if (!in_array('kg', columnas($pdo, 'gastos'), true)) {
        $pdo->exec('ALTER TABLE gastos ADD COLUMN kg REAL');
        $pdo->exec("ALTER TABLE gastos ADD COLUMN lugar TEXT NOT NULL DEFAULT ''");
        migrar_kg_lugar($pdo);
    }

    $pdo->exec('BEGIN');
    $ins = $pdo->prepare('INSERT OR IGNORE INTO ajustes(clave, valor) VALUES (?, ?)');
    foreach (AJUSTES_DEFECTO as $k => $v) {
        $ins->execute([$k, $v]);
    }
    $pdo->exec('COMMIT');
    if ((int) $pdo->query('SELECT COUNT(*) FROM categorias')->fetchColumn() === 0) {
        $ins = $pdo->prepare('INSERT INTO categorias(nombre, sacos) VALUES (?, ?)');
        foreach (CATEGORIAS_SEMILLA as $c) {
            $ins->execute([$c, in_array($c, CATEGORIAS_SACOS, true) ? 1 : 0]);
        }
    }
    if ($nuevoInmov) {
        $pdo->prepare('INSERT OR IGNORE INTO categorias(nombre) VALUES (?)')->execute([CATEGORIA_INMOVILIZADO]);
        $pdo->prepare('UPDATE categorias SET amortiza = 1, sacos = 0 WHERE nombre = ? COLLATE NOCASE')->execute([CATEGORIA_INMOVILIZADO]);
    }
    // Censo de gallinas recién creado: categoría para sus compras y, si ya hay puestas, el censo inicial.
    if ($nuevoCenso) {
        $pdo->prepare('INSERT OR IGNORE INTO categorias(nombre) VALUES (?)')->execute([CATEGORIA_GALLINAS]);
        $primera = $pdo->query('SELECT MIN(fecha) FROM puestas')->fetchColumn();
        if ($primera) {
            $pdo->prepare("INSERT INTO gallinas(fecha, cantidad, motivo) VALUES (?, ?, 'inicial')")
                ->execute([date('Y-m-d', strtotime($primera . ' -3 days')), GALLINAS_INICIALES]);
        }
    }
}

/**
 * Clave del límite de intentos: la IP que conecta (REMOTE_ADDR; las cabeceras X-Forwarded-For no, porque las
 * puede inventar el cliente). En IPv6, su prefijo /64: una conexión suele tener uno entero y podría ir cambiando
 * de dirección para esquivar el límite.
 */
function ip_cliente(): string
{
    $ip = (string) ($_SERVER['REMOTE_ADDR'] ?? '');
    $bin = @inet_pton($ip);
    if ($bin === false) return $ip;
    if (strlen($bin) === 16 && substr($bin, 0, 12) !== str_repeat("\0", 10) . "\xff\xff") {   // IPv6 (no IPv4 mapeada)
        return inet_ntop(substr($bin, 0, 8) . str_repeat("\0", 8)) . '/64';
    }
    return strlen($bin) === 16 ? inet_ntop(substr($bin, 12)) : $ip;
}

/** ¿Esta IP ha fallado LOGIN_MAX_FALLOS veces en LOGIN_VENTANA? Borra de paso los fallos caducados. */
function login_bloqueado(PDO $pdo, int $ahora): bool
{
    $pdo->prepare('DELETE FROM login_fallos WHERE ts < ?')->execute([$ahora - LOGIN_VENTANA]);
    $st = $pdo->prepare('SELECT COUNT(*) FROM login_fallos WHERE ip = ?');
    $st->execute([ip_cliente()]);
    return (int) $st->fetchColumn() >= LOGIN_MAX_FALLOS;
}

/** Apunta un intento fallido (contraseña o token) de esta IP. */
function login_fallo(PDO $pdo, int $ahora): void
{
    $pdo->prepare('INSERT INTO login_fallos(ts, ip) VALUES (?, ?)')->execute([$ahora, ip_cliente()]);
}

/**
 * Migración v15: el peso y el lugar de compra se escribían en la descripción, p. ej. «Pienso (25kg) + Maiz (10kg)
 * [El Sabio]». Pasa a gastos.kg la suma de los «N kg» (solo en categorías que se reparten en sacos) y a gastos.lugar
 * lo que va entre corchetes al final, que se quita de la descripción.
 */
function migrar_kg_lugar(PDO $pdo): void
{
    $up = $pdo->prepare('UPDATE gastos SET kg = ?, lugar = ?, descripcion = ? WHERE id = ?');
    $filas = $pdo->query('SELECT g.id, g.descripcion, c.sacos FROM gastos g JOIN categorias c ON c.id = g.categoria_id')->fetchAll();
    foreach ($filas as $g) {
        $desc = (string) $g['descripcion'];
        $kg = null;
        if ((int) $g['sacos'] && preg_match_all('/(\d+(?:[.,]\d+)?)\s*kg\b/iu', $desc, $m)) {
            $kg = array_sum(array_map(static fn($x) => (float) str_replace(',', '.', $x), $m[1]));
        }
        $lugar = '';
        if (preg_match('/\s*\[([^\[\]]{1,80})\]\s*$/u', $desc, $m)) {
            $lugar = trim($m[1]);
            $desc = trim(substr($desc, 0, -strlen($m[0])));
        }
        if ($kg !== null || $lugar !== '') $up->execute([$kg ?: null, $lugar, $desc, $g['id']]);
    }
}

/** Token de servicio recibido en «X-Ponedero-Token» o «Authorization: Bearer». */
function token_recibido(): string
{
    $t = $_SERVER['HTTP_X_PONEDERO_TOKEN'] ?? '';
    if ($t === '') {
        $a = $_SERVER['HTTP_AUTHORIZATION'] ?? $_SERVER['REDIRECT_HTTP_AUTHORIZATION'] ?? '';
        if (preg_match('/^Bearer\s+(\S+)$/i', $a, $m)) $t = $m[1];
    }
    return is_string($t) ? trim($t) : '';
}

/**
 * Comprueba el token de servicio de una petición sin sesión y devuelve su id. Solo valen los del ámbito pedido
 * ('copia' o 'tiempo'). Un token incorrecto cuenta como un login fallido de esa IP (mismo límite de 429).
 */
function requerir_token(string $ambito): int
{
    $pdo = db();
    $ahora = time();
    if (login_bloqueado($pdo, $ahora)) {
        sleep(1);
        error_json('Demasiados intentos. Espera unos minutos.', 429);
    }
    $token = token_recibido();
    if ($token !== '' && strlen($token) <= 200) {
        $hash = hash('sha256', $token);
        $st = $pdo->prepare('SELECT id, hash FROM tokens WHERE ambito = ?');
        $st->execute([$ambito]);
        foreach ($st->fetchAll() as $t) {
            if (hash_equals($t['hash'], $hash)) {
                $pdo->prepare('UPDATE tokens SET ultimo_uso = ? WHERE id = ?')->execute([date('Y-m-d H:i:s'), $t['id']]);
                return (int) $t['id'];
            }
        }
    }
    login_fallo($pdo, $ahora);
    sleep(1);
    error_json('No autorizado', 401);
}

/** Horas con datos que necesita un día pasado para usar la estación (igual que HORAS_MIN en enviar-tiempo-weewx.py). */
const TIEMPO_HORAS_MIN = 18;

/** Días de la estación entre dos fechas, sin los pasados que quedaron a medias (los completa Open-Meteo): [fecha => [max, min, media, lluvia, hr_media, ith, estres, estres_desde, estres_hasta, horas, horas_sensor]]. */
function tiempo_estacion(string $desde, string $hasta): array
{
    $st = db()->prepare('SELECT fecha, max, min, media, lluvia, hr_media, ith, estres, estres_desde, estres_hasta, horas, horas_sensor FROM tiempo
                         WHERE fecha BETWEEN ? AND ? AND (horas >= ? OR fecha >= ?) ORDER BY fecha');
    $st->execute([$desde, $hasta, TIEMPO_HORAS_MIN, date('Y-m-d')]);
    $out = [];
    foreach ($st->fetchAll() as $f) $out[$f['fecha']] = $f;
    return $out;
}

function columnas(PDO $pdo, string $tabla): array
{
    return array_column($pdo->query("PRAGMA table_info($tabla)")->fetchAll(PDO::FETCH_ASSOC), 'name');
}

/**
 * Migración (2026-12-04): varios usuarios, autor de cada registro y puestas como recogidas.
 * Idempotente: solo actúa si faltan las columnas.
 */
function migrar_usuarios_y_recogidas(PDO $pdo): void
{
    if (!in_array('emoji', columnas($pdo, 'usuarios'), true)) {
        $pdo->exec("ALTER TABLE usuarios ADD COLUMN emoji TEXT NOT NULL DEFAULT ''");
    }
    // Rol de administrador (ventas, gastos, informes, configuración y roles). Al crear la columna,
    // el primer usuario queda como administrador para que nunca falte uno.
    if (!in_array('admin', columnas($pdo, 'usuarios'), true)) {
        $pdo->exec('ALTER TABLE usuarios ADD COLUMN admin INTEGER NOT NULL DEFAULT 0 CHECK (admin IN (0, 1))');
        $pdo->exec('UPDATE usuarios SET admin = 1 WHERE id = (SELECT MIN(id) FROM usuarios)');
    }
    // Usuarios desactivados: no salen en el login ni pueden entrar, pero conservan sus datos.
    // Al crear la columna se borran también los ajustes de la antigua copia a Google Drive (ya no se usan).
    if (!in_array('activo', columnas($pdo, 'usuarios'), true)) {
        $pdo->exec('ALTER TABLE usuarios ADD COLUMN activo INTEGER NOT NULL DEFAULT 1 CHECK (activo IN (0, 1))');
        $pdo->exec("DELETE FROM ajustes WHERE clave IN ('backup_frecuencia', 'backup_carpeta', 'por_pagina')");
    }
    // Preferencia de cada persona: elementos de cada lista antes de «Ver más».
    if (!in_array('por_pagina', columnas($pdo, 'usuarios'), true)) {
        $pdo->exec('ALTER TABLE usuarios ADD COLUMN por_pagina INTEGER NOT NULL DEFAULT 30');
    }
    foreach (['ventas', 'entradas', 'gastos'] as $t) {
        if (!in_array('usuario_id', columnas($pdo, $t), true)) {
            $pdo->exec("ALTER TABLE $t ADD COLUMN usuario_id INTEGER REFERENCES usuarios(id)");
        }
    }
    if (!in_array('usuario_id', columnas($pdo, 'puestas'), true)) {
        // Antes: una fila por día (fecha UNIQUE). Se reconstruye la tabla conservando los datos.
        $pdo->exec('BEGIN IMMEDIATE');
        try {
            if (!in_array('usuario_id', columnas($pdo, 'puestas'), true)) {
                $pdo->exec(<<<SQL
                    CREATE TABLE puestas_nueva (
                        id         INTEGER PRIMARY KEY,
                        fecha      TEXT NOT NULL,
                        huevos     INTEGER NOT NULL CHECK (huevos > 0),
                        usuario_id INTEGER REFERENCES usuarios(id),
                        creado     TEXT NOT NULL DEFAULT ''
                    );
                    INSERT INTO puestas_nueva(fecha, huevos, usuario_id, creado)
                        SELECT fecha, huevos, NULL, '' FROM puestas WHERE huevos > 0 ORDER BY fecha;
                    DROP TABLE puestas;
                    ALTER TABLE puestas_nueva RENAME TO puestas;
                SQL);
            }
            $pdo->exec('COMMIT');
        } catch (Throwable $e) {
            $pdo->exec('ROLLBACK');
            throw $e;
        }
    }
    $pdo->exec('CREATE INDEX IF NOT EXISTS idx_puestas_fecha ON puestas(fecha);
                CREATE INDEX IF NOT EXISTS idx_puestas_usuario ON puestas(usuario_id, fecha);');
}

function ajustes(): array
{
    $out = [];
    foreach (db()->query('SELECT clave, valor FROM ajustes') as $r) {
        $out[$r['clave']] = $r['valor'];
    }
    return $out + AJUSTES_DEFECTO;
}

/** Ubicación del gallinero para el tiempo del calendario: ['lat' => float, 'lon' => float] o null. */
function ubicacion(): ?array
{
    $a = ajustes();
    return ($a['lat'] !== '' && $a['lon'] !== '') ? ['lat' => (float) $a['lat'], 'lon' => (float) $a['lon']] : null;
}

function poner_ajuste(string $clave, string $valor): void
{
    db()->prepare('INSERT INTO ajustes(clave, valor) VALUES (?, ?)
                   ON CONFLICT(clave) DO UPDATE SET valor = excluded.valor')
        ->execute([$clave, $valor]);
}

// ---------------------------------------------------------------- Cálculo

function total_venta(int $huevos, int $precio_docena_cent, bool $gratis): int
{
    return $gratis ? 0 : (int) round($huevos * $precio_docena_cent / 12);
}

// ---------------------------------------------------------------- HTTP / JSON

function responder(mixed $datos, int $codigo = 200): never
{
    http_response_code($codigo);
    header('Content-Type: application/json; charset=utf-8');
    header('Cache-Control: no-store');
    echo json_encode($datos, JSON_UNESCAPED_UNICODE);
    exit;
}

function error_json(string $mensaje, int $codigo = 400): never
{
    responder(['error' => $mensaje], $codigo);
}

function cuerpo_json(): array
{
    $raw = file_get_contents('php://input');
    if ($raw === '' || $raw === false) {
        return [];
    }
    $d = json_decode($raw, true);
    if (!is_array($d)) {
        error_json('JSON no válido');
    }
    return $d;
}

function metodo(): string
{
    return $_SERVER['REQUEST_METHOD'] ?? 'GET';
}

function metodo_no_permitido(): never
{
    error_json('Método no permitido', 405);
}

// ---------------------------------------------------------------- Validación

function validar_fecha(mixed $v, string $campo = 'fecha'): string
{
    if (!is_string($v) || !preg_match('/^(\d{4})-(\d{2})-(\d{2})$/', $v, $m)
        || !checkdate((int) $m[2], (int) $m[3], (int) $m[1])) {
        error_json("Campo '$campo': fecha no válida (AAAA-MM-DD)");
    }
    return $v;
}

function fecha_opcional(string $param): ?string
{
    $v = $_GET[$param] ?? '';
    return $v === '' ? null : validar_fecha($v, $param);
}

function validar_entero(mixed $v, string $campo, int $min = 0, int $max = PHP_INT_MAX): int
{
    if (is_string($v) && preg_match('/^-?\d+$/', $v)) {
        $v = (int) $v;
    }
    if (!is_int($v) || $v < $min || $v > $max) {
        error_json("Campo '$campo': debe ser un entero entre $min y $max");
    }
    return $v;
}

function validar_bool(mixed $v): int
{
    return ($v === true || $v === 1 || $v === '1') ? 1 : 0;
}

/** Nombre de usuario válido y que no tiene nadie más ($id: a quien se le cambia; 0 en un alta). Es también el de entrar. */
function leer_nombre_usuario(mixed $v, int $id = 0): string
{
    $n = validar_texto($v, 'nombre', 40);
    $st = db()->prepare('SELECT 1 FROM usuarios WHERE nombre = ? COLLATE NOCASE AND id <> ?');
    $st->execute([$n, $id]);
    if ($st->fetchColumn()) error_json('Ya hay un usuario con ese nombre', 409);
    return $n;
}

function validar_texto(mixed $v, string $campo, int $max = 200, bool $obligatorio = true): string
{
    if ($v === null) {
        $v = '';
    }
    if (!is_string($v)) {
        error_json("Campo '$campo': texto no válido");
    }
    $v = trim($v);
    if ($obligatorio && $v === '') {
        error_json("Campo '$campo': obligatorio");
    }
    if (strlen($v) > $max) {
        error_json("Campo '$campo': demasiado largo");
    }
    return $v;
}

function id_param(): int
{
    return validar_entero($_GET['id'] ?? null, 'id', 1);
}

// ---------------------------------------------------------------- Sesión

function es_https(): bool
{
    return (!empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off')
        || (($_SERVER['HTTP_X_FORWARDED_PROTO'] ?? '') === 'https' && in_array($_SERVER['REMOTE_ADDR'] ?? '', ['127.0.0.1', '::1'], true));
}

function iniciar_sesion(): void
{
    if (session_status() === PHP_SESSION_ACTIVE) {
        return;
    }
    ini_set('session.use_strict_mode', '1');
    ini_set('session.use_only_cookies', '1');
    ini_set('session.gc_maxlifetime', (string) SESION_DURACION);
    ini_set('session.gc_probability', '1');
    ini_set('session.gc_divisor', '100');
    if (!is_dir(PONEDERO_SESIONES)) {
        mkdir(PONEDERO_SESIONES, 0700, true);
    }
    session_save_path(PONEDERO_SESIONES);
    session_name('PONEDERO');
    session_set_cookie_params([
        'lifetime' => SESION_DURACION,
        'path'     => rtrim(dirname($_SERVER['SCRIPT_NAME'] ?? '/api/x.php', 2), '/') . '/',   // carpeta de la app (/ponedero/ o /)
        'secure'   => es_https(),
        'httponly' => true,
        'samesite' => 'Strict',
    ]);
    session_start();
}

function usuario_actual(): ?array
{
    iniciar_sesion();
    if (empty($_SESSION['uid'])) {
        return null;
    }
    if (time() - ($_SESSION['inicio'] ?? 0) > SESION_DURACION) {
        $_SESSION = [];
        session_destroy();
        return null;
    }
    // Nombre y avatar, siempre de la BD (pueden cambiar con la sesión abierta).
    $st = db()->prepare('SELECT id, nombre, emoji, admin, activo, por_pagina FROM usuarios WHERE id = ?');
    $st->execute([(int) $_SESSION['uid']]);
    $u = $st->fetch();
    if (!$u || (!$u['activo'] && empty($_SESSION['real_uid']))) {      // borrado o desactivado
        $_SESSION = [];
        session_destroy();
        return null;
    }
    // «Entrar como»: un administrador actúa como otro usuario; real_uid guarda quién es en realidad.
    $real = null;
    if (!empty($_SESSION['real_uid'])) {
        $st->execute([(int) $_SESSION['real_uid']]);
        $r = $st->fetch();
        if ($r && $r['admin'] && $r['activo']) {
            $real = ['id' => (int) $r['id'], 'nombre' => $r['nombre'], 'emoji' => $r['emoji']];
        } else {                                   // ya no existe o ya no es administrador: se cierra la sesión
            $_SESSION = [];
            session_destroy();
            return null;
        }
    }
    // «Modo usuario»: un administrador se ve a sí mismo sin rol de administrador.
    if ($real === null && !empty($_SESSION['modo_usuario']) && $u['admin']) {
        $real = ['id' => (int) $u['id'], 'nombre' => $u['nombre'], 'emoji' => $u['emoji']];
        $u['admin'] = 0;
    }
    return ['id' => (int) $u['id'], 'nombre' => $u['nombre'], 'emoji' => $u['emoji'], 'admin' => (bool) $u['admin'],
            'real' => $real, 'por_pagina' => (int) $u['por_pagina']];
}

/** Respuesta común de auth.php con el estado de la sesión. */
function datos_sesion(?array $u): array
{
    return ['autenticado' => $u !== null, 'usuario' => $u['nombre'] ?? null, 'emoji' => $u['emoji'] ?? null,
            'id' => $u['id'] ?? null, 'admin' => $u['admin'] ?? false, 'real' => $u['real'] ?? null, 'avatares' => AVATARES,
            'por_pagina' => $u['por_pagina'] ?? null];
}

/** Exige sesión. Para métodos que modifican, exige además la cabecera anti-CSRF. */
function requerir_sesion(): array
{
    $u = usuario_actual();
    if ($u === null) {
        error_json('No autenticado', 401);
    }
    comprobar_csrf();
    // Liberar el bloqueo del fichero de sesión: las peticiones de datos no lo modifican.
    session_write_close();
    copia_diaria();                        // la primera petición del día guarda la copia en datos/copias/
    return $u;
}

/** Exige sesión de administrador (ventas, gastos, informes económicos, configuración y roles). */
function requerir_admin(): array
{
    $u = requerir_sesion();
    if (!$u['admin']) {
        error_json('Solo para administradores', 403);
    }
    return $u;
}

function comprobar_csrf(): void
{
    if (metodo() !== 'GET' && ($_SERVER['HTTP_X_PONEDERO'] ?? '') !== '1') {
        error_json('Petición rechazada', 403);
    }
}

// ---------------------------------------------------------------- Errores

/** Una regla de negocio no se cumple. La lanzan los *_lib.php, sin saber de HTTP; el código es el de la respuesta. */
class ErrorRegla extends DomainException
{
    public function __construct(string $mensaje, int $codigo = 400)
    {
        parent::__construct($mensaje, $codigo);
    }
}

set_exception_handler(function (Throwable $e): void {
    if ($e instanceof ErrorRegla && PHP_SAPI !== 'cli') error_json($e->getMessage(), $e->getCode());
    error_log('[ponedero] ' . $e::class . ': ' . $e->getMessage() . ' @ ' . $e->getFile() . ':' . $e->getLine());
    if (PHP_SAPI === 'cli') {
        fwrite(STDERR, 'Error: ' . $e->getMessage() . PHP_EOL);
        exit(1);
    }
    if ($e instanceof PDOException && str_contains($e->getMessage(), 'UNIQUE')) {
        error_json('Ya existe un registro con ese nombre o fecha', 409);
    }
    if ($e instanceof PDOException && str_contains($e->getMessage(), 'FOREIGN KEY')) {
        error_json('El registro está en uso o hace referencia a algo inexistente', 409);
    }
    error_json('Error interno', 500);
});

// Acceso directo a este fichero: nada que ver.
if (PHP_SAPI !== 'cli' && realpath($_SERVER['SCRIPT_FILENAME'] ?? '') === __FILE__) {
    error_json('No encontrado', 404);
}
