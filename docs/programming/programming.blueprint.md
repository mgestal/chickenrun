# Chicken Run — Blueprint técnico

> Este blueprint describe la tecnología y los componentes principales de Chicken Run.

## Tecnología

| Capa | Tecnología | Versión | Motivo |
|---|---|---|---|
| Servidor | PHP sin frameworks ni dependencias | 8.1 o superior | Funciona en hosting compartido y gratuito, sin Composer ni terminal |
| Datos | SQLite (PDO, `pdo_sqlite`), un fichero | 3.24 o superior | Sin servidor de base de datos; la copia de seguridad es un fichero |
| Interfaz | HTML, CSS y JavaScript sin compilar | ES2022 | Se edita y se recarga; no hay paso de build |
| Gráficas y juegos | SVG y canvas propios | — | Sin librerías externas |
| App | PWA: manifest y service worker | — | Se instala en Android e iOS |
| Tiempo | Open-Meteo, desde el navegador | API v1 | Gratis y sin clave |

## Arquitectura

```
Navegador (app/index.html + js/app.js)  ──JSON──▶  app/api/*.php  ──PDO──▶  datos/ponedero.db
        │                                                 │
        └── Open-Meteo (tiempo)                           └── datos/copias/ (copias diarias)
```

Las reglas de negocio están abajo, en [Reglas de negocio](#reglas-de-negocio). Los términos, en el [glosario](../product/glossary.md).

### Interfaz (`app/js/app.js`)
- Responsabilidad: todas las vistas, diálogos y gráficas. Router por hash (`VISTAS`). Acciones por delegación en `[data-accion]`.
- Interfaz: llama a la API con `api(ruta, {method, body})`, que envía la cabecera CSRF `X-Ponedero: 1`.

### Minijuegos (`app/js/arcade.js`, `app/js/arcade-granja.js`)
- Responsabilidad: once juegos de canvas. Se cargan solo al jugar. Tirachinas usa Matter.js (`js/matter.min.js`, licencia MIT en `js/matter.LICENSE.txt`), que solo se carga para ese juego.
- Interfaz: `Arcade.<juego>(canvas, {record, velocidad})` devuelve `{fin, parar()}`. `fin` da `{puntos, huevos, segundos}` o `null`.

### API (`app/api/*.php`)
- Responsabilidad: un fichero por recurso. Valida, comprueba permisos y responde JSON.
- Interfaz: `requerir_sesion()`, `requerir_admin()`, `responder()` y `error_json()`. 409 en conflictos de datos. Los `*_lib.php` solo definen funciones.

### Esquema (`app/api/comun.php`)
- Responsabilidad: crea las tablas y aplica las migraciones cuando `PRAGMA user_version` es distinto de `ESQUEMA_VERSION`.
- Interfaz: `db()` devuelve el PDO. Las migraciones son idempotentes.

### Service worker (`app/sw.js`)
- Responsabilidad: guarda la interfaz en caché `ponedero-vN`. Primero la red; la caché solo sin conexión o con errores 5xx.
- Interfaz: nunca guarda `/api/`.

## Reglas de negocio

- Importe de una venta = huevos × precio por docena ÷ 12, redondeado al céntimo. Lo calcula el servidor.
- Stock = recogidas + recibidos − salidas, hasta hoy. `stock_simular()` reconstruye qué huevos lleva cada salida ([F01](../product/features/F01.stock-por-origen.feature)).
- Sacos: el precio se reparte entre los días que dura el saco. Inmovilizado: amortización lineal por días.
- Coste por docena = coste según consumo ÷ docenas propias puestas ([F02](../product/features/F02.coste-por-docena.feature)).
- Puntos del juego: se calculan al leer, con las reglas actuales. Solo cuentan las recogidas con autor.

## Desarrollo local

- Copia `app/` a una carpeta de pruebas con una base de datos de prueba en `datos/ponedero.db`.
- Crea un administrador con `php tools/crear_usuario.php [nombre]`, desde la carpeta `app/` de esa copia.
- Arranca con `php -S 127.0.0.1:8099` desde la carpeta que contiene `app/` y abre `http://127.0.0.1:8099/app/`.
- No hay paso de build.

## Requisitos

<!-- Solo restricciones de calidad de todo el sistema, en EARS. Conserva los ID. -->
- `B1` El sistema DEBE comprobar en el servidor los permisos de cada petición.
- `B2` Cuando llega una petición que no es GET sin la cabecera `X-Ponedero: 1`, el sistema DEBE rechazarla.
- `B3` Cuando una IP (en IPv6, su /64) tiene 10 inicios de sesión o tokens fallidos en 15 minutos, el sistema DEBE responder 429 a esa IP y solo a esa.
- `B4` El sistema DEBE guardar los importes en céntimos enteros y las fechas como `AAAA-MM-DD` en la zona Europe/Madrid.
- `B5` El sistema DEBE funcionar sin terminal, sin cron y sin dependencias externas en el servidor.
- `B6` Cuando llega la primera petición con sesión de un día, el sistema DEBE guardar una copia diaria sin hacer fallar la petición.
- `B7` Mientras la pantalla mida 400 px de ancho, ninguna tabla DEBE desplazarse a lo ancho.
- `B8` El sistema NO DEBE guardar en caché las respuestas de `/api/`.

## Verificación

Ejecuta el comando de [AGENTS.md](../../AGENTS.md#verificación). Comprueba que no hay errores de sintaxis. Después prueba los Escenarios afectados en la copia local.

## Despliegue

1. Sube el número de versión N en `app/index.html` (`?v=N`) y en `app/sw.js` (`CACHE` y `SHELL`).
2. Si cambia el esquema, sube `ESQUEMA_VERSION` en `app/api/comun.php`.
3. Sube por FTP los ficheros cambiados de `app/`. Nunca sobrescribas la carpeta `datos/` del servidor.
4. Abre la app y comprueba que carga la versión nueva.
