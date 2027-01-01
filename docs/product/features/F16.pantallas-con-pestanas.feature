# Alcance del producto: [Brief](../product.brief.md#alcance)
# Código: js/app.js (pestañas y vistas que se componen), js/nucleo/router.js, js/nucleo/componentes.js (botones de periodo), js/pantallas/informes.js y js/pantallas/calendario.js.
# Cambia este fichero antes que el código. Sigue vigente después de la entrega.

@F16
Feature: Pantallas con pestañas
  Como administrador
  quiero menos secciones en el menú y pantallas más cortas
  para encontrar antes lo que busco en el móvil

  Rule: El menú debe tener 8 secciones: Almacén va dentro de Gastos y Diario, dentro de Calendario

    @F16-S1
    Scenario: Almacén dentro de Gastos
      When Ana abre Gastos por primera vez
      Then está en «Almacén», la primera pestaña, y ve el gasto diario, los sacos y el inmovilizado
      And en «Compras» ve la lista de gastos y los gastos por categoría
      And las fechas elegidas valen para las dos
      And el menú marca Gastos
      And los enlaces antiguos a Almacén y a Sacos abren esa pestaña

    @F16-S2
    Scenario: Diario dentro de Calendario
      Given el calendario muestra noviembre
      When Ana pulsa «Diario»
      Then ve la página de noviembre del diario
      And al volver a «Mes» sigue en noviembre

    @F16-S3
    Scenario: Quien no es administrador
      When Leo abre el calendario, o un enlace antiguo al Diario o al Almacén
      Then no ve ni la vista Diario ni el Almacén, pero sí las Notas
      And en Informes solo ve los resúmenes (F23)

  Rule: Informes debe tener cuatro pestañas; las tres del periodo elegido salen enteras al imprimir

    @F16-S4
    Scenario: Dinero, Autoconsumo y Gallinas
      When Ana recorre las pestañas de Informes
      Then en Dinero ve el balance, el acumulado del año, el coste por docena y la comparación con el supermercado
      And en Autoconsumo ve los huevos que se comió la familia
      And en Gallinas ve el índice de conversión del pienso
      And las fechas elegidas valen para las tres
      And la cuarta, Resúmenes, no depende de esas fechas

    @F16-S5
    Scenario: Imprimir los informes
      Given Ana está en la pestaña Autoconsumo
      When pulsa «Imprimir / PDF»
      Then el documento lleva las tres pestañas del periodo

    @F16-S6
    Scenario: La temperatura y la luz, para toda la familia
      When Leo o Ana abren Puestas
      Then ven «Puestas, temperatura y luz»
      And la gráfica tiene la temperatura máxima, la media y la mínima

  Rule: Las pantallas con fechas deben tener los mismos botones de periodo, en una sola fila también en el móvil, y abrirse en «Este mes»

    @F16-S7
    Scenario: Los últimos 30 días
      Given Ana abre Puestas y está elegido «Este mes»
      When pulsa «30 días»
      Then las fechas van de hace 29 días a hoy
      And en Salidas, Gastos e Informes está el mismo botón
      And los botones caben en una fila a 360 y a 400 px
