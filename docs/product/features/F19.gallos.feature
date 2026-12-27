# Alcance del producto: [Brief](../product.brief.md#alcance)
# Código: gallinas_lib.php (gallos, gallos_en), gallos.php, sacos_lib.php (conversion_pienso), diario_lib.php y js/comun/gallos.js, en Puestas e Informes → Gallinas.
# Cambia este fichero antes que el código. Sigue vigente después de la entrega.

@F19
Feature: Gallos en el censo
  Como administrador
  quiero apuntar los gallos aparte de las gallinas
  para saber cuáles hay sin falsear la puesta

  Rule: Un gallo no debe contar como gallina

    @F19-S1
    Scenario: Apuntar un gallo
      Given hay 8 gallinas
      When Ana apunta el gallo «Bruno», que llegó hace 10 días
      Then sigue habiendo 8 gallinas y la tasa de puesta no cambia
      And el gallo sale con su nombre y su fecha de llegada

  Rule: Un gallo debe contar en el pienso, porque también come

    @F19-S2
    Scenario: Gramos de pienso por ave
      Given un saco de 10 kg que dura 10 días, 9 gallinas y 1 gallo
      When Ana abre Informes → Gallinas
      Then se comen 100 g por ave y día

    @F19-S3
    Scenario: Un gallo que ya no está
      Given el gallo «Bruno» llegó hace 9 días y es baja desde hace 4
      When Ana abre Informes → Gallinas
      Then solo cuenta en el pienso los 5 días que estuvo
      And el diario tiene su llegada y su baja

    @F19-S4
    Scenario: Fechas imposibles
      When Ana apunta un gallo que llega mañana, o con la baja antes de la llegada
      Then la app no lo guarda y explica por qué

  Rule: Todos deben ver los gallos, pero solo los administradores los cambian

    @F19-S5
    Scenario: Un usuario que no es administrador
      Given el gallo «Bruno»
      When Leo abre Puestas
      Then lo ve
      But no puede apuntar, corregir ni borrar gallos

    @F19-S6
    Scenario: Del formulario a las tarjetas
      When Ana pulsa «+ Gallo» en Puestas y guarda «Bruno»
      Then la tarjeta Gallinas lo muestra con el tiempo que lleva en casa
      And Informes → Gallinas muestra su edad
      When Ana lo borra
      Then ya no sale
