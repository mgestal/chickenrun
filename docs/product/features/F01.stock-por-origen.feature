# Alcance del producto: [Brief](../product.brief.md#alcance)
# Código: stock_lib.php (stock_total, stock_simular, stock_por_dia, comprobar_origen), js/pantallas/salidas.js (htmlStockDiario) y js/comun/stock.js.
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

  Rule: Salidas debe enseñar los huevos que había en casa al acabar cada día del periodo, y nunca menos de 30 días

    @F01-S8
    Scenario: El stock de cada día, por origen
      Given hace 9 días se recogieron 6 huevos y hace 5 días se recibieron 12
      And hace 3 días se vendieron 4 huevos propios
      When el administrador pide la rotación de hoy
      Then hace 9 días había 6 propios; hace 5, 6 propios y 12 recibidos; y hoy, 2 propios y 12 recibidos
      And los días sin movimientos repiten los huevos del día anterior
      And no hay ningún día anterior a la primera recogida

    @F01-S9
    Scenario: Un periodo largo se enseña entero
      Given la primera recogida fue hace 50 días
      When el administrador pide la rotación de los últimos 45 días
      Then hay 45 días, y el primero ya cuenta los huevos que había

    @F01-S10
    Scenario: La gráfica, desde la ventana de Stock
      When Ana pulsa el stock en Inicio y después «Ver evolución»
      Then se abre Salidas en «Huevos en casa cada día», con los propios y los recibidos apilados
      And una línea dice los huevos de hoy, el máximo, el mínimo y la media
      And al tocar un día salen sus huevos propios, los recibidos y el total

  Rule: Si hay más de una huevera, la ventana de Stock debe darle a cada una un número distinto

    @F01-S11
    Scenario: Las hueveras del stock, numeradas
      Given hay docenas de huevos propios, sueltos y huevos recibidos
      When Ana abre la ventana de Stock
      Then cada huevera lleva su número en un recuadro, también las de sueltos
      And los recibidos siguen la cuenta de los propios: ningún número se repite
      And el total de hueveras de arriba es el último número
      And si solo hay una huevera, no lleva número
