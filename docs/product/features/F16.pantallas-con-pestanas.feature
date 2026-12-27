# Alcance del producto: [Brief](../product.brief.md#alcance)
# Código: js/app.js (pestañas y vistas que se componen), js/nucleo/router.js, js/pantallas/informes.js y js/pantallas/calendario.js.
# Cambia este fichero antes que el código. Sigue vigente después de la entrega.

@F16
Feature: Pantallas con pestañas
  Como administrador
  quiero menos secciones en el menú y pantallas más cortas
  para encontrar antes lo que busco en el móvil

  Rule: El menú debe tener 8 secciones: Almacén va dentro de Gastos y Diario, dentro de Calendario

    @F16-S1
    Scenario: Almacén dentro de Gastos
      When Ana abre Gastos y pulsa la pestaña «Almacén»
      Then ve los sacos y el inmovilizado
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
      Then no ve ni la vista Diario ni el Almacén

  Rule: Informes debe tener tres pestañas y salir entero al imprimir

    @F16-S4
    Scenario: Dinero, Huevos y Gallinas
      When Ana recorre las pestañas de Informes
      Then en Dinero ve el balance, el acumulado del año, el coste por docena y la comparación con el supermercado
      And en Huevos ve el autoconsumo
      And en Gallinas ve el índice de conversión y «Puestas, temperatura y luz»
      And las fechas elegidas valen para las tres

    @F16-S5
    Scenario: Imprimir los informes
      Given Ana está en la pestaña Huevos
      When pulsa «Imprimir / PDF»
      Then el documento lleva las tres pestañas

    @F16-S6
    Scenario: La temperatura y la luz, para toda la familia
      When Leo abre Puestas
      Then ve «Puestas, temperatura y luz», porque no tiene acceso a Informes
      And Ana no la ve repetida en Puestas
