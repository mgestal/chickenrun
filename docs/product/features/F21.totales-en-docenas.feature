# Alcance del producto: [Brief](../product.brief.md#alcance)
# Código: htmlDocenas() y huevosDebajo() en js/nucleo/util.js, usados en Inicio, Puestas, Calendario, Informes y la ventana del stock.
# Cambia este fichero antes que el código. Sigue vigente después de la entrega.

@F21
Feature: Totales en docenas
  Como miembro de la familia
  quiero ver los totales en docenas y, debajo, en huevos
  para saber de un vistazo cuántas hueveras son

  Rule: Un total debe verse en docenas, con los huevos en pequeño

    @F21-S1
    Scenario: Cómo se escribe un total
      When la app muestra un total de 99, 78, 24 o 9 huevos
      Then 99 se lee «8 doc. + 3 🥚» y debajo «99 huevos»
      And 78 se lee «6½ doc.» y debajo «78 huevos»
      And 24 se lee «2 doc.» y debajo «24 huevos»
      And 9 se lee «9 huevos», sin nada debajo, porque no llega a la docena

    @F21-S2
    Scenario: Los totales de Inicio
      Given hay 80 huevos en stock y 12 son para encargos
      When Ana abre Inicio
      Then Stock muestra «6 doc. + 8 🥚» en grande y «80 huevos» debajo
      And el total cabe en una línea, también con 113 docenas y 11 huevos en un móvil de 360 px
      And dice «1 doc. para encargos · 5 doc. + 8 libres»

  Rule: Lo que se cuenta por día debe seguir en huevos

    @F21-S3
    Scenario: Hoy y el mejor día
      When Ana abre Inicio y Puestas
      Then «Hoy», «Media diaria», «Media semanal» y «Mejor día» están en huevos
      And el «Total» de Puestas está en docenas
