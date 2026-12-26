# Alcance del producto: [Brief](../product.brief.md#alcance)
# Código: sacos_lib.php (coste_segun_consumo, costes_periodo, coste_acumulado), stock_lib.php (precio_medio_venta, ingresos_ideales), informes.php?tipo=balance|acumulado y las tarjetas de Informes.
# Cambia este fichero antes que el código. Sigue vigente después de la entrega.

@F02
Feature: Coste de los huevos propios por docena
  Como administrador
  quiero ver cuánto cuesta cada docena propia con los gastos repartidos por consumo
  para decidir el precio de venta y saber si el gallinero sale a cuenta

  @F02-S5
  Scenario: Las explicaciones están plegadas
    Given el administrador no ha abierto antes las explicaciones
    When abre Informes
    Then las fórmulas de las tarjetas y la lista de explicaciones no se ven
    And al pulsar «Ver explicaciones» se ven, y la app lo recuerda

  Rule: El precio de un saco se debe repartir por igual entre los días que dura

    @F02-S1
    Scenario: Costes de producción con un saco repartido por días
      Given la categoría Pienso tiene una duración por saco de 30 días y no hay sacos terminados
      And un saco de pienso de 30 € abierto el 1 de diciembre
      And no hay otros gastos
      And las gallinas ponen 120 huevos del 1 al 10 de diciembre
      When el administrador abre Informes del 1 al 10 de diciembre
      Then el coste según consumo es 10 €
      And «Costes producción» es 1,00 € por docena

  Rule: El coste por docena debe ser el coste según consumo entre las docenas propias puestas

    @F02-S2
    Scenario: Los huevos recibidos no cuentan en el denominador
      Given en el periodo hay 120 huevos propios puestos y 60 huevos recibidos
      And el coste según consumo es 10 €
      When el administrador abre Informes del periodo
      Then «Costes producción» es 1,00 € por docena

    @F02-S3
    Scenario: Sin puestas no hay coste por docena
      Given en el periodo no hay huevos puestos
      When el administrador abre Informes del periodo
      Then «Costes producción» muestra «—»

  Rule: El inmovilizado se debe amortizar por igual entre los días de su vida útil

    @F02-S4
    Scenario: El interruptor «Sin amortización» quita el inmovilizado
      Given un comedero de 365 € con 1 año de vida útil, comprado el 1 de diciembre
      And las gallinas ponen 120 huevos del 1 al 10 de diciembre y no hay otros gastos
      When el administrador activa «Sin amortización»
      Then «Costes producción» es 0,00 € por docena
      And sin el interruptor es 1,00 € por docena

    @F02-S6
    Scenario: El balance sin amortización quita el inmovilizado
      Given un comedero de 365 € con 1 año de vida útil, comprado el 1 de diciembre
      And no hay otros gastos ni ingresos del 1 al 10 de diciembre
      When el administrador activa «Sin amortización» en la tarjeta Balance
      Then el balance según consumo es 0,00 €
      And la caja es 0,00 €
      And sin el interruptor son − 10,00 € y − 365,00 €

    @F02-S10
    Scenario: El acumulado del año sin amortización quita el inmovilizado del coste
      Given un comedero que se amortiza a 1 € al día, comprado hoy, y un medicamento de 5 €
      When el administrador activa «Sin amortización» en «Acumulado del año»
      Then el coste acumulado hasta hoy es 5 €
      And sin el interruptor es 6 €

  Rule: Los ingresos si se vendiera todo deben ser los huevos del año al precio medio de lo vendido ese año

    @F02-S7
    Scenario: Los regalos y el autoconsumo no cambian el precio medio
      Given las gallinas ponen 48 huevos y no hay huevos recibidos
      And se venden 12 huevos por 3 €, se regalan 12 y la familia come 6
      When el administrador abre «Acumulado del año»
      Then los ingresos son 3 € y, si se vendiera todo, serían 12 €

    @F02-S8
    Scenario: «Solo huevos propios» decide qué huevos y qué ventas cuentan
      Given las gallinas ponen 24 huevos y se reciben 24
      And se venden 12 huevos propios por 4 € y 12 recibidos por 2 €
      When el administrador abre «Acumulado del año»
      Then si se vendiera todo, los ingresos serían 12 €
      And con «Solo huevos propios» serían 8 €

    @F02-S9
    Scenario: Sin ventas no hay precio medio
      Given las gallinas ponen 48 huevos y este año no hay ventas
      When el administrador abre «Acumulado del año»
      Then la línea «Si se vendiera todo» no se muestra
