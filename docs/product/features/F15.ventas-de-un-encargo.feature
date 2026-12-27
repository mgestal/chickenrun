# Alcance del producto: [Brief](../product.brief.md#alcance)
# Código: ventas.php (encargo_fecha, encargo_nota), pedidos.php, js/comun/salidas.js (fila y ventana) y js/comun/encargos.js.
# Cambia este fichero antes que el código. Sigue vigente después de la entrega.

@F15
Feature: Ventas que vienen de un encargo
  Como administrador
  quiero ver en cada venta si viene de un encargo
  para no tener los entregados repetidos en otra lista

  Rule: La venta debe decir de qué encargo viene, y los entregados no se deben repetir en otra lista

    @F15-S1
    Scenario: Entregar un encargo
      Given la vecina encargó 12 huevos hace 4 días con la nota «Para el lunes»
      When Ana entrega el encargo hoy
      Then la venta dice que viene de un encargo de hace 4 días, con su nota
      And una venta hecha sin encargo no dice nada

    @F15-S2
    Scenario: La tarjeta Encargos solo tiene los pendientes
      Given hay un encargo pendiente y otro entregado
      When Ana abre Salidas
      Then la tarjeta «Encargos» muestra solo el pendiente
      And «Ver todos los encargos» muestra los dos
