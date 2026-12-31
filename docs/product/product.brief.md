# Chicken Run — Brief

> Este brief define quién usa Chicken Run y qué tiene que hacer el producto.

Chicken Run es una app web (PWA) para llevar un gallinero familiar. Registra los huevos, las salidas, los gastos y el stock. También convierte la recogida de huevos en un juego familiar.

## Contexto

### Usuarios

- **Administradores** (1 o 2 adultos): apuntan ventas, regalos, gastos y encargos. Leen informes de coste. Configuran la app y gestionan usuarios.
- **Usuarios** (el resto de la familia, también niños): apuntan las recogidas y el autoconsumo desde el móvil. Juegan: ranking, medallas, apuestas y Arcade.

### Problema

La familia no sabía cuántos huevos ponían las gallinas, cuántos había en casa ni si el gallinero salía a cuenta. Las notas en papel se perdían. Nadie quería apuntar las recogidas.

### Intención

Cada recogida, salida y gasto queda apuntado en el momento, desde el móvil. Con eso la app calcula el stock, la frescura y el coste real de cada docena. El juego hace que todos quieran apuntar.

## Funciones

Lo que hace Chicken Run hoy. Sin enlace, el comportamiento aún no está especificado: añade su Feature cuando cambies esa función.

- [Stock por origen y antigüedad, con frescura](features/F01.stock-por-origen.feature)
- [Coste por docena, con sacos e inmovilizado repartidos por días](features/F02.coste-por-docena.feature)
- [Minijuegos Arcade con récords y medallas](features/F03.records-arcade.feature)
- [Importe de las ventas](features/F04.importe-de-venta.feature)
- [Ranking y puntos de las apuestas](features/F05.ranking-y-apuestas.feature)
- [Tareas del gallinero con recordatorio](features/F06.tareas-del-gallinero.feature)
- [Revisión de stock](features/F07.revision-de-stock.feature)
- [Gráficas de puesta con los hitos del gallinero](features/F08.graficas-de-puesta.feature)
- [Récords de puesta](features/F09.records-de-puesta.feature)
- [Notas del diario en el calendario](features/F10.notas-en-el-calendario.feature)
- [Relación de la puesta con el tiempo](features/F11.puesta-y-tiempo.feature)
- [Cambiar el nombre propio](features/F12.nombre-de-usuario.feature)
- [Gasto diario](features/F13.gasto-diario.feature)
- [Enlace y etiqueta de la huevera](features/F14.enlace-de-la-huevera.feature)
- [Ventas que vienen de un encargo](features/F15.ventas-de-un-encargo.feature)
- [Pantallas con pestañas](features/F16.pantallas-con-pestanas.feature)
- [Ficha del comprador](features/F17.ficha-del-comprador.feature)
- [Edad de las gallinas por lotes](features/F18.edad-de-las-gallinas.feature)
- [Gallos en el censo](features/F19.gallos.feature)
- [Notas del gallinero](features/F20.notas.feature)
- [Totales en docenas](features/F21.totales-en-docenas.feature)
- [Porcentaje de huevos vendidos](features/F22.huevos-vendidos.feature)
- [Resúmenes del mes y del año](features/F23.resumenes.feature)
- [El gallinero en el mapa](features/F24.mapa-del-gallinero.feature)
- Recogidas con autor, hora y observaciones. Censo de gallinas y tasa de puesta.
- Huevos recibidos de otras personas, separados de los propios.
- Salidas: ventas, regalos, autoconsumo y descartes. Encargos con previsión.
- Gastos por categoría y almacén, con aviso para comprar pienso.
- Informes: balance, acumulado del año, índice de conversión, frescura y compradores.
- Puesta comparada con la temperatura y la luz.
- Calendario y diario del gallinero.
- Medallas, apuestas diarias y semanales, bot rival y huevo de oro.
- Copias de seguridad automáticas, restauración y descarga con token.

## Alcance

Los objetivos y las funciones previstas están en el [roadmap](../../ROADMAP.md). Los términos del negocio están en el [glosario](glossary.md).

### Fuera del alcance

- Cobros, facturas e impuestos. La app no registra si una venta está pagada.
- Varios gallineros o varias familias en una instalación.
- Acceso público o tienda para compradores.
- Notificaciones push.
