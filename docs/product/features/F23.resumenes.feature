# Alcance del producto: [Brief](../product.brief.md#alcance)
# Código: resumen_anio() y mes_comparacion() en api/anio_lib.php, js/comun/resumen.js, informes.php?tipo=anio, js/comun/anio.js y js/pantallas/informes.js.
# Cambia este fichero antes que el código. Sigue vigente después de la entrega.

@F23
Feature: Resúmenes del mes y del año
  Como miembro de la familia
  quiero ver en un sitio cómo fue el mes y cómo fue el año
  para recordarlo juntos y compararlo con el año anterior

  Rule: Los resúmenes deben estar en Informes y los debe ver toda la familia; el dinero y los compradores, solo los administradores

    @F23-S1
    Scenario: El resumen del mes y el del año, juntos
      When Ana abre la pestaña «Resúmenes» de Informes
      Then ve los botones del mes en curso y del anterior, que abren el resumen del mes
      And debajo ve el año: huevos, destino, dinero, gallinero y familia
      And en Juegos ya no está el resumen del mes

    @F23-S2
    Scenario: Quien no es administrador
      When Leo abre Informes
      Then solo ve los resúmenes, sin las demás pestañas
      And el año no lleva dinero ni compradores, tampoco en la respuesta del servidor

    @F23-S3
    Scenario: Cambiar de año
      When Ana pulsa ‹ junto al año
      Then ve el resumen del año anterior
      And no puede ir más allá del primer año con datos ni del año en curso

    @F23-S10
    Scenario: El resumen del mes, hasta el primer mes con huevos
      Given la primera recogida, con o sin autor, es de noviembre
      When una persona retrocede con ‹ en el resumen del mes
      Then llega hasta noviembre y ahí ‹ se desactiva
      And hacia delante llega hasta el mes en curso

  Rule: Un año debe contar solo lo suyo; el año en curso, hasta hoy

    @F23-S4
    Scenario: Los récords del año
      Given el mejor día de siempre fue en 2024 y el mejor de 2025 fue el 2 de marzo
      When Leo pide el resumen de 2025
      Then el mejor día es el 2 de marzo
      And el total y los meses solo suman los huevos de 2025
      And la media por día cuenta desde la primera recogida hasta la última

    @F23-S11
    Scenario: Los peores, junto a los mejores
      Given en 2025 hubo días sin huevos y las recogidas empezaron a mitad de una semana y de un mes
      When una persona abre 2025
      Then ve en dos columnas el mejor y el peor día, semana y mes
      And un día sin recogidas entre la primera y la última cuenta como 0 huevos
      And para el peor solo compiten los días, semanas y meses enteros y terminados
      And si no hay al menos dos que comparar, no se dice cuál es el peor

    @F23-S5
    Scenario: Quién recogió más y quién ganó más apuestas
      Given en 2025 Leo recogió más que Ana y ganó una apuesta de un día y una semana
      When una persona pide el resumen de 2025
      Then Leo es el primero en huevos y en apuestas ganadas
      And no cuentan las apuestas de otros años

    @F23-S6
    Scenario: El día más frío, el más caluroso y el más lluvioso
      When una persona abre el año
      Then ve el día con la mínima más baja, el de la máxima más alta y el de más lluvia, desde que hay recogidas, y de dónde salen los datos
      And si falta el tiempo de más de un día, dice de cuántos días las hay

    @F23-S7
    Scenario: En enero se abre el año que acaba de terminar
      Given es 10 de enero de 2026 y hay recogidas de 2025
      When una persona abre los resúmenes
      Then ve 2025
      And desde el 1 de febrero ve 2026

    @F23-S14
    Scenario: Adónde fueron los huevos propios
      Given en 2025 salieron huevos propios y recibidos
      When una persona abre 2025
      Then ve una barra con todo lo que salió y otra solo con los propios
      And si no salieron recibidos, solo hay una barra

  Rule: El dinero se debe poder ver con el inmovilizado y sin él, y separar lo vendido de cada origen

    @F23-S12
    Scenario: Incluir o no el inmovilizado
      Given este año se compró inmovilizado, que se amortiza en varios años
      When Ana abre el año por primera vez
      Then los gastos y el balance no cuentan esa compra, ni el coste de la docena su amortización
      And con el interruptor «Incluir inmovilizado» sí cuentan, y la app lo recuerda
      And la comparación con el año anterior usa la misma elección

    @F23-S13
    Scenario: Ventas de huevos propios y de recibidos
      Given se vendieron huevos propios y recibidos
      When Ana abre el año
      Then ve cuánto se ingresó por cada origen, y la suma es el total de ingresos

  Rule: La comparación con el año anterior debe ser entre periodos iguales

    @F23-S8
    Scenario: El mismo tramo del año anterior
      Given hay datos desde el 1 de enero del año anterior
      When una persona abre el año en curso
      Then los totales se comparan con los del año anterior hasta este mismo día

    @F23-S9
    Scenario: El año anterior está incompleto
      Given las recogidas empezaron a apuntarse el 1 de julio de 2024
      When una persona abre 2025
      Then solo se comparan las medias, no los totales
      And se dice desde cuándo hay datos

  Rule: El resumen de cada mes se debe comparar con el mes anterior, entre días iguales

    @F23-S15
    Scenario: Un mes terminado, frente al anterior
      Given hay recogidas desde antes del mes anterior
      When una persona abre el resumen de un mes terminado
      Then ve, de los dos meses enteros, los huevos, la media al día y por gallina, los vendidos y los comidos en casa, y cuánto cambian
      And solo los administradores ven también ingresos, gastos y balance, sin el inmovilizado

    @F23-S16
    Scenario: El mes en curso, frente a los mismos días del anterior
      Given hoy ya se apuntaron huevos
      When una persona abre el resumen del mes en curso
      Then se compara con el mes anterior hasta el mismo día, o entero si es más corto
      And si hoy aún no hay huevos apuntados, se compara hasta ayer

    @F23-S17
    Scenario: El mes anterior está incompleto
      Given las recogidas empezaron a apuntarse el 9 de noviembre
      When una persona abre el resumen de diciembre
      Then solo se comparan las medias, no los totales ni el dinero
      And el resumen de noviembre no lleva comparación
