# Alcance del producto: [Brief](../product.brief.md#alcance)
# Código: gallinas_lib.php (lotes_gallinas), gallinas.php (?lotes=1) y js/comun/gallinas.js (htmlEdadGallinas), en Informes → Gallinas.
# Cambia este fichero antes que el código. Sigue vigente después de la entrega.

@F18
Feature: Edad de las gallinas por lotes
  Como administrador
  quiero ver cuánto tiempo tiene cada lote de gallinas
  para saber cuándo bajará la puesta y tocará renovarlas

  Rule: Cada alta del censo debe ser un lote, y su edad se debe contar desde la compra apuntada en Gastos

    @F18-S1
    Scenario: El censo inicial con su compra en Gastos
      Given un gasto de la categoría Gallinas de hace 100 días, apuntado en Gastos
      And el censo inicial de 8 gallinas, de hace 60 días
      When Ana pide los lotes
      Then hay un lote de 8 gallinas que se cuenta desde hace 100 días

    @F18-S2
    Scenario: Un alta sin compra apuntada
      Given el censo inicial de 8 gallinas, de hace 60 días, y ningún gasto de gallinas
      When Ana pide los lotes
      Then el lote se cuenta desde el alta, hace 60 días

    @F18-S3
    Scenario: Dos lotes y una baja
      Given 6 gallinas compradas hace 300 días y 3 hace 50, y una baja hace 10 días
      When Ana pide los lotes
      Then quedan 5 gallinas del primer lote y 3 del segundo, porque la baja se resta del lote más antiguo
      And un lote sin gallinas no sale

    @F18-S4
    Scenario: La tarjeta en Informes
      When Ana abre Informes → Gallinas
      Then ve la edad de cada lote, sus gallinas y desde cuándo se cuenta
