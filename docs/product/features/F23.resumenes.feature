# Alcance del producto: [Brief](../product.brief.md#alcance)
# Código: resumen_anio() en api/anio_lib.php, informes.php?tipo=anio, js/comun/anio.js y js/pantallas/informes.js.
# Cambia este fichero antes que el código. Sigue vigente después de la entrega.

@F23
Feature: Resúmenes del mes y del año
  Como miembro de la familia
  quiero ver en un sitio cómo fue el mes y cómo fue el año
  para recordarlo juntos y compararlo con el año anterior

  Rule: Los resúmenes deben estar en Informes y los debe ver toda la familia; el dinero, los compradores y las notas del diario, solo los administradores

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
      And el año no lleva dinero, compradores ni notas del diario, tampoco en la respuesta del servidor

    @F23-S3
    Scenario: Cambiar de año
      When Ana pulsa ‹ junto al año
      Then ve el resumen del año anterior
      And no puede ir más allá del primer año con datos ni del año en curso

  Rule: Un año debe contar solo lo suyo; el año en curso, hasta hoy

    @F23-S4
    Scenario: Los récords del año
      Given el mejor día de siempre fue en 2024 y el mejor de 2025 fue el 2 de marzo
      When Leo pide el resumen de 2025
      Then el mejor día es el 2 de marzo
      And el total y los meses solo suman los huevos de 2025
      And la media por día cuenta desde la primera recogida hasta la última

    @F23-S5
    Scenario: Quién recogió más y quién ganó más apuestas
      Given en 2025 Leo recogió más que Ana y ganó una apuesta de un día y una semana
      When una persona pide el resumen de 2025
      Then Leo es el primero en huevos y en apuestas ganadas
      And no cuentan las apuestas de otros años

    @F23-S6
    Scenario: El día más frío y el más caluroso
      When una persona abre el año
      Then ve el día con la mínima más baja y el día con la máxima más alta, desde que hay recogidas, y de dónde salen los datos
      And si faltan temperaturas de más de un día, dice de cuántos días las hay

    @F23-S7
    Scenario: En enero se abre el año que acaba de terminar
      Given es 10 de enero de 2026 y hay recogidas de 2025
      When una persona abre los resúmenes
      Then ve 2025
      And desde el 1 de febrero ve 2026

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
