# Chicken Run — Blueprint técnico

> Este blueprint dice con qué está hecho Chicken Run, qué hace cada parte y qué no puede romper nadie.

## Tecnología

| Capa | Tecnología | Motivo |
|---|---|---|
| Servidor | PHP sin frameworks ni dependencias | Funciona en hosting compartido y gratuito, sin Composer ni terminal |
| Datos | SQLite (PDO, `pdo_sqlite`), un fichero | Sin servidor de base de datos; la copia de seguridad es un fichero |
| Interfaz | HTML, CSS y JavaScript sin compilar | Se edita y se recarga; no hay paso de build |
| Gráficas y juegos | SVG y canvas propios | Sin librerías externas, salvo Matter.js en un minijuego |
| App | PWA: manifest y service worker | Se instala en Android e iOS |
| Tiempo | Open-Meteo, desde el navegador | Gratis y sin clave |

## Arquitectura

```
Navegador (app/index.html + js/)        ──JSON──▶  app/api/*.php  ──PDO──▶  datos/ponedero.db
        │                                                 │
        └── Open-Meteo (tiempo)                           └── datos/copias/ (copias diarias)
```

Las reglas de negocio están en las Features, en `docs/product/features/`. Los términos, en el [glosario](../product/glossary.md).

### Interfaz (`app/js/`)

| Capa | Responsabilidad | Puede importar |
|---|---|---|
| `nucleo/` | Utilidades, API, estado, router, sesión, componentes y gráficas | `nucleo/` |
| `comun/` | Diálogos y piezas que comparten varias pantallas | `nucleo/`, `comun/` |
| `pantallas/` | Una por vista. Una pantalla no importa otra | `nucleo/`, `comun/` |
| `app.js` | Arranque: `VISTAS`, acciones (`[data-accion]`) y eventos. Nadie lo importa | todas |

- Interfaz: llama a la API con `api(ruta, {method, body})` (`nucleo/api.js`), que envía la cabecera CSRF `X-Ponedero: 1`. Después de guardar, un diálogo llama a `refrescar()` (`nucleo/router.js`).
- Sin ciclos: donde dos módulos se necesitan, `app.js` los une al arrancar (`configurarRutas()`, `registrarDialogosDia()` y `alCaducarSesion()`).
- Decisión: módulos ES nativos, no scripts clásicos. Contexto: un solo fichero de más de 5.000 líneas hacía difícil saber a qué afecta un cambio. Consecuencia: cada fichero declara de quién depende y no hace falta compilar. A cambio, si falta un fichero, la app no arranca: `index.html` dice cuál en la pantalla de carga, y `tests/modulos.js` lo comprueba antes.
- Decisión: solo `app.js` lleva `?v=N`. Con versión en cada `import`, cada entrega obligaría a subir todos los ficheros. El servidor (`no-cache`) y el service worker hacen que el navegador compruebe siempre si un módulo ha cambiado.
- Estilo: colores por acción en `app/css/styles.css` (`--c-*`), tarjetas y tablas compactas. Mantén el estilo actual cuando cambies una vista.

### Minijuegos (`app/js/arcade.js`, `app/js/arcade-granja.js`)
- Responsabilidad: once juegos de canvas. Se cargan solo al jugar. Tirachinas usa Matter.js (`js/matter.min.js`, licencia MIT en `js/matter.LICENSE.txt`), que solo se carga para ese juego.
- Interfaz: `Arcade.<juego>(canvas, {record, velocidad})` devuelve `{fin, parar()}`. `fin` da `{puntos, huevos, segundos}` o `null`.

### API (`app/api/*.php`)
- Responsabilidad: un fichero por recurso. Valida, comprueba permisos y responde JSON.
- Interfaz: `requerir_sesion()`, `requerir_admin()`, `responder()` y `error_json()`. 409 en conflictos de datos.

### Capa de dominio (`app/api/*_lib.php`)
- Responsabilidad: las reglas de negocio. Cada regla se define una sola vez aquí y los ficheros de la API la usan. Solo definen funciones.
- Stock: `stock_lib.php` (`stock_total()`, `stock_simular()`). Coste, sacos y amortización: `sacos_lib.php` (`coste_segun_consumo()` tiene la fórmula; la usan `costes_periodo()` y `coste_acumulado()`). Precio de supermercado: `super_lib.php`. Previsiones: `prevision_lib.php`. Censo: `gallinas_lib.php`. Diario: `diario_lib.php`. Tareas periódicas: `tareas_lib.php`. Revisión de stock: `revision_lib.php`. Compradores internos y ficha del comprador: `compradores_lib.php`. Juego: `juego_lib.php`.
- Interfaz: `comprobar_origen()` y `apertura_valida()` lanzan `ErrorRegla(mensaje, código)` si la regla no se cumple. `comun.php` la convierte en la respuesta JSON.

### Tests (`tests/`)
- Responsabilidad: comprueban las reglas de negocio y los Escenarios de las Features. No se suben al hosting.
- Cálculos de la interfaz: `calculos.js` prueba `js/nucleo/estadistica.js` con Node, con resultados calculados a mano.
- Interfaz de la app: `modulos.js` comprueba los `import`, las capas, los ciclos y las listas de `index.html` y `sw.js`. Usa el analizador interno de Node (`--expose-internals`), para no instalar nada.
- Pantallas: `pantallas.mjs` abre la app en Chromium a 400 px, con los datos ficticios de `pantallas_datos.php` y sin salir a Internet. Comprueba que ninguna pantalla da errores ni se sale a lo ancho, y los Escenarios de la interfaz. Decisión: habla con Chromium por su protocolo, sin Playwright ni otras dependencias. Sin Chromium no se comprueban, y el resultado lo dice.
- Interfaz: `php tests/ejecutar.php`. Copia `app/api` a una carpeta temporal con su propia base de datos y falla si un Escenario no tiene test.
- Decisión: un script PHP propio, sin PHPUnit. Así el proyecto sigue sin Composer ni dependencias. A cambio, solo hay las aserciones básicas.

### Esquema (`app/api/comun.php`)
- Responsabilidad: crea las tablas y aplica las migraciones cuando `PRAGMA user_version` es distinto de `ESQUEMA_VERSION`.
- Interfaz: `db()` devuelve el PDO. Las migraciones son idempotentes.

### Service worker (`app/sw.js`)
- Responsabilidad: guarda la interfaz en caché `ponedero-vN`. Primero la red; la caché sin conexión, con errores 4xx o 5xx, o si la respuesta no es lo pedido (B9).
- Interfaz: nunca guarda `/api/`.

## Requisitos

Las Features especifican el comportamiento. Aquí solo están los límites de todo el sistema, en EARS. Los ID no cambian.

- `B1` El sistema DEBE comprobar en el servidor los permisos de cada petición.
  **Comprobación:** con un usuario normal, `GET api/gastos.php` responde 403; sin sesión, 401.
- `B2` Cuando llega una petición que no es GET sin la cabecera `X-Ponedero: 1`, el sistema DEBE rechazarla.
  **Comprobación:** un `POST` sin la cabecera responde 403.
- `B3` Cuando una IP (en IPv6, su /64) tiene 10 inicios de sesión o tokens fallidos en 15 minutos, el sistema DEBE responder 429 a esa IP y solo a esa.
  **Comprobación:** tras 10 fallos, el siguiente intento responde 429 y otra IP puede entrar.
- `B4` El sistema DEBE guardar los importes en céntimos enteros y las fechas como `AAAA-MM-DD` en la zona Europe/Madrid.
  **Comprobación:** las columnas nuevas de importe terminan en `_cent` y son `INTEGER`; las de fecha pasan por `validar_fecha()`.
- `B5` El sistema DEBE funcionar sin terminal, sin cron y sin dependencias externas en el servidor.
  **Comprobación:** una copia de `app/` con su base de datos funciona solo con PHP y `pdo_sqlite`.
- `B6` Cuando llega la primera petición con sesión de un día, el sistema DEBE guardar una copia diaria sin hacer fallar la petición.
  **Comprobación:** esa petición responde 200 y aparece `datos/copias/diaria-AAAA-MM-DD.db`.
- `B7` Mientras la pantalla mida 400 px de ancho, ninguna tabla DEBE desplazarse a lo ancho.
  **Comprobación:** abre la vista cambiada a 400 px.
- `B8` El sistema NO DEBE guardar en caché las respuestas de `/api/`.
  **Comprobación:** en DevTools, la caché `ponedero-vN` no tiene ninguna ruta de `/api/`.
- `B9` Cuando el servidor responde a un fichero de la interfaz con un error o con otro tipo de contenido (p. ej., la página anti-bots en HTML en vez de un JS), el sistema DEBE usar la última copia buena y NO DEBE guardar esa respuesta.
  **Comprobación:** `tests/modulos.js` simula el service worker con esas respuestas.
