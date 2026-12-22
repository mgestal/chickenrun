# Alcance del producto: [Brief](../product.brief.md#alcance)
# Reglas: informes.php?tipo=balance, sacos_lib.php (costes_periodo) y la tarjeta de Informes. Camino sin Spec.
# Cada Escenario es parte del contrato de comportamiento.

@F02
Feature: Coste de los huevos propios por docena
  Como administrador
  quiero ver cuánto cuesta cada docena propia con los gastos repartidos por consumo
  para decidir el precio de venta y saber si el gallinero sale a cuenta

  @F02-S1
  Scenario: Costes de producción con un saco repartido por días
    Given la categoría Pienso tiene una duración por saco de 30 días y no hay sacos terminados
    And un saco de pienso de 30 € abierto el 1 de diciembre
    And no hay otros gastos
    And las gallinas ponen 120 huevos del 1 al 10 de diciembre
    When el administrador abre Informes del 1 al 10 de diciembre
    Then el coste según consumo es 10 €
    And «Costes producción» es 1,00 € por docena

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

  @F02-S4
  Scenario: El interruptor «Sin amortización» quita el inmovilizado
    Given un comedero de 365 € con 1 año de vida útil, comprado el 1 de diciembre
    And las gallinas ponen 120 huevos del 1 al 10 de diciembre y no hay otros gastos
    When el administrador activa «Sin amortización»
    Then «Costes producción» es 0,00 € por docena
    And sin el interruptor es 1,00 € por docena

  @F02-S5
  Scenario: Las explicaciones están plegadas
    Given el administrador no ha abierto antes las explicaciones
    When abre Informes
    Then las fórmulas de las tarjetas y la lista de explicaciones no se ven
    And al pulsar «Ver explicaciones» se ven, y la app lo recuerda

  @F02-S6
  Scenario: El balance sin amortización quita el inmovilizado
    Given un comedero de 365 € con 1 año de vida útil, comprado el 1 de diciembre
    And no hay otros gastos ni ingresos del 1 al 10 de diciembre
    When el administrador activa «Sin amortización» en la tarjeta Balance
    Then el balance según consumo es 0,00 €
    And la caja es 0,00 €
    And sin el interruptor son − 10,00 € y − 365,00 €
