# Alcance del producto: [Brief](../product.brief.md#alcance)
# Código: htmlDestinoHuevos() en js/pantallas/salidas.js y el flujo en js/comun/flujo.js, con los datos del balance (informes.php).
# Cambia este fichero antes que el código. Sigue vigente después de la entrega.

@F22
Feature: Porcentaje de huevos vendidos
  Como administrador
  quiero ver qué parte de los huevos propios y de los recibidos se vende
  para saber cuántos se regalan, se comen, se tiran o se quedan en casa

  Rule: El porcentaje es sobre los huevos que hubo en el periodo: los que había al empezar más los que entraron

    @F22-S1
    Scenario: Vendidos propios y recibidos
      Given en el periodo hubo huevos propios y recibidos, y algunos propios se vendieron
      When Ana abre Salidas
      Then ve qué porcentaje de los propios se vendió, y cuántos son del total
      And ve aparte qué porcentaje se vendió de los que ya han salido de casa
      And ve lo mismo de los recibidos
      And la tarjeta está antes de «Evolución»

    @F22-S2
    Scenario: Un periodo sin huevos recibidos
      Given en el periodo no hubo huevos recibidos
      When Ana abre Salidas
      Then solo ve el porcentaje de los propios

  Rule: El flujo debe enseñar todos los huevos del periodo: los que entran por la izquierda son los que salen o siguen en casa por la derecha

    @F22-S3
    Scenario: El flujo de los huevos
      Given en el periodo hubo huevos propios y recibidos, con ventas, regalos y autoconsumo
      When Ana abre Salidas
      Then debajo de las barras ve un flujo desde «En casa al empezar», «Puestos» y «Recibidos» hasta cada destino
      And pasa por propios y recibidos, y los dos lados suman lo mismo
      And al tocar una rama ve cuántos huevos son

    @F22-S4
    Scenario: El flujo sin huevos recibidos
      Given en el periodo no hubo huevos recibidos
      When Ana abre Salidas
      Then el flujo no enseña ninguna rama de recibidos
