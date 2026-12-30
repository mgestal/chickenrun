# Alcance del producto: [Brief](../product.brief.md#alcance)
# Código: revision_lib.php (revisar_stock) y revision.php.
# Cambia este fichero antes que el código. Sigue vigente después de la entrega.

@F07
Feature: Revisión de stock
  Como administrador
  quiero comparar los huevos que cuento en casa con los de la app
  para que el stock sea de fiar

  Rule: Después de una revisión, el stock de cada origen debe ser lo contado

    @F07-S1
    Scenario: Los huevos que faltan salen como autoconsumo o descarte
      Given la app tiene 12 huevos propios y 6 recibidos
      When el administrador cuenta 10 propios y 6 recibidos y dice que se comieron
      Then se apunta un autoconsumo de 2 huevos propios
      And el stock es de 10 propios y 6 recibidos

    @F07-S2
    Scenario: Los huevos propios que sobran entran como recogida sin autor
      Given la app tiene 4 huevos propios
      When el administrador cuenta 7 propios
      Then se apunta una recogida de 3 huevos sin autor
      And el stock es de 7 huevos propios

    @F07-S3
    Scenario: Si cuadra, solo se guarda la revisión
      Given la app tiene 4 huevos propios
      When el administrador cuenta 4 propios
      Then no se apunta ningún movimiento
      And el stock dice que la última revisión es de hoy y cuadraba

  Rule: Las revisiones hechas se deben poder consultar

    @F07-S6
    Scenario: Ver las revisiones anteriores
      Given Ana revisó el stock dos veces, y en la primera faltaban 2 huevos propios
      When abre las revisiones desde la ventana del stock
      Then ve las dos, la más reciente primero, con quién contó, cuántos había y si cuadraba
      And cada una sale también en el diario, el día que se hizo
      And quien no es administrador no las ve

  Rule: Una revisión se debe guardar solo si el stock no ha cambiado mientras se contaba

    @F07-S4
    Scenario: Alguien apunta una recogida mientras se cuenta
      Given el administrador empieza a contar con 4 huevos en la app
      When se apunta una recogida de 2 y después guarda la revisión
      Then la API responde con el código 409 y no cambia nada

  Rule: Una revisión con huevos que faltan se debe guardar solo si dice qué pasó

    @F07-S5
    Scenario: Faltan huevos y no se dice por qué
      Given la app tiene 4 huevos propios
      When el administrador cuenta 3 y no elige qué pasó
      Then la API responde con el código 400 y no cambia nada
