# Alcance del producto: [Brief](../product.brief.md#alcance)
# Código: stock_lib.php (stock_total, stock_simular, comprobar_origen).
# Cambia este fichero antes que el código. Sigue vigente después de la entrega.

@F01
Feature: Stock por origen y antigüedad
  Como administrador
  quiero que cada salida se lleve los huevos de su origen y de la antigüedad elegida
  para saber qué huevos quedan, de quién son y lo frescos que están

  Rule: El stock debe ser las recogidas más los recibidos menos las salidas, hasta hoy

    @F01-S5
    Scenario: Los descartes restan stock pero no son ventas
      Given hay 12 huevos propios en el stock
      When el administrador apunta un descarte de 3 huevos fuera de fecha preferente
      Then el stock es de 9 huevos
      And el balance cuenta 3 huevos descartados y 0 vendidos

  Rule: Una salida debe llevarse los huevos más antiguos, salvo que sea autoconsumo o se elija otra antigüedad

    @F01-S1
    Scenario: Una venta se lleva por defecto los huevos propios más antiguos
      Given hay 6 huevos propios del 1 de diciembre y 6 huevos propios del 10 de diciembre
      When el administrador apunta una venta de 6 huevos con los valores por defecto
      Then la venta sale con los 6 huevos del 1 de diciembre
      And en el stock quedan los 6 huevos del 10 de diciembre

    @F01-S2
    Scenario: El autoconsumo se lleva por defecto los huevos más recientes
      Given hay 6 huevos propios del 1 de diciembre y 6 huevos propios del 10 de diciembre
      When una persona apunta un autoconsumo de 6 huevos con los valores por defecto
      Then el autoconsumo sale con los 6 huevos del 10 de diciembre

  Rule: Una salida se debe guardar sin completar solo si hay huevos bastantes de su origen

    @F01-S3
    Scenario: Sin huevos bastantes de un origen y sin completar, la salida no se guarda
      Given hay 4 huevos propios y 12 huevos recibidos en el stock
      When el administrador apunta una venta de 6 huevos propios sin marcar «Completar»
      Then la API responde con el código 409 y dice cuántos huevos propios hay
      And la venta no se guarda

    @F01-S4
    Scenario: Con «Completar», la salida toma lo que falta del otro origen
      Given hay 4 huevos propios y 12 huevos recibidos en el stock
      When el administrador apunta una venta de 6 huevos propios y marca «Completar»
      Then la venta sale con 4 huevos propios y 2 huevos recibidos

  Rule: Una salida mixta se debe guardar solo si las dos partes están en el stock

    @F01-S6
    Scenario: Una salida mixta lleva el reparto que se elige
      Given hay 10 huevos propios y 6 huevos recibidos en el stock
      When el administrador apunta una venta de 12 huevos con origen «Ambos» y 8 propios
      Then la venta sale con 8 huevos propios y 4 huevos recibidos
      And en el stock quedan 2 huevos propios y 2 recibidos

    @F01-S7
    Scenario: Una salida mixta no se guarda si una parte no está en el stock
      Given hay 10 huevos propios y 2 huevos recibidos en el stock
      When el administrador apunta una venta de 12 huevos con origen «Ambos» y 8 propios
      Then la API responde con el código 409 y dice cuántos huevos recibidos hay
      And la venta no se guarda
