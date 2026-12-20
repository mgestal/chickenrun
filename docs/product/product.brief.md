# Chicken Run — Brief

> Este brief define quién usa Chicken Run y qué tiene que hacer el producto.

Chicken Run es una app web (PWA) para llevar un gallinero familiar. Registra los huevos, las salidas, los gastos y el stock. También convierte la recogida de huevos en un juego familiar.

## Contexto

### Usuarios

- **Administradores** (1 o 2 adultos): apuntan ventas, regalos, gastos y encargos. Leen informes de coste. Configuran la app y gestionan usuarios.
- **Usuarios** (el resto de la familia, también niños): apuntan las recogidas y el autoconsumo desde el móvil. Juegan: ranking, medallas, apuestas y Arcade.

### Problema

La familia no sabía cuántos huevos ponían las gallinas, cuántos había en casa ni si el gallinero salía a cuenta. Las notas en papel se perdían. Nadie quería apuntar las recogidas.

## Intención del producto

Cada recogida, salida y gasto queda apuntado en el momento, desde el móvil. Con eso la app calcula el stock, la frescura y el coste real de cada docena. El juego hace que todos quieran apuntar.

### Medida de éxito

- Todas las recogidas del día tienen autor (objetivo: 100 % desde el 4 dic 2026).
- El stock de la app coincide con los huevos de casa (diferencia 0 en la revisión mensual).

## Alcance

Las prioridades están en el [roadmap](../../ROADMAP.md).

### Dentro del alcance

- Recogidas con autor, hora y observaciones. Censo de gallinas y tasa de puesta.
- Huevos recibidos de otras personas, separados de los propios.
- Salidas: ventas, regalos, autoconsumo y descartes. Encargos con previsión.
- Stock por origen y por antigüedad, con frescura.
- Gastos, sacos que se reparten por días e inmovilizado que se amortiza.
- Informes: balance, coste por docena, acumulado del año, frescura, compradores y puestas frente al tiempo.
- Calendario y diario del gallinero.
- Juego: ranking, medallas, apuestas diarias y semanales, bot rival, huevo de oro y minijuegos Arcade.
- Copias de seguridad automáticas, restauración y descarga con token.
- Funciona en hosting PHP compartido y gratuito, sin terminal ni cron.

### Fuera del alcance

- Cobros, facturas e impuestos. La app no registra si una venta está pagada.
- Varios gallineros o varias familias en una instalación.
- Acceso público o tienda para compradores.
- Notificaciones push.

## Dominio

Usa el [glosario](glossary.md) para los términos del negocio. Las reglas de cálculo están en el [Blueprint](../programming/programming.blueprint.md#reglas-de-negocio).

## Interfaz de usuario

Mantén el estilo actual cuando cambies una vista: colores por acción en `app/css/styles.css` (`--c-*`), tarjetas y tablas compactas. Ninguna tabla se desplaza a lo ancho en un móvil de 400 px.

## Comportamiento

El comportamiento se especifica como Escenarios en [Features](features/). Los Escenarios son el contrato de comportamiento:

- [F01 Stock por origen](features/F01.stock-por-origen.feature)
- [F02 Coste por docena](features/F02.coste-por-docena.feature)
- [F03 Récords de Arcade](features/F03.records-arcade.feature)
