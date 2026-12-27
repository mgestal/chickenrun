# Alcance del producto: [Brief](../product.brief.md#alcance)
# Código: sacos_lib.php (gasto_diario), informes.php (tipo=gastos) js/comun/gastos.js (tarjeta «Gasto diario», en Gastos → Almacén) y js/pantallas/gastos.js («Gastos por categoría», en Gastos → Compras).
# Cambia este fichero antes que el código. Sigue vigente después de la entrega.

@F13
Feature: Gasto diario del gallinero
  Como administrador
  quiero saber cuánto cuesta el gallinero cada día en pienso y saneamiento
  para conocer el gasto real, sin los saltos de los días de compra

  Rule: El gasto diario debe ser lo consumido entre los días en que se consumió, no lo comprado

    @F13-S1
    Scenario: Pienso y saneamiento de todo el periodo
      Given un saco de pienso de 30 € que dura 30 días y una paca de saneamiento de 6 € que dura 60 días, abiertos el 1 de diciembre
      When el administrador abre Almacén del 1 al 10 de diciembre
      Then el gasto diario es 1,00 € de pienso y 0,10 € de saneamiento
      And en total, 1,10 € al día

    @F13-S2
    Scenario: Los días anteriores al primer saco no cuentan
      Given el primer saco de pienso, de 30 € y 30 días, se abrió el 6 de diciembre
      When el administrador abre Almacén del 1 al 10 de diciembre
      Then el pienso cuesta 1,00 € al día, contado en 5 días

    @F13-S3
    Scenario: Un saco sin abrir no cuesta nada todavía
      Given hay un saco de pienso de 30 € comprado y sin abrir
      When el administrador abre Almacén
      Then no hay gasto diario

    @F13-S4
    Scenario: Gasto por gallina
      Given el pienso cuesta 1,00 € al día y hay 10 gallinas
      When el administrador abre Almacén
      Then el gasto diario es de 10 céntimos por gallina

  Rule: Las amortizaciones se deben sumar solo si se pide

    @F13-S5
    Scenario: Incluir amortizaciones
      Given el pienso cuesta 1,00 € al día y un comedero se amortiza a 1,00 € al día
      When el administrador activa «Incluir amortizaciones»
      Then el gasto diario es 2,00 €
      And sin el interruptor es 1,00 €

    @F13-S6
    Scenario: La app recuerda el interruptor
      Given el administrador ha activado «Incluir amortizaciones»
      When vuelve a abrir Almacén
      Then las amortizaciones siguen incluidas

  Rule: Los gastos por categoría deben estar en Gastos, con las compras

    @F13-S7
    Scenario: Gastos por categoría en Compras
      Given hay gastos en el periodo
      When el administrador abre Compras
      Then ve la tarjeta «Gastos por categoría» con el número de gastos y el importe de cada una
      And Informes ya no la tiene
