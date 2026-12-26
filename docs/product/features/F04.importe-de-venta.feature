# Alcance del producto: [Brief](../product.brief.md#alcance)
# Código: comun.php (total_venta), ventas.php.
# Cambia este fichero antes que el código. Sigue vigente después de la entrega.

@F04
Feature: Importe de una venta
  Como administrador
  quiero que la app calcule el importe de cada venta
  para no hacer cuentas y tener siempre los ingresos bien

  Rule: El servidor debe calcular el importe: huevos × precio por docena ÷ 12, redondeado al céntimo

    @F04-S1
    Scenario: Una venta que no llega a la docena
      Given un precio de 3,50 € por docena
      When el administrador apunta una venta de 10 huevos
      Then el importe es 2,92 €

  Rule: Un regalo, un autoconsumo y un descarte deben tener importe cero

    @F04-S2
    Scenario: Un regalo no genera ingresos
      Given un precio de 3,50 € por docena
      When el administrador apunta un regalo de 12 huevos
      Then el importe es 0,00 €
