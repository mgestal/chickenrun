# 🐔 Chicken Run

> Chicken Run ayuda a una familia a llevar su gallinero: huevos, ventas, gastos y coste por docena, con un juego para que todos apunten.

**Chicken Run** es una aplicación web para llevar un gallinero familiar: cuántos huevos se recogen cada día, a quién se venden o se regalan, cuánto cuesta el pienso y si las gallinas salen a cuenta. Además convierte la tarea de recoger huevos en un juego para toda la familia, con ranking, medallas, rachas y apuestas.

Funciona en el navegador del ordenador y del móvil, y se puede **instalar en el móvil como una app** (PWA). No necesita base de datos externa: todo se guarda en un único fichero SQLite, así que funciona en casi cualquier hosting con PHP, incluidos los gratuitos.

<p align="center">
  <img src="docs/capturas/movil-inicio.png" width="240" alt="Inicio en el móvil">
  <img src="docs/capturas/movil-ranking.png" width="240" alt="Ranking familiar">
  <img src="docs/capturas/movil-calendario.png" width="240" alt="Calendario">
</p>

> Las capturas usan datos inventados de una familia de ejemplo.

**Estado:** en uso diario por una familia desde noviembre de 2026. La versión actual está en el [changelog](CHANGELOG.md).

## Empezar

1. Instala PHP 8.1 o superior con la extensión `pdo_sqlite`.
2. Crea el primer administrador: `cd app && php tools/crear_usuario.php`.
3. Arranca desde la raíz del proyecto: `php -S 127.0.0.1:8099`.
4. Abre `http://127.0.0.1:8099/app/` y comprueba que sale la pantalla de inicio de sesión.

Para instalarla en un hosting, sigue [Instalación](#instalación).

## Documentos del proyecto

- Lee el [Brief](docs/product/product.brief.md) para conocer los usuarios, el problema y las funciones.
- Consulta el [Blueprint](docs/programming/programming.blueprint.md) para el diseño técnico.
- Sigue el [Playbook](docs/process/process.playbook.md) para hacer un cambio.
- Lee [AGENTS.md](AGENTS.md) para las instrucciones de los agentes.

> [!TIP]
> Los objetivos previstos están en el [Roadmap](ROADMAP.md), el trabajo abierto en `SESSION.txt` y los problemas en `FINDINGS.md`.

---

## Índice

- [Empezar](#empezar)
- [Documentos del proyecto](#documentos-del-proyecto)
- [Qué hace](#qué-hace)
- [Capturas](#capturas)
- [Tecnología](#tecnología)
- [Instalación](#instalación)
- [Actualizar a una versión nueva](#actualizar-a-una-versión-nueva)
- [Estructura del proyecto](#estructura-del-proyecto)
- [Seguridad](#seguridad)
- [Desarrollo](#desarrollo)

---

## Qué hace

### 🥚 Recogidas (puestas)
- Cada persona apunta los huevos que recoge con un contador grande (− / +), pensado para usarlo con una mano en el gallinero.
- Puede haber varias recogidas al día y de distintas personas; la puesta del día es la suma.
- Cada recogida guarda quién la apuntó, a qué hora y unas **observaciones** opcionales («uno con la cáscara blanda», «gallina clueca»…).
- Accesos directos al mantener pulsado el icono de la app en Android: **«Apuntar huevos»** abre directamente el contador de la recogida y **«Añadir autoconsumo»** apunta los huevos que se quedan en casa (lo puede hacer cualquier usuario).
- Gráficas de evolución por día, semana o mes según el rango elegido.
- En Puestas, la tarjeta **Mejor día** abre los récords de siempre: mejor día, semana, mes y año, los mejores 7 días por gallina y la racha más larga de días con huevos.
- En Puestas, las gráficas de huevos **por gallina y día** (con su media de 7 días) y por semana marcan con líneas verticales los sacos de pienso abiertos, las limpiezas y las altas y bajas de gallinas, para ver si cambian la puesta.
- **¿Es normal la puesta?** (en Puestas): gráfico de control que compara la media de 3 días con las 4 semanas anteriores y marca los días que se salen.
- **Flujo de los huevos** (en Salidas): diagrama de flujo desde los puestos y los recibidos hasta las ventas, los regalos, el autoconsumo, los descartes y el stock.
- **Velas** (en Puestas, «Huevos por semana», botón «Barras / Velas»): la media de cada semana terminada frente a la anterior, con el peor y el mejor día, la temperatura media y las horas de luz.
- **Tendencia de la puesta** (en Puestas): escalera sobre el calendario que solo cambia cuando la media de 14 días sube o baja un huevo al día, con la fecha de cada escalón.
- **Reparto de la puesta** (en Puestas): histograma del último año en huevos por cada 10 gallinas, con la curva normal y su parecido. **Por meses**, una curva por cada mes con datos (hasta 12), con el color de su temperatura media o de sus horas de luz.
- **Huevos por día de la semana** (en Puestas): diagrama de bigotes con el último año de datos, sin depender de las fechas elegidas.
- **Puestas, temperatura y luz** (en Puestas, para todos los usuarios): si se indica la ubicación del gallinero, una gráfica con los huevos por gallina (comparable aunque cambie el número de gallinas), las horas de luz y las temperaturas máxima, media y mínima superpuestas, cada una con su escala (por día, o medias por semana o mes en periodos largos; datos de la estación o de Open-Meteo), y unas barras con cuánto se relacionan las puestas día a día con la luz, la temperatura (máxima, media y mínima), el ITH y la lluvia, en el periodo elegido o en los últimos 12 meses, con su intervalo de confianza del 95 % (en gris si no es concluyente). Al pulsar un factor se abre una gráfica de puntos, uno por día, con los huevos por gallina y la recta de regresión con su fórmula. Debajo, **🥵 Estrés por calor**: los días con ITH de 75 o más y los huevos por gallina esos días, el día siguiente y el resto.
- **La puesta según el tiempo** (en la misma tarjeta): violines que comparan los días secos, de lluvia débil y de lluvia fuerte, o con helada, templados y de calor, con la puesta del mismo día o la del siguiente.
- **Gallinas**: censo con altas (compra, nacimiento, regalo…) y bajas con motivo (muerte, depredador, venta…) y una descripción. Con él, la app calcula la **tasa de puesta** (huevos por gallina y día), los huevos por gallina y cada cuánto se junta una docena en el periodo. Una compra puede llevar su importe, que se apunta como gasto en la categoría «Gallinas». Los **gallos** van aparte, cada uno con su nombre: no cuentan en la puesta, pero sí en el pienso por ave.

### 📅 Calendario
- Vista mensual o semanal con, para cada día, los huevos puestos (↑), recibidos (→) y salidos (←).
- Mapa de calor de la puesta, de toda la familia o de una persona.
- Si se indica la ubicación del gallinero, cada día se colorea como un mapa de calor según su temperatura máxima, con una franja abajo según la mínima, y al mantener el dedo (o el ratón) sobre él se ven las temperaturas máxima, media y mínima, las horas de luz y el **ITH** (índice de temperatura y humedad). Los días con estrés por calor (ITH de 75 o más) llevan 🥵. Los datos salen de la **estación meteorológica** del gallinero si se conecta una (ver Ajustes → Copias) y, los días sin ella, de [Open-Meteo](https://open-meteo.com/).
- Al pulsar un día se ve todo lo anotado y se puede añadir o corregir.

### 📦 Salidas: ventas, regalos, autoconsumo y descartes
- Sección **Salidas** con botones directos **+ Venta**, **+ Regalo** y **+ Autoconsumo** (el formulario se abre ya preparado), gráfica de evolución en docenas (vendidas, regaladas y autoconsumo, una barra de cada) o en importe, una tarjeta con el porcentaje de propios y recibidos de las ventas (en euros y en huevos), los regalos y el autoconsumo, y el listado del periodo, con casillas para elegir qué tipos se ven (por defecto, solo las ventas). Cada salida indica lo frescos que estaban sus huevos al salir (según el más antiguo) y el pie del listado separa el total entre huevos propios y recibidos.
- Ventas por comprador, con cantidad (huevos, medias docenas o docenas) y precio por docena elegido de un rango configurable.
- **Ficha del comprador** (al pulsar su nombre): cuántos huevos suele llevarse y cada cuánto, totales, encargos pendientes, enlaces en vigor, entregas y notas, con botones para apuntar su próxima venta o encargo ya rellenado.
- Bajo el listado, la tarjeta **Por comprador** (docenas, regalos, última entrega, cada cuántos días recibe huevos de media, precio medio por docena, ingresos y **neto**: ingresos menos lo que costaron sus huevos propios al coste por docena del periodo) y la de **Frescura de lo entregado** (edad media de los huevos vendidos o regalados al salir, reparto por grados (recién puestos, extrafrescos…) y por comprador (entregas, % de huevos propios, edad media, rango de edades por entrega y huevo más viejo)), del periodo elegido. Después, **Destino de los huevos** (qué parte de los huevos del periodo se vendió, se regaló, se comió en casa, se tiró o sigue en casa) y **Rotación del stock** (días que pasa un huevo en casa hasta que sale, por origen y tipo de salida, con los últimos 12 meses). No dependen del filtro de comprador.
- Huevos **regalados** y **autoconsumo** (los que se come la familia), que cuentan como salidas pero no como ingresos. Cualquier venta se puede convertir en regalo eligiendo «🎁 Gratis (regalo)» como precio.
- Cada salida admite unas **observaciones** opcionales. En los regalos y el autoconsumo no se pide precio.
- Huevos **recibidos** de otras personas, que suman al stock pero no a la producción propia.
- En Inicio, la tarjeta de huevos por semana muestra la **previsión de la semana** en curso: lo recogido más lo que falta, con el mismo cálculo que Gallinator (puesta por gallina de las dos últimas semanas y horas de luz). La tarjeta Stock dice cuántos huevos son para encargos y cuántos quedan libres.
- En Inicio, un aviso **🥵 Calor en el gallinero** si hoy (con horas de calor por venir) o mañana el ITH llega a 75 o más, con el nivel, las horas y un consejo (previsión de Open-Meteo).
- En Inicio, los administradores ven las **ventas del mes**: lo ingresado, desglosado en huevos propios y recibidos, y las docenas vendidas.
- **Stock** en tiempo real y fecha del huevo más antiguo que queda. En cada salida se elige qué huevos se lleva: los **más antiguos** (por defecto en ventas y regalos) o los **más recientes** (por defecto en autoconsumo), y si son **propios**, **recibidos** o **ambos** (con el reparto elegido, por ejemplo 8 propios y 4 recibidos); si no hay bastantes de ese origen, la app avisa y deja completar con el otro. Al pulsar la tarjeta Stock se ve en hueveras, separado por origen: una por docena, las más antiguas arriba, y los sueltos en un cartón de 6 × 2 que se llena por filas. Los recibidos van en hueveras azules más pequeñas, de dos en dos, agrupadas por día de recepción; lo que no completa una docena de ese día va suelto al cartón.
- **Frescura** de los huevos en stock: extrafrescos recién puestos (0-2 días), extrafrescos (3-9), frescos (10-21), para consumir pronto (22-28) y fuera de fecha preferente (más de 28). Cada huevera lleva el color de su huevo más antiguo, en el cartón cada huevo tiene el suyo, Inicio avisa desde los 18 días de los que conviene gastar y, al apuntar una salida con los más recientes, la app sugiere sacar antes los viejos.
- **Descartes**: huevos que se tiran (fuera de fecha preferente, rotos, sucios, para los animales…). Restan stock pero no cuentan como venta ni consumo, y quedan en el diario. Desde las hueveras, un botón propone descartar los que están fuera de fecha preferente, con la cantidad para confirmar.
- **Revisar stock** (administradores, en la ventana del stock): se cuentan los huevos de casa, propios y recibidos. Si faltan, se elige si se comieron o se perdieron; si sobran, se apuntan como recogida sin autor o como recibidos. Inicio recuerda a los administradores hacerla **cada mes** (se cambia en Ajustes → Gallinero). Todas quedan en el diario, y en una lista que dice si cuadraban.
- **Enlace de la huevera**: cada venta, regalo o encargo entregado puede tener un enlace público con su código QR (se descarga, o se imprime en una **etiqueta** de 7 × 4 cm con el número de huevos y la fecha, para pegarla en la huevera). Quien lo abre ve los huevos colocados del más antiguo al más reciente, por columnas, con sus días y su frescura, sin saber si son propios o recibidos, ni el precio. Le da las gracias por su nombre de pila y explica los días de cada etiqueta y la norma de la que salen. Caduca solo a las 3 semanas (se cambia en Ajustes → Ventas) y se puede anular antes, uno a uno o todos los de un comprador. Los administradores pueden ver además la huevera tal como estaba el día de la entrega.
- **Encargos**: se apunta quién quiere huevos y cuántos; la app avisa al entrar y en Inicio cuando ya hay stock para entregarlos, y al entregarlos se registra la venta. Con el ritmo de puestas de las dos últimas semanas prevé cuándo habrá huevos para cada encargo (solo él y contando los anteriores, y también descontando el autoconsumo), también al crearlo.

### 🧾 Gastos y sacos
- Gastos por categoría (pienso, saneamiento, medicamentos, otros… configurables), con el total de cada una en el periodo.
- Dos pestañas: **Almacén** y **Compras**.
- **Gasto diario** (en Almacén): lo que cuestan al día el pienso y el saneamiento del periodo, según se consumen, en total y por gallina. Un interruptor suma la amortización del inmovilizado.
- **Almacén**: el pienso y la paja no se gastan el día que se compran. La pestaña Almacén lleva el saco abierto de cada categoría, cuántos días lleva, cuánto cuesta por docena y cuándo se acabará según el ritmo de los anteriores. Abrir uno nuevo da por terminado el anterior.
- **Aviso de pienso**: cuando lo que queda, con los sacos sin abrir, da para 7 días o menos, Inicio avisa a los administradores de que toca comprar.
- **Inmovilizado** (comederos, gallinero, cierre…): cada compra lleva sus años de vida útil y se amortiza por días, a partes iguales. En Almacén → Inmovilizado se ve cada elemento con lo ya amortizado y lo que queda. Si algo se retira antes de tiempo, se marca la fecha de baja y lo que quedaba cuenta ese día.

- **Índice de conversión** (Informes → Gallinas): kg de pienso por docena recogida y gramos por gallina y día, con los rangos de referencia del sector. Cada gasto de sacos lleva su **peso (kg)** y cualquier gasto su **lugar de compra**; cuentan los sacos de la categoría «Pienso». En Almacén, cada saco muestra sus kg, el precio por kg y los kg por docena.

### 🔔 Tareas del gallinero
- Inicio avisa a toda la familia cuando toca **limpiar el gallinero** (cada 2 meses), **revisar el agua** (cada 2 días) o **revisar la comida** (cada 5 días). Se marcan con «✓ Hecho» y se pueden deshacer. La periodicidad se cambia en Ajustes → Gallinero; con 0 no hay recordatorio.
- Las limpiezas, con su fecha y una nota, quedan en el diario. Las otras son solo recordatorios.

### 📌 Notas
- Dentro de Calendario: notas sin fecha, con título y texto, para la mezcla del pienso, cómo germinar semillas… Las leen todos y las escriben los administradores.

### 📓 Diario del gallinero (administradores)
- Dentro de Calendario, junto a Mes y Semana: una página de libreta por mes, con la fecha en el margen y una línea por anotación («limpieza del ponedero», «gallina clueca»…). Se anota desde el Diario o desde el día del calendario, que marca con 📓 los días con notas y las muestra al dejar el ratón encima o mantener el dedo.
- Se apuntan solas las altas y bajas de gallinas, los descartes de huevos, la apertura de sacos (pienso, saneamiento del gallinero) y, al terminar cada mes, su cierre: huevos recogidos (en total y por persona), docenas vendidas y dinero ingresado (propios + recibidos) y gastos (según consumo y totales).

### 📊 Informes
- **Salud financiera:** semáforo del mes en curso, frente a los mismos días del mes anterior, y de los últimos 30 días.
- **Ingresos y beneficio:** lo cobrado, lo gastado (según consumo) y el beneficio de cada uno de los 12 últimos meses o semanas.
- **Resúmenes**, para toda la familia: el resumen de cada mes y el del año, con el mejor y el peor día, semana y mes, la comparación con el mismo tramo del año anterior, adónde fueron los huevos (todos y solo los propios), el día más frío, el más caluroso y el más lluvioso, quién recogió más y quién ganó más apuestas. El dinero, con el inmovilizado o sin él, y los compradores solo salen a los administradores.
- Solo para administradores, otras tres pestañas: **Dinero**, **Autoconsumo** y **Gallinas** (edad de cada lote, contada desde su compra, y conversión del pienso). Al imprimir o guardar como PDF salen esas tres.
- **Balance** del periodo: stock al inicio, huevos que entran y salen, stock al final (con la comprobación de que cuadra), ingresos, gastos y resultado, y el **almacén**: lo que vale el pienso y el saneamiento sin consumir y el inmovilizado sin amortizar, al principio y al final del periodo.
- **Balance por origen**: las salidas y el stock se desglosan en huevos propios y recibidos, y los ingresos en lo cobrado por huevos propios y por recibidos (según el origen de cada salida). Un interruptor «Solo huevos propios» rehace el balance sin los recibidos (ni sus salidas, su stock ni lo cobrado por ellos); el acumulado del año tiene otro igual para sus ingresos.
- **Coste por docena**: precio mínimo de venta para no perder dinero, pérdida o beneficio por docena y coste de los huevos propios que consume la familia (también solo el autoconsumo y contando los recibidos). Solo cuentan los ingresos de los huevos propios: los recibidos no costaron nada. Los sacos se reparten según se consumen y el inmovilizado según se amortiza (con un interruptor para ver el coste sin la amortización; las fórmulas y explicaciones se despliegan con «Ver explicaciones»), y el balance muestra dos resultados: de caja (los sacos cuentan el día de la compra, con lo que queda sin consumir de cada categoría) y según consumo (cuentan lo que se gasta en el periodo, también los meses sin compras).
- **Frente al supermercado**: tarjeta con lo ahorrado, o gastado de más, frente a comprar los huevos propios que come la familia, camperos o de talla M. Hace dos cuentas: solo con el coste de producir esos huevos, y con los gastos y las ventas de todo el gallinero. El precio se apunta en Ajustes → Ventas.
- **Comparación con el periodo anterior** (el mes anterior, el mismo tramo si el mes está en curso, o los mismos días antes): cada cifra del balance y del coste por docena lleva su variación ▲▼.
- **Docenas mínimas a vender** al precio medio para no perder, y lo **regalado valorado** a precio de venta.
- **Autoconsumo**: cada salida para casa del periodo (paginadas), con su fecha, huevos, observaciones y la frescura de sus huevos (edad media y rango), un total con las veces, las docenas y la frescura media, y debajo el huevo más viejo del periodo.
- **Acumulado del año**: ingresos frente a coste sumados día a día, de los últimos 365 días o de un año, que se elige en un desplegable; indica desde cuándo los ingresos cubren el coste o cuánto falta, y cuándo se alcanzaría el punto de equilibrio al ritmo actual. Lo explica en dos bloques: «Con las ventas reales» y «Si se vendieran todos los huevos», el equilibrio ideal: todos los huevos del periodo al precio medio de lo vendido. El interruptor «Sin amortización» quita del coste el inmovilizado.
- **Exportar**: todos los movimientos del periodo en CSV (para una hoja de cálculo) e **imprimir o guardar en PDF** los informes.
- El **autoconsumo** va en su propia tabla, con una fila por salida.

### 🏆 Juego familiar
Todo está en la pestaña **Juegos**, con tres apartados: Apuestas, Arcade y Ranking. En Inicio solo sale un aviso si te falta alguna apuesta.

- **Ranking** por semana, mes, año o desde siempre, con podio (y un botón para ver a todos los participantes) y clasificación; con las flechas ‹ › se ven también las semanas, meses y años anteriores.
- **Trofeos** a los ganadores de cada semana y mes, con una celebración la primera vez que se entra después.
- **Rachas** de días seguidos recogiendo huevos.
- **Medallas**: primer huevo, primera docena, cartón lleno, 100 huevos, racha de 7 días, récord personal, adivino, huevo centenario (quien recoge el huevo número 100, 200, 300… del gallinero), profeta semanal (quien gana la apuesta de la semana)… y medallas **únicas** que solo tiene una persona y pasan a quien la supere (docena exprés, racha más larga, el más madrugador y una por cada juego de Arcade).
- **Huevo de oro**: al apuntar la primera recogida del día hay una probabilidad (configurable) de que sea de oro. Es solo suerte, y queda en la vitrina.
- **¿Cuántos huevos habrá mañana?**: cada persona apuesta una vez al día y puede cambiar su apuesta hasta las 23:59 del día anterior. Las apuestas de un día se cierran a la hora configurada o en cuanto se apunta la primera recogida de ese día, lo que llegue antes. Quien acierta gana puntos y se anuncia a los ganadores a la hora configurada.
- **Apuesta de la semana**: el sábado y el domingo (hasta las 23:59), cada uno apuesta, y puede cambiar, cuántos huevos se recogerán entre todos de lunes a domingo; el domingo gana quien más se acerque (puntos y medalla 🗓️). Durante la semana se ven las apuestas y lo que llevamos.
- **Gallina-bot** (por defecto, «Gallinator»; nombre editable): apuesta cada día (y cada semana) con la puesta por gallina de las dos últimas semanas, las gallinas que hay y cómo cambia la luz. Gana puntos como uno más y la app lleva el marcador del mes: familia contra la máquina.
- **Arcade**: once minijuegos, en tarjetas de dos en dos, cada uno con su descripción plegable y récords de siempre y de la semana. **🧺 Atrapa huevos**: caen huevos y hay que atraparlos con una cesta moviendo el dedo (los de oro valen 5 y los podridos restan 3). **🐔 Carrera de la gallina**: la gallina corre por el campo y hay que tocar para saltar vallas y pacas de paja mientras coge huevos; cada metro es un punto. **🦊 Guarda el gallinero**: toca los zorros que salen de las madrigueras sin tocar a las gallinas. **🌽 Picotea**: laberinto de vallas donde la gallina come maíz huyendo de los zorros (con los sacos de pienso se asustan). **🐤 Pollitos en fila**: cada grano suma un pollito a la fila sin chocar con la valla ni con ellos. **💥 Huevo bomba**: huevos que explotan en cruz para romper paja, espantar zorros y encontrar la puerta del gallinero. **🪶 Vuela, pollito**: toca para aletear entre los postes de la valla. **🛡️ Invasores del corral**: filas de zorros bajan hacia el corral y la gallina los espanta disparando huevos desde detrás de las pacas de paja (el halcón que cruza da puntos extra). **🤠 Duelo al amanecer**: juego de reflejos contra el zorro; cuando sale ¡YA! gana quien dispara antes, y el zorro hace trampas (tiene sonido, con un botón para quitarlo). **🪵 Tirachinas del corral**: juego de física; se tensa la goma arrastrando hacia atrás y la gallina derriba construcciones de madera, paja y piedra con zorros dentro (las marrones aceleran y las negras explotan; tras cinco niveles vienen niveles infinitos; tiene sonido; mejor con el móvil en horizontal). **🚜 Tractor a la feria**: la gallina conduce su tractor por la carretera esquivando coches, ovejas y barro, y coge sacos de pienso y bidones de gasolina; cada metro es un punto. Los de laberinto, Invasores y Tractor se juegan con un joystick en pantalla (o las flechas). No cuentan para el ranking de huevos; el mejor récord de cada juego lleva su medalla (🕹️, 🏁, 🦊, 🌽, 🐤, 💥, 🪶, 🛡️, 🤠, 🪵 y 🚜). La velocidad de los juegos se ajusta en Ajustes → Gamificación.
- **¿Sabías que…?**: cada día, una curiosidad sobre gallinas y huevos (la misma para toda la familia), en Inicio y en la ventana de la apuesta.
- **Resumen del mes** (en Informes → Resúmenes) con el total, la comparación con el mes anterior (el mes en curso, con sus mismos días), el mejor día, el podio y todos los participantes, la racha más larga, el más madrugador y los huevos de oro.

### ⚙️ Ajustes
Organizados en secciones, cada una en su ventana:
- **Perfil** (todos): nombre (también el de entrar), avatar, contraseña, elementos por página de las listas y cerrar sesión.
- **Gallinero**: periodicidad de las tareas, categorías de gasto, duración prevista de los sacos, vida útil por defecto del inmovilizado y ubicación.
- **Gamificación**: horario y puntos de las apuestas, probabilidad del huevo de oro, velocidad de Arcade y bot de las apuestas.
- **Ventas**: rango de precios por docena, precio en el supermercado, compradores, y vigencia y anulación de los enlaces de las hueveras.
- **Administración**: alta de usuarios, cambio de nombre, avatar y rol, restablecer contraseñas, desactivar o borrar. Los administradores pueden **«entrar como»** otra persona o usar el **modo usuario** para ver la app sin los menús de administración.
- **Copias de seguridad**: descargar una copia completa, copias automáticas diarias en el servidor (se conservan las N últimas) y **restaurar** desde una de ellas o desde un fichero. Antes de restaurar se comprueba que la copia es válida y se guarda lo que había, para poder deshacerlo.
- **Copia externa automática**: en Ajustes → Copias se crean tokens de servicio (solo se guarda su hash; se pueden revocar) con los que otro equipo descarga la copia sin usuario ni contraseña, p. ej. cada noche desde un cron: `curl -H "X-Ponedero-Token: <token>" -o copia.db https://tu-servidor/api/copia_remota.php`. La respuesta trae `X-Sha256` para comprobarla. Ajustes muestra cuándo fue la última descarga y avisa si pasan más de 2 días sin ninguna.
- **Estación meteorológica**: con un token «📡 Enviar el tiempo de la estación» (Ajustes → Copias), un equipo con la estación (por ejemplo, WeeWX) envía un resumen por día a `api/tiempo_remoto.php`: `POST {"dias": [{"fecha", "max", "min", "media", "lluvia", "hr_media", "ith", "estres", "estres_desde", "estres_hasta", "horas", "horas_sensor"}]}` con la cabecera `X-Ponedero-Token` (`media`, en °C, `lluvia`, en mm, y `horas_sensor`, cuántas de las horas son de un sensor dentro del gallinero, son opcionales). Ajustes avisa si pasan más de 10 horas sin envíos.
- **Documentación** (administradores): enlaces a los documentos del proyecto (método AIDD) en GitHub.

### 👥 Usuarios y roles
- Cada miembro de la familia tiene su usuario y su avatar.
- **Administradores**: ven ventas, gastos, sacos e informes y gestionan la configuración.
- **Usuarios**: apuntan recogidas y los huevos que se quedan en casa (autoconsumo: botón «🍳 Para casa» en Inicio o en el día del calendario, y pueden corregir o borrar lo que apuntaron ellos), ven el calendario y juegan.

---

## Capturas

| Móvil | | |
|---|---|---|
| ![Apuntar una recogida](docs/capturas/movil-apuntar.png) | ![Ventas y encargos](docs/capturas/movil-ventas.png) | ![Sacos](docs/capturas/movil-sacos.png) |
| Apuntar una recogida | Ventas y encargos | Sacos de pienso y paja |
| ![Informes](docs/capturas/movil-informes.png) | ![Resumen del mes](docs/capturas/movil-resumen.png) | ![Ajustes](docs/capturas/movil-ajustes.png) |
| Informes | Resumen del mes | Ajustes |

**Escritorio**

![Inicio en el escritorio](docs/capturas/escritorio-inicio.png)
![Informes en el escritorio](docs/capturas/escritorio-informes.png)
![Calendario en el escritorio](docs/capturas/escritorio-calendario.png)

---

## Tecnología

- **Backend:** PHP 8 sin frameworks ni dependencias. Una API JSON pequeña (`app/api/*.php`).
- **Base de datos:** SQLite en un solo fichero (`app/datos/ponedero.db`). Se crea sola la primera vez y las migraciones se aplican solas al actualizar.
- **Frontend:** HTML, CSS y JavaScript sin compilar ni librerías. Gráficas en SVG propio.
- **PWA:** manifest, service worker (la interfaz carga aunque falle la red) e iconos para Android e iOS.

---

## Instalación

### Requisitos

- **PHP 8.1 o superior** con la extensión **pdo_sqlite** (viene activada en casi todos los hostings).
- **SQLite 3.24 o superior** (el de cualquier PHP actual).
- Un servidor web que respete los ficheros **`.htaccess`** (Apache o LiteSpeed, como en la mayoría de hostings compartidos). Con nginx hay que bloquear a mano las carpetas `datos/` y `tools/` (ver más abajo).
- **HTTPS**, recomendado: es necesario para instalar la app en el móvil y para que funcione el service worker.
- No hace falta base de datos MySQL ni Composer.

### 1. Descargar

Descarga el repositorio (botón **Code → Download ZIP** en GitHub, o `git clone`). La aplicación es la carpeta **`app/`**; el resto (README y capturas) no hace falta subirlo.

### 2. Subir la aplicación al servidor

Sube **el contenido** de `app/` a la carpeta pública de tu hosting (`htdocs/`, `public_html/`, `www/`…) por FTP o con el gestor de archivos. Puede ir en la raíz del dominio o en una subcarpeta (por ejemplo `/gallinero/`): todas las rutas son relativas.

Debe quedar así:

```
htdocs/
├── index.html
├── manifest.webmanifest
├── sw.js
├── .htaccess
├── api/
├── css/  js/  icons/  img/
├── datos/        ← aquí se guardará la base de datos (protegida con .htaccess)
└── tools/        ← script para crear el primer usuario (protegido con .htaccess)
```

> Los ficheros que empiezan por punto (`.htaccess`) a veces no se ven en el cliente FTP: comprueba que se han subido, sobre todo `datos/.htaccess`.

La carpeta `datos/` tiene que tener **permiso de escritura** para PHP (en la mayoría de hostings ya lo tiene; si no, ponle permisos 755 o 775).

### 3. Crear el primer administrador

Una instalación nueva no tiene usuarios, así que el primero se crea con el script `tools/crear_usuario.php`. Pide la contraseña dos veces (mínimo 8 caracteres) y crea el usuario como administrador.

**Si tu servidor tiene terminal (SSH o VPS):**

```bash
cd /ruta/a/htdocs
php tools/crear_usuario.php "Ana"
```

**Si tu hosting no tiene terminal (InfinityFree y otros gratuitos):** créalo en tu ordenador y sube la base de datos.

1. Instala PHP en tu ordenador (en Windows, por ejemplo, con [XAMPP](https://www.apachefriends.org/)).
2. Desde la carpeta `app/` del repositorio, ejecuta:
   ```bash
   php tools/crear_usuario.php "Ana"
   ```
   Se crea el fichero `app/datos/ponedero.db` con el usuario.
3. Sube ese fichero a `datos/ponedero.db` en el servidor.

El resto de la familia se da de alta después desde la propia app, en **Ajustes → Administración → + Nuevo**.

### 4. Comprobar que los datos están protegidos

Abre en el navegador `https://tu-dominio/datos/ponedero.db`. Tiene que dar **403 Prohibido** (o 404). Si se descarga el fichero, el servidor no está aplicando los `.htaccess`: no uses la instalación hasta corregirlo (ver nginx abajo o consulta a tu hosting).

### 5. Entrar y configurar

1. Abre `https://tu-dominio/` y entra con el administrador.
2. En **Ajustes** revisa: precios por docena (Ventas), categorías de gasto y ubicación del gallinero (Gallinero) y las reglas del juego (Gamificación).
3. Da de alta al resto de la familia en **Administración**.

### 6. Instalar la app en el móvil

- **Android (Chrome):** menú ⋮ → **Instalar aplicación** (o «Añadir a pantalla de inicio»).
- **iPhone (Safari):** botón Compartir → **Añadir a pantalla de inicio**.

### Probarla en tu ordenador

Con PHP instalado, desde la carpeta del repositorio:

```bash
php app/tools/crear_usuario.php "Ana"
php -S localhost:8000 -t app
```

y abre <http://localhost:8000>. (El servidor integrado de PHP no aplica los `.htaccess`: úsalo solo para probar.)

### Notas para algunos servidores

- **nginx:** añade al bloque `server` algo así para que nadie pueda descargar la base de datos ni ejecutar los scripts:
  ```nginx
  location ^~ /datos/ { deny all; }
  location ^~ /tools/ { deny all; }
  ```
- **Datos fuera de la carpeta pública (opcional, más seguro):** si tu servidor lo permite, puedes guardar la base de datos fuera de la web cambiando la ruta en `api/config.php`:
  ```php
  define('PONEDERO_DIR_DATOS', '/ruta/fuera/de/la/web/datos');
  ```
- **InfinityFree:** funciona tal cual. A veces su servidor devuelve errores 502 momentáneos cuando va cargado; para evitarlo, la app hace como mucho dos peticiones a la vez, reintenta sola las lecturas y, si falla la carga de la página, abre la última versión guardada. Si su página anti-bots llega en lugar de un fichero de la app, la app no la guarda y se recarga sola una vez.

---

## Actualizar a una versión nueva

1. **Haz antes una copia** desde **Ajustes → Copias de seguridad → Descargar copia**.
2. Sube los ficheros nuevos de `app/` **sin borrar ni sobrescribir la carpeta `datos/`** del servidor: ahí están la base de datos, las sesiones y las copias automáticas.
3. Recarga la app. Si hay cambios en la base de datos, se aplican solos.

Si algo sale mal, restaura la copia desde **Ajustes → Copias de seguridad**. Si la app no arranca, sube la copia por FTP como `datos/ponedero.db`.

---

## Estructura del proyecto

```
app/
├── index.html            Página única: arranque, login, cabecera, menú y vista
├── manifest.webmanifest  PWA: nombre, iconos y accesos directos «Apuntar huevos» y «Añadir autoconsumo»
├── sw.js                 Service worker (la interfaz carga aunque falle la red; los datos nunca se cachean)
├── .htaccess             Cabeceras para que el navegador compruebe siempre si hay versión nueva
├── api/
│   ├── comun.php         Conexión, esquema y migraciones, sesión, validación y utilidades JSON
│   ├── config.php        Carpeta de datos (por defecto, app/datos)
│   ├── auth.php          Login, sesión, avatar, contraseña, preferencias y «entrar como»
│   ├── puestas.php       Recogidas
│   ├── ventas.php  entradas.php  pedidos.php  autoconsumo.php  compradores.php
│   ├── stock_lib.php  prevision_lib.php   Reglas de stock y previsiones
│   ├── revision.php  revision_lib.php   Revisión de stock
│   ├── tareas.php  tareas_lib.php   Tareas periódicas del gallinero
│   ├── compradores_lib.php   Compradores internos (autoconsumo y descartes)
│   ├── gastos.php  categorias.php  sacos.php  sacos_lib.php
│   ├── informes.php      Resumen, calendario, balance, gastos y compradores
│   ├── juego.php  juego_lib.php   Ranking, medallas, trofeos, rachas, apuestas y huevo de oro
│   ├── ajustes.php  usuarios.php
│   └── copia.php  copias_lib.php  Copias de seguridad y restauración (copia_remota.php: descarga con token)
├── js/                   Interfaz: módulos ES sin compilar; cada uno declara de quién depende
│   ├── app.js            Arranque, acciones y eventos: une las pantallas
│   ├── nucleo/           Utilidades, API, estado, router, sesión, componentes y gráficas
│   ├── comun/            Diálogos y piezas que comparten varias pantallas
│   ├── pantallas/        Una por vista
│   └── arcade.js  arcade-granja.js  matter.min.js   Minijuegos (se cargan al jugar)
├── css/styles.css
├── icons/  img/          Iconos de la app y banner
├── datos/                Base de datos, sesiones y copias (no se sirve por web)
└── tools/crear_usuario.php   Crear el primer administrador (solo por línea de comandos)
```

---

## Seguridad

- Contraseñas guardadas con `password_hash` (bcrypt/argon según PHP).
- Sesiones con cookie `HttpOnly`, `SameSite=Strict` y `Secure` bajo HTTPS; duran 30 días.
- Protección CSRF: toda petición que modifica datos exige una cabecera propia que solo envía la app.
- Límite de intentos de login por IP (10 fallos en 15 minutos; en IPv6, por bloque /64). Una IP bloqueada no impide entrar desde otra.
- Los permisos se comprueban en el servidor: ventas, gastos, informes y configuración solo para administradores.
- La base de datos, las sesiones y las copias están en `datos/`, bloqueada con `.htaccess`.

---

## Desarrollo

- Los tests de las reglas de negocio se ejecutan desde la raíz con `php tests/ejecutar.php`. No tocan tus datos ni necesitan dependencias, salvo Node (20 o posterior) para comprobar los módulos de `app/js` y Chromium para las pantallas (unos 15 s; con `--rapido` no se abren, y si no hay Chromium avisa).
- No hay paso de compilación: se edita y se recarga.
- Para que los móviles reciban una versión nueva de la interfaz, sube el número de versión `N` en tres sitios:
  - `index.html`: `css/styles.css?v=N` y `js/app.js?v=N`;
  - `sw.js`: las mismas dos rutas en `SHELL`;
  - `sw.js`: `CACHE = 'ponedero-vN'`.
- Los módulos de `js/nucleo`, `js/comun` y `js/pantallas` no llevan versión: el navegador comprueba siempre si han cambiado. Si añades uno, ponlo en `index.html` (`modulepreload`) y en `SHELL` de `sw.js`; el test avisa si falta.
- Los cambios en la base de datos van en `crear_esquema()` (`api/comun.php`) y deben ser idempotentes: comprobar si la columna existe antes de hacer `ALTER TABLE`. Después hay que **subir `ESQUEMA_VERSION`** en 1: el esquema solo se revisa cuando la versión guardada en la base de datos (`PRAGMA user_version`) no coincide, para no cargar el servidor en cada petición.
- Internamente parte del código conserva el nombre original del proyecto, «ponedero» (cookie, cabecera CSRF, caché del service worker y nombre del fichero de la base de datos).
